import {mkdir,copyFile,readdir,rm,readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';
// Only approved browser assets go into the deployable directory. No source, secrets, local DB, tests or private files.
await rm('dist',{recursive:true,force:true});await mkdir('dist/assets',{recursive:true});for(const name of ['portal.html','portal.js','listing-bubble.js','portal.css','styles.css','developers.html','robots.txt','llms.txt','moderation.html','moderation.js','agent-keys.html','agent-keys.js','cockpit.html','cockpit.js'])await copyFile(name,join('dist',name));await mkdir('dist/agent',{recursive:true});await copyFile('agent/openapi.json','dist/agent/openapi.json');await copyFile('agent/discovery.json','dist/agent/discovery.json');await copyFile('portal.html','dist/index.html');for(const name of await readdir('assets'))if(/^[a-z.-]+\.webp$/.test(name))await copyFile(join('assets',name),join('dist/assets',name));await writeFile('dist/assets/marck-script.ttf',Buffer.from((await readFile('assets/marck-script.ttf.b64','utf8')).trim(),'base64'));await copyFile('assets/marck-script-OFL.txt','dist/assets/marck-script-OFL.txt');console.log('Public asset build complete; no provider connected.');

await import('./public-locales.mjs');

await import('./seo-guide-build.mjs');
