# Installing DocuTex (AppLaTeX)

### What you must install yourself — and what installs itself on the first compile

DocuTex is a thin local web app: it does not ship a TeX engine, and it does not download one behind your back. Before the first document can compile, two things have to exist on your computer:

1. **Node.js** — to run `server.js`.
2. **A LaTeX distribution** — to provide `pdflatex` (plus `xelatex` and `lualatex`).

Those two are a **one-time manual install**. After that, everything else — LaTeX packages such as `geometry`, `amsmath`, `beamer` or `babel`, and the editor bundle — is either already included or fetched automatically. The table below is the short version.

| Component | Installed automatically by DocuTex? | What you need to do |
| --- | --- | --- |
| **Node.js** | No | Install Node.js LTS once from <https://nodejs.org>. |
| **`pdflatex` / `xelatex` / `lualatex`** (TeX engine) | **No** | Install **MiKTeX** (Windows, recommended) or **TeX Live**. This is a normal installer you run once. |
| **LaTeX packages** (`graphicx`, `geometry`, `amsmath`, `beamer`, `babel`, …) | **Yes, with MiKTeX** — downloaded on the fly during compilation if you are online. With TeX Live: no, they come from the scheme you installed (or `tlmgr`). | With MiKTeX, keep the default "install missing packages on the fly" setting and an internet connection for the first compile. |
| **AppLaTeX's own dependencies** | Nothing to do | The app has zero runtime dependencies and the CodeMirror editor is already bundled in `public/vendor/latex-editor.js`. **No `npm install` is needed to run it.** |
| **LaTeX packages for Arabic / XeLaTeX** | Yes, with MiKTeX (on first compile) | Use the Arabic template with the `xelatex` engine while online. |

So the direct answer to *"If I don't have `pdflatex`, will it install immediately?"* is: **no — the engine itself is never installed by DocuTex; you install MiKTeX or TeX Live once. What MiKTeX can install by itself, right during the first compilation, are the missing LaTeX packages.**

---

## Step by step (Windows, MiKTeX — recommended)

### 1. Install Node.js

Download and run the **LTS** installer from <https://nodejs.org>. Keep the default options ("Add to PATH"). Open a new PowerShell window and check:

```powershell
node --version
```

You should see something like `v22.x.x` or `v24.x.x`.

> If you double-click `start.bat` without Node.js, it stops and tells you: *"Node.js was not found in PATH. Please install Node.js first."*

### 2. Install MiKTeX

Download the **Basic Installer** from <https://miktex.org/download> and run it. The default settings are fine. A basic MiKTeX installation is a few hundred megabytes and already includes `pdflatex`, `xelatex` and `lualatex`; the thousands of extra packages are added only when a document needs them.

During setup (or later in **MiKTeX Console → Settings → General**), make sure **"Install missing packages on-the-fly"** is enabled — either *Yes / Always* or *Ask me first*:

- **Yes / Always** — MiKTeX silently downloads and installs whatever a document needs. Best for a smooth first run, but it needs internet access.
- **Ask me first** — a small MiKTeX window pops up asking permission to install the missing packages. Click **Install** and wait. (This is why AppLaTeX does **not** hide the compiler window: the installer needs its GUI.)
- **Never** — compilation fails with errors such as `File 'beamer.cls' not found`. Switch it back to Yes/Ask, or install the packages manually through MiKTeX Console.

Close and reopen your terminal, then check that the engine is on your PATH:

```powershell
pdflatex --version
xelatex --version
```

> **Prefer TeX Live?** Install TeX Live from <https://tug.org/texlive/> (on Windows, `install-tl-windows.exe`). A full scheme has every package already, but it is several gigabytes. A smaller scheme works too — just install missing packages yourself with `tlmgr install <package>`; TeX Live does **not** install packages during compilation.

### 3. Start DocuTex

From the project folder:

```powershell
node server.js
```

or double-click `start.bat`. Open <http://localhost:3000>. The Hello World template compiles automatically on first load.

### 4. The first compile may take a moment

On a fresh MiKTeX installation, the first compile of each template downloads the packages that document uses (`geometry`, `graphicx`, `amsmath`, `beamer`, `babel`, fonts, …). That is the "automatic" part:

- keep the server's terminal window open and your computer online;
- if MiKTeX asks for permission to install packages, click **Install**;
- a first compile can take 10–60 seconds (or longer on a slow connection); later compiles are fast because the packages are cached locally;
- if a compile times out while packages are still downloading, wait a few seconds and press **Compile** again.

No internet? MiKTeX can only install packages it already has in its local package cache; otherwise compile once online, or install a full TeX Live scheme.

---

## What happens if `pdflatex` is missing

Nothing is installed silently. If you start the app on a computer without a TeX distribution (or installed it after starting the server), the Problems panel shows:

> **pdflatex was not found on this computer. Install a LaTeX distribution such as MiKTeX (https://miktex.org/download) or TeX Live, then restart AppLaTeX. The app cannot install pdflatex for you.**

Install MiKTeX or TeX Live, **restart the terminal and the server**, and press **Compile** again. The same applies to `xelatex` and `lualatex` if you pick them in the Engine menu.

DocuTex deliberately leaves this to a real installer: a TeX distribution installs thousands of files across the system and updates `PATH`, which is not something a small local web editor should do on its own.

---

## Quick troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `'node' is not recognized…` or `start.bat` says Node.js was not found | Node.js not installed, or terminal opened before installation | Install Node.js LTS, open a new terminal. |
| Problems panel: *"pdflatex was not found on this computer…"* | No TeX distribution, or PATH not updated | Install MiKTeX or TeX Live, then close and reopen the terminal and restart `node server.js`. |
| `File 'beamer.cls' not found`, `…sty' not found` | Missing LaTeX package | With MiKTeX: enable on-the-fly installation (or click Install in the popup) and recompile. With TeX Live: `tlmgr install <package>`. |
| Compile hangs on the first run | MiKTeX is asking to install packages in a popup window, or downloading | Look for the MiKTeX window and click Install; keep internet on; compile again if it times out. |
| Uploaded image not found (`File 'photo.png' not found`) | File not uploaded, or typo in the name | Upload it with **Upload image** (or drop/paste it) and use the file chip / autocomplete to insert the exact name. |
| Server was running before MiKTeX was installed | The running process inherited the old PATH | Stop the server (`Ctrl+C`), start it again with `node server.js` or `start.bat`. |
| `xelatex` / `lualatex` not found | Not installed or not on PATH | Both are included in MiKTeX and TeX Live; check `xelatex --version` and reopen the terminal. |

## FAQ

**Do I need to run `npm install`?**  
No. Running DocuTex requires only Node.js and a TeX distribution. `npm install` is only for developers who want to rebuild the editor bundle (`npm run build:editor`).

**Does the app need an internet connection?**  
Only for MiKTeX to download packages the first time a document uses them. After that, DocuTex and compilation work fully offline.

**Do I need administrator rights?**  
Usually not: Node.js and MiKTeX can both be installed for the current user. TeX Live for all users asks for admin rights.

**Which engine do I need?**  
`pdflatex` covers the Hello World, Article, Report and Beamer templates. The Arabic template uses `xelatex`. Install MiKTeX or TeX Live once and all three engines are available.
