// Writes the finished static site to dist/, ready to host anywhere. Refuses to build if the data fails its checks.
import fs from 'node:fs';
import { siteData } from './site-data.mjs';
import { loadData } from './lib.mjs';
import { checkData } from './check-data.mjs';
const { errors } = checkData(loadData());
if (errors.length) { console.error(`Not built. Fix the data first:\n${errors.join('\n')}`); process.exit(1); }
fs.rmSync('dist', { recursive: true, force: true });
fs.cpSync('site', 'dist', { recursive: true });
fs.writeFileSync('dist/data.json', JSON.stringify(siteData()));
console.log('Built dist/');
