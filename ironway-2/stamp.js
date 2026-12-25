// Gives every file the page loads a version mark (?v=...) made from what the files hold, so a
// phone that kept an old copy of a file fetches the new one the moment any file changes.
// Without it, an iPhone kept an old main.js beside a new index.html and the game stopped.
// Run `node ironway-2/stamp.js` after changing any of Ironway's files; a test fails until you do.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PAGE = path.join(__dirname, 'index.html');
const ASSET = /(<(?:script|link)\b[^>]*?\b(?:src|href)=")([\w-]+\.(?:js|css))(?:\?v=[\w]*)?(")/g;

// The files the page loads, in the order it loads them.
function assets(html) {
  return [...html.matchAll(ASSET)].map((match) => match[2]);
}

// One mark for the whole set, so the page and its files always move together.
// `read(name)` gives a file's contents; tests pass their own.
function versionOf(html, read = (name) => fs.readFileSync(path.join(__dirname, name))) {
  const hash = crypto.createHash('sha256');
  for (const name of assets(html)) {
    hash.update(name);
    hash.update(read(name));
  }
  return hash.digest('hex').slice(0, 10);
}

function stamp(html) {
  const version = versionOf(html);
  return html.replace(ASSET, (whole, before, name, after) => `${before}${name}?v=${version}${after}`);
}

if (require.main === module) {
  const html = fs.readFileSync(PAGE, 'utf8');
  const stamped = stamp(html);
  fs.writeFileSync(PAGE, stamped);
  console.log(`Ironway 2 files marked ?v=${versionOf(html)}`);
}

module.exports = { PAGE, assets, versionOf, stamp };
