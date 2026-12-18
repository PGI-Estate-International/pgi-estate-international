import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const [file='market-only-05.mjs',listing='country-homes.txt']=process.argv.slice(2);
globalThis.HTMLRewriter=class{on(){return this}transform(v){return v}};
globalThis.fetch=async()=>new Response(null,{status:503});
const w=(await import(pathToFileURL(path.resolve(file)).href)).default;
const get=route=>w.fetch(new Request('https://pgi-estate.com'+route),{},{});
const codes=fs.readFileSync(listing,'utf8').trim().split('\n').map(l=>l.split(' '));const visited=[];
for(const [tag,currency] of codes){
 const l=tag.slice(0,2),country=tag.slice(3).toUpperCase();
 let r=await get('/'+tag+'/'); const redir=r.headers.get('location');
 if(redir?.startsWith('https://pgi-estate.com/'))r=await get(redir.slice('https://pgi-estate.com'.length));
 const body=await r.text();
 const anchors=[...body.matchAll(/<a data-pgi-info="advantages"[^>]+href="([^"]+)"/g)].map(m=>m[1]);
 const advantages=anchors[0]?.replaceAll('&amp;','&');
 const selected=advantages?new URL(advantages,'https://pgi-estate.com').searchParams.get('country'):null;
 const details=advantages?await get(advantages):null;
 const guided=details?await details.text():'';
 const paths=[...new Set([...guided.matchAll(/href="(\/[a-z]{2}\/guides\/[a-z]{2}\/[a-z0-9-]+\/)"/g)].map(x=>x[1]))];
 const series=[...new Set(paths.map(x=>x.split('/')[3].toUpperCase()))];
 visited.push({tag,country,status:r.status,...(redir?{redir}:{}),...(advantages?{advantages,selected}:{}),...(series.length?{series,count:paths.length}:{})});
}
console.log(JSON.stringify({total:visited.length,homes:visited.filter(x=>x.status===200).length,paths:visited},null,2));
