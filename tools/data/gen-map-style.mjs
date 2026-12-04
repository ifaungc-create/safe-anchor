// Writes app/assets/js/map-style.js (map layers in English and Spanish) from @protomaps/basemaps.
// Usage: npm pack @protomaps/basemaps@5.7.2 && tar -xzf protomaps-basemaps-5.7.2.tgz
//        node tools/data/gen-map-style.mjs ./package
import fs from 'fs';
import path from 'path';
const pkg = path.resolve(process.argv[2] || './package');
const { layers, namedFlavor } = await import(path.join(pkg, 'dist/esm/index.js'));
const out = {};
for (const lang of ['en', 'es']) out[lang] = layers('base', namedFlavor('light'), { lang });
const hdr = '// Map style layers generated with @protomaps/basemaps 5.7.2 (BSD-3-Clause, Protomaps LLC), flavor "light".\n// Regenerate with tools/data/gen-map-style.mjs. Do not edit by hand.\n';
fs.writeFileSync('app/assets/js/map-style.js', hdr + 'export const LAYERS = ' + JSON.stringify(out) + ';\n');
console.log('wrote app/assets/js/map-style.js');
