import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  dropCursor,
} from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  StreamLanguage,
  syntaxHighlighting,
  bracketMatching,
  indentUnit,
} from "@codemirror/language";
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
  snippetCompletion,
  startCompletion,
} from "@codemirror/autocomplete";
import { Tag, tagHighlighter } from "@lezer/highlight";

/* ------------------------------------------------------------------
 * LaTeX syntax highlighting (custom lightweight stream parser)
 * ------------------------------------------------------------------ */

const tokTags = {
  comment: Tag.define(),
  keyword: Tag.define(), // \begin, \end
  env: Tag.define(), // {itemize}
  command: Tag.define(), // \section, \textbf ...
  mathCommand: Tag.define(), // \frac inside math
  mathDelim: Tag.define(), // $, \[, \], \(, \)
  math: Tag.define(), // math content
  brace: Tag.define(),
  bracket: Tag.define(),
  operator: Tag.define(), // ^ _ &
  number: Tag.define(),
};

const latexHighlighter = tagHighlighter([
  { tag: tokTags.comment, class: "tok-comment" },
  { tag: tokTags.keyword, class: "tok-keyword" },
  { tag: tokTags.env, class: "tok-env" },
  { tag: tokTags.command, class: "tok-command" },
  { tag: tokTags.mathCommand, class: "tok-math-command" },
  { tag: tokTags.mathDelim, class: "tok-math-delim" },
  { tag: tokTags.math, class: "tok-math" },
  { tag: tokTags.brace, class: "tok-brace" },
  { tag: tokTags.bracket, class: "tok-bracket" },
  { tag: tokTags.operator, class: "tok-operator" },
  { tag: tokTags.number, class: "tok-number" },
]);

const tokenTable = {
  comment: tokTags.comment,
  keyword: tokTags.keyword,
  env: tokTags.env,
  command: tokTags.command,
  "math-command": tokTags.mathCommand,
  "math-delim": tokTags.mathDelim,
  math: tokTags.math,
  brace: tokTags.brace,
  bracket: tokTags.bracket,
  operator: tokTags.operator,
  number: tokTags.number,
};

// Environments whose body is set in math mode.
const MATH_ENVS = new Set([
  "math",
  "displaymath",
  "equation",
  "equation*",
  "align",
  "align*",
  "alignat",
  "alignat*",
  "gather",
  "gather*",
  "multline",
  "multline*",
  "eqnarray",
  "eqnarray*",
  "split",
  "cases",
  "array",
  "matrix",
  "pmatrix",
  "bmatrix",
  "vmatrix",
  "Vmatrix",
]);

const latexLanguage = StreamLanguage.define({
  name: "latex",
  startState() {
    return { math: null, envStack: [], pendingEnv: null };
  },
  token(stream, state) {
    if (stream.sol() && state.pendingEnv) state.pendingEnv = null;

    // Comments run to the end of the line.
    if (stream.peek() === "%") {
      stream.skipToEnd();
      return "comment";
    }

    // Environment name directly after \begin or \end.
    if (state.pendingEnv) {
      if (stream.eatSpace()) return null;
      if (stream.peek() === "{") {
        const kind = state.pendingEnv;
        state.pendingEnv = null;
        stream.next(); // {
        let name = "";
        while (!stream.eol() && stream.peek() !== "}") name += stream.next();
        if (stream.peek() === "}") stream.next();
        name = name.trim();

        if (kind === "begin" && MATH_ENVS.has(name)) {
          const opened = state.math === null;
          state.envStack.push({ name, opened });
          if (opened) state.math = "env";
        } else if (kind === "end") {
          let idx = -1;
          for (let i = state.envStack.length - 1; i >= 0; i--) {
            if (state.envStack[i].name === name) {
              idx = i;
              break;
            }
          }
          if (idx !== -1) {
            const entry = state.envStack[idx];
            state.envStack.length = idx;
            if (entry.opened && state.math === "env") state.math = null;
          }
        }
        return "env";
      }
      state.pendingEnv = null;
    }

    if (stream.eatSpace()) return null;
    const ch = stream.peek();

    // Backslash: commands, escaped characters, \[ \] \( \)
    if (ch === "\\") {
      stream.next();
      const next = stream.peek();

      if (next === "[" || next === "(") {
        stream.next();
        if (state.math === null) state.math = next === "[" ? "display" : "paren";
        return "math-delim";
      }
      if (next === "]" || next === ")") {
        stream.next();
        const expected = next === "]" ? "display" : "paren";
        if (state.math === expected) state.math = null;
        return "math-delim";
      }
      if (next != null && /[A-Za-z@]/.test(next)) {
        stream.eatWhile(/[A-Za-z@]/);
        const word = stream.current().slice(1);
        if (word === "begin" || word === "end") {
          state.pendingEnv = word;
          return "keyword";
        }
        return state.math ? "math-command" : "command";
      }
      if (next != null) stream.next(); // escaped char: \%, \&, \\, \{ ...
      return state.math ? "math-command" : "command";
    }

    // Dollar math delimiters
    if (ch === "$") {
      if (state.math === null) {
        if (stream.match("$$")) {
          state.math = "double";
          return "math-delim";
        }
        stream.next();
        state.math = "inline";
        return "math-delim";
      }
      if (state.math === "inline") {
        stream.next();
        state.math = null;
        return "math-delim";
      }
      if (state.math === "double" && stream.match("$$")) {
        state.math = null;
        return "math-delim";
      }
    }

    if (ch === "{" || ch === "}") {
      stream.next();
      return "brace";
    }
    if (ch === "[" || ch === "]") {
      stream.next();
      return "bracket";
    }
    if (ch === "^" || ch === "_" || ch === "&") {
      stream.next();
      return "operator";
    }

    // Math content
    if (state.math) {
      stream.next();
      while (!stream.eol()) {
        const c = stream.peek();
        if (
          c === "\\" ||
          c === "$" ||
          c === "%" ||
          c === "{" ||
          c === "}" ||
          c === "^" ||
          c === "_" ||
          c === "&"
        ) {
          break;
        }
        stream.next();
      }
      return "math";
    }

    // Numbers (only outside math, where the whole run is colored the same)
    if (/[0-9]/.test(ch)) {
      stream.next();
      stream.eatWhile(/[0-9.]/);
      return "number";
    }

    // Plain text
    stream.next();
    while (!stream.eol()) {
      const c = stream.peek();
      if (c === "\\" || c === "$" || c === "%" || c === "{" || c === "}" || c === "[" || c === "]" || c === "^" || c === "_" || c === "&" || /[0-9]/.test(c)) {
        break;
      }
      stream.next();
    }
    return null;
  },
  languageData: {
    commentTokens: { line: "%" },
    closeBrackets: { brackets: ["{", "[", "("] },
  },
  tokenTable,
});

/* ------------------------------------------------------------------
 * Autocompletion data
 * ------------------------------------------------------------------ */

const SNIP = (label, template, detail, type) =>
  snippetCompletion(template, { label, detail, type: type || "keyword" });

const CMD = (label, detail, type) => ({
  label,
  detail,
  type: type || "keyword",
});

const COMMANDS = [
  // Document structure
  SNIP("\\documentclass", "\\documentclass{${article}}", "document class"),
  SNIP("\\usepackage", "\\usepackage{${}}", "load a package"),
  SNIP("\\title", "\\title{${}}", "document title"),
  SNIP("\\author", "\\author{${}}", "document author"),
  SNIP("\\date", "\\date{${}}", "document date"),
  CMD("\\maketitle", "print the title page", "function"),
  CMD("\\tableofcontents", "table of contents", "function"),
  SNIP("\\part", "\\part{${}}", "part heading"),
  SNIP("\\chapter", "\\chapter{${}}", "chapter heading"),
  SNIP("\\section", "\\section{${}}", "section heading"),
  SNIP("\\section*", "\\section*{${}}", "unnumbered section"),
  SNIP("\\subsection", "\\subsection{${}}", "subsection heading"),
  SNIP("\\subsubsection", "\\subsubsection{${}}", "subsubsection heading"),
  SNIP("\\paragraph", "\\paragraph{${}}", "paragraph heading"),
  CMD("\\newpage", "start a new page", "function"),
  CMD("\\clearpage", "start a new page, flush floats", "function"),
  CMD("\\noindent", "no paragraph indentation", "function"),
  SNIP("\\label", "\\label{${}}", "label for references"),
  SNIP("\\ref", "\\ref{${}}", "reference a label"),
  SNIP("\\eqref", "\\eqref{${}}", "reference an equation"),
  SNIP("\\pageref", "\\pageref{${}}", "reference a page number"),
  SNIP("\\cite", "\\cite{${}}", "citation"),
  SNIP("\\caption", "\\caption{${}}", "caption for a figure or table"),
  SNIP(
    "\\includegraphics",
    "\\includegraphics[width=${0.8}\\linewidth]{${}}",
    "insert an image"
  ),
  CMD("\\centering", "center following content", "function"),
  SNIP("\\vspace", "\\vspace{${1cm}}", "vertical space"),
  SNIP("\\hspace", "\\hspace{${1cm}}", "horizontal space"),

  // Text formatting
  SNIP("\\textbf", "\\textbf{${}}", "bold text"),
  SNIP("\\textit", "\\textit{${}}", "italic text"),
  SNIP("\\emph", "\\emph{${}}", "emphasized text"),
  SNIP("\\underline", "\\underline{${}}", "underlined text"),
  SNIP("\\texttt", "\\texttt{${}}", "typewriter text"),
  SNIP("\\textsc", "\\textsc{${}}", "small caps text"),
  SNIP("\\textsuperscript", "\\textsuperscript{${}}", "superscript text"),
  SNIP("\\textsubscript", "\\textsubscript{${}}", "subscript text"),
  SNIP("\\footnote", "\\footnote{${}}", "footnote"),
  SNIP("\\textcolor", "\\textcolor{${red}}{${}}", "colored text (xcolor)"),
  SNIP("\\href", "\\href{${https://}}{${}}", "hyperlink (hyperref)"),
  SNIP("\\url", "\\url{${}}", "URL (hyperref)"),
  SNIP("\\item", "\\item ${}", "list item", "function"),
  CMD("\\hline", "horizontal line in tabular", "function"),

  // Environments with ready-made bodies
  SNIP(
    "\\begin{itemize}",
    "\\begin{itemize}\n  \\item ${}\n\\end{itemize}",
    "environment · bullet list"
  ),
  SNIP(
    "\\begin{enumerate}",
    "\\begin{enumerate}\n  \\item ${}\n\\end{enumerate}",
    "environment · numbered list"
  ),
  SNIP(
    "\\begin{description}",
    "\\begin{description}\n  \\item[${term}] ${}\n\\end{description}",
    "environment · labelled list"
  ),
  SNIP(
    "\\begin{figure}",
    "\\begin{figure}[h]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${}}\n  \\caption{${}}\n  \\label{fig:${}}\n\\end{figure}",
    "environment · figure"
  ),
  SNIP(
    "\\begin{table}",
    "\\begin{table}[h]\n  \\centering\n  \\begin{tabular}{${lll}}\n    ${} &  &  \\\\\n  \\end{tabular}\n  \\caption{${}}\n  \\label{tab:${}}\n\\end{table}",
    "environment · table"
  ),
  SNIP(
    "\\begin{tabular}",
    "\\begin{tabular}{${lll}}\n  ${} &  &  \\\\\n\\end{tabular}",
    "environment · tabular"
  ),
  SNIP(
    "\\begin{center}",
    "\\begin{center}\n  ${}\n\\end{center}",
    "environment · centered block"
  ),
  SNIP(
    "\\begin{equation}",
    "\\begin{equation}\n  ${}\n\\end{equation}",
    "environment · numbered equation"
  ),
  SNIP(
    "\\begin{align}",
    "\\begin{align}\n  ${} &= ${} \\\\\n\\end{align}",
    "environment · aligned equations"
  ),
  SNIP(
    "\\begin{abstract}",
    "\\begin{abstract}\n  ${}\n\\end{abstract}",
    "environment · abstract"
  ),
  SNIP(
    "\\begin{quote}",
    "\\begin{quote}\n  ${}\n\\end{quote}",
    "environment · quotation"
  ),
  SNIP(
    "\\begin{verbatim}",
    "\\begin{verbatim}\n${}\n\\end{verbatim}",
    "environment · verbatim text"
  ),
  SNIP(
    "\\begin{frame}",
    "\\begin{frame}{${}}\n  ${}\n\\end{frame}",
    "environment · Beamer frame"
  ),
  SNIP(
    "\\begin{block}",
    "\\begin{block}{${}}\n  ${}\n\\end{block}",
    "environment · Beamer block"
  ),

  // Math
  SNIP("\\frac", "\\frac{${}}{${}}", "fraction", "function"),
  SNIP("\\sqrt", "\\sqrt{${}}", "square root", "function"),
  SNIP("\\sum", "\\sum_{${i=1}}^{${n}} ${}", "summation", "function"),
  SNIP("\\prod", "\\prod_{${i=1}}^{${n}} ${}", "product", "function"),
  SNIP("\\int", "\\int_{${a}}^{${b}} ${}\\,dx", "integral", "function"),
  SNIP("\\lim", "\\lim_{${x \\to 0}} ${}", "limit", "function"),
  SNIP("\\begin{matrix}", "\\begin{matrix}\n  ${a} & ${b} \\\\\n  ${c} & ${d}\n\\end{matrix}", "matrix (in math mode)"),
  SNIP("\\begin{pmatrix}", "\\begin{pmatrix}\n  ${a} & ${b} \\\\\n  ${c} & ${d}\n\\end{pmatrix}", "matrix with parentheses"),
  SNIP("\\begin{cases}", "\\begin{cases}\n  ${} & ${x > 0} \\\\\n  ${} & ${x \\le 0}\n\\end{cases}", "piecewise cases"),
];

const MATH_SYMBOLS = [
  "alpha", "beta", "gamma", "delta", "epsilon", "varepsilon", "zeta", "eta",
  "theta", "vartheta", "iota", "kappa", "lambda", "mu", "nu", "xi", "pi", "rho",
  "sigma", "tau", "upsilon", "phi", "varphi", "chi", "psi", "omega",
  "Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Upsilon", "Phi",
  "Psi", "Omega",
  "infty", "partial", "nabla", "forall", "exists", "nexists", "emptyset",
  "times", "cdot", "div", "pm", "mp", "ast", "star", "circ", "bullet",
  "leq", "geq", "neq", "ne", "approx", "equiv", "sim", "simeq", "cong",
  "propto", "ll", "gg", "in", "notin", "ni", "subset", "subseteq",
  "supset", "supseteq", "cup", "cap", "setminus", "wedge", "vee",
  "rightarrow", "leftarrow", "leftrightarrow", "Rightarrow", "Leftarrow",
  "Leftrightarrow", "to", "mapsto", "implies", "iff",
  "ldots", "cdots", "vdots", "ddots", "dots", "quad", "qquad",
  "sin", "cos", "tan", "cot", "arcsin", "arccos", "arctan", "sinh", "cosh",
  "tanh", "log", "ln", "exp", "min", "max", "sup", "inf", "det", "dim",
  "ker", "gcd", "deg", "bmod", "pmod",
  "left", "right", "big", "Big", "bigg", "Bigg", "text", "mathrm", "mathbf",
  "mathbb", "mathcal", "mathit", "operatorname", "overline", "underline",
  "hat", "bar", "vec", "tilde", "dot", "ddot", "widehat", "widetilde",
  "overbrace", "underbrace", "binom", "choose",
];

for (const name of MATH_SYMBOLS) {
  COMMANDS.push(CMD("\\" + name, "math symbol", "variable"));
}

const ENVIRONMENT_NAMES = [
  "document",
  "itemize",
  "enumerate",
  "description",
  "figure",
  "figure*",
  "table",
  "table*",
  "tabular",
  "tabular*",
  "array",
  "center",
  "flushleft",
  "flushright",
  "minipage",
  "abstract",
  "quote",
  "quotation",
  "verse",
  "verbatim",
  "equation",
  "equation*",
  "align",
  "align*",
  "alignat",
  "gather",
  "gather*",
  "multline",
  "split",
  "cases",
  "matrix",
  "pmatrix",
  "bmatrix",
  "vmatrix",
  "Vmatrix",
  "frame",
  "block",
  "alertblock",
  "column",
  "columns",
];

const PACKAGES = [
  ["graphicx", "include images"],
  ["geometry", "page margins & size"],
  ["amsmath", "math environments"],
  ["amssymb", "math symbols"],
  ["amsfonts", "math fonts"],
  ["amsthm", "theorem environments"],
  ["mathtools", "math extensions"],
  ["hyperref", "links & bookmarks"],
  ["xcolor", "colors"],
  ["babel", "language support"],
  ["inputenc", "input encoding"],
  ["fontenc", "font encoding"],
  ["lmodern", "Latin Modern fonts"],
  ["microtype", "typographic refinements"],
  ["booktabs", "nicer tables"],
  ["array", "table improvements"],
  ["multirow", "rows spanning cells"],
  ["multicol", "multiple columns"],
  ["longtable", "tables across pages"],
  ["caption", "caption formatting"],
  ["subcaption", "sub-figures & tables"],
  ["float", "the [H] float placement"],
  ["enumitem", "customize lists"],
  ["fancyhdr", "headers & footers"],
  ["titlesec", "section formatting"],
  ["tocloft", "table of contents formatting"],
  ["setspace", "line spacing"],
  ["parskip", "space between paragraphs"],
  ["listings", "source code listings"],
  ["tikz", "drawings"],
  ["pgfplots", "plots & graphs"],
  ["siunitx", "units & numbers"],
  ["bm", "bold math"],
  ["cancel", "cancel math terms"],
  ["csquotes", "quotation marks"],
  ["natbib", "citations"],
  ["biblatex", "bibliographies"],
  ["comment", "comment out blocks"],
  ["xspace", "smart spaces after macros"],
  ["wrapfig", "text wrapped around a figure"],
  ["makecell", "multi-line table cells"],
  ["rotating", "rotated floats & tables"],
];

const PACKAGE_OPTIONS = PACKAGES.map(([label, detail]) => ({
  label,
  detail,
  type: "namespace",
}));

const ENV_OPTIONS = ENVIRONMENT_NAMES.map((label) => ({
  label,
  detail: "environment",
  type: "type",
}));

/* ------------------------------------------------------------------
 * Completion source
 * ------------------------------------------------------------------ */

function inComment(before) {
  for (let i = 0; i < before.length; i++) {
    if (before[i] !== "%") continue;
    let slashes = 0;
    for (let j = i - 1; j >= 0 && before[j] === "\\"; j--) slashes += 1;
    if (slashes % 2 === 0) return true;
  }
  return false;
}

function latexCompletions(context) {
  const pos = context.pos;
  const state = context.state;
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);
  if (inComment(before)) return null;
  let m;

  // \begin{...  /  \end{...
  m = /\\begin\{([A-Za-z*]*)$/.exec(before);
  if (m) {
    return {
      from: pos - m[1].length,
      options: ENV_OPTIONS,
      validFor: /^[A-Za-z*]*$/,
    };
  }
  m = /\\end\{([A-Za-z*]*)$/.exec(before);
  if (m) {
    return {
      from: pos - m[1].length,
      options: ENV_OPTIONS,
      validFor: /^[A-Za-z*]*$/,
    };
  }

  // \usepackage[...]{...}
  m = /\\usepackage(?:\[[^\]]*\])?\{([A-Za-z0-9-]*)$/.exec(before);
  if (m) {
    return {
      from: pos - m[1].length,
      options: PACKAGE_OPTIONS,
      validFor: /^[A-Za-z0-9-]*$/,
    };
  }

  // \includegraphics[...]{...} -> uploaded files
  m = /\\includegraphics(?:\[[^\]]*\])?\{([^{}]*)$/.exec(before);
  if (m) {
    const files = typeof completionFiles === "function" ? completionFiles() : [];
    if (!files.length) return null;
    return {
      from: pos - m[1].length,
      options: files.map((name) => ({
        label: name,
        detail: "uploaded file",
        type: "variable",
        boost: 5,
      })),
      validFor: /^[^{}]*$/,
    };
  }

  // \ref{...}, \eqref{...}, \pageref{...}, ... -> labels defined in the document
  m = /\\[A-Za-z]*ref\{([^{}]*)$/.exec(before);
  if (m) {
    const labels = [];
    const re = /\\label\{([^{}]+)\}/g;
    const doc = state.doc.toString();
    let lm;
    while ((lm = re.exec(doc))) {
      if (!labels.includes(lm[1])) labels.push(lm[1]);
    }
    if (!labels.length) return null;
    return {
      from: pos - m[1].length,
      options: labels.map((label) => ({
        label,
        detail: "label",
        type: "constant",
        boost: 5,
      })),
      validFor: /^[^{}]*$/,
    };
  }

  // \command...
  m = /\\[A-Za-z@]*$/.exec(before);
  if (m) {
    return {
      from: pos - m[0].length,
      options: COMMANDS,
      validFor: /^\\[A-Za-z@]*$/,
    };
  }

  return null;
}

/* ------------------------------------------------------------------
 * Theme
 * ------------------------------------------------------------------ */

const monoFont =
  '"JetBrains Mono", "Cascadia Code", "Cascadia Mono", Consolas, "Courier New", monospace';
const uiFont =
  'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "13.5px",
    color: "#1f2937",
    backgroundColor: "#ffffff",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-scroller": {
    fontFamily: monoFont,
    lineHeight: "21px",
  },
  ".cm-content": {
    padding: "12px 0",
    caretColor: "#1f7f49",
  },
  ".cm-line": {
    padding: "0 18px 0 10px",
  },
  ".cm-gutters": {
    backgroundColor: "#f8f9fb",
    color: "#98a2b3",
    border: "none",
    borderRight: "1px solid #eceff4",
    paddingTop: "12px",
    paddingBottom: "12px",
    fontFamily: monoFont,
    fontSize: "13px",
  },
  ".cm-lineNumbers .cm-gutterElement": {
    padding: "0 10px 0 14px",
    minWidth: "44px",
  },
  ".cm-activeLine": {
    backgroundColor: "#f3faf6",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "#e8f4ed",
    color: "#1f7f49",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "#1f7f49",
    borderLeftWidth: "2px",
  },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
    backgroundColor: "#cdebdc",
  },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "#d9f2e4",
    outline: "1px solid #8fceac",
  },
  ".cm-nonmatchingBracket, &.cm-focused .cm-nonmatchingBracket": {
    color: "#c0392b",
  },
  ".cm-snippetField": {
    backgroundColor: "#dff3e8",
    borderRadius: "2px",
  },
  ".cm-snippetFieldPosition": {
    borderLeft: "1.5px solid #1f7f49",
  },
  ".cm-tooltip": {
    border: "1px solid #d7dde7",
    borderRadius: "8px",
    backgroundColor: "#ffffff",
    boxShadow: "0 8px 24px rgba(15, 46, 33, .16)",
    overflow: "hidden",
  },
  ".cm-tooltip.cm-tooltip-autocomplete": {
    fontFamily: uiFont,
    fontSize: "12.5px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul": {
    fontFamily: uiFont,
    maxHeight: "17em",
    minWidth: "290px",
    padding: "4px",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
    padding: "4px 8px",
    borderRadius: "5px",
    display: "flex",
    alignItems: "baseline",
    gap: "8px",
    lineHeight: "1.5",
  },
  ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "#e7f5ed",
    color: "#14532d",
  },
  ".cm-completionLabel": {
    fontFamily: monoFont,
    fontSize: "12px",
    color: "#0b4f9c",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected] .cm-completionLabel": {
    color: "#14532d",
  },
  ".cm-completionMatchedText": {
    textDecoration: "none",
    fontWeight: "700",
  },
  ".cm-completionDetail": {
    fontStyle: "normal",
    fontSize: "11px",
    color: "#7b8698",
    marginLeft: "auto",
    paddingLeft: "16px",
    whiteSpace: "nowrap",
  },
  ".cm-tooltip-autocomplete ul li[aria-selected] .cm-completionDetail": {
    color: "#3f6f57",
  },
});

/* ------------------------------------------------------------------
 * Public API
 * ------------------------------------------------------------------ */

let completionFiles = () => [];

export function create(options) {
  const opts = options || {};
  const parent = opts.parent;
  if (!parent) throw new Error("LatexEditor.create: options.parent is required");

  const onChange = typeof opts.onChange === "function" ? opts.onChange : () => {};
  const onCursor = typeof opts.onCursor === "function" ? opts.onCursor : () => {};
  completionFiles =
    typeof opts.getUploadedFiles === "function" ? opts.getUploadedFiles : () => [];

  let view = null;
  let kickTimer = 0;

  function notifyChange(state) {
    onChange(state.doc.toString());
  }

  function notifyCursor(state) {
    const sel = state.selection.main;
    const line = state.doc.lineAt(sel.head);
    onCursor({
      line: line.number,
      col: sel.head - line.from + 1,
      selected: sel.to - sel.from,
      head: sel.head,
    });
  }

  function buildExtensions() {
    return [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      dropCursor(),
      bracketMatching(),
      closeBrackets(),
      indentUnit.of("  "),
      EditorState.tabSize.of(2),
      latexLanguage,
      syntaxHighlighting(latexHighlighter),
      autocompletion({
        override: [latexCompletions],
        activateOnTyping: true,
        closeOnBlur: true,
        icons: false,
        maxRenderedOptions: 80,
      }),
      editorTheme,
      keymap.of([
        ...closeBracketsKeymap,
        ...completionKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        indentWithTab,
      ]),
      EditorView.contentAttributes.of({
        spellcheck: "false",
        autocapitalize: "off",
        autocorrect: "off",
        "aria-label": "LaTeX source code",
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          notifyChange(update.state);

          // Open the completion popup right after typing "\" or "{" (so
          // \begin{, \ref{, \usepackage{ and \includegraphics{ pop up at once).
          if (update.transactions.some((tr) => tr.isUserEvent("input.type"))) {
            let kick = false;
            update.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
              if (/[\\{]/.test(inserted.toString())) kick = true;
            });
            if (kick) {
              clearTimeout(kickTimer);
              kickTimer = setTimeout(() => {
                try {
                  startCompletion(view);
                } catch (_) {
                  /* view no longer active */
                }
              }, 20);
            }
          }
        }
        if (update.docChanged || update.selectionSet) notifyCursor(update.state);
      }),
    ];
  }

  function makeState(doc) {
    return EditorState.create({
      doc: doc || "",
      extensions: buildExtensions(),
    });
  }

  view = new EditorView({
    state: makeState(opts.doc || ""),
    parent,
  });

  const api = {
    _view: view,

    focus() {
      view.focus();
    },

    getValue() {
      return view.state.doc.toString();
    },

    setValue(text) {
      view.setState(makeState(text || ""));
      view.scrollDOM.scrollTop = 0;
      notifyChange(view.state);
      notifyCursor(view.state);
    },

    getSelection() {
      const sel = view.state.selection.main;
      return { from: sel.from, to: sel.to };
    },

    getCaret() {
      return view.state.selection.main.head;
    },

    setCaret(pos) {
      const p = Math.max(0, Math.min(pos, view.state.doc.length));
      view.dispatch({ selection: { anchor: p }, scrollIntoView: true });
      view.focus();
    },

    selectLine(lineNumber) {
      const doc = view.state.doc;
      const n = Math.max(1, Math.min(lineNumber, doc.lines));
      const line = doc.line(n);
      view.dispatch({
        selection: { anchor: line.from, head: line.to },
        scrollIntoView: true,
      });
      view.focus();
    },

    // Apply several insertions/replacements at once. `changes` uses offsets
    // into the current document: [{ from, to, insert }, ...].
    applyChanges(changes, selectionAnchor) {
      const sorted = changes.slice().sort((a, b) => a.from - b.from);
      view.dispatch({
        changes: sorted,
        selection: { anchor: selectionAnchor, head: selectionAnchor },
        scrollIntoView: true,
        userEvent: "input",
      });
      view.focus();
    },

    startCompletion() {
      startCompletion(view);
    },
  };

  notifyChange(view.state);
  notifyCursor(view.state);

  return api;
}
