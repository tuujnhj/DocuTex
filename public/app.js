(function () {
  'use strict';

  const STORAGE_KEY = 'applatex.doc.v1';
  const WIDTH_KEY = 'applatex.editorWidth.v1';

  const $ = (sel) => document.querySelector(sel);

  let editor = null;
  const editorHost = $('#editorHost');
  const workspace = $('#workspace');
  const divider = $('#divider');
  const cursorInfo = $('#cursorInfo');
  const editorPane = $('#editorPane');
  const uploadBtn = $('#uploadBtn');
  const fileInput = $('#fileInput');
  const filesBar = $('#filesBar');
  const engineSelect = $('#engine');
  const templateSelect = $('#templates');
  const compileBtn = $('#compileBtn');
  const downloadBtn = $('#downloadBtn');
  const pdfFrame = $('#pdfFrame');
  const placeholder = $('#placeholder');
  const logPanel = $('#logPanel');
  const logToggle = $('#logToggle');
  const logClose = $('#logClose');
  const problemsList = $('#problemsList');
  const rawLog = $('#rawLog');
  const tabs = Array.from(document.querySelectorAll('.tab'));
  const statusDot = $('#statusDot');
  const statusText = $('#statusText');

  let pdfUrl = null;
  let compiling = false;
  let saveTimer = null;
  let projectFiles = [];

  const ALLOWED_UPLOAD_RE = /\.(png|jpe?g|pdf)$/i;
  const MAX_UPLOAD_MB = 15;

  /* ---------------------------------------------------------------
   * Templates
   * ------------------------------------------------------------- */

  const TEMPLATES = [
    {
      id: 'hello',
      name: 'Hello World (pdfLaTeX)',
      engine: 'pdflatex',
      source: String.raw`\documentclass[12pt]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[margin=2.5cm]{geometry}
\usepackage{graphicx}

\title{My First Document}
\author{AppLaTeX}
\date{\today}

\begin{document}
\maketitle

\section{Introduction}
Salam! This PDF was compiled locally with \texttt{pdflatex}.

\section{Mathematics}
The quadratic formula:
\[
  x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
\]
Inline math like $E = mc^2$ and $\int_0^1 x^2\,dx = \frac{1}{3}$ works too.

\begin{itemize}
  \item Edit the text on the left.
  \item Press \textbf{Compile} (or Ctrl+Enter).
  \item The PDF appears on the right.
\end{itemize}

% To add an image: click "Upload image" (or drag \& drop / paste a picture),
% then click the file name above the editor to insert it right here.

\end{document}
`,
    },
    {
      id: 'article',
      name: 'Article with math & table (pdfLaTeX)',
      engine: 'pdflatex',
      source: String.raw`\documentclass[11pt]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[margin=2.5cm]{geometry}
\usepackage{amsmath, amssymb}
\usepackage{graphicx}

\title{An Example Article}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
A short abstract that explains what this document is about.
\end{abstract}

\section{Introduction}
LaTeX is a document preparation system. This template shows
sections, math, lists, and a table.

\section{Equations}
\subsection{Quadratic formula}
\[
  x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
\]

\subsection{Sums and integrals}
\begin{align}
  \sum_{k=1}^{n} k &= \frac{n(n+1)}{2} \\
  \int_0^1 x^n \, dx &= \frac{1}{n+1}
\end{align}

\section{A table}
\begin{center}
\begin{tabular}{|l|c|r|}
  \hline
  \textbf{Item} & \textbf{Quantity} & \textbf{Price} \\
  \hline
  Pencil & 3 & 2.50 \\
  Notebook & 1 & 12.00 \\
  Eraser & 2 & 1.75 \\
  \hline
\end{tabular}
\end{center}

\section{Conclusion}
Everything is compiled locally with pdfLaTeX.

\end{document}
`,
    },
    {
      id: 'report',
      name: 'Report with table of contents (pdfLaTeX)',
      engine: 'pdflatex',
      source: String.raw`\documentclass[12pt]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[margin=2.5cm]{geometry}
\usepackage{graphicx}

\title{A Short Report}
\author{Your Name}
\date{\today}

\begin{document}
\maketitle
\tableofcontents
\newpage

\section{Introduction}
This report has a table of contents, which requires LaTeX to
run twice. AppLaTeX does that automatically when needed.

\section{Background}
\subsection{History}
Some background text goes here.
\subsection{Motivation}
More text goes here, see Section~\ref{sec:results}.

\section{Method}
Describe your method here.

\section{Results}
\label{sec:results}
Present the results here.

\section{Conclusion}
Summarize what you found.

\end{document}
`,
    },
    {
      id: 'beamer',
      name: 'Beamer slides (pdfLaTeX)',
      engine: 'pdflatex',
      source: String.raw`\documentclass{beamer}
\usetheme{Madrid}

\title{AppLaTeX Presentation}
\author{Your Name}
\institute{Your University}
\date{\today}

\begin{document}

\frame{\titlepage}

\begin{frame}{Outline}
  \tableofcontents
\end{frame}

\section{Introduction}
\begin{frame}{Hello, world!}
  \begin{itemize}
    \item This is a Beamer presentation.
    \item Compile it with pdfLaTeX.
    \item Edit the source and press Compile again.
  \end{itemize}
\end{frame}

\section{Mathematics}
\begin{frame}{A formula}
  \[
    e^{i\pi} + 1 = 0
  \]
\end{frame}

\end{document}
`,
    },
    {
      id: 'arabic',
      name: 'Arabic document (XeLaTeX)',
      engine: 'xelatex',
      source: String.raw`\documentclass[12pt]{article}
\usepackage[bidi=bidi]{babel}
\babelprovide[import, main]{arabic}
\babelfont{rm}{Arial}
\usepackage[margin=2.5cm]{geometry}
\usepackage{graphicx}

\title{مرحبا بالعالم}
\author{AppLaTeX}
\date{\today}

\begin{document}
\maketitle

\section{مقدمة}
هذا مستند تجريبي مكتوب باللغة العربية وتمت ترجمته باستعمال XeLaTeX محليا.

\section{رياضيات}
\[
  x^2 + y^2 = z^2
\]

\begin{itemize}
  \item عدل النص على اليسار.
  \item اضغط على زر Compile.
  \item شاهد الـ PDF على اليمين.
\end{itemize}

\end{document}
`,
    },
  ];

  /* ---------------------------------------------------------------
   * Status / small UI helpers
   * ------------------------------------------------------------- */

  function setStatus(state, text) {
    statusDot.className = 'dot' + (state ? ' ' + state : '');
    statusText.textContent = text;
  }

  function saveDoc() {
    if (!editor) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        source: editor.getValue(),
        engine: engineSelect.value,
      }));
    } catch (_) { /* storage may be full or blocked */ }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveDoc, 300);
  }

  /* ---------------------------------------------------------------
   * Log panel
   * ------------------------------------------------------------- */

  function switchTab(name) {
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    problemsList.classList.toggle('hidden', name !== 'problems');
    rawLog.classList.toggle('hidden', name !== 'log');
  }

  function openLog(tab) {
    logPanel.classList.remove('hidden');
    logToggle.classList.add('active');
    switchTab(tab || 'problems');
  }

  function closeLog() {
    logPanel.classList.add('hidden');
    logToggle.classList.remove('active');
  }

  function toggleLog() {
    if (logPanel.classList.contains('hidden')) openLog('problems');
    else closeLog();
  }

  function jumpToLine(line) {
    if (!editor) return;
    editor.selectLine(line);
  }

  function renderProblems(problems) {
    problemsList.textContent = '';

    if (!problems.length) {
      const empty = document.createElement('div');
      empty.className = 'problems-empty';
      empty.textContent = 'No problems reported.';
      problemsList.appendChild(empty);
      return;
    }

    problems.forEach((p) => {
      const item = document.createElement(p.line ? 'button' : 'div');
      item.type = p.line ? 'button' : undefined;
      item.className = 'problem';

      const badge = document.createElement('span');
      badge.className = 'problem-line';
      badge.textContent = p.line ? 'Line ' + p.line : 'Error';

      const msg = document.createElement('span');
      msg.className = 'problem-msg';
      msg.textContent = p.message || 'Unknown error';

      item.appendChild(badge);
      item.appendChild(msg);

      if (p.line) {
        item.title = 'Click to jump to line ' + p.line;
        item.addEventListener('click', () => jumpToLine(p.line));
      }

      problemsList.appendChild(item);
    });
  }

  /* ---------------------------------------------------------------
   * Compile
   * ------------------------------------------------------------- */

  function showPdf(base64) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const blob = new Blob([bytes], { type: 'application/pdf' });
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    pdfUrl = URL.createObjectURL(blob);

    pdfFrame.src = pdfUrl + '#view=FitH&toolbar=1';
    pdfFrame.hidden = false;
    placeholder.hidden = true;
    downloadBtn.disabled = false;
  }

  async function compile() {
    if (compiling || !editor) return;
    const source = editor.getValue();
    if (!source.trim()) {
      setStatus('error', 'Nothing to compile');
      return;
    }

    compiling = true;
    compileBtn.classList.add('loading');
    compileBtn.disabled = true;
    downloadBtn.disabled = true;
    setStatus('compiling', 'Compiling with ' + engineSelect.value + '…');

    try {
      const res = await fetch('/api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source,
          engine: engineSelect.value,
        }),
      });

      let data;
      try {
        data = await res.json();
      } catch (_) {
        throw new Error('Unexpected response from the server.');
      }

      rawLog.textContent = data.log || '';

      if (data.ok && data.pdf) {
        showPdf(data.pdf);
        closeLog();
        const secs = ((data.ms || 0) / 1000).toFixed(2);
        const passes = data.runs > 1 ? ' · ' + data.runs + ' passes' : '';
        setStatus('ok', 'Compiled with ' + (data.engine || engineSelect.value) + ' in ' + secs + ' s' + passes);
      } else {
        renderProblems(data.problems || []);
        openLog('problems');
        const count = (data.problems || []).length;
        setStatus('error', 'Compilation failed' + (count ? ' · ' + count + ' error' + (count === 1 ? '' : 's') : ''));
        // Keep the download button usable if an older PDF is shown
        downloadBtn.disabled = !pdfUrl;
      }
    } catch (err) {
      renderProblems([{
        line: null,
        message: 'Could not reach the server. Is node server.js still running? (' + (err && err.message ? err.message : err) + ')',
      }]);
      rawLog.textContent = '';
      openLog('problems');
      setStatus('error', 'Network error');
      downloadBtn.disabled = !pdfUrl;
    } finally {
      compiling = false;
      compileBtn.classList.remove('loading');
      compileBtn.disabled = false;
    }
  }

  function downloadPdf() {
    if (!pdfUrl) return;
    const a = document.createElement('a');
    a.href = pdfUrl;
    a.download = 'main.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ---------------------------------------------------------------
   * Uploaded files (images / PDFs for \includegraphics)
   * ------------------------------------------------------------- */

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  async function refreshFiles() {
    try {
      const res = await fetch('/api/files');
      const data = await res.json();
      projectFiles = data.ok && Array.isArray(data.files) ? data.files : [];
    } catch (_) {
      projectFiles = [];
    }
    renderFiles();
  }

  function renderFiles() {
    filesBar.textContent = '';
    filesBar.hidden = projectFiles.length === 0;
    if (!projectFiles.length) return;

    const label = document.createElement('span');
    label.className = 'files-label';
    label.textContent = 'Files (' + projectFiles.length + ')';
    filesBar.appendChild(label);

    projectFiles.forEach((f) => {
      const chip = document.createElement('div');
      chip.className = 'file-chip';
      chip.title = 'Click to insert ' + f.name + ' into the document';
      chip.setAttribute('role', 'button');
      chip.tabIndex = 0;

      let thumb;
      if (/\.pdf$/i.test(f.name)) {
        thumb = document.createElement('span');
        thumb.className = 'thumb';
        thumb.textContent = 'PDF';
      } else {
        thumb = document.createElement('img');
        thumb.className = 'thumb';
        thumb.alt = '';
        thumb.loading = 'lazy';
        thumb.src = '/api/files/' + encodeURIComponent(f.name);
      }

      const nameEl = document.createElement('span');
      nameEl.className = 'fname';
      nameEl.textContent = f.name;

      const sizeEl = document.createElement('span');
      sizeEl.className = 'fsize';
      sizeEl.textContent = formatSize(f.size || 0);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'remove';
      remove.title = 'Delete ' + f.name;
      remove.setAttribute('aria-label', 'Delete ' + f.name);
      remove.textContent = '\u00d7';
      remove.addEventListener('click', (e) => {
        e.stopPropagation();
        removeFile(f.name);
      });

      chip.appendChild(thumb);
      chip.appendChild(nameEl);
      chip.appendChild(sizeEl);
      chip.appendChild(remove);

      chip.addEventListener('click', () => insertFigure(f.name));
      chip.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          insertFigure(f.name);
        }
      });

      filesBar.appendChild(chip);
    });

    const hint = document.createElement('span');
    hint.className = 'files-hint';
    hint.textContent = 'Click a file to insert it';
    filesBar.appendChild(hint);
  }

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const rejected = [];
    const uploaded = [];
    let tooBig = 0;

    for (const file of files) {
      const name = file.name || 'image.png';
      if (!ALLOWED_UPLOAD_RE.test(name)) {
        rejected.push(name + ' (unsupported type)');
        continue;
      }
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        tooBig += 1;
        continue;
      }
      try {
        const res = await fetch('/api/files?name=' + encodeURIComponent(name), {
          method: 'POST',
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          body: file,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          rejected.push(name + (data.message ? ' (' + data.message + ')' : ''));
        } else {
          uploaded.push(data.file.name);
        }
      } catch (_) {
        rejected.push(name + ' (network error)');
      }
    }

    await refreshFiles();

    if (tooBig) {
      setStatus('error', 'File too large — max ' + MAX_UPLOAD_MB + ' MB per file');
    } else if (rejected.length && !uploaded.length) {
      setStatus('error', 'Upload failed: ' + rejected.join(', '));
    } else if (rejected.length) {
      setStatus('error', 'Uploaded ' + uploaded.join(', ') + ' — skipped: ' + rejected.join(', '));
    } else if (uploaded.length) {
      setStatus('ok', 'Uploaded ' + uploaded.join(', ') + ' — click the file name to insert it');
    }
  }

  async function removeFile(name) {
    try {
      const res = await fetch('/api/files/' + encodeURIComponent(name), { method: 'DELETE' });
      if (!res.ok) throw new Error('delete failed');
    } catch (_) {
      setStatus('error', 'Could not delete ' + name);
      return;
    }
    await refreshFiles();
    setStatus('', 'Removed ' + name + ' from project files');
  }

  function insertFigure(name) {
    const value = editor.getValue();
    const oldCaret = editor.getCaret();
    const changes = [];
    const addGraphicx = '\\usepackage{graphicx}\n';

    // Make sure graphicx is loaded in the preamble.
    let graphicxAt = -1;
    const hasGraphicx = /\\usepackage(?:\[[^\]]*\])?\{[^}]*\bgraphicx\b[^}]*\}/.test(value);
    if (!hasGraphicx) {
      const beginIdx = value.indexOf('\\begin{document}');
      graphicxAt = beginIdx !== -1 ? beginIdx : 0;
      changes.push({ from: graphicxAt, to: graphicxAt, insert: addGraphicx });
    }

    const beginTag = '\\begin{document}';
    const docStart = value.indexOf(beginTag);
    const docEnd = value.lastIndexOf('\\end{document}');
    let target;
    if (docStart === -1) {
      target = value.length;
    } else if (oldCaret <= docStart + beginTag.length || (docEnd !== -1 && oldCaret > docEnd)) {
      // Cursor is in the preamble or after the document: place the figure before \end{document}.
      target = docEnd !== -1 ? docEnd : value.length;
    } else {
      target = oldCaret;
    }

    const cleanName = name.replace(/\.[^.]+$/, '');
    const label = 'fig:' + (cleanName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'image');
    const caption = ('Figure: ' + name).replace(/_/g, '\\_');

    const snippet =
      '\\begin{figure}[h]\n' +
      '  \\centering\n' +
      '  \\includegraphics[width=0.7\\linewidth]{' + name + '}\n' +
      '  \\caption{' + caption + '}\n' +
      '  \\label{' + label + '}\n' +
      '\\end{figure}\n';

    let prefix = '';
    if (target > 0 && value[target - 1] !== '\n') prefix = '\n';
    const insert = prefix + snippet;

    changes.push({ from: target, to: target, insert });

    // Caret position in the new document (after everything that was inserted).
    let shift = 0;
    if (graphicxAt !== -1 && graphicxAt <= target) shift += addGraphicx.length;
    const newCaret = target + shift + insert.length;

    editor.applyChanges(changes, newCaret);
    setStatus('', 'Inserted ' + name + ' — press Compile');
  }

  function initUploads() {
    uploadBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', () => {
      const files = Array.from(fileInput.files || []);
      fileInput.value = '';
      uploadFiles(files);
    });

    const hasFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    let dragDepth = 0;

    // These run in the capture phase so CodeMirror never tries to insert a
    // dropped file as text.
    editorPane.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepth += 1;
      editorPane.classList.add('dragover');
    }, true);

    editorPane.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
    }, true);

    editorPane.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) editorPane.classList.remove('dragover');
    }, true);

    editorPane.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      editorPane.classList.remove('dragover');
      uploadFiles(e.dataTransfer.files);
    }, true);

    // Paste a screenshot / copied image directly into the editor.
    editorPane.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      let files = Array.from(cd.items || [])
        .filter((it) => it.kind === 'file')
        .map((it) => it.getAsFile())
        .filter(Boolean);
      if (!files.length && cd.files && cd.files.length) files = Array.from(cd.files);
      if (files.length) {
        e.preventDefault();
        e.stopPropagation();
        uploadFiles(files);
      }
    }, true);

    // Let a plain mouse wheel scroll the single-row files bar sideways.
    filesBar.addEventListener('wheel', (e) => {
      if (filesBar.scrollWidth <= filesBar.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        filesBar.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });

    refreshFiles();
  }

  /* ---------------------------------------------------------------
   * Templates / document setup
   * ------------------------------------------------------------- */

  function loadSource(source, engine) {
    editor.setValue(source);
    if (engine) engineSelect.value = engine;
    saveDoc();
  }

  function loadTemplate(tpl) {
    if (!tpl) return;
    const current = editor.getValue().trim();
    if (current && current !== tpl.source.trim()) {
      const ok = window.confirm('Replace the current document with "' + tpl.name + '"?');
      if (!ok) {
        templateSelect.value = '';
        return;
      }
    }
    loadSource(tpl.source, tpl.engine);
    setStatus('', 'Loaded template: ' + tpl.name);
    compile();
  }

  function initTemplates() {
    TEMPLATES.forEach((tpl) => {
      const opt = document.createElement('option');
      opt.value = tpl.id;
      opt.textContent = tpl.name;
      templateSelect.appendChild(opt);
    });

    templateSelect.addEventListener('change', () => {
      const tpl = TEMPLATES.find((t) => t.id === templateSelect.value);
      templateSelect.value = '';
      loadTemplate(tpl);
    });
  }

  function restoreDoc() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved.source === 'string' && saved.source.trim()) {
        return {
          source: saved.source,
          engine: ['pdflatex', 'xelatex', 'lualatex'].includes(saved.engine) ? saved.engine : 'pdflatex',
        };
      }
    } catch (_) { /* ignore corrupted storage */ }
    return null;
  }

  /* ---------------------------------------------------------------
   * Events
   * ------------------------------------------------------------- */

  function initEditor(initialDoc) {
    editor = window.LatexEditorKit.create({
      parent: editorHost,
      doc: initialDoc,
      onChange: () => {
        scheduleSave();
      },
      onCursor: (info) => {
        cursorInfo.textContent = 'Ln ' + info.line + ', Col ' + info.col;
      },
      getUploadedFiles: () => projectFiles.map((f) => f.name),
    });

    // Handy for debugging from the browser console (e.g. AppLaTeXEditor.getValue()).
    window.AppLaTeXEditor = editor;

    engineSelect.addEventListener('change', () => {
      scheduleSave();
      setStatus('', 'Engine set to ' + engineSelect.value + ' — press Compile');
    });
  }

  function initShortcuts() {
    window.addEventListener('keydown', (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'enter') {
        e.preventDefault();
        compile();
      } else if (key === 's') {
        e.preventDefault();
        saveDoc();
        compile();
      }
    });
  }

  function initDivider() {
    try {
      const saved = localStorage.getItem(WIDTH_KEY);
      if (saved && /^\d+(\.\d+)?$/.test(saved)) {
        const pct = Math.min(80, Math.max(20, parseFloat(saved)));
        workspace.style.setProperty('--editor-w', pct + '%');
      }
    } catch (_) { /* ignore */ }

    divider.addEventListener('pointerdown', (e) => {
      if (window.innerWidth <= 820) return;
      e.preventDefault();
      divider.setPointerCapture(e.pointerId);
      divider.classList.add('dragging');

      const onMove = (ev) => {
        const rect = workspace.getBoundingClientRect();
        if (!rect.width) return;
        const pct = Math.min(80, Math.max(20, ((ev.clientX - rect.left) / rect.width) * 100));
        workspace.style.setProperty('--editor-w', pct.toFixed(2) + '%');
      };

      const onUp = () => {
        divider.classList.remove('dragging');
        divider.removeEventListener('pointermove', onMove);
        divider.removeEventListener('pointerup', onUp);
        divider.removeEventListener('pointercancel', onUp);
        const value = workspace.style.getPropertyValue('--editor-w').replace('%', '').trim();
        if (value) {
          try { localStorage.setItem(WIDTH_KEY, value); } catch (_) { /* ignore */ }
        }
      };

      divider.addEventListener('pointermove', onMove);
      divider.addEventListener('pointerup', onUp);
      divider.addEventListener('pointercancel', onUp);
    });
  }

  function init() {
    initTemplates();
    initShortcuts();
    initDivider();

    const restored = restoreDoc();
    const hello = TEMPLATES[0];
    const initialDoc = restored ? restored.source : hello.source;
    engineSelect.value = restored ? restored.engine : hello.engine;

    initEditor(initialDoc);
    initUploads();

    compileBtn.addEventListener('click', compile);
    downloadBtn.addEventListener('click', downloadPdf);

    logToggle.addEventListener('click', toggleLog);
    logClose.addEventListener('click', closeLog);
    tabs.forEach((t) => {
      t.addEventListener('click', () => switchTab(t.dataset.tab));
    });

    renderProblems([]);
    setStatus('', 'Ready');

    // First compile shortly after load so the preview is immediately useful.
    setTimeout(compile, 250);
  }

  init();
})();
