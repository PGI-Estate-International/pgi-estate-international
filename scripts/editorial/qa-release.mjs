import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
const [baseFile='production-v238.mjs',candidate='release-01.mjs',dir='batch-release-01']=process.argv.slice(2);
let network=0;
globalThis.fetch=async()=>{network++;return new Response(null,{status:503})};
globalThis.HTMLRewriter=class {
  handlers=[];
  on(selector,handler){this.handlers.push([selector,handler]);return this}
  transform(res){
    const fragments=[];
    for (const [selector,{element}] of this.handlers)
      if(selector==='head')element({append(x){fragments.push(x)}});
    if(!fragments.length)return res;
    let s='';const d=new TextDecoder();
    const t=new TransformStream({transform(x){s+=d.decode(x,{stream:true})},flush(c){s+=d.decode();c.enqueue(new TextEncoder().encode(s.replace('</head>',()=>fragments.join('')+'</head>')))}});
    return new Response(res.body.pipeThrough(t),{status:res.status,headers:res.headers});
  }
};
const origin='https://pgi-estate.com', base=(await import(pathToFileURL(path.resolve(baseFile)).href)).default, worker=(await import(pathToFileURL(path.resolve(candidate)).href)).default;
const get=async(w,p,method='GET')=>w.fetch(new Request(origin+p,{method}),{},{});
const body=async(w,p,method='GET')=>{const r=await get(w,p,method);return {status:r.status,headers:r.headers,text:await r.text()}};
const match=(s,re)=>[...s.matchAll(re)].map(m=>m[1]);
const normalize=s=>s.replace(/20261218-(?:full-funnel-v\d+(?:-editorial(?:[-a-z0-9]+)?)?|editorial-(?:v[0-9]+-)?[a-f0-9]{12})/g,'METRIC_REV');
function parity(a,b,p){
  assert.equal(b.status,a.status,p+' status');
  for(const name of ['location','link','x-robots-tag','content-language','cache-control','content-security-policy','referrer-policy'])assert.equal(b.headers.get(name),a.headers.get(name),p+' '+name);
}
const unchanged=[
  '/', '/fr/', '/en/', '/es/', '/de/', '/it/', '/fr/guides/tarifs/', '/fr/guides/deposer-annonce/', '/fr/guides/vendre-bien/', '/fr/guides/demenager-etranger/',
  '/fr/annonces/', '/fr/rechercher/', '/fr/faq/', '/fr/entreprises/', '/fr/?view=publish', '/fr/?view=account', '/fr/?view=cart', '/cockpit.html',
  '/robots.txt', '/sitemap-listings.xml', '/agent/openapi.json'
];
for(const p of unchanged){
 let a=await body(base,p),b=await body(worker,p);
 parity(a,b,p);assert.equal(normalize(b.text),normalize(a.text),p+' content beyond analytics cache version');
}
const home=await body(worker,'/fr/'), prices=await body(worker,'/fr/guides/tarifs/');
assert.match(home.text,/href="\/fr\/guides\/deposer-annonce\/">Publier en toute simplicité<\/a>/);
assert.match(home.text,/href="\/fr\/guides\/avantages\/"[^>]*>Avantages de PGI Estate International<\/a>/);
assert.match(prices.text,/paiements non activés/i);
assert.match(prices.text,/4,90\s*€ TTC/);
const privateRequests=[
 ['/moderation/cockpit','GET'],['/moderation/queue','GET'],['/moderation/accounting','GET'],['/customer-overview','GET'],['/customer-drafts','GET'],
 ['/customer-submissions','GET'],['/customer-photos','GET'],['/customer-agent-keys','GET'],['/agent/drafts','GET'],['/agent/submissions','GET'],
 ['/customer-checkout','POST'],['/checkout/session','POST']
];
for(const [p,method] of privateRequests){
 const a=await body(base,p,method),b=await body(worker,p,method);
 parity(a,b,p);assert.equal(b.text,a.text);
 assert.ok(b.status>=400&&b.status<600,p+' closed on unauthenticated mock');
 assert.match(b.headers.get('x-robots-tag'),/noindex/i);
 assert.equal(b.headers.get('X-PGI-Analytics'),null);
}
const priorSitemap=match((await body(base,'/sitemap.xml')).text,/<loc>(.*?)<\/loc>/g);
const newSitemap=match((await body(worker,'/sitemap.xml')).text,/<loc>(.*?)<\/loc>/g);
assert.equal(newSitemap.length,new Set(newSitemap).size);for(const p of priorSitemap)assert.ok(newSitemap.includes(p),p+' preserved');
const expected=new Map();
for(const name of fs.readdirSync(dir).filter(x=>/^articles-[a-z]{2}(?:-[A-Z]{2})?\.json$/.test(x))){
 const tag=name.slice(9,-5),l=tag.slice(0,2),market=tag.slice(3);
 for(const a of JSON.parse(fs.readFileSync(path.join(dir,name),'utf8')))
  expected.set('/'+l+'/guides/'+(market?market.toLowerCase()+'/':'')+a.slug+'/',{tag,l,market,a});
}
assert.equal(newSitemap.length-priorSitemap.length,expected.size);
const guidePages={};
for(const l of 'bg ca cs da de el en es et fi fr ga he hr hu is it lb lt lv mt nb nl pl pt rm ro sk sl sv'.split(' ')){
 const api='/agent/locales/'+l+'.json',a=JSON.parse((await body(base,api)).text),b=JSON.parse((await body(worker,api)).text);
 assert.deepEqual(b.guides.filter(x=>a.guides.some(r=>r.url===x.url)),a.guides,l+' published directory');
 assert.deepEqual({...b,guides:[]},{...a,guides:[]},l+' directory, unchanged elsewhere');
 const ad=new URL(a.guides[8].url).pathname, old=(await body(base,ad)), now=(await body(worker,ad));
 guidePages[l]={route:ad,text:now.text,filtered:new Map()};
 parity(old,now,ad);
 assert.deepEqual(match(normalize(now.text.replace(/<nav class="pgi-guide-actions pgi-guide-market-selector"[\s\S]*?<\/nav>/g,'')),/href="([^"]+)"/g).filter(p=>!expected.has(p)),match(normalize(old.text),/href="([^"]+)"/g),l+' old benefits links exactly preserved in sequence');
 assert.equal(match(now.text,/class="pgi-guide-article">(<h1>.*?<\/h1>)/g)[0],match(old.text,/class="pgi-guide-article">(<h1>.*?<\/h1>)/g)[0]);

}
const bodyClient=await body(worker,'/_pgi-analytics/client.js');
const bodyCollector=await body(worker,'/_pgi-analytics/collector.js');
const collectorHtml=await body(worker,'/_pgi-analytics/collector');
assert.match(collectorHtml.text,/src="\/_pgi-analytics\/collector\.js\?v=20261218-(?:full-funnel-v\d+|editorial-(?:v[0-9]+-)?[a-f0-9]{12})/);
assert.match(collectorHtml.headers.get('content-security-policy'),/frame-ancestors 'self'/);
function evalWithSchema(source){
 const marker=source.indexOf('})({');assert.ok(marker>=0);
 return vm.runInNewContext('((config,...args)=>({config,schema:args.at(-1)(config)}))('+source.slice(marker+3),{URL});
}
const a=evalWithSchema(bodyClient.text),b=evalWithSchema(bodyCollector.text);
assert.equal(JSON.stringify(a.config),JSON.stringify(b.config),'client and collector share exact route allowlist');
const cookiesKey='pgi_analytics_consent_v1', id='G-54TJDYX2WL';
function simulate(source,item,choice,pathname,opts={}){
 let records=[],scripts=[],listeners=new Map(),storage=JSON.stringify({choice,time:Date.now()-(opts.old?15552000001:0)});
 const parent={location:new URL(origin+pathname+(opts.query||'')),document:{querySelector:s=>s==='script[data-pgi-analytics="1"]'?{}:null},postMessage:(...args)=>records.push(args)};
 const context={window:{parent,addEventListener:(name,f)=>listeners.set(name,f)},localStorage:{getItem:key=>key===cookiesKey?storage:null},URL,document:{createElement:()=>({}),head:{appendChild:s=>scripts.push(s)}}};
 vm.runInNewContext(source,context);
 const w=context.window;
 const event={kind:'pgi_event',name:'page_view',data:{page_type:'guide',site_language:item.l,market_country:item.market,page_location:origin+pathname,guide_topic:item.a.id+17,email:'local-test@example.invalid', phone_number:'+33123456789',page_referrer:'https://example.invalid/path?secret=private', target_route:pathname}};
 const ok=w.pgiCollect(event);
 return {ok,w,records,scripts,event,revoke(){storage=JSON.stringify({choice:'no',time:Date.now()});listeners.get('storage')({key:cookiesKey})}};
}
const firsts=new Set();
for(const [route,item] of expected){
 assert.ok(newSitemap.includes(origin+route));
 const gLocale=guidePages[item.l], mq=item.market?"?country="+item.market:"";
 if(!gLocale.filtered.has(mq))gLocale.filtered.set(mq,(await body(worker,gLocale.route+mq)).text);
 assert.ok(gLocale.filtered.get(mq).includes('href="'+route+'"'));
 const r=await body(worker,route);
 assert.equal(r.status,200);
 assert.equal(r.headers.get('content-language'),item.tag);
 assert.equal(match(r.text,/(data-pgi-analytics="1")/g).length,1);
 assert.ok(r.text.includes('data-market='+JSON.stringify(item.market)));
 assert.doesNotMatch(r.text,/www\.googletagmanager\.com\/gtag\/js/);
 assert.equal(a.schema.safePath(route),true);assert.equal(b.schema.safePath(route),true);
 assert.equal(a.schema.safePath(route+'?email=local-test@example.invalid'),false);
 if(firsts.has(item.tag))continue;firsts.add(item.tag);
 for(const [choice,opts] of [[null,{}],['no',{}],['yes',{old:true}],['yes',{query:'?email=local-test@example.invalid'}]]){
   const f=simulate(bodyCollector.text,item,choice,route,opts);
   assert.equal(f.ok,false);assert.equal(f.scripts.length,0);assert.equal(f.w['ga-disable-'+id],true);assert.equal(f.records.length,0);
 }
 const g=simulate(bodyCollector.text,item,'yes',route);
 assert.equal(g.ok,true);assert.equal(g.records.length,1);assert.equal(g.scripts.length,1);
 assert.equal(g.scripts[0].src,'https://www.googletagmanager.com/gtag/js?id='+id);
 const config=g.w.dataLayer.find(x=>x[0]==='config');assert.equal(config[1],id);assert.equal(config[2].send_page_view,false);
 assert.equal(config[2].allow_google_signals,false);assert.equal(config[2].allow_ad_personalization_signals,false);
 const ev=g.w.dataLayer.filter(x=>x[0]==='event');assert.equal(ev.length,1);assert.equal(ev[0][1],'page_view');assert.equal(ev[0][2].market_country,item.market);assert.equal(ev[0][2].site_language,item.l);assert.equal(ev[0][2].guide_topic,item.a.id+17);
 assert.doesNotMatch(JSON.stringify(ev),/example\.invalid|123456789|secret|phone_number|local-test/);
 if(a.config.publishGuidePaths){
   const dest=a.config.publishGuidePaths.find(p=>p.startsWith('/'+item.l+'/guides/'));
   assert.ok(dest && b.config.publishGuidePaths.includes(dest));
   assert.ok(g.w.pgiCollect({...g.event,name:'navigation_click',data:{...g.event.data,action:'publish_help',target_route:dest}}));
   const click=g.w.dataLayer.filter(x=>x[0]==='event').at(-1);
   assert.equal(click[1],'navigation_click');assert.equal(click[2].action,'publish_help');assert.equal(click[2].target_route,dest);
   assert.equal(g.scripts.length,1);
 }

 g.revoke();assert.equal(g.w['ga-disable-'+id],true);assert.equal(g.w.pgiCollect(g.event),false);assert.equal(g.scripts.length,1);
}
const marketGroupsMap=new Map();
for(const meta of expected.values()){
  if(!meta.market)continue;
  if(!marketGroupsMap.has(meta.l))marketGroupsMap.set(meta.l,new Set());
  marketGroupsMap.get(meta.l).add(meta.market)
}
let groupedLocales=0, marketSelections=0;
for(const [l,markets] of marketGroupsMap){
 groupedLocales++;
 const benefit=guidePages[l].route;
 for(const country of markets){
   const filtered=await body(worker,benefit+'?country='+country);
   assert.equal(filtered.status,200);
   const blocks=Array.from(filtered.text.matchAll(/<section class="pgi-guide-market" data-guide-market="([A-Z]{2})"[^>]*>(.*?)<\/section>/g), m=>({code:m[1],body:m[2]}));
   assert.equal(blocks.length,1);
   const current=blocks[0], cPath='/'+l+'/guides/'+country.toLowerCase()+'/';
   assert.equal(current.code,country);
   const regionalLinks=match(filtered.text,/href="(\/[a-z]{2}\/guides\/[a-z]{2}\/[a-z0-9-]+\/)"/g);
   assert.equal(regionalLinks.length,15);
   assert.ok(regionalLinks.every(route=>route.startsWith(cPath)&&expected.has(route)));
   if(markets.size>1)assert.match(filtered.text,/pgi-guide-market-selector/);
   marketSelections++;
 }
 const other='FR'=== [...markets][0]?'US':'FR';
 if(!markets.has(other)){
   const absent=await body(worker,benefit+'?country='+other);
   assert.doesNotMatch(absent.text,/data-guide-market="/,'no foreign fallbacks');
 }
}
console.log(JSON.stringify({candidate,unchangedRoutes:unchanged.length,unauthenticatedProtectedOrBlocked:privateRequests.length,oldMarketDirectoriesAndBenefits:30,priorSitemap:priorSitemap.length,newSitemap:newSitemap.length,newMarketRoutes:expected.size,exactConsentCollectorSuites:firsts.size,groupedLocales,marketSelections,mockNetworkCalls:network}));
