// Public SEO audit; no credentials, writes, browser automation, or private routes.
import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const origin='https://pgi-estate.com', live=process.argv.includes('--live'), all=process.argv.includes('--all');
const errors=[],warnings=[], docs=new Map();
const decode=s=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>');
function attrs(tag){const result={};for(const m of tag.matchAll(/([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))result[m[1].toLowerCase()]=decode(m[2]??m[3]??m[4]);return result;}
function links(html){return [...html.matchAll(/<link\b[^>]*>/gi)].map(m=>attrs(m[0]));}
function validatePublic(url){const u=new URL(url);return u.origin===origin&&!u.search&&!u.hash&&!/(?:^|\/)(?:admin|private|api|customer-auth|cockpit|moderation)(?:[/.]|$)/i.test(u.pathname)}
function parseSitemap(xml){
 if(!/<urlset\b/i.test(xml))throw Error('Missing XML urlset');
 const entries=[];
 for(const m of xml.matchAll(/<url(?:\s[^>]*)?>([\s\S]*?)<\/url>/g)){
  const loc=m[1].match(/<loc>([^<]+)<\/loc>/);if(!loc){errors.push('Sitemap entry without loc');continue;}
  const url=decode(loc[1].trim());
  const alt=[...m[1].matchAll(/<xhtml:link\b[^>]*>/gi)].map(x=>attrs(x[0])).filter(x=>x.rel==='alternate'&&x.hreflang&&x.href);
  entries.push({url,alt});
 }
 if(!entries.length||entries.length>1500)throw Error('Unexpected sitemap size; review crawler budget');
 return entries;
}
const load=async path=>readFile(join(resolve('dist'),path==='/'?'index.html':path.endsWith('/')?path.slice(1)+'index.html':path.slice(1)),'utf8');
async function get(url,method='GET'){
 const r=await fetch(url,{method,redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'PGI-Estate-SEO-Audit/1.0 (public technical verification)','Accept':'text/html, application/xml, text/plain, application/json'}});
 return {status:r.status,headers:r.headers,body:method==='HEAD'?'':await r.text()};
}
const xml=live?await get(origin+'/sitemap.xml'): {status:200,body:await readFile('dist/sitemap.xml','utf8')};
if(xml.status!==200)throw Error('Sitemap HTTP '+xml.status);
const entries=parseSitemap(xml.body),byUrl=new Map(entries.map(e=>[e.url,e]));
for(const e of entries){
 if(!validatePublic(e.url))errors.push('Non-public or noncanonical sitemap URL: '+e.url);
 const seen=new Set();
 for(const a of e.alt){
  if(seen.has(a.hreflang))errors.push('Duplicate hreflang: '+e.url+' '+a.hreflang);seen.add(a.hreflang);
  const target=byUrl.get(a.href);
  if(!target){errors.push('Sitemap alternate missing: '+a.href);continue;}
  if(!target.alt.some(x=>x.href===e.url))errors.push('Nonreciprocal sitemap alternate: '+e.url+' -> '+a.href);
 }
}
if(byUrl.size!==entries.length)errors.push('Duplicate sitemap URLs');
let selection=entries;
if(live&&!all){
 // All language homepages + deterministic guide/FAQ/business samples. No sitemap URL is invented.
 const homes=entries.filter(x=>/^https:\/\/pgi-estate\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?$/.test(x.url));
 const remaining=entries.filter(x=>!homes.includes(x));
 selection=[...homes,...remaining.filter((_,i)=>i%Math.max(1,Math.floor(remaining.length/12))===0).slice(0,12)];
}
async function inspect(e){
 if(!validatePublic(e.url))return;
 let r;
 try{r=live?await get(e.url):{status:200,headers:new Headers(),body:await load(new URL(e.url).pathname)};}catch(err){errors.push(e.url+' '+err.message);return;}
 if(r.status!==200){errors.push(e.url+' HTTP '+r.status);return;}
 const head=r.body.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
 if(!head){errors.push(e.url+' missing HTML head');return;}
 const ln=links(head),can=ln.filter(x=>x.rel?.toLowerCase()==='canonical'),metas=[...head.matchAll(/<meta\b[^>]*>/gi)].map(m=>attrs(m[0]));
 if(can.length!==1||can[0].href!==e.url)errors.push(e.url+' canonical mismatch: '+can.map(x=>x.href).join(', '));
 const robots=metas.filter(x=>x.name?.toLowerCase()==='robots').map(x=>x.content).join(' ')+' '+(r.headers.get('x-robots-tag')||'');
 if(/\bnoindex\b/i.test(robots))errors.push(e.url+' noindex in sitemap');
 if(!/<title\b[^>]*>\s*[^<]+/i.test(head))errors.push(e.url+' missing title');
 if(!metas.some(x=>x.name?.toLowerCase()==='description'&&x.content?.trim()))warnings.push(e.url+' missing description');
 const lang=r.body.match(/<html\b[^>]*>/i);if(!lang||!attrs(lang[0]).lang)warnings.push(e.url+' missing html lang');
 if(e.alt.length){const actual=ln.filter(x=>x.rel?.toLowerCase()==='alternate'&&x.hreflang);for(const a of e.alt){if(!actual.some(x=>x.hreflang.toLowerCase()===a.hreflang.toLowerCase()&&x.href===a.href))warnings.push(e.url+' sitemap/HTML alternate mismatch '+a.hreflang);}}
 for(const m of head.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)){try{JSON.parse(m[1]);}catch{errors.push(e.url+' invalid JSON-LD');}}
 docs.set(e.url,true);
}
if(live){let n=0;await Promise.all(Array.from({length:3},async()=>{while(n<selection.length){const e=selection[n++];await inspect(e);await new Promise(r=>setTimeout(r,150));}}));}
else for(const e of selection)await inspect(e);
if(live){
 for(const path of ['/robots.txt','/llms.txt','/agent/discovery.json','/agent/openapi.json','/sitemap-listings.xml']){
  try{const r=await get(origin+path);if(r.status!==200)errors.push(path+' HTTP '+r.status);if(path.endsWith('.json'))JSON.parse(r.body);
   if(path==='/robots.txt'&&!r.body.includes(origin+'/sitemap.xml'))errors.push('robots.txt missing sitemap');}
  catch(err){errors.push(path+' '+err.message);}
 }
}
console.log(JSON.stringify({mode:live?'production':'build',sitemapUrls:entries.length,pagesChecked:selection.length,pagesRead:docs.size,errors:errors.length,warnings:warnings.length},null,2));
for(const w of warnings.slice(0,80))console.warn('WARNING '+w);
for(const e of errors.slice(0,100))console.error('ERROR '+e);
if(errors.length)process.exitCode=1;
