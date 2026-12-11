// Builds www/ for the iPhone and Android apps from the web app in app/.
// Copies app/, joins the map tile parts into one file, and leaves out files only the website uses.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'app');
const out = path.join(root, 'www');
const WEB_ONLY = new Set(['_headers', '_redirects', 'netlify.toml', 'robots.txt', 'sitemap.xml', '404.html', 'sw.js']);

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, {
  recursive: true,
  filter: (p) => {
    const rel = path.relative(src, p);
    if (rel === '') return true;
    if (WEB_ONLY.has(rel)) return false;
    if (rel.startsWith(path.join('tiles', 'parts'))) return false;
    return true;
  },
});

const partsDir = path.join(src, 'tiles', 'parts');
const parts = fs.readdirSync(partsDir).filter((f) => /^triangle-v1\.pmtiles\.part\d+$/.test(f)).sort();
if (parts.length === 0) throw new Error('No map tile parts found in app/tiles/parts');
fs.mkdirSync(path.join(out, 'tiles'), { recursive: true });
const target = path.join(out, 'tiles', 'triangle-v1.pmtiles');
fs.writeFileSync(target, Buffer.concat(parts.map((f) => fs.readFileSync(path.join(partsDir, f)))));
console.log(`www/ built: ${parts.length} map parts joined (${(fs.statSync(target).size / 1048576).toFixed(1)} MB)`);
