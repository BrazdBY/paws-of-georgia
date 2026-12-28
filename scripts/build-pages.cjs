// Builds the demo for GitHub Pages, which serves it under a sub-path (/paws-of-georgia/).
// The source uses addresses from the root of the site, so this script copies the files that
// the demo needs and puts the sub-path in front of those addresses. It stops with an error
// when an expected place in the source is missing. No dependencies.
// Usage: node scripts/build-pages.cjs <output folder> [base path]
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist'));
const base = process.argv[3] || '/paws-of-georgia';
if (!/^(\/[A-Za-z0-9_-]+)+$/.test(base)) throw new Error('Invalid base path: ' + base);
if (fs.existsSync(out) && fs.readdirSync(out).some(name => name !== '.git'))
  throw new Error('The output folder is not empty: ' + out);

function swap(text, file, from, to) {
  if (!text.includes(from)) throw new Error('Not found in ' + file + ': ' + from);
  return text.replaceAll(from, to);
}
const edits = {
  'router.js': [
    // Every address goes through routeFor, which works without the sub-path.
    [
      "const normalized = path.replace(/\\/$/, '') || '/';",
      "const BASE = '" + base + "';\n  if (path === BASE || path.startsWith(BASE + '/')) path = path.slice(BASE.length);\n" +
        "  const normalized = path.replace(/\\/$/, '') || '/';",
    ],
    ["el.getAttribute('href')", "el.getAttribute('href').slice(" + base.length + ')'],
    ["' <a href=\"' +\n      defaultMemberRoute(", "' <a href=\"" + base + "' +\n      defaultMemberRoute("],
  ],
  'badges.js': [["new URL(b.dog ? '/dogs/' + b.dog : '/give'", "new URL('" + base + "' + (b.dog ? '/dogs/' + b.dog : '/give')"]],
  'catalog.js': [["new URL(location.origin + '/')", "new URL(location.origin + '" + base + "/')"]],
  'impact.js': [['|\\/assets\\/photos\\/[a-z]+\\.webp$', '|' + base.replaceAll('/', '\\/') + '\\/assets\\/photos\\/[a-z]+\\.webp$']],
};

fs.mkdirSync(out, { recursive: true });
fs.cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });
for (const name of fs.readdirSync(path.join(out, 'assets'))) {
  if (!name.endsWith('.js')) continue;
  const file = path.join(out, 'assets', name);
  let text = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
  text = text.replaceAll("'/assets/", "'" + base + '/assets/').replaceAll('href="/', 'href="' + base + '/');
  for (const [from, to] of edits[name] || []) text = swap(text, name, from, to);
  fs.writeFileSync(file, text);
}
// Runs before the other scripts: puts the sub-path in front of addresses given to the history.
fs.writeFileSync(
  path.join(out, 'assets/pages-base.js'),
  `for (const name of ['pushState', 'replaceState']) {
  const original = history[name].bind(history);
  history[name] = (state, title, url) =>
    original(state, title, /^\\/(?!\\/)/.test(url) && !(url + '/').startsWith('${base}/') ? '${base}' + url : url);
}
`,
);
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/(href|src)="\//g, '$1="' + base + '/');
const first = '<script src="' + base + '/assets/demo-store.js"></script>';
html = swap(html, 'index.html', first, '<script src="' + base + '/assets/pages-base.js"></script>\n' + first);
fs.writeFileSync(path.join(out, 'index.html'), html);
// Pages has no rewrites: public addresses get their own file, and 404.html serves the others.
fs.writeFileSync(path.join(out, '404.html'), html);
const router = fs.readFileSync(path.join(root, 'assets/router.js'), 'utf8');
for (const [, route] of router.matchAll(/^ {2}'(\/[a-z/-]+)': \{/gm)) {
  const file = path.join(out, route + '.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
}
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('Built ' + out + ' for ' + base + '/');
