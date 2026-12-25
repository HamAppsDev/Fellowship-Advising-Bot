// Bundles the AI function into build/function/index.mjs. It deploys nothing. Rerun when the award data changes.
import fs from 'node:fs';
import { build } from 'esbuild';
import { siteData } from './site-data.mjs';
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/server-data.json', JSON.stringify({ awards: siteData().awards }));
await build({ entryPoints: ['server/lambda.js'], outfile: 'build/function/index.mjs', bundle: true, platform: 'node', target: 'node22', format: 'esm', minify: true, logLevel: 'error', banner: { js: "import{createRequire}from'node:module';const require=createRequire(import.meta.url);" } });
console.log(`Built build/function/index.mjs (${Math.round(fs.statSync('build/function/index.mjs').size / 1024)} KB)`);
