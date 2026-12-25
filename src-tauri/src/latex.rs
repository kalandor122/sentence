use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Instant;
use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;

// Derived review artefacts live outside the clean export. Tectonic resolves
// its input against the process working directory, which is the project root,
// so the relative input names the nested file explicitly.
const REVIEW_DIR: &str = ".sentence/review";
const DIFF_FILE: &str = "diff.tex";
const DIFF_INPUT: &str = ".sentence/review/diff.tex";

const SENTENCE_DIR: &str = ".sentence";
const SOURCE_STAMP_FILE: &str = "source.sha256";
// Only files Tectonic can consume feed the fingerprint. Project metadata
// (sentence.json, .gitignore) and review artefacts change without changing the
// PDF, so saving the workspace must not force a recompile on its own.
const FINGERPRINT_EXTENSIONS: &[&str] = &[
    "tex", "bib", "cls", "sty", "bst", "png", "jpg", "jpeg", "pdf", "eps", "svg",
];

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
    if success {
        // Record what produced this PDF so printing can tell a current build
        // from a stale one without trusting only file timestamps.
        let _ = write_build_stamp(project);
    }
    Ok(CompileResult {
        success,
        pdf_base64,
        diagnostics: diagnostics_from_log(&log),
        log,
        duration_ms: started.elapsed().as_millis(),
    })
}

fn collect_fingerprint_files(directory: &Path, files: &mut Vec<PathBuf>, depth: usize) {
    if depth > 6 {
        return;
    }
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    let mut paths: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .collect();
    paths.sort();
    for path in paths {
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        if name.starts_with('.') || matches!(name, "node_modules" | "target" | "dist") {
            continue;
        }
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        if metadata.file_type().is_symlink() {
            continue;
        }
        if metadata.is_dir() {
            collect_fingerprint_files(&path, files, depth + 1);
        } else if metadata.is_file() {
            let extension = path
                .extension()
                .and_then(|extension| extension.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase();
            if FINGERPRINT_EXTENSIONS.contains(&extension.as_str()) {
                files.push(path);
            }
        }
    }
}

fn source_fingerprint(project: &Path) -> Result<String, String> {
    let mut files = Vec::new();
    collect_fingerprint_files(project, &mut files, 0);
    files.sort();
    let mut hasher = Sha256::new();
    for file in files {
        let relative = file.strip_prefix(project).unwrap_or(&file);
        let label = relative.to_string_lossy().replace('\\', "/");
        hasher.update(label.as_bytes());
        hasher.update([0u8]);
        let bytes = fs::read(&file)
            .map_err(|error| format!("Could not read {}: {error}", file.display()))?;
        hasher.update(bytes);
        hasher.update([0u8]);
    }
    let digest = hasher.finalize();
    Ok(format!("{digest:x}"))
}

fn write_build_stamp(project: &Path) -> Result<(), String> {
    let fingerprint = source_fingerprint(project)?;
    let build = project.join(SENTENCE_DIR).join("build");
    fs::create_dir_all(&build).map_err(|error| error.to_string())?;
    fs::write(build.join(SOURCE_STAMP_FILE), format!("{fingerprint}\n"))
        .map_err(|error| error.to_string())
}

fn newest_input_mtime(project: &Path) -> Option<std::time::SystemTime> {
    let mut files = Vec::new();
    collect_fingerprint_files(project, &mut files, 0);
    files
        .iter()
        .filter_map(|file| fs::metadata(file).ok()?.modified().ok())
        .max()
}

pub(crate) fn build_is_stale(project: &Path) -> bool {
    let build = project.join(SENTENCE_DIR).join("build");
    let pdf_modified =
        match fs::metadata(build.join("document.pdf")).and_then(|metadata| metadata.modified()) {
            Ok(modified) => modified,
            Err(_) => return true,
        };
    if newest_input_mtime(project).is_some_and(|modified| modified > pdf_modified) {
        return true;
    }
    let Ok(recorded) = fs::read_to_string(build.join(SOURCE_STAMP_FILE)) else {
        return true;
    };
    match source_fingerprint(project) {
        Ok(current) => current != recorded.trim(),
        Err(_) => true,
    }
}

fn compile_failure_message(result: &CompileResult) -> String {
    result
        .diagnostics
        .iter()
        .find(|diagnostic| diagnostic.severity == "error")
        .map(|diagnostic| format!("The document did not compile: {}", diagnostic.message))
        .unwrap_or_else(|| "The document did not compile.".to_string())
}

#[cfg(unix)]
fn command_on_path(program: &str) -> bool {
    std::env::var_os("PATH")
        .map(|paths| {
            std::env::split_paths(&paths).any(|directory| directory.join(program).is_file())
        })
        .unwrap_or(false)
}

// Handing the PDF to the system printer differs per OS: Windows uses the
// registered PDF handler's Print verb, while Linux has no standard print
// dialog command, so use a viewer that opens its dialog directly (Okular)
// and otherwise submit the PDF to CUPS with lp.
#[cfg(unix)]
fn send_pdf_to_printer(pdf: &Path) -> Result<(), String> {
    let okular_error = if command_on_path("okular") {
        let mut command = Command::new("okular");
        command.arg("--print").arg(pdf);
        match command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            Ok(mut child) => {
                std::thread::spawn(move || {
                    let _ = child.wait();
                });
                return Ok(());
            }
            Err(error) => Some(format!(
                "Could not open the print dialog with okular: {error}"
            )),
        }
    } else {
        None
    };
    if !command_on_path("lp") {
        return Err(okular_error.unwrap_or_else(|| {
            "No system print command was found. Install Okular or CUPS (lp).".to_string()
        }));
    }
    let output = Command::new("lp")
        .arg(pdf)
        .stdin(Stdio::null())
        .output()
        .map_err(|error| format!("Could not start lp: {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            "lp could not print the document.".to_string()
        } else {
            format!("lp could not print the document: {stderr}")
        })
    }
}

#[cfg(target_os = "windows")]
fn send_pdf_to_printer(pdf: &Path) -> Result<(), String> {
    let escaped = pdf.to_string_lossy().replace('\'', "''");
    let script = format!("Start-Process -FilePath '{escaped}' -Verb Print -ErrorAction Stop");
    let mut command = Command::new("powershell");
    command
        .arg("-NoProfile")
        .arg("-NonInteractive")
        .arg("-Command")
        .arg(&script);
    let output = command
        .stdin(Stdio::null())
        .output()
        .map_err(|error| format!("Could not open the print dialog: {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(if stderr.is_empty() {
            "Could not open the print dialog.".to_string()
        } else {
            format!("Could not open the print dialog: {stderr}")
        })
    }
}

#[cfg(not(any(unix, target_os = "windows")))]
fn send_pdf_to_printer(_pdf: &Path) -> Result<(), String> {
    Err("Printing is not supported on this platform.".to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintResult {
    compiled: bool,
    pdf_path: String,
    duration_ms: u128,
}

#[tauri::command]
pub async fn print_project(app: AppHandle, path: String) -> Result<PrintResult, String> {
    let project = Path::new(&path);
    if !project.join("document.tex").exists() {
        return Err("Save the document before printing.".to_string());
    }
    let started = Instant::now();
    let compiled = if build_is_stale(project) {
        let result = compile_project(app, path.clone()).await?;
        if !result.success {
            return Err(compile_failure_message(&result));
        }
        true
    } else {
        false
    };
    let pdf = project
        .join(SENTENCE_DIR)
        .join("build")
        .join("document.pdf");
    if !pdf.is_file() {
        return Err("The document did not produce a PDF.".to_string());
    }
    send_pdf_to_printer(&pdf)?;
    Ok(PrintResult {
        compiled,
        pdf_path: pdf.to_string_lossy().to_string(),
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

    #[test]
    fn build_is_stale_until_the_pdf_matches_the_current_sources() {
        let workspace = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join(".tools");
        let root = workspace.join(format!("sentence-print-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&root).unwrap();
        let source = root.join("document.tex");
        fs::write(&source, "\\begin{document}\nOne.\n\\end{document}\n").unwrap();
        // No build yet: printing must compile rather than hand a missing PDF on.
        assert!(build_is_stale(&root));
        let build = root.join(SENTENCE_DIR).join("build");
        fs::create_dir_all(&build).unwrap();
        fs::write(build.join("document.pdf"), b"%PDF-1.0\n").unwrap();
        assert!(
            build_is_stale(&root),
            "a PDF with no recorded source fingerprint cannot be trusted"
        );
        write_build_stamp(&root).unwrap();
        assert!(!build_is_stale(&root));
        // Editing the source invalidates the build: both its timestamp and its
        // content fingerprint are now newer than the recorded PDF.
        fs::write(&source, "\\begin{document}\nTwo.\n\\end{document}\n").unwrap();
        assert!(build_is_stale(&root));
        // Restoring the exact source and refreshing the PDF makes the matching
        // fingerprint current again without recompiling forever.
        fs::write(&source, "\\begin{document}\nOne.\n\\end{document}\n").unwrap();
        fs::write(build.join("document.pdf"), b"%PDF-1.0\n").unwrap();
        assert!(!build_is_stale(&root));
        fs::write(root.join("references.bib"), "@misc{new, title={New}}\n").unwrap();
        assert!(build_is_stale(&root));
        fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn compile_failure_message_reports_the_first_error_diagnostic() {
        let result = CompileResult {
            success: false,
            pdf_base64: None,
            log: String::new(),
            diagnostics: vec![
                CompileDiagnostic {
                    severity: "warning".to_string(),
                    message: "ignored".to_string(),
                    file: None,
                    line: None,
                },
                CompileDiagnostic {
                    severity: "error".to_string(),
                    message: "Undefined control sequence.".to_string(),
                    file: None,
                    line: None,
                },
            ],
            duration_ms: 0,
        };
        assert_eq!(
            compile_failure_message(&result),
            "The document did not compile: Undefined control sequence."
        );
    }
}
