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

function build(outDir) {
  const targetDir = path.resolve(outDir || path.join(REPO_ROOT, '_site'));
  if (targetDir === REPO_ROOT) throw new Error('outDir must not equal repo root');
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const item of COPY_ITEMS) {
    const src = path.join(REPO_ROOT, item);
    if (fs.existsSync(src)) copyRecursive(src, path.join(targetDir, item));
  }

  const jsFiles = walkFiles(path.join(targetDir, 'js'), ['.js']);
  const swPath = path.join(targetDir, 'sw.js');
  if (fs.existsSync(swPath)) jsFiles.push(swPath);
  const cssFiles = walkFiles(path.join(targetDir, 'css'), ['.css']);

  for (const file of jsFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const res = esbuild.transformSync(src, { loader: 'js', minify: true, target: 'es2017' });
    fs.writeFileSync(file, res.code, 'utf8');
  }
  for (const file of cssFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const res = esbuild.transformSync(src, { loader: 'css', minify: true, target: 'es2017' });
    fs.writeFileSync(file, res.code, 'utf8');
  }

  return { outDir: targetDir, jsCount: jsFiles.length, cssCount: cssFiles.length };
}

if (require.main === module) {
  const outArg = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : path.join(REPO_ROOT, '_site');
  const info = build(outArg);
  console.log(`build-site: ${info.jsCount} js, ${info.cssCount} css -> ${path.relative(REPO_ROOT, info.outDir) || info.outDir}`);
}

module.exports = { build };
