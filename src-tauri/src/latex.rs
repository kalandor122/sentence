use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Instant;
use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;

// Derived review artefacts live outside the clean export. Tectonic resolves
// its input against the process working directory, which is the project root,
// so the relative input names the nested file explicitly.
const REVIEW_DIR: &str = ".sentence/review";
const DIFF_FILE: &str = "diff.tex";
const DIFF_INPUT: &str = ".sentence/review/diff.tex";

// Tectonic resolves its input relative to the process working directory (the
// project root), not the --outdir, so the input names the nested file.
fn comparison_arguments() -> [&'static str; 5] {
    [DIFF_INPUT, "--outdir", REVIEW_DIR, "--keep-logs", "--untrusted"]
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileDiagnostic {
    severity: String,
    message: String,
    file: Option<String>,
    line: Option<usize>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompileResult {
    success: bool,
    pdf_base64: Option<String>,
    log: String,
    diagnostics: Vec<CompileDiagnostic>,
    duration_ms: u128,
}

fn diagnostics_from_log(log: &str) -> Vec<CompileDiagnostic> {
    let mut diagnostics = Vec::new();
    for line in log.lines() {
        let trimmed = line.trim();
        if !(trimmed.starts_with('!') || trimmed.contains(": warning:")) {
            continue;
        }
        let (severity, message) = if trimmed.starts_with('!') {
            ("error", trimmed.trim_start_matches('!').trim())
        } else {
            ("warning", trimmed)
        };
        let mut file = None;
        let mut line = None;
        if let Some(colon) = trimmed.find(':') {
            let source = &trimmed[..colon];
            if source.ends_with(".tex") {
                file = Some(source.to_string());
                let rest = &trimmed[colon + 1..];
                let digits = rest
                    .chars()
                    .take_while(|character| character.is_ascii_digit())
                    .collect::<String>();
                if !digits.is_empty() {
                    line = digits.parse::<usize>().ok();
                }
            }
        }
        diagnostics.push(CompileDiagnostic {
            severity: severity.to_string(),
            message: message.to_string(),
            file,
            line,
        });
        if diagnostics.len() >= 50 {
            break;
        }
    }
    diagnostics
}

#[tauri::command]
pub async fn compile_project(app: AppHandle, path: String) -> Result<CompileResult, String> {
    let project = Path::new(&path);
    let source = project.join("document.tex");
    if !source.exists() {
        return Err("Save the document before compiling.".to_string());
    }
    let build = project.join(".sentence").join("build");
    let cache = project.join(".sentence").join("tex-cache");
    fs::create_dir_all(&build).map_err(|error| error.to_string())?;
    fs::create_dir_all(&cache).map_err(|error| error.to_string())?;
    let started = Instant::now();
    let command = app
        .shell()
        .sidecar("tectonic")
        .map_err(|error| format!("The bundled LaTeX engine is unavailable: {error}"))?
        .args([
            "document.tex",
            "--outdir",
            ".sentence/build",
            "--keep-logs",
            "--keep-intermediates",
            "--untrusted",
        ])
        .env("TECTONIC_CACHE_DIR", cache)
        .current_dir(project);
    let output = command
        .output()
        .await
        .map_err(|error| format!("Could not start the LaTeX engine: {error}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let log_path = build.join("document.log");
    let tex_log = fs::read_to_string(log_path).unwrap_or_default();
    let log = format!("{stdout}\n{stderr}\n{tex_log}");
    let pdf_path = build.join("document.pdf");
    let success = output.status.success() && pdf_path.exists();
    let pdf_base64 = if success {
        fs::read(pdf_path).ok().map(|bytes| STANDARD.encode(bytes))
    } else {
        None
    };
    Ok(CompileResult {
        success,
        pdf_base64,
        diagnostics: diagnostics_from_log(&log),
        log,
        duration_ms: started.elapsed().as_millis(),
    })
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareSources {
    current: String,
    baseline: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompareResult {
    success: bool,
    pdf_base64: Option<String>,
    diff_path: String,
    log: String,
    diagnostics: Vec<CompileDiagnostic>,
    duration_ms: u128,
}

// The comparison diffs the saved document against a baseline file. Reading
// the source from disk (rather than taking it from the UI) guarantees the
// comparison describes exactly the export the project holds.
#[tauri::command]
pub fn read_compare_sources(path: String, baseline: String) -> Result<CompareSources, String> {
    let project = Path::new(&path);
    let current = fs::read_to_string(project.join("document.tex"))
        .map_err(|error| format!("Save the document before comparing: {error}"))?;
    let baseline_source = fs::read_to_string(&baseline)
        .map_err(|error| format!("Could not read the baseline version: {error}"))?;
    Ok(CompareSources {
        current,
        baseline: baseline_source,
    })
}

// The review directory belongs to the project, not to the app: a project
// cloned from elsewhere can carry a symlink at the artefact path, and writing
// through it would overwrite whatever it points at (document.tex included).
fn write_review_source(project: &Path, source: &str) -> Result<PathBuf, String> {
    let review = project.join(REVIEW_DIR);
    fs::create_dir_all(&review).map_err(|error| error.to_string())?;
    // Projects created before the review directory existed do not ignore it
    // yet; a comparison must leave git status meaningful (D8). The ignore file
    // is generated too, so a link there is replaced rather than followed.
    let ignore = review.join(".gitignore");
    let ignore_is_link = fs::symlink_metadata(&ignore)
        .map(|metadata| metadata.file_type().is_symlink())
        .unwrap_or(false);
    if ignore_is_link {
        fs::remove_file(&ignore)
            .map_err(|error| format!("Could not replace {}: {error}", ignore.display()))?;
    }
    if fs::symlink_metadata(&ignore).is_err() {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&ignore)
            .map_err(|error| format!("Could not write {}: {error}", ignore.display()))?;
        file.write_all(b"*\n")
            .map_err(|error| format!("Could not write {}: {error}", ignore.display()))?;
    }
    let diff_path = review.join(DIFF_FILE);
    // Replace whatever sits at the artefact path before creating it afresh. A
    // symlink or hard link there would make a plain write overwrite the file it
    // points at (document.tex included); create_new then closes the window
    // between the check and the write.
    if fs::symlink_metadata(&diff_path).is_ok() {
        fs::remove_file(&diff_path)
            .map_err(|error| format!("Could not replace {}: {error}", diff_path.display()))?;
    }
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&diff_path)
        .map_err(|error| format!("Could not write the comparison source: {error}"))?;
    file.write_all(source.as_bytes())
        .map_err(|error| format!("Could not write the comparison source: {error}"))?;
    Ok(diff_path)
}

// The diff source arrives already marked up: the comparison is a separate
// artefact, so it is written under .sentence/review/ and compiled there. The
// clean document.tex is only read, never rewritten.
#[tauri::command]
pub async fn compare_project(
    app: AppHandle,
    path: String,
    diff_source: String,
) -> Result<CompareResult, String> {
    let project = Path::new(&path);
    let review = project.join(REVIEW_DIR);
    let cache = project.join(".sentence").join("tex-cache");
    fs::create_dir_all(&cache).map_err(|error| error.to_string())?;
    let diff_path = write_review_source(project, &diff_source)?;
    let started = Instant::now();
    let command = app
        .shell()
        .sidecar("tectonic")
        .map_err(|error| format!("The bundled LaTeX engine is unavailable: {error}"))?
        .args(comparison_arguments())
        .env("TECTONIC_CACHE_DIR", cache)
        .current_dir(project);
    let output = command
        .output()
        .await
        .map_err(|error| format!("Could not start the LaTeX engine: {error}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let tex_log = fs::read_to_string(review.join("diff.log")).unwrap_or_default();
    let log = format!("{stdout}\n{stderr}\n{tex_log}");
    let pdf_path = review.join("diff.pdf");
    let success = output.status.success() && pdf_path.exists();
    let pdf_base64 = if success {
        fs::read(pdf_path).ok().map(|bytes| STANDARD.encode(bytes))
    } else {
        None
    };
    Ok(CompareResult {
        success,
        pdf_base64,
        diff_path: diff_path.to_string_lossy().to_string(),
        diagnostics: diagnostics_from_log(&log),
        log,
        duration_ms: started.elapsed().as_millis(),
    })
}

#[tauri::command]
pub fn tectonic_status(app: AppHandle) -> Result<serde_json::Value, String> {
    app.shell()
        .sidecar("tectonic")
        .map_err(|error| error.to_string())?;
    Ok(serde_json::json!({
        "available": true
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_compare_sources_reads_the_saved_document_and_the_baseline() {
        let workspace = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".tools");
        let root = workspace.join(format!("sentence-compare-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        fs::write(
            root.join("document.tex"),
            "\\begin{document}\nNew wording.\n\\end{document}\n",
        )
        .unwrap();
        let baseline = root.join("baseline.tex");
        fs::write(
            &baseline,
            "\\begin{document}\nOld wording.\n\\end{document}\n",
        )
        .unwrap();
        let sources = read_compare_sources(
            root.to_string_lossy().to_string(),
            baseline.to_string_lossy().to_string(),
        )
        .unwrap();
        assert_eq!(
            sources.current,
            "\\begin{document}\nNew wording.\n\\end{document}\n"
        );
        assert_eq!(
            sources.baseline,
            "\\begin{document}\nOld wording.\n\\end{document}\n"
        );
        // Reading the versions for a comparison does not create the artefact:
        // diff.tex appears only when the comparison itself is compiled.
        assert!(!root.join(".sentence").join("review").join("diff.tex").exists());
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn write_review_source_keeps_the_artefact_out_of_the_clean_export() {
        let workspace = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".tools");
        let root = workspace.join(format!("sentence-review-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let clean = "\\begin{document}\nClean.\n\\end{document}\n";
        fs::write(root.join("document.tex"), clean).unwrap();
        let diff_path = write_review_source(&root, "\\DIFadd{Compared.}\n").unwrap();
        assert_eq!(fs::read_to_string(root.join("document.tex")).unwrap(), clean);
        assert_eq!(
            fs::read_to_string(&diff_path).unwrap(),
            "\\DIFadd{Compared.}\n"
        );
        // The nested ignore file keeps the artefact out of git status without
        // rewriting the project's own .gitignore.
        assert!(root.join(REVIEW_DIR).join(".gitignore").exists());
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn the_comparison_input_lives_in_the_review_directory() {
        let arguments = comparison_arguments();
        // Tectonic resolves the input against the project cwd, which is the
        // project root: a bare "diff.tex" would not be found there.
        assert_eq!(arguments[0], DIFF_INPUT);
        assert_eq!(arguments[1], "--outdir");
        assert_eq!(arguments[2], REVIEW_DIR);
        assert!(arguments[0].starts_with(arguments[2]));
        assert_eq!(DIFF_INPUT, format!("{REVIEW_DIR}/{DIFF_FILE}").as_str());
    }

    #[cfg(unix)]
    #[test]
    fn a_review_symlink_cannot_overwrite_the_clean_export() {
        let workspace = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".tools");
        let root = workspace.join(format!("sentence-review-link-{}", uuid::Uuid::new_v4()));
        let review = root.join(REVIEW_DIR);
        fs::create_dir_all(&review).unwrap();
        let clean = "\\begin{document}\nClean.\n\\end{document}\n";
        fs::write(root.join("document.tex"), clean).unwrap();
        std::os::unix::fs::symlink(root.join("document.tex"), review.join(DIFF_FILE)).unwrap();
        // The generated ignore file must not be followed either.
        std::os::unix::fs::symlink(root.join("document.tex"), review.join(".gitignore")).unwrap();
        let diff_path = write_review_source(&root, "\\DIFadd{Compared.}\n").unwrap();
        assert_eq!(fs::read_to_string(root.join("document.tex")).unwrap(), clean);
        assert!(!fs::symlink_metadata(&diff_path)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(
            fs::read_to_string(review.join(".gitignore")).unwrap(),
            "*\n"
        );
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn a_review_hard_link_cannot_overwrite_the_clean_export() {
        let workspace = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".tools");
        let root = workspace.join(format!("sentence-review-hard-{}", uuid::Uuid::new_v4()));
        let review = root.join(REVIEW_DIR);
        fs::create_dir_all(&review).unwrap();
        let clean = "\\begin{document}\nClean.\n\\end{document}\n";
        fs::write(root.join("document.tex"), clean).unwrap();
        fs::hard_link(root.join("document.tex"), review.join(DIFF_FILE)).unwrap();
        write_review_source(&root, "\\DIFadd{Compared.}\n").unwrap();
        // Removing the link leaves the clean export's inode and bytes alone.
        assert_eq!(fs::read_to_string(root.join("document.tex")).unwrap(), clean);
        fs::remove_dir_all(&root).ok();
    }
}
