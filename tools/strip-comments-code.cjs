'use strict';

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

const JS_DIRS = ['src', 'worker', 'tests'];
const JS_FILES = ['sw.js', 'build.cjs', 'vitest.config.mjs'];
const CSS_DIRS = ['styles'];
const CSS_FILES = ['styles.css', 'player.html'];
const HTML_FILES = ['index.html', 'player.html'];

function isIdentChar(c) {
  return /[A-Za-z0-9_$]/.test(c);
}

const REGEX_OK_AFTER_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'throw', 'case', 'do', 'else', 'yield', 'await', 'const', 'let', 'var'
]);

function stripJs(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let prevSignificant = '';
  let prevWord = '';

  function regexAllowed() {
    if (prevSignificant === '') return true;
    if (isIdentChar(prevSignificant)) {
      return REGEX_OK_AFTER_KEYWORDS.has(prevWord);
    }
    if (prevSignificant === ')' || prevSignificant === ']' || prevSignificant === '}') return false;
    if (prevSignificant === '"' || prevSignificant === "'" || prevSignificant === '`') return false;
    return true;
  }

  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];

    if (c === '/' && c2 === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }

    if (c === '/' && c2 === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (c === '"' || c === "'") {
      const quote = c;
      out += c;
      i++;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        out += src[i];
        if (src[i] === quote) { i++; break; }
        i++;
      }
      prevSignificant = quote;
      prevWord = '';
      continue;
    }

    if (c === '`') {
      out += c;
      i++;
      let depth = 0;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        if (src[i] === '`' && depth === 0) { out += src[i]; i++; break; }
        if (src[i] === '$' && src[i + 1] === '{') { out += '${'; i += 2; depth++; continue; }
        if (src[i] === '}' && depth > 0) { out += '}'; i++; depth--; continue; }
        out += src[i];
        i++;
      }
      prevSignificant = '`';
      prevWord = '';
      continue;
    }

    if (c === '/' && regexAllowed()) {
      out += c;
      i++;
      let inClass = false;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        if (src[i] === '[') inClass = true;
        if (src[i] === ']') inClass = false;
        out += src[i];
        if (src[i] === '/' && !inClass) { i++; break; }
        if (src[i] === '\n') break;
        i++;
      }
      while (i < n && isIdentChar(src[i])) { out += src[i]; i++; }
      prevSignificant = '/';
      prevWord = '';
      continue;
    }

    out += c;
    if (!/\s/.test(c)) {
      prevSignificant = c;
      if (isIdentChar(c)) {
        let j = i;
        let word = '';
        while (j >= 0 && isIdentChar(src[j])) { word = src[j] + word; j--; }
        prevWord = word;
      } else {
        prevWord = '';
      }
    }
    i++;
  }

  return out;
}

function stripCss(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const quote = c;
      out += c;
      i++;
      while (i < n) {
        if (src[i] === '\\') { out += src[i] + (src[i + 1] || ''); i += 2; continue; }
        out += src[i];
        if (src[i] === quote) { i++; break; }
        i++;
      }
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function stripHtml(src) {
  src = src.replace(/<!--[\s\S]*?-->/g, '');
  src = src.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, body, close) => open + stripJs(body) + close);
  src = src.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, open, body, close) => open + stripCss(body) + close);
  return src;
}

function collectFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue;
      out.push(...collectFiles(p, exts));
    } else if (exts.some(e => ent.name.endsWith(e))) {
      out.push(p);
    }
  }
  return out;
}

function processJs(file) {
  const src = fs.readFileSync(file, 'utf8');
  const stripped = stripJs(src);
  const loader = file.endsWith('.mjs') ? 'js' : 'js';
  esbuild.transformSync(stripped, { loader, sourcefile: file });
  fs.writeFileSync(file, stripped);
}

function processCss(file) {
  const src = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, stripCss(src));
}

function processHtml(file) {
  const src = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, stripHtml(src));
}

function main() {
  const jsFiles = [];
  for (const d of JS_DIRS) jsFiles.push(...collectFiles(path.join(ROOT, d), ['.js', '.mjs', '.cjs']));
  for (const f of JS_FILES) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) jsFiles.push(p);
  }
  for (const f of jsFiles) processJs(f);

  const cssFiles = [];
  for (const d of CSS_DIRS) cssFiles.push(...collectFiles(path.join(ROOT, d), ['.css']));
  for (const f of CSS_FILES) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p) && f.endsWith('.css')) cssFiles.push(p);
  }
  for (const f of cssFiles) processCss(f);

  for (const f of HTML_FILES) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) processHtml(p);
  }

  console.log('processed', jsFiles.length, 'js,', cssFiles.length, 'css,', HTML_FILES.length, 'html');
}

main();
