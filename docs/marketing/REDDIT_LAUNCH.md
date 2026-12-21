# Sentence on Reddit — where to post, and what to post

Launch target: **v0.3.0** — https://github.com/kalandor122/sentence/releases/tag/v0.3.0
Repo: https://github.com/kalandor122/sentence (MIT)
Screenshot: https://raw.githubusercontent.com/kalandor122/sentence/main/docs/screenshots/editor.png
(upload it as an image in the post — a direct image link in the text is a second-best fallback)

Rule notes below come from public rule indexes (Thread Otter / the 181-subreddit
self-promotion rules dataset, checked late 2026). Subreddit rules change and mods
have the final say — open the subreddit's rules page on the day you post.

---

## 1. Where to post

### Tier A — post directly (self-promotion is allowed or expected)

| Subreddit | ~Members | What the rules / norms say | What to post |
|---|---:|---|---|
| **r/SideProject** | 861k | Sharing your own project is the point; bare link drops get removed, context + engagement expected | Launch post with screenshots, what it does, what's rough |
| **r/coolgithubprojects** | 145k | GitHub-hosted projects only; title = `Name – short description`; language flair is automatic | Short post, repo + release link |
| **r/opensource** | 387k | Own project allowed with **Promotional flair**; repo must carry an OSI licence (MIT ✓); drive-by posts removed; AI-generated posts are mod-actionable; Reddit's <10% self-promo guideline | Disclosed author post about the design/architecture; answer every comment |
| **r/FOSS** | — | Link posts must be free & open source (✓ MIT); keep it on topic | Short link post |
| **r/tauri** | 2.5k | Tauri showcase community; small but exact audience | Build notes post (Tauri 2 + Rust + React 19) |
| **r/rust** | — | Rules don't mention self-promo but "No Code Dump" governs own projects; app posts need a Rust angle and context; weekly "what are you working on" thread is the safe slot | Weekly-thread comment first; standalone only if the wiki passes it |
| **r/indiehackers** | — | Self-promo allowed with `SHOW IH` flair (one-time); no pure ads; no revenue here so lead with the build story | Optional, candid launch post |
| **r/buildinpublic** | — | Context + transparency required, spam banned | Optional build-log post |

### Tier B — message the mods first (mod permission required or unclear)

| Subreddit | ~Members | What the rules / norms say | What to post |
|---|---:|---|---|
| **r/LaTeX** | ~88k | Indexed as "promotion only with moderator permission"; community rewards showcase posts with screenshots, a technical tone and real usage examples | The core audience. Modmail first, then a showcase post |
| **r/Overleaf** | small | Rules not indexed; Overleaf-help community — a competitor-adjacent tool will get removed unless mods approve | Modmail first; if approved, frame around co-author workflow |
| **r/GradSchool** | ~950k | Promotion only with mod permission (or designated threads); no link drops | Do **not** standalone-post without approval; better: answer tool threads |
| **r/academia** | ~113k | Rules not indexed; large and touchy about promotion | Modmail first; discussion-framed post if approved |

### Skip / do-not-post
- **r/selfhosted** — it's a local desktop app, not a server service. Only a weekly
  new-project megathread comment, if at all.
- **r/science, r/math, r/physics, r/Physics, r/AskAcademia, r/PhD, r/writing** —
  promotional posts are removed; only mention it inside an existing "what do you
  write in?" thread, with a clear "I made this" disclosure.
- **r/typst** — LaTeX-vs-Typst community, not your audience.
- Never cross-post the same body; space posts out (one sub per day).

---

## 2. Modmail template (r/LaTeX, r/Overleaf, r/GradSchool, r/academia)

> Subject: Permission to share a free open-source LaTeX writing tool?
>
> Hi mods — I'm the author of Sentence, a free MIT-licensed desktop editor that
> shows LaTeX on a Word-style page and keeps a normal, readable `document.tex`
> on disk (bundled Tectonic, Git history, arXiv export). It's just had its
> first public release: https://github.com/kalandor122/sentence
>
> Would the sub allow one post sharing it? I'd post a proper write-up with
> screenshots and what it doesn't do yet, disclose that I made it, and answer
> questions in the comments. If not, no problem — tell me if there's a weekly
> thread it would fit better. Thanks!

One modmail per sub. If approved, add a line in the post: "(I asked the mods
before posting this.)"

---

## 3. Posts

### r/SideProject — direct

**Title:** I built a free open-source visual LaTeX editor because I hate writing papers in markup

**Body:**

```
I've been writing papers for a while and my workflow was always split: Word for
drafting because it's fast to write in, LaTeX for the actual submission because
journals want .tex. Switching between them never worked, so I built Sentence.

It's a desktop app (Tauri + Rust + React) with a Word-style ribbon, but behind
it a project is just a folder:

  document.tex     the source of truth, readable and compilable anywhere
  sentence.json    the visual model and settings
  references.bib   bibliography
  .git/            real git

What works today:
- Write on a page: headings, lists, tables, figures with captions/source notes,
  math, citations, cross-references, comments, track changes
- Visual <-> LaTeX source view both ways — hand-edit the .tex and it parses back
- Compile in-app via bundled Tectonic (no TeX install), PDF preview, diagnostics,
  arXiv package export
- Git inside: branches, history, GitHub device sign-in (no client ID to paste)
- History panel: click a commit to see what it changed, and it previews that
  commit read-only with insertions/deletions highlighted — handy when a
  co-author commits from Overleaf

Two honest catches:
- Windows installer is unsigned, so SmartScreen will moan ("unknown publisher")
- No macOS build yet, and no .docx export (it writes .tex only, on purpose)

It's free, MIT: https://github.com/kalandor122/sentence
Download (Windows exe/msi, Linux AppImage/deb):
https://github.com/kalandor122/sentence/releases/tag/v0.3.0

It's early — I'd love feedback, especially bug reports from anyone who
actually writes LaTeX.
```

---

### r/coolgithubprojects — direct

**Title:** Sentence – a Word-style visual editor for LaTeX that keeps a real .tex file

**Body:**

```
Sentence is a free (MIT) desktop LaTeX editor for Windows and Linux. You write
on a Word-like page, and the project on disk is a plain folder with a normal,
compilable document.tex — no lock-in format.

- Tauri 2 + Rust backend, React 19 + Tiptap editor, libgit2 for git
- Tectonic bundled as a sidecar, so Compile works with no TeX installation
- Two-way visual <-> LaTeX source sync, split view
- Tables, figures, math, citations, cross-refs, comments, track changes
- In-app git + GitHub login; click a history commit to preview it with changes
  highlighted (works for commits made by co-authors on Overleaf/GitHub)
- arXiv package export, PDF preview, print, find & replace

Releases (Windows setup.exe / msi, Linux AppImage / deb):
https://github.com/kalandor122/sentence/releases/tag/v0.3.0
Code: https://github.com/kalandor122/sentence

Still early (v0.3.0): no macOS build, no .docx export by design, Windows
binary isn't code-signed yet. Feedback and issues very welcome.
```

---

### r/opensource — direct (use the **Promotional** flair)

**Title:** I released Sentence, an MIT-licensed visual LaTeX editor that treats a plain document.tex as the source of truth

**Body:**

```
I'm the author. Sentence just hit its first public release (v0.3.0) and I'd
like feedback from people who care about open-source tools for academic writing.

The problem I wanted to solve: Word is comfortable to draft in but can't typeset;
LaTeX typesets beautifully but writing it feels like programming. Sentence is a
desktop editor (Windows/Linux) with a Word-style ribbon that writes LaTeX for you.

A few design decisions I'm especially fond of:

- .tex is the only export contract. A project folder holds document.tex,
  sentence.json (visual model + settings), references.bib, .git/. You can open
  the .tex in any other editor or hand it to a journal, and if you edit the
  .tex by hand Sentence parses it back into the visual document.
- No docx round-trip. Supporting .docx well would mean lying about LaTeX;
  instead the visual model maps onto a documented LaTeX subset.
- Tectonic is bundled as a sidecar (externalBin), so compiling needs no TeX
  installation. libgit2 gives real git inside the app: branches, GitHub device
  login, per-commit diffs, and a read-only preview of any commit with its
  changes highlighted.
- Stack: Tauri 2, Rust backend, React 19 + Tiptap frontend. Builds for Windows
  and Linux are produced by GitHub Actions on tag push — the workflow is in
  .github/workflows/release.yml if useful for your own Tauri projects.

Repo: https://github.com/kalandor122/sentence (MIT)
Release: https://github.com/kalandor122/sentence/releases/tag/v0.3.0

Known rough edges, to be upfront: v0.3.0 is early; Windows installer is unsigned
(SmartScreen warning); no macOS build yet; no .docx by design. I'm mainly looking
for bug reports and opinions on the visual-editor-keeps-.tex model.
```

---

### r/FOSS — direct (link post or short text + link)

**Title:** Sentence – free MIT visual LaTeX editor (Windows/Linux, bundled Tectonic)

**Body:**

```
Free software, MIT licensed: a Word-style visual editor for LaTeX that keeps a
plain, compilable document.tex on disk.

https://github.com/kalandor122/sentence
Release: https://github.com/kalandor122/sentence/releases/tag/v0.3.0

Rust/Tauri + React, libgit2 for git, Tectonic bundled. Windows and Linux builds
in the release; macOS not yet. I'm the author — feedback welcome.
```

---

### r/tauri — direct

**Title:** Shipped a LaTeX editor built with Tauri 2 — notes on sidecar bundling, WebKitGTK and release builds

**Body:**

```
I released v0.3.0 of Sentence, a desktop LaTeX editor built with Tauri 2:
https://github.com/kalandor122/sentence

Not a "look, my first Tauri app" post — a few things that were fiddly, in case
they help someone else:

- Bundled sidecar: Tectonic (the TeX engine) is shipped via externalBin as
  binaries/tectonic-<target-triple>. It isn't in Git (≈50 MB); the CI fetches
  the pinned release with scripts/fetch-tectonic.ps1 / .sh before tauri build.
- Linux AppImage/deb needed libwebkit2gtk-4.1-dev, libappindicator3-dev,
  librsvg2-dev, libxdo-dev, libssl-dev, libssh2-1-dev, patchelf and libfuse2 on
  ubuntu-22.04. Windows produced NSIS + MSI with no extra setup.
- WebKitGTK on Wayland (Hyprland here) aborts with "Error 71 dispatching to
  Wayland display" unless you set WEBKIT_DISABLE_DMABUF_RENDERER=1; I also set
  WEBKIT_DISABLE_COMPOSITING_MODE=1.
- Release automation is a plain two-OS matrix with tauri-apps/tauri-action on
  tag push: .github/workflows/release.yml.
- Frontend is React 19 + Tiptap 3, backend Rust (libgit2, reqwest, keyring for
  GitHub tokens). The IPC surface is one typed module that stubs cleanly in the
  browser build.

Release (Windows exe/msi, Linux AppImage/deb):
https://github.com/kalandor122/sentence/releases/tag/v0.3.0

Happy to answer anything about the setup; also happy to hear what I got wrong.
```

---

### r/rust — post as a comment in the weekly "what are you working on" thread first

**Comment:**

```
I've been building Sentence (https://github.com/kalandor122/sentence), a
desktop LaTeX editor: Tauri 2 shell, Rust backend (libgit2 for history/branches,
reqwest for the GitHub device flow, keyring for the token, and running a bundled
Tectonic sidecar), React 19 frontend. The interesting Rust bits were wrapping
libgit2's fast-forward/merge paths safely and shipping the Tectonic engine as an
externalBin sidecar across Windows and Linux builds. v0.3.0 is the first public
release: https://github.com/kalandor122/sentence/releases/tag/v0.3.0
```

If standalone (only after checking r/rust's wiki "No Code Dump" requirements):

**Title:** Sentence: a LaTeX editor in Rust/Tauri where libgit2 powers in-app history and commit previews

**Body:**

```
I released the first public version of Sentence, a desktop LaTeX editor
(Windows/Linux, MIT): https://github.com/kalandor122/sentence

Rust is the whole backend: Tauri 2 commands wrap libgit2 (commit, branch,
merge, fast-forward pull, per-commit diff, and "document.tex at commit N"),
reqwest for GitHub's OAuth device flow and repository API, keyring for token
storage, and a bundled Tectonic sidecar for compiling PDFs. The frontend is
React/Tiptap that writes a readable LaTeX subset.

Release: https://github.com/kalandor122/sentence/releases/tag/v0.3.0

Feedback on the Rust side is welcome — especially the git plumbing and the
Windows build, which I could only exercise through CI so far.
```

---

### r/LaTeX — **after mod approval**

**Title:** I built a free, open-source visual editor that keeps a readable document.tex (Windows/Linux)

**Body:**

```
I'm the author. Over the last months I built Sentence, a desktop editor for
LaTeX that replaces the code pane with a Word-style page — the goal is: write
in a page, keep a real .tex you can hand to a journal.

How it works:
- A project is a plain folder: document.tex, sentence.json (visual model +
  settings), references.bib, .git/.
- document.tex is the contract. Visual <-> source is two-way: edit the .tex by
  hand and it parses back into the page.
- On the page: headings, lists, tables (captions, source notes, threeparttable
  notes), figures, maths, citations from a .bib, cross-references, comments,
  track changes with accept/reject.
- Compiling uses a bundled Tectonic (no TeX install). PDF preview with
  diagnostics, print, and arXiv source-package export.
- There is git inside (libgit2): branches, GitHub login via device flow, and a
  History panel where clicking a commit shows what changed and previews that
  commit read-only with insertions/deletions highlighted — which turned out to
  be the feature I use most when co-authors commit from Overleaf/GitHub.

It's MIT licensed and free:
  https://github.com/kalandor122/sentence
  https://github.com/kalandor122/sentence/releases/tag/v0.3.0

Windows setup.exe/msi and Linux AppImage/deb. Caveats, honestly: v0.3.0 is
early, the Windows installer is unsigned (SmartScreen warning), there's no
macOS build yet, and there is deliberately no .docx export — LaTeX features the
editor can't express are left out rather than faked.

I asked the mods before posting. Feedback from people who actually fight with
LaTeX daily is exactly what I need: what breaks on real documents, what's
missing, what feels wrong.
```

---

### r/Overleaf — **after mod approval**

**Title:** My co-authors use Overleaf — I built a local editor that shows what their commits changed (free, open source)

**Body:**

```
I'm the author of Sentence (https://github.com/kalandor122/sentence), a free
desktop LaTeX editor. The workflow it was born from: my co-authors work in
Overleaf, I work locally, and reviewing what changed between rounds was
painful.

Sentence keeps a normal project folder with document.tex and real git history.
Pull the repo, open it, and the History panel lets you click any commit to see
its diff, or preview that commit read-only in the visual editor with the
insertions and deletions highlighted — so a commit made in Overleaf shows up
like tracked changes, no change tracking required.

The rest is a Word-style visual editor for the page (tables, figures, maths,
citations, comments, track changes), two-way visual/LaTeX source sync, a
bundled Tectonic so Compile needs no TeX install, and GitHub device login.

https://github.com/kalandor122/sentence/releases/tag/v0.3.0
(MIT, Windows/Linux; unsigned Windows installer, no macOS build yet)

Mods approved this post. If you work with co-authors in Overleaf I'd really
like to know whether this workflow fits how your group works.
```

---

### r/GradSchool — **only after mod approval** (modmail first)

**Title:** I got tired of drafting in Word and fixing it in LaTeX, so I built a free editor that does both (with mod permission)

**Body:**

```
I'm a grad student and I've spent too much time moving text between Word (easy
to write) and LaTeX (what the submission needs). So I built Sentence: a free,
open-source desktop app where you write on a Word-like page and it keeps a
normal .tex file on disk.

It's not a product ad — it's free, MIT licensed, no accounts, no upsell:
https://github.com/kalandor122/sentence

What it does: headings, tables, figures, equations, citations from .bib,
comments and track changes, compiles PDFs with a bundled Tectonic (no TeX
install), exports an arXiv package, and has git built in for history and
GitHub. There's also a preview of old commits with changes highlighted, which
saved me when a co-author edited on Overleaf.

Windows and Linux builds are on the release page; no macOS yet and no .docx
export. The Windows installer is unsigned so SmartScreen complains.

Mods gave permission for this post. If you try it and something breaks, tell me
— bug reports from real theses are the most useful thing for me right now.
```

---

### r/academia — **only after mod approval** (modmail first)

**Title:** What does your writing stack look like? (I built a free LaTeX editor and I'm curious how others handle co-authors)

**Body:**

```
I'm the author of Sentence, a free open-source desktop editor that puts a
Word-style page in front of LaTeX and keeps a plain document.tex on disk:
https://github.com/kalandor122/sentence (mods approved this post).

Two things I'm genuinely curious about, beyond feedback on the tool:

1) How do you split drafting and typesetting? I always drafted in Word and
   moved to LaTeX later, and it cost me days per paper.
2) How do you review a co-author's changes when they use Overleaf? Sentence has
   a History panel that previews any git commit with insertions/deletions
   highlighted, which works even if the commit came from Overleaf or GitHub.

Windows/Linux builds are in the release; no macOS yet; MIT licensed; unsigned
Windows installer. Happy to hear the workflows you rely on — tool or no tool.
```

---

### r/indiehackers — optional (use **SHOW IH** flair)

**Title:** SHOW IH: I shipped a free, open-source LaTeX editor — first release, zero marketing

**Body:**

```
I just shipped the first public release (v0.3.0) of Sentence, a desktop LaTeX
editor built with Tauri 2 + React: https://github.com/kalandor122/sentence

The angle: Word comfort for drafting, LaTeX for output. It's MIT licensed and
free, so there's no revenue to report — the goal right now is adoption and
feedback from academics.

What's in v0.3.0: visual editor that writes readable document.tex, bundled
Tectonic compiler, PDF preview, arXiv export, in-app git with GitHub device
login, commit preview with highlighted changes, track changes and comments.
Windows exe/msi + Linux AppImage/deb built by GitHub Actions on tag push.

Known gaps: unsigned Windows installer, no macOS, no .docx by design. If you've
launched a dev tool in a niche like this, how did you get the first 50 users?
```

---

### r/buildinpublic — optional

**Title:** Week 1 after launching Sentence v0.3.0 (free, open-source LaTeX editor): what I shipped and what broke

**Body:**

```
Launched the first release of Sentence, a free MIT desktop editor for LaTeX:
https://github.com/kalandor122/sentence

Things I learned making the release:
- A GitHub Actions matrix (windows-latest + ubuntu-22.04) with tauri-action on
  tag push built NSIS, MSI, AppImage and deb in one run first try.
- Bundling the Tectonic engine as a sidecar was the difference between "install
  MiKTeX first" and "it just compiles".
- Cross-OS bugs are invisible locally: libgit2's fast-forward pull threw "cannot
  set OID on symbolic reference" only in the app, not in git CLI.

Next: feedback from real LaTeX users, macOS build, docs. Not selling anything —
just want people to write papers without hating their editor.
```

---

## 4. Order and timing

1. **Day 0 (prep):** confirm the release page looks right (screenshots, 4 assets),
   upload `docs/screenshots/editor.png` when posting. Star count/account age
   matter: post from your normal account.
2. **Day 1:** modmail r/LaTeX (+ r/Overleaf, r/GradSchool, r/academia).
3. **Day 1–2:** post **r/tauri** and **r/coolgithubprojects** (low risk, quick).
4. **Day 2–3:** **r/SideProject** (biggest reach among the safe ones).
5. **Day 4:** **r/FOSS**.
6. **Day 5 or weekend:** **r/opensource** with Promotional flair; **r/rust**
   weekly thread comment.
7. **Later / only if mods said yes:** r/LaTeX, r/Overleaf, r/GradSchool,
   r/academia. This is where the actual users are, so don't burn goodwill there
   with a low-effort post.
8. **r/indiehackers / r/buildinpublic:** whenever, if you want builder feedback.

Between posts: answer every comment for the first few hours, don't paste the same
text, don't post two subs within an hour (Reddit's cross-post spam detection).

## 5. Reply templates (honest answers)

- **"Why not just Overleaf?"** — Overleaf is great for real-time collaboration;
  Sentence is a local desktop app, writes a normal folder with .tex, has real
  git history and needs no internet. If your group lives in Overleaf, the
  History preview is for pulling their commits.
- **"Why not use X (TeXstudio/VSCode/Emacs)?"** — Those are code editors.
  Sentence is for people who want Word's writing flow and LaTeX's output; the
  two-way source view is the escape hatch.
- **"Does it do .docx?"** — No, on purpose. .tex is the only export; features
  LaTeX can't express are not faked.
- **"macOS?"** — Not yet; builds are Linux/Windows only.
- **"Virus warning?"** — The Windows installer isn't signed (no cert yet), so
  SmartScreen says unknown publisher; code is buildable from the repo.
- **"Is this AI slop?"** — The repo is public and the workflow is documented in
  AGENTS.md; the release was built by GitHub Actions from the tag if you want to
  inspect it.

## 6. Asset checklist

- [ ] Attach a screenshot (editor.png) — Reddit posts with media do better
- [ ] Link to the **release** page, not the raw file
- [ ] Say "I'm the author" in the first line
- [ ] No identical body across subs
- [ ] Check the sub's rules page on the day of posting
- [ ] Flair: `Promotional` (r/opensource), `SHOW IH` (r/indiehackers),
      language flair auto on r/coolgithubprojects
