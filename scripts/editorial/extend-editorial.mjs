import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
// Merge validated market data into the verified live Worker without copying any
// historical Worker logic, changing existing public article URLs, or touching
// bindings. First use apply-editorial to validate the authored JSON separately.
// A failed invariant is a hard stop, not a reason to bypass the live comparison.
const [liveFile,validatedFile,outFile,expectedHash,today]=process.argv.slice(2);
if(!liveFile||!validatedFile||!outFile||!(/^[a-f0-9]{64}$/.test(expectedHash||''))||!(/^\d{4}-\d{2}-\d{2}$/.test(today||''))||[liveFile,validatedFile].some(f=>path.resolve(f)===path.resolve(outFile)))throw Error('Usage: extend-editorial live verified-additions output exact-live-sha256 YYYY-MM-DD');
const live=fs.readFileSync(liveFile,'utf8'), approved=fs.readFileSync(validatedFile,'utf8');
const sha=x=>createHash('sha256').update(x).digest('hex');
if(sha(live)!==expectedHash)throw Error('Live SHA changed; stop and re-export the active Worker');
const bundle=/^ const pgiAuthorGuides=(\{[^\r\n]*\}),pgiMarketAuthorGuides=(\{[^\r\n]*\});$/m;
const parse=code=>{const m=bundle.exec(code);if(!m)throw Error('Unrecognized editorial source');return {match:m[0],local:JSON.parse(m[1]),editions:JSON.parse(m[2])}};
const old=parse(live), additions=parse(approved), edits={...old.editions};
const json=x=>JSON.stringify(x).replace(/</g,'\\u003c');
const datesRe=/^ const pgiAuthorEditionDates=(\{[^\r\n]*\});$/m;
const olderDates=datesRe.exec(live);
const defaultDate=/^ const pgiAuthorGuideDate="(\d{4}-\d{2}-\d{2})";$/m.exec(live)?.[1];
if(!defaultDate)throw Error('Missing publication date on base version');
const dates=olderDates?JSON.parse(olderDates[1]):Object.fromEntries(Object.keys(old.editions).map(k=>[k,defaultDate]));
const added=[];
for(const [locale,rows] of Object.entries(additions.editions)){
  if(!/^[a-z]{2}-[A-Z]{2}$/.test(locale)||rows.length!==15||new Set(rows.map(a=>a[0])).size!==15)throw Error('Incomplete market '+locale);
  if(edits[locale]){
    if(json(edits[locale])!==json(rows))throw Error('Would rewrite a published edition: '+locale);
    continue;
  }
  added.push(locale);edits[locale]=rows;dates[locale]=today;
}
if(!added.length)throw Error('No approved new market editions');
const sorted=Object.fromEntries(Object.entries(edits).sort(([a],[b])=>a.localeCompare(b)));
const slugs=new Set(), bodies=new Set();
for(const [tag,rows] of Object.entries(sorted))for(const a of rows){
  const key=tag+'/'+a[1], text=(a[5]+JSON.stringify(a[6])).normalize('NFKC').toLowerCase();
  if(slugs.has(key)||bodies.has(text))throw Error('Duplicate article or slug '+key);
  slugs.add(key);bodies.add(text);
}
const replace=(s,a,b)=>{if(s.indexOf(a)<0||s.indexOf(a)!==s.lastIndexOf(a))throw Error('Nonunique live anchor: '+a.slice(0,100));return s.replace(a,()=>b)};
let output=replace(live,old.match,' const pgiAuthorGuides='+json(old.local)+',pgiMarketAuthorGuides='+json(sorted)+';');
if(olderDates){
  output=replace(output,olderDates[0],' const pgiAuthorEditionDates='+json(dates)+';');
}else{
  const a=' const pgiAuthorGuideDate='+JSON.stringify(defaultDate)+';';
  output=replace(output,a,a+'\n const pgiAuthorEditionDates='+json(dates)+';');
  output=replace(output,'datePublished:editorial?pgiAuthorGuideDate:','datePublished:editorial?(pgiAuthorEditionDates[tag]||pgiAuthorGuideDate):');
  output=replace(output,'dateModified:editorial?pgiAuthorGuideDate:','dateModified:editorial?(pgiAuthorEditionDates[tag]||pgiAuthorGuideDate):');
}
const marker=/^const PGI_METRIC_REV=(['"])[0-9]{8}-editorial-v[0-9]+-[a-f0-9]{12}\1;$/m.exec(output);
if(!marker)throw Error('Missing safe analytics revision');
const cacheDate=today.replaceAll('-','');
output=replace(output,marker[0],"const PGI_METRIC_REV='"+cacheDate+"-editorial-v13-"+sha(json(sorted)).slice(0,12)+"';");
fs.writeFileSync(outFile,output,{mode:0o600,flag:'wx'});
console.log(JSON.stringify({base_sha256:expectedHash,candidate_sha256:sha(output),added,marketEditions:Object.keys(sorted),pages:[...Object.values(sorted),...Object.values(old.local)].reduce((n,a)=>n+a.length,0)}));
