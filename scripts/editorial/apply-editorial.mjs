import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const [input, dataDir, output] = process.argv.slice(2);
if (!input || !dataDir || !output || path.resolve(input) === path.resolve(output)) throw Error('Usage: apply-editorial.mjs input dataDir output (distinct files)');
const base = fs.readFileSync(input, 'utf8');
const sha = createHash('sha256').update(base).digest('hex');
const EXPECTED = 'aa5774f0ce0c53b647f7820e2147538c3179e0e3899f9318198175e0d1dd49e4';
if (sha !== EXPECTED) throw Error('Unverified base Worker. Rebase, review anchor changes, then update EXPECTED.');
const languages = new Set('bg ca cs da de el en es et fi fr ga he hr hu is it lb lt lv mt nb nl pl pt rm ro sk sl sv'.split(' '));
const checkText = (t, n, max=2000) => {
  if(typeof t!=='string' || t.trim().length<n || t.length>max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t)) throw Error('Invalid editorial text');
  return t.trim()
};
const lines = a => {
  if(!Array.isArray(a) || !a.length || a.length>7) throw Error('Invalid editorial paragraphs');
  return a.map(x=>checkText(x,25))
};
const ct = (a, min, max, label)=> {
  if(!Array.isArray(a)||a.length<min||a.length>max)throw Error('Invalid '+label);
  return a
};
const editorial = {}, editions={};
const markets=new Set('AD AT AU BE BG BR CA CH CO CR CY CZ DE DK DO EE ES FI FR GB GR HR HU IE IL IS IT LI LT LU LV MC MT MX NL NO NZ PA PL PT RO SE SI SK SM US VA'.split(' '));

for(const name of fs.readdirSync(dataDir).sort()) {
  const match = /^articles-([a-z]{2})(?:-([A-Z]{2}))?\.json$/.exec(name);
  if(!match) continue;
  const [,l,c]=match; if(!languages.has(l)) throw Error('Unsupported language: '+l);if(c&&!markets.has(c))throw Error('Unsupported market: '+c);
  const a=ct(JSON.parse(fs.readFileSync(path.join(dataDir,name),'utf8')),c?1:15,15,'article collection');
  const ids=new Set(), slugs=new Set(), titles=new Set(), metas=new Set(), summaries=new Set();
  (c?editions:editorial)[c?l+'-'+c:l]=a.map(x=>{
    const once=(s,k)=>{if(s.has(k))throw Error(l+' duplicate '+k);s.add(k); return k};
    if(!Number.isInteger(x.id)||x.id<1||x.id>15) throw Error('Invalid article ID');
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(x.slug)) throw Error('Invalid ASCII canonical slug');
    const sections=ct(x.sections,2,7,'sections').map(s=>[
      checkText(s.title,4,125),lines(s.paragraphs),
      ct(s.subsections,0,5,'subsections').map(u=>[checkText(u.title,4,125),lines(u.paragraphs)])
    ]);
    if(!sections.some(s=>s[2].length)) throw Error(l+' '+x.id+' missing H3 section');
    const faq=ct(x.faq,2,8,'intent FAQs').map(q=>[checkText(q.question,9,180),checkText(q.answer,18,1200)]);
    const related = ct(x.related,1,6,'read next').map(y=>{
      if(!Number.isInteger(y)||y<1||y>15||y===x.id)throw Error('Invalid article reference');
      return y
    });
    if(!['publish','browse','pricing'].includes(x.cta.target)) throw Error('Invalid CTA');
    return [once(ids,x.id),once(slugs,x.slug),once(titles,checkText(x.title,12,120)),once(metas,checkText(x.metaTitle,12,130)),once(summaries,checkText(x.description,35,190)),checkText(x.intro,40),sections,faq,[...new Set(related)],checkText(x.cta.label,4,95),x.cta.target,ct(x.keywords,2,10,'keywords').map(y=>checkText(y,3,100)),checkText(x.faqHeading||'FAQ',3,45),ct(x.sources||[],0,10,'sources').map(source=>{const u=new URL(typeof source==='string'?source:source.url);if(u.protocol!=='https:'||u.username||u.password||u.hostname.indexOf('.')<1)throw Error('Invalid public reference');return [u.href,typeof source==='string'?u.hostname:checkText(source.label,3,200)]}),checkText(x.sourcesHeading||(l==='fr'?'Sources et démarches officielles':'Sources'),3,80)];
  }).sort((x,y)=>x[0]-y[0]);
}
if(!editorial.fr&&!editions['fr-FR']) throw Error('Missing FR canonical source or France market editions');
for(const [l, rows] of Object.entries(editorial)) if(l!=='fr') for(const row of rows) {
  const fr=(editorial.fr||editions['fr-FR']).find(x=>x[0]===row[0]);
  if(fr&&(row[2]===fr[2]||row[4]===fr[4]||row[5]===fr[5]||row[6].some((s,i)=>s[1].some((p,j)=>p===fr[6][i]?.[1]?.[j])))) throw Error(l+' '+row[0]+' duplicate French main content');
}
const normalized=x=>x.toLocaleLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const signatures=new Set();
for(const [l, rows] of Object.entries({...editorial,...editions}))for(const row of rows){
 // Block unchanged copy and trivial title/slug changes between editions.
 const body=normalized([row[5],...row[6].flatMap(s=>s[1].concat(s[2].flatMap(t=>t[1]))),...row[7].map(q=>q[1])].join(' '));
 const key=row[0]+':'+body;
 if(signatures.has(key))throw Error('Repeated article body across market editions: '+l+'/'+row[1]);
 signatures.add(key);
}
const date=process.env.PGI_PUBLICATION_DATE||new Date().toISOString().slice(0,10);
if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Use ISO publication date');
const payload=JSON.stringify(editorial).replace(/</g,'\\u003c'),marketPayload=JSON.stringify(editions).replace(/</g,'\\u003c');
const revision='20261218-editorial-v13-'+createHash('sha256').update(payload+marketPayload).digest('hex').slice(0,12);
let code=base;
const replace=(a,b)=>{if(code.indexOf(a)<0 || code.indexOf(a)!==code.lastIndexOf(a)) throw Error('Nonunique production anchor: '+a.slice(0,120));code=code.replace(a,()=>b)};
replace(" const topics=[...PGI_GUIDE_TOPICS", ` const pgiAuthorGuides=${payload},pgiMarketAuthorGuides=${marketPayload};
 const pgiAuthorGuideDate=${JSON.stringify(date)};
 const pgiEditorStart=Math.max(...langs.map(l=>data[l].length));
 if(pgiEditorStart+14>40)throw Error('pgi_editorial_metric_topic_out_of_range');
 const pgiAuthorIndex=id=>pgiEditorStart+id-1;
 for(const [l, articles] of Object.entries(pgiAuthorGuides)){
   const existing=new Set(data[l].map(a=>a[0]));
   for(const a of articles){
     if(existing.has(a[1]))throw Error('duplicate_editorial_slug:'+l+':'+a[1]);
     data[l][pgiAuthorIndex(a[0])]=[a[1],a[2],a[4]];
   }
 }
 const pgiAuthorArticle=(l,i)=>i>=pgiEditorStart?pgiAuthorGuides[l]?.[i-pgiEditorStart]:null;
 const pgiAuthorRelated=(l,i,original)=>i===8?original.concat((pgiAuthorGuides[l]||[]).map(a=>pgiAuthorIndex(a[0]))):original;
 const pgiEditionPath=(tag,a)=>'/'+tag.slice(0,2)+'/guides/'+tag.slice(3).toLowerCase()+'/'+a[1]+'/';
 const pgiEditionFor=(tag,id)=>(pgiMarketAuthorGuides[tag]||[]).find(a=>a[0]===id);
 const pgiPublishedEditions=Object.keys(pgiMarketAuthorGuides).flatMap(tag=>pgiMarketAuthorGuides[tag].map(a=>({tag,l:tag.slice(0,2),market:tag.slice(3),a,path:pgiEditionPath(tag,a)})));
 const pgiEditionsByRoute=new Map(pgiPublishedEditions.map(ed=>[ed.path,ed]));
 const pgiAuthorAlternates=id=>[
   ...langs.filter(l=>pgiAuthorArticle(l,pgiAuthorIndex(id))).map(lang=>({lang,path:path(lang,pgiAuthorIndex(id))})),
   ...pgiPublishedEditions.filter(ed=>ed.a[0]===id).map(ed=>({lang:ed.tag,path:ed.path}))
 ];
 const pgiEditionDefault=alts=>alts.find(x=>x.lang==='fr-FR')||alts.find(x=>x.lang==='en')||alts.find(x=>x.lang==='fr')||alts.find(x=>x.lang==='en-GB')||alts[0];
 const pgiArticleLinks=(l,edition,k)=>{
   const regional=edition&&pgiEditionFor(edition.tag,k),idx=pgiAuthorIndex(k);
   return regional?{title:regional[2],description:regional[4],path:pgiEditionPath(edition.tag,regional)}:
     data[l][idx]?{title:data[l][idx][1],description:data[l][idx][2],path:path(l,idx)}:null;
 };
 const topics=[...PGI_GUIDE_TOPICS`);
replace("function render(l,i=-1,c){if(!data[l]||i>=data[l].length||i< -1)return null;const d=locales[l],v=ui[l],r=i<0?null:data[l][i],url=base+path(l,i),", "function render(l,i=-1,c,edition=null){if(!data[l]||i< -1||(!edition&&i>=0&&!data[l][i]))return null;const d=locales[l],v=ui[l],r=edition?[edition.a[1],edition.a[2],edition.a[4]]:i<0?null:data[l][i],url=base+(edition?edition.path:path(l,i)),");
replace("description=r?r[2]:data[l].slice(1,5).map(x=>x[1]).join(' · ');","description=r?r[2]:data[l].slice(1,5).map(x=>x[1]).join(' · '),editorial=edition?.a||pgiAuthorArticle(l,i),tag=edition?.tag||l;");
replace(" const canonical='<link rel=\"canonical\" href=\"'+url+'\">',alt=", ` const authorAlts=editorial?pgiAuthorAlternates(editorial[0]):null;
 const canonical='<link rel="canonical" href="'+url+'">',alt=authorAlts?authorAlts.map(x=>'<link rel="alternate" hreflang="'+x.lang+'" href="'+base+x.path+'">').join('')+'<link rel="alternate" hreflang="x-default" href="'+base+pgiEditionDefault(authorAlts).path+'">':`);
replace("inLanguage:l,url,mainEntityOfPage:url,publisher:{'@type':'Organization',name:'PGI Estate International',url:base+'/',logo:", "inLanguage:tag,url,mainEntityOfPage:url,publisher:{'@type':'Organization',name:'PGI Estate International',url:base+'/',logo:");
replace("base+path('en',i)+'\">';","base+path(i<0||data.en[i]?'en':'fr',i)+'\">';");
replace("datePublished:i>=9?'2026-12-15':'2026-12-14',dateModified:(i===0||i===8||i>=9)?'2026-12-15':'2026-12-14',articleSection:v[0]","datePublished:editorial?pgiAuthorGuideDate:i>=9?'2026-12-15':'2026-12-14',dateModified:editorial?pgiAuthorGuideDate:(i===0||i===8||i>=9)?'2026-12-15':'2026-12-14',articleSection:v[0],...(editorial?{keywords:editorial[11],image:[base+'/assets/logo-display.webp'],...(editorial[13].length?{citation:editorial[13].map(x=>x[0])}:{})}:{} )");
replace(" const links=langs.filter(x=>i<0||data[x][i]).map", ` const links=authorAlts?authorAlts.map(x=>'<a lang="'+x.lang+'" hreflang="'+x.lang+'" href="'+x.path+'"'+(base+x.path===url?' aria-current="page"':'')+'>'+e(locales[x.lang.slice(0,2)].name+(x.lang.includes('-')?' · '+new Intl.DisplayNames([l],{type:'region'}).of(x.lang.slice(3)):''))+'</a>').join(''):langs.filter(x=>i<0||data[x][i]).map`);
replace(" const main=i===0?",` const printCards=entries=>'<div class="pgi-guide-cards">'+entries.map(x=>'<article><h3><a href="'+e(x.path)+'">'+e(x.title)+'</a></h3><p>'+e(x.description)+'</p></article>').join('')+'</div>';
 const regionalCards=()=>{const editionGroups=Object.entries(Object.groupBy(pgiPublishedEditions.filter(x=>x.l===l),x=>x.market));const preferred=editionGroups.some(([code])=>code===c)?c:marketCopy[l].defaultCountry;const sorted=editionGroups.sort(([a],[b])=>Number(b===preferred)-Number(a===preferred));let labels;try{labels=new Intl.DisplayNames([l],{type:'region'})}catch{}return sorted.map(([code,items],j)=>'<details class="pgi-guide-market"'+(j===0?' open':'')+'><summary class="outline">'+e(labels?.of(code)||code)+'</summary>'+printCards(items.map(x=>({path:x.path,title:x.a[2],description:x.a[4]})))+'</details>').join('')};
 const printParas=ps=>ps.map(p=>'<p>'+e(p)+'</p>').join('');
 const printedSections=editorial?editorial[6].map(([heading,ps,sub])=>'<section><h2>'+e(heading)+'</h2>'+printParas(ps)+sub.map(([h,p])=>'<h3>'+e(h)+'</h3>'+printParas(p)).join('')+'</section>').join(''):'';
 const printedFaq=editorial?'<section class="pgi-guide-faq"><h2>'+e(editorial[12])+'</h2>'+editorial[7].map(([q,a])=>'<h3>'+e(q)+'</h3><p>'+e(a)+'</p>').join('')+'</section>':'';
 const printedSources=editorial?.[13].length?'<section class="pgi-guide-sources"><h2>'+e(editorial[14])+'</h2><ul>'+editorial[13].map(([source,label])=>'<li><a href="'+e(source)+'">'+e(label)+'</a></li>').join('')+'</ul></section>':'';
 const articlePrimary=editorial?.[10]==='pricing'?path(l,0):editorial?.[10]==='publish'?action(l,c,'publish')+(editorial[0]===11?'&business=1':''):cataloguePath(l)+(countries.has(c)?'?country='+c:'');
 const printedArticle=editorial?'<article class="pgi-guide-article"><h1>'+e(title)+'</h1>'+pgiDescriptionBlock(editorial[5])+printedSections+printedFaq+printedSources+'<div class="pgi-guide-actions"><a class="gold" href="'+e(articlePrimary)+'">'+e(editorial[9])+'</a><a class="outline" href="'+e(path(l,editorial[10]==='publish'?0:editorial[10]==='pricing'?1:8))+'">'+e(editorial[10]==='publish'?shortPricing[l]:editorial[10]==='pricing'?d.post:data[l][8][1])+'</a></div></article><section class="pgi-guide-related"><h2>'+e(v[1])+'</h2>'+printCards(editorial[8].map(id=>pgiArticleLinks(l,edition,id)).filter(Boolean))+'</section>':'';
 const main=editorial?printedArticle:i===0?`);
replace("cards((related[i]||[0,1,8,9,10].filter(x=>x!==i)).filter(x=>data[l][x]))","cards(pgiAuthorRelated(l,i,(related[i]||[0,1,8,9,10].filter(x=>x!==i)).filter(x=>data[l][x])))+(i===8&&pgiPublishedEditions.some(x=>x.l===l)?regionalCards():'')");
replace("cards(data[l].map((_,j)=>j))", "cards(data[l].map((_,j)=>j))+(pgiPublishedEditions.some(x=>x.l===l)?regionalCards():'')");
replace("html lang=\"'+l+'\" dir=\"'+(l==='he'?'rtl':'ltr')+'\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\"><meta name=\"theme-color\" content=\"#faf9f6\"><meta name=\"robots\" content=\"index,follow,max-image-preview:large\">", "html lang=\"'+tag+'\" dir=\"'+(l==='he'?'rtl':'ltr')+'\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\"><meta name=\"theme-color\" content=\"#faf9f6\"><meta name=\"robots\" content=\"index,follow,max-image-preview:large\">");
replace("<title>'+e(title)+' | PGI Estate</title><meta name=\"description\" content=\"'+e(description)+'\">'+canonical+alt", "<title>'+e(editorial?editorial[3]:title)+' | PGI Estate</title><meta name=\"description\" content=\"'+e(description)+'\">'+canonical+alt");
replace("function match(p){let m=/^", "function match(p){const ed=pgiEditionsByRoute.get(p.endsWith('/')?p:p+'/');if(ed)return {l:ed.l,i:pgiAuthorIndex(ed.a[0]),canonical:ed.path,edition:ed};let m=/^");
replace("data[l].findIndex(x=>x[0]===m[2])","data[l].findIndex(x=>x?.[0]===m[2])");
replace("return {path,render,match,neutral,preferred,","return {path,render,match,neutral,preferred,editorialPaths:()=>pgiPublishedEditions.map(ed=>ed.path),guidePaths:l=>[path(l),...data[l].flatMap((_,i)=>[path(l,i)]),...pgiPublishedEditions.filter(ed=>ed.l===l).map(ed=>ed.path)],");
replace("guides:data[l].map((r,i)=>({url:base+path(l,i),title:r[1],description:r[2]}))","guides:[...data[l].flatMap((r,i)=>[{url:base+path(l,i),title:r[1],description:r[2]}]),...pgiPublishedEditions.filter(ed=>ed.l===l).map(ed=>({url:base+ed.path,title:ed.a[2],description:ed.a[4],market:ed.market,hreflang:ed.tag}))]");
replace("...Array.from({length:Math.max(...langs.map(l=>data[l].length))+1}", "...Array.from({length:15},(_,j)=>{const a=pgiAuthorAlternates(j+1),f=pgiEditionDefault(a);return f?[...a,{lang:'x-default',path:f.path}]:[]}),...Array.from({length:pgiEditorStart+1}");
replace("||group.find(x=>x.lang==='en');const alts", "||group.find(x=>x.lang==='en')||group.find(x=>x.lang==='fr'&&x.path.startsWith('/fr/guides/'));const alts");
replace("const html=pgiGuideEngine.render(guideMatch.l,guideMatch.i,u.searchParams.get(\"country\"));return pgiEditorialResponse(request,html,guideMatch.l,guideMatch.canonical,alt)", "const ed=guideMatch.edition;const html=pgiGuideEngine.render(guideMatch.l,guideMatch.i,ed?.market||u.searchParams.get(\"country\"),ed);return pgiEditorialResponse(request,html,ed?.tag||guideMatch.l,guideMatch.canonical,alt)");
replace("if(u.origin!=='https://pgi-estate.com')return null;for(const k of u.searchParams.keys())", "if(u.origin!=='https://pgi-estate.com')return null;const editorialMarket=pgiGuideEngine.match(u.pathname)?.edition?.market;for(const k of u.searchParams.keys())");
replace("market:Object.hasOwn(GEO_COUNTRIES,c)?c:region?", "market:editorialMarket||(Object.hasOwn(GEO_COUNTRIES,c)?c:region?");
replace("region.split('-')[1].toUpperCase():''}}", "region.split('-')[1].toUpperCase():'')}}");
replace("for(let i=-1;i<30;i++){try{const p=pgiGuideEngine.path(l,i);if(typeof p==='string'&&p.startsWith('/'+l+'/guides/'))paths.push(p)}catch{}}", "paths.push(...pgiGuideEngine.guidePaths(l));");
replace("const PGI_METRIC_REV='20261218-full-funnel-v10';", "const PGI_METRIC_REV="+JSON.stringify(revision)+";");
replace("function market(){const a=", "function market(){if(S.countries.has(m.market)&&m.path?.startsWith('/'+m.language+'/guides/'+m.market.toLowerCase()+'/'))return m.market;const a=");
replace("const t=target(x);if(z==='language_selector'", "const t=target(x);if(x.getAttribute('data-pgi-info')==='pricing'&&C.publishGuidePaths.includes(t.target_route))return void emit('navigation_click',{...p,...t,action:'publish_help'});if(z==='language_selector'");
replace("actions=S('publish create_account", "actions=S('publish publish_help create_account");
replace("paths:[...new Set(paths)],countries:Object.keys(GEO_COUNTRIES)", "paths:[...new Set(paths)],publishGuidePaths:languages.map(l=>pgiGuideEngine.path(l,1)),countries:Object.keys(GEO_COUNTRIES)");
replace("const paths=new Set();if(state.revision!==PGI_SEO_REVISION)", "const paths=new Set();const editorialPaths=pgiGuideEngine.editorialPaths();const priorEditorial=new Set(Array.isArray(prior.editorial)?prior.editorial:[]);for(const route of editorialPaths)if(!priorEditorial.has(route))paths.add(route);if(state.revision!==PGI_SEO_REVISION)");
replace("JSON.stringify({listings:next,catalogue:active}),now", "JSON.stringify({listings:next,catalogue:active,editorial:editorialPaths}),now");
fs.writeFileSync(output,code,{mode:0o600,flag:'wx'});
console.log(JSON.stringify({base_sha256:sha,publication_date:date,languages:Object.keys(editorial),marketEditions:Object.keys(editions),pages:Object.keys(editorial).length*15+Object.values(editions).reduce((n,a)=>n+a.length,0),candidate_sha256:createHash('sha256').update(code).digest('hex')}));
