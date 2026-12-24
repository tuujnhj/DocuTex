'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MAX_BODY = 2 * 1024 * 1024; // 2 MB of LaTeX source
const MAX_UPLOAD = 15 * 1024 * 1024; // 15 MB per uploaded file
const COMPILE_TIMEOUT_MS = 90000;
const ENGINES = new Set(['pdflatex', 'xelatex', 'lualatex']);

// Project files that can be uploaded and used by \includegraphics (or PDF pages).
const ALLOWED_UPLOAD_EXT = new Set(['.png', '.jpg', '.jpeg', '.pdf']);
const UPLOAD_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        // Keep draining the request so we can still send a clean 413 response.
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error(`Request body too large (limit: ${Math.round(limit / (1024 * 1024) * 10) / 10} MB)`), { status: 413 }));
      } else {
        resolve(Buffer.concat(chunks));
      }
    });
    req.on('error', reject);
  });
}

async function readBody(req, limit) {
  return (await readRawBody(req, limit)).toString('utf8');
}

/* ---------------------------------------------------------------
 * Uploaded project files
 * ------------------------------------------------------------- */

// Turn an arbitrary user file name into a safe ASCII name LaTeX can handle.
// Returns null when the extension is not allowed.
function sanitizeUploadName(rawName) {
  let base = path.basename(String(rawName || '').replace(/\\/g, '/'));
  // Strip any directory components / control characters
  base = base.replace(/[\u0000-\u001f\u007f]/g, '');
  const ext = path.extname(base).toLowerCase();
  if (!ALLOWED_UPLOAD_EXT.has(ext)) return null;

  let stem = base.slice(0, base.length - ext.length);
  stem = stem.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_');
  stem = stem.replace(/^[._]+/, '').replace(/_+/g, '_').replace(/[._]+$/, '');
  if (!stem) stem = 'image';
  stem = stem.slice(0, 64);
  return stem + ext;
}

// Name of an existing upload, or null if the requested name is not a plain
// allowed file inside UPLOADS_DIR.
function resolveUploadName(rawName) {
  const name = String(rawName || '');
  if (!name || name !== path.basename(name) || name.startsWith('.')) return null;
  if (name.includes('/') || name.includes('\\') || name.includes('..')) return null;
  if (!ALLOWED_UPLOAD_EXT.has(path.extname(name).toLowerCase())) return null;
  return name;
}

async function uniqueUploadName(name) {
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = name;
  let counter = 2;
  const exists = (n) => fs.promises.access(path.join(UPLOADS_DIR, n)).then(() => true, () => false);
  while (await exists(candidate)) {
    candidate = `${stem}-${counter}${ext}`;
    counter += 1;
  }
  return candidate;
}

async function listUploads() {
  let entries = [];
  try {
    entries = await fs.promises.readdir(UPLOADS_DIR);
  } catch (_) {
    return [];
  }
  const files = [];
  for (const name of entries) {
    if (resolveUploadName(name) !== name) continue;
    try {
      const st = await fs.promises.stat(path.join(UPLOADS_DIR, name));
      if (st.isFile()) files.push({ name, size: st.size });
    } catch (_) { /* file vanished, ignore */ }
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  return files;
}

// Copy every uploaded file into the compilation directory so that
// \includegraphics{photo.png} and similar commands can find them.
async function copyUploadsTo(dir) {
  const files = await listUploads();
  await Promise.all(files.map(async ({ name }) => {
    try {
      await fs.promises.copyFile(path.join(UPLOADS_DIR, name), path.join(dir, name));
    } catch (_) { /* ignore individual copy failures */ }
  }));
}

function parseProblems(log) {
  const problems = [];
  const seen = new Set();
  const lines = log.split(/\r?\n/);

  const push = (p) => {
    const key = `${p.line || 0}|${p.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    problems.push(p);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // -file-line-error style: ./main.tex:12: Undefined control sequence.
    let m = line.match(/^(.+?):(\d+):\s*(.+)$/);
    if (m && !/^\s*$/.test(m[3])) {
      const file = m[1].trim();
      const msg = m[3].trim();
      if (/^==>\s*Fatal error occurred/i.test(msg)) continue;
      // Ignore unrelated "file:line: warning" like package messages unless errors
      if (/main\.tex$/i.test(file) || /^!/.test(msg)) {
        push({ line: Number(m[2]), message: msg.replace(/^!\s*/, '') });
        continue;
      }
    }

    // Classic style: "! Undefined control sequence." followed by "l.12 \foo"
    m = line.match(/^!\s*(.+)$/);
    if (m) {
      let lineNo = null;
      for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
        const lm = lines[j].match(/^l\.(\d+)\s*(.*)$/);
        if (lm) {
          lineNo = Number(lm[1]);
          break;
        }
      }
      push({ line: lineNo, message: m[1].trim() });
    }
  }
  return problems;
}

function runEngine(engine, cwd) {
  return new Promise((resolve) => {
    const args = [
      '-interaction=nonstopmode',
      '-halt-on-error',
      '-file-line-error',
      '-no-shell-escape',
      'main.tex',
    ];
    let output = '';
    let finished = false;
    let child;
    try {
      // Note: do NOT set windowsHide here. MiKTeX needs its GUI framework
      // available when it installs missing packages on the fly.
      child = spawn(engine, args, {
        cwd,
        env: Object.assign({}, process.env, {
          // Keep pdflatex from waiting on stdin prompts
          max_print_line: '100000',
        }),
      });
    } catch (err) {
      resolve({
        code: -1,
        output: String(err && err.message ? err.message : err),
        timedOut: false,
        missingEngine: err && err.code === "ENOENT",
      });
      return;
    }

    const append = (buf) => {
      if (output.length < 400000) output += buf.toString('utf8');
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
        } else {
          child.kill('SIGKILL');
        }
      } catch (_) { /* ignore */ }
      resolve({ code: -1, output: output + '\n[AppLaTeX] Compilation timed out.', timedOut: true });
    }, COMPILE_TIMEOUT_MS);

    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({
        code: -1,
        output: output + '\n' + String(err.message || err),
        timedOut: false,
        missingEngine: err && err.code === 'ENOENT',
      });
    });

    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve({ code: code == null ? -1 : code, output, timedOut: false });
    });
  });
}

async function compileLatex(source, engine) {
  const started = Date.now();
  const dir = path.join(os.tmpdir(), 'applatex-' + crypto.randomBytes(6).toString('hex'));
  await fs.promises.mkdir(dir, { recursive: true });

  try {
    await fs.promises.writeFile(path.join(dir, 'main.tex'), source, 'utf8');
    await copyUploadsTo(dir);

    let output = '';
    let ok = false;
    let runs = 0;
    let timedOut = false;
    let missingEngine = false;

    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await runEngine(engine, dir);
      runs += 1;
      output = result.output;
      timedOut = result.timedOut;
      missingEngine = !!result.missingEngine;
      const pdfPath = path.join(dir, 'main.pdf');
      const pdfExists = fs.existsSync(pdfPath);
      ok = result.code === 0 && pdfExists;
      if (!ok) break;
      // Rerun for TOC / references / labels if LaTeX asks for it
      if (!/(Rerun|rerun|undefined references|Label\(s\) may have changed)/.test(output)) break;
    }

    const pdfPath = path.join(dir, 'main.pdf');
    let pdfBase64 = null;
    if (ok && fs.existsSync(pdfPath)) {
      pdfBase64 = (await fs.promises.readFile(pdfPath)).toString('base64');
    } else {
      ok = false;
    }

    const problems = missingEngine ? [] : parseProblems(output);
    if (missingEngine) {
      problems.push({
        line: null,
        message: engine + ' was not found on this computer. Install a LaTeX distribution such as MiKTeX (https://miktex.org/download) or TeX Live, then restart AppLaTeX. The app cannot install ' + engine + ' for you.',
      });
    } else if (!ok && problems.length === 0) {
      const missing = (output.match(/File `([^']+)' not found|Package ([^\s]+) Error|LaTeX Error: ([^\n]+)/) || [])[0];
      const tail = output.split(/\r?\n/).filter((l) => l.trim()).slice(-8).join('\n');
      problems.push({
        line: null,
        message: timedOut
          ? 'Compilation timed out. Is the document stuck in an infinite loop?'
          : (missing || tail.slice(0, 500) || 'Compilation failed. Check the log.'),
      });
    }

    return {
      ok,
      engine,
      runs,
      ms: Date.now() - started,
      pdf: pdfBase64,
      problems,
      log: output.length > 60000 ? output.slice(-60000) : output,
    };
  } finally {
    fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function serveStatic(req, res, urlPath) {
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  try {
    rel = decodeURIComponent(rel);
  } catch (_) {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'POST' && url.pathname === '/api/compile') {
    try {
      const raw = await readBody(req, MAX_BODY);
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch (_) {
        return sendJson(res, 400, { ok: false, problems: [{ line: null, message: 'Invalid JSON body.' }], log: '' });
      }
      const source = typeof payload.source === 'string' ? payload.source : '';
      const engine = ENGINES.has(payload.engine) ? payload.engine : 'pdflatex';
      if (!source.trim()) {
        return sendJson(res, 400, { ok: false, problems: [{ line: null, message: 'The file is empty.' }], log: '' });
      }
      const result = await compileLatex(source, engine);
      return sendJson(res, 200, result);
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      return sendJson(res, status, {
        ok: false,
        problems: [{ line: null, message: String((err && err.message) || err) }],
        log: '',
      });
    }
  }

  // Upload a file: POST /api/files?name=photo.png with the raw file bytes.
  if (req.method === 'POST' && url.pathname === '/api/files') {
    try {
      const rawName = url.searchParams.get('name') || '';
      const wanted = sanitizeUploadName(rawName);
      if (!wanted) {
        return sendJson(res, 400, {
          ok: false,
          message: 'Unsupported file type. Only PNG, JPG, JPEG and PDF files are allowed.',
        });
      }
      const data = await readRawBody(req, MAX_UPLOAD);
      if (!data.length) {
        return sendJson(res, 400, { ok: false, message: 'Empty file.' });
      }
      const name = await uniqueUploadName(wanted);
      await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
      await fs.promises.writeFile(path.join(UPLOADS_DIR, name), data);
      return sendJson(res, 200, { ok: true, file: { name, size: data.length } });
    } catch (err) {
      const status = err && err.status ? err.status : 500;
      return sendJson(res, status, { ok: false, message: String((err && err.message) || err) });
    }
  }

  // List uploaded files: GET /api/files
  if (req.method === 'GET' && url.pathname === '/api/files') {
    return sendJson(res, 200, { ok: true, files: await listUploads() });
  }

  // Fetch or delete one uploaded file: /api/files/<name>
  if (url.pathname.startsWith('/api/files/')) {
    let rawName;
    try {
      rawName = decodeURIComponent(url.pathname.slice('/api/files/'.length));
    } catch (_) {
      return sendJson(res, 400, { ok: false, message: 'Bad file name.' });
    }
    const name = resolveUploadName(rawName);
    if (!name) {
      return sendJson(res, 400, { ok: false, message: 'Invalid file name.' });
    }
    const filePath = path.join(UPLOADS_DIR, name);

    if (req.method === 'GET' || req.method === 'HEAD') {
      try {
        const data = await fs.promises.readFile(filePath);
        const ext = path.extname(name).toLowerCase();
        res.writeHead(200, {
          'Content-Type': UPLOAD_MIME[ext] || 'application/octet-stream',
          'Content-Length': data.length,
          'Content-Disposition': `inline; filename="${name}"`,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.end(req.method === 'HEAD' ? undefined : data);
      } catch (_) {
        return sendJson(res, 404, { ok: false, message: 'File not found.' });
      }
    }

    if (req.method === 'DELETE') {
      try {
        await fs.promises.unlink(filePath);
        return sendJson(res, 200, { ok: true });
      } catch (_) {
        return sendJson(res, 404, { ok: false, message: 'File not found.' });
      }
    }

    return sendJson(res, 405, { ok: false, message: 'Method not allowed.' });
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    return serveStatic(req, res, url.pathname);
  }

  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method not allowed');
});

server.listen(PORT, HOST, () => {
  console.log(`AppLaTeX is running: http://localhost:${PORT}`);
  console.log('Press Ctrl+C to stop.');
});
