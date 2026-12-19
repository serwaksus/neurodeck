#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const REPO_ROOT = path.join(__dirname, '..');
const COPY_ITEMS = ['index.html', 'sw.js', 'manifest.json', 'css', 'js', 'fonts', 'img', 'config', 'assets'];

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (entry === '.DS_Store') continue;
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function walkFiles(dir, extList, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = fs.statSync(full);
    if (st.isDirectory()) walkFiles(full, extList, out);
    else if (extList.includes(path.extname(entry))) out.push(full);
  }
  return out;
}

function transformTauriHtml(html) {
  let out = html;
  // Tauri Android WebView uses tauri.conf.json CSP (allows ipc: & http://ipc.localhost)
  out = out.replace(/<meta\s+http-equiv="Content-Security-Policy"\s+content="[^"]*"\s*\/?>\s*/i, '');
  // Strip synchronous Telegram SDK for 0ms offline cold boot on Android
  out = out.replace(/<script\b[^>]*telegram-web-app\.js[^>]*><\/script>\s*/i, '');
  // Strip inline SW registration script (bundled local assets don't use Service Worker)
  out = out.replace(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>\s*/gi, '');
  // Mark document as Tauri build without inline JS
  out = out.replace(/<html\b/i, '<html data-nd-platform="tauri"');
  return out;
}

function build(outDir, opts) {
  const isTauri = Boolean(opts && opts.tauri);
  const defaultOut = isTauri ? '_site-tauri' : '_site';
  const targetDir = path.resolve(outDir || path.join(REPO_ROOT, defaultOut));
  const resolvedRoot = path.resolve(REPO_ROOT);
  const relToTarget = path.relative(targetDir, resolvedRoot);
  if (
    targetDir === resolvedRoot ||
    targetDir === path.parse(targetDir).root ||
    (relToTarget !== '' && !relToTarget.startsWith('..') && !path.isAbsolute(relToTarget))
  ) {
    throw new Error('outDir must not equal repo root or any ancestor directory: ' + targetDir);
  }
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const item of COPY_ITEMS) {
    const src = path.join(REPO_ROOT, item);
    if (fs.existsSync(src)) copyRecursive(src, path.join(targetDir, item));
  }

  if (isTauri) {
    const idxPath = path.join(targetDir, 'index.html');
    if (fs.existsSync(idxPath)) {
      fs.writeFileSync(idxPath, transformTauriHtml(fs.readFileSync(idxPath, 'utf8')), 'utf8');
    }
    fs.rmSync(path.join(targetDir, 'sw.js'), { force: true });
  }

  const jsFiles = walkFiles(path.join(targetDir, 'js'), ['.js']);
  const swPath = path.join(targetDir, 'sw.js');
  if (fs.existsSync(swPath)) jsFiles.push(swPath);
  const cssFiles = walkFiles(path.join(targetDir, 'css'), ['.css']);

  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const res = esbuild.transformSync(src, { loader: 'js', minify: true, target: 'es2017', charset: 'utf8' });
    fs.writeFileSync(file, res.code, 'utf8');
  }
  for (const file of cssFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const res = esbuild.transformSync(src, { loader: 'css', minify: true, target: 'es2017', charset: 'utf8' });
    fs.writeFileSync(file, res.code, 'utf8');
  }

  return { outDir: targetDir, jsCount: jsFiles.length, cssCount: cssFiles.length, tauri: isTauri };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const tauri = args.includes('--tauri');
  const posArg = args.find((a) => !a.startsWith('--'));
  const outArg = posArg ? path.resolve(process.cwd(), posArg) : path.join(REPO_ROOT, tauri ? '_site-tauri' : '_site');
  const info = build(outArg, { tauri });
  console.log(`build-site${tauri ? ' (tauri)' : ''}: ${info.jsCount} js, ${info.cssCount} css -> ${path.relative(REPO_ROOT, info.outDir) || info.outDir}`);
}

module.exports = { build, transformTauriHtml };
