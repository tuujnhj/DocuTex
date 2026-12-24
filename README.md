# DocuTex — AppLaTeX

A simple local Overleaf-like LaTeX editor: write LaTeX on the left, compile with `pdflatex` on your machine, and see the PDF on the right.

## Quick start

Requirements: **Node.js** and a **LaTeX distribution** with `pdflatex` in your PATH (MiKTeX or TeX Live). You do **not** need `npm install` to run the app — the editor bundle is already built and included in `public/vendor/latex-editor.js`.

> **Don't have LaTeX installed yet?** See **[INSTALL.md](INSTALL.md)** — it explains what you must install yourself (Node.js + MiKTeX or TeX Live; the app never installs the engine for you) and what MiKTeX installs automatically on the first compile (missing LaTeX packages).

```powershell
node server.js
```

Then open <http://localhost:3000>. On Windows you can also double-click `start.bat`.

Use a different port with `set PORT=4000` (cmd) / `$env:PORT=4000` (PowerShell) before starting.

## Features

- **Syntax highlighting** — a lightweight LaTeX highlighter colors comments (`%`), commands (`\section`, `\textbf`, …), `\begin` / `\end` and environment names, math delimiters (`$…$`, `\[…\]`, `\(…\)`), math content, braces/brackets, operators (`^ _ &`) and numbers. Environments such as `equation`, `align`, `cases`, `matrix` are highlighted as math automatically.
- **Autocomplete & snippets** — the completion popup opens as you type (it pops up right after `\` or `{`):
  - commands with ready-made snippets, e.g. `\section{…}`, `\frac{…}{…}`, `\begin{figure}…\end{figure}`, `\begin{table}…\end{table}`, `\begin{itemize}…\end{itemize}`;
  - environments after `\begin{` / `\end{`;
  - packages after `\usepackage{` (e.g. `graphicx`, `amsmath`, `geometry`);
  - labels defined in the document after `\ref{`, `\eqref{`, `\pageref{`, …;
  - your uploaded images/PDFs after `\includegraphics{` (or `\includegraphics[width=…]{`);
  - math symbols and Greek letters after `\` inside math.
  - Use **↑/↓** to choose, **Enter** to accept, **Tab / Shift+Tab** to move between snippet placeholders, **Esc** to close, **Ctrl+Space** to open suggestions manually. Inside `%` comments suggestions stay out of the way.
- **Editor comforts** — CodeMirror 6 based editor with line numbers, active-line highlight, auto-closing brackets, matching-bracket highlight, multi-step undo/redo and indentation with **Tab**.
- **Live PDF preview** — the PDF opens right next to the editor in the browser's built-in PDF viewer.
- **Compile** with the button or `Ctrl+Enter` / `Ctrl+S` (also auto-compiles on first load).
- **Download PDF** — saves the last compiled result as `main.pdf`.
- **Upload images / PDFs** — click **Upload image**, drag & drop files onto the editor, or paste a screenshot with `Ctrl+V`. Uploaded files (PNG, JPG, JPEG, PDF, max 15 MB each) are stored in the `uploads/` folder and copied into every compilation, so `\includegraphics{photo.png}` just works. Click a file chip above the editor to insert a ready-made `figure` block (adds `\usepackage{graphicx}` automatically if it is missing); click `×` on the chip to delete the file. The files bar is a single scrollable row and shows how many files you have.
- **Templates** — Hello World, article with math & tables, report with table of contents, Beamer slides, and an Arabic document (XeLaTeX).
- **Engines** — `pdflatex` (default), `xelatex`, `lualatex`.
- **Automatic reruns** — runs LaTeX again when needed (table of contents, references, labels).
- **Error list** — errors are extracted from the log; click a problem to jump to that line. Full raw log is available too.
- **Autosave** — your document lives in `localStorage`, so it survives a page reload.
- **Resizable split pane** — drag the divider between the editor and the preview.
- **Safe by default** — compilation uses `-no-shell-escape`, runs in a temporary folder, has a timeout, and only allows the three whitelisted engines.

## How it works

- `server.js` — zero-dependency Node HTTP server. Serves `public/` and exposes `POST /api/compile`.
  - It writes the source to a fresh temp directory as `main.tex`, runs the selected engine with
    `-interaction=nonstopmode -halt-on-error -file-line-error -no-shell-escape`,
    re-runs up to 3 times if LaTeX asks for a rerun, then returns the PDF as base64 along with parsed problems and the log.
  - The temp directory is deleted after each request.
- `public/` — frontend: `index.html`, `style.css`, `app.js` (plain JS, no framework) and the prebuilt editor bundle `public/vendor/latex-editor.js` (offline, no CDN needed).
- `editor-src/latex-editor.js` — source of the editor: CodeMirror 6 plus a custom LaTeX stream tokenizer, completion source and theme. It is bundled to `public/vendor/latex-editor.js` with esbuild.
- `uploads/` — created automatically; holds the uploaded images/PDFs included in compilations. It is ignored by git (see `.gitignore`).

### Rebuilding the editor bundle

Only needed if you change `editor-src/latex-editor.js`:

```powershell
npm install
npm run build:editor
```

The dev dependencies are `@codemirror/*`, `@lezer/highlight` and `esbuild`. The app itself still runs with just `node server.js` and zero runtime dependencies.

### File API

| Method | Route | Description |
| --- | --- | --- |
| `GET` | `/api/files` | List uploaded files with sizes. |
| `POST` | `/api/files?name=photo.png` | Upload raw file bytes (PNG/JPG/JPEG/PDF, max 15 MB). Names are sanitized to safe ASCII, duplicates become `photo-2.png`, … |
| `GET` | `/api/files/<name>` | Fetch an uploaded file (used for thumbnails). |
| `DELETE` | `/api/files/<name>` | Delete an uploaded file. |

## Notes

- First compilation of a document that uses a package not yet installed may take longer: MiKTeX installs missing packages on the fly. Make sure the server is started from a normal terminal (not as a hidden service) so MiKTeX's installer can do its job.
- Only a single `main.tex` file is supported in this simple version (no multi-file projects). Supported image formats with `pdflatex` are PNG, JPG/JPEG and PDF — EPS is not supported because shell escape is disabled.
- Uploaded files stay in `uploads/` until you delete them from the UI (or remove the folder), so they also remain available after restarting the server.
- To stop the server, press `Ctrl+C` in the terminal.
