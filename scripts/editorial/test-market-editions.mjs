import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const [workerFile='candidate-markets-test.mjs',dir='validation-markets']=process.argv.slice(2);
const origin='https://pgi-estate.com';
/* HTML response test double: mirrors only head.appends, allowing inspection under
   Node. Cloudflare runtime validation still required before deploying. */
globalThis.HTMLRewriter=class {
  handlers=[];
  on(selector,handler){this.handlers.push([selector,handler]);return this}
  transform(res){
    const fragments=[];
    for (const [selector,{element}] of this.handlers)
      if(selector==='head')element({append(x,o){assert.equal(o.html,true);fragments.push(x)}});
    if(!fragments.length)return res;
    let input='';
    const dec=new TextDecoder();
    const t=new TransformStream({
      transform(x){input+=dec.decode(x,{stream:true})},
      flush(c){input+=dec.decode();c.enqueue(new TextEncoder().encode(input.replace('</head>',()=>fragments.join('')+'</head>')))}
    });
    return new Response(res.body.pipeThrough(t),{status:res.status,headers:res.headers});
  }
};
globalThis.fetch=async()=>new Response(null,{status:503}); // no external integrations in test.
const selected=process.env.PGI_TEST_LOCALES?.split(',');
const w=(await import(pathToFileURL(path.resolve(workerFile)).href)).default;
const get=(p,method='GET')=>w.fetch(new Request(origin+p,{method}),{},{});
const extract=(html,re)=>Array.from(html.matchAll(re),m=>m[1]);
const locales=new Map(fs.readdirSync(dir).filter(x=>/^articles-[a-z]{2}(?:-[A-Z]{2})?\.json$/.test(x)&&(!selected||selected.includes(x.slice(9,-5)))).map(name=>[name.slice(9,-5),JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'))]));
const pathname=(tag,a)=>'/'+tag.slice(0,2)+'/guides/'+(tag.includes('-')?tag.slice(3).toLowerCase()+'/':'')+a.slug+'/';
const sitemap=await get('/sitemap.xml');
assert.equal(sitemap.status,200);
const xml=await sitemap.text();
const urls=new Set(extract(xml,/<loc>(.*?)<\/loc>/g));
assert.equal(urls.size,extract(xml,/<loc>(.*?)<\/loc>/g).length,'unique sitemap urls');
const groups=Array.from(xml.matchAll(/<url><loc>(.*?)<\/loc>(.*?)<\/url>/g),m=>[m[1],m[2]]);
const groupByURL=new Map(groups);
const claims=new Set(), titles=new Set(), descriptions=new Set();
let count=0;
for(const [tag, items] of locales){
  const l=tag.slice(0,2),market=tag.includes('-')?tag.slice(3):'';
  const directory=await (await get('/agent/locales/'+l+'.json')).json();
  assert.ok(directory.guides.every(x=>x&&x.url));
  const benefit=directory.guides[8].url;
  const benefitsURL=new URL(benefit);
  const marketQuery=market?'?country='+market:'';
  const benefitsRes=await get(benefitsURL.pathname+marketQuery);
  assert.equal(benefitsRes.status,200);
  const benefitHtml=await benefitsRes.text();
  const guidesRes=await get('/'+l+'/guides/'+marketQuery);
  const guideHtml=await guidesRes.text();
  const llms=await (await get('/'+l+'/llms.txt')).text();
  const analytics=await get('/_pgi-analytics/client.js');
  const js=await analytics.text();
  assert.equal(analytics.status,200);
  assert.ok(js.includes('pgi_analytics_consent_v1'));
  for(const a of items){
    const p=pathname(tag,a),url=origin+p;
    assert.ok(!claims.has(url));claims.add(url);
    assert.ok(benefitHtml.includes('href="'+p+'"'),'Avantages links '+p);
    assert.ok(guideHtml.includes('href="'+p+'"'),'guide index links '+p);
    assert.ok(llms.includes(url),'localized llms links '+p);
    assert.ok(directory.guides.some(x=>x.url===url));
    assert.ok(urls.has(url),'sitemap '+p);
    assert.ok(js.includes('"'+p+'"'),'GA4 whitelist '+p);
    const redirect=await get(p.slice(0,-1));
    assert.equal(redirect.status,301);
    assert.equal(redirect.headers.get('location'),url);
    const head=await get(p,'HEAD');
    assert.equal(head.status,200);
    assert.equal(head.headers.get('content-language'),tag);
    assert.match(head.headers.get('x-pgi-analytics'),/editorial/);
    const r=await get(p), html=await r.text();
    assert.equal(r.status,200);
    assert.equal(extract(html,/(<h1(?:\s[^>]*)?>)/g).length,1);
    assert.ok(extract(html,/(<h2(?:\s[^>]*)?>)/g).length>=3);
    assert.ok(extract(html,/(<h3(?:\s[^>]*)?>)/g).length>=3);
    const [title]=extract(html,/<title>(.*?)<\/title>/g);
    const [meta]=extract(html,/<meta name="description" content="([^"]+)"/g);
    assert.ok(title&&meta&&!titles.has(l+title)&&!descriptions.has(l+meta));titles.add(l+title);descriptions.add(l+meta);
    assert.equal(extract(html,/<link rel="canonical" href="([^"]+)"/g).join(''),url);
    assert.equal(extract(html,/<meta property="og:url" content="([^"]+)"/g).join(''),url);
    const data=extract(html,/<script type="application\/ld\+json">([^<]+)<\/script>/g).map(JSON.parse).find(x=>x['@graph']?.some(a=>a['@type']==='Article'));
    assert.equal(data['@graph'][0].inLanguage,tag);
    assert.equal(data['@graph'][0].url,url);
    assert.equal(data['@graph'][1]['@type'],'BreadcrumbList');
    assert.equal(data['@graph'][1].itemListElement.at(-1).item,url);
    const hreflang=new Map(Array.from(html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g),m=>m.slice(1,3)));
    const peers=[...locales].filter(([,data])=>data.some(x=>x.id===a.id));
    assert.equal(hreflang.size,peers.length+1);
    for(const [alt, data] of peers){
      const expected=origin+pathname(alt,data.find(x=>x.id===a.id));
      assert.equal(hreflang.get(alt),expected);
      assert.ok(groupByURL.get(url).includes('hreflang="'+alt+'" href="'+expected+'"'));
      assert.ok(urls.has(expected));
    }
    const fallback=hreflang.get(['fr-FR','en','fr','en-GB'].find(x=>hreflang.has(x))||peers.sort(([x],[y])=>x.localeCompare(y))[0][0]);
    assert.equal(hreflang.get('x-default'),fallback);
    assert.ok(groupByURL.get(url).includes('hreflang="x-default" href="'+fallback+'"'));
    const analyticsTags=Array.from(html.matchAll(/<script[^>]+data-pgi-analytics="1"[^>]+>/g),m=>m[0]);
    assert.equal(analyticsTags.length,1);
    assert.match(analyticsTags[0],/data-page="guide"/);
    assert.match(analyticsTags[0],/data-topic="\d+"/);
    if(market)assert.ok(analyticsTags[0].includes('data-market='+JSON.stringify(market)));
    const sources=(a.sources||[]).map(x=>typeof x==='string'?x:x.url);
    for(const source of sources)assert.ok(data['@graph'][0].citation.includes(new URL(source).href));
    assert.doesNotMatch(html,/googletagmanager\.com\/gtag\/js/);
    for(const k of a.related){
      const local=items.find(y=>y.id===k),generic=locales.get(l)?.find(y=>y.id===k);
      if(local||generic)assert.ok(html.includes('href="'+(local?pathname(tag,local):pathname(l,generic))+'"'));
    }
    count++;
  }
}
const absent=['en-US','de','sv','he'].find(x=>!locales.has(x));
if(absent){
  const req=await get(pathname(absent,[...locales.values()][0][0]));
  assert.equal(req.status,404,'untranslated slugs not indexable');
}
const old=await (await get('/fr/guides/avantages/')).text();
assert.ok(old.includes('href="/fr/guides/tarifs/"')&&old.includes('href="/fr/guides/deposer-annonce/"'));
const restricted=await get('/customer-drafts');
assert.notEqual(restricted.status,200,'private route must not be public');
const robots=await (await get('/robots.txt')).text();
assert.match(robots,/Allow: \//);
assert.match(robots,/Sitemap: https:\/\/pgi-estate\.com\/sitemap\.xml/);
console.log(JSON.stringify({passed:count,languages:[...locales.keys()],sitemapUrls:urls.size,localizedDirectory:true,consentBootstrap:'existing client tag and inline GA4 absent before runtime consent; browser test still required'}));
