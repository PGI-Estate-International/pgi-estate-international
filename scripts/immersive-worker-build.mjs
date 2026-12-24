import fs from 'node:fs';import crypto from 'node:crypto';
import {removeEuroReferenceNotices} from './remove-euro-reference-notices.mjs';
import {patchImmersivePortal} from './immersive-portal-patch.mjs';
import {patchImmersivePublic} from './immersive-public-patch.mjs';
import {patchImmersiveAnalytics} from './immersive-analytics-patch.mjs';
import {patchImmersiveNativePlanner as patchNativePlanner} from './immersive-native-planner-patch.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const assetsCopy=Object.freeze({
 media:JSON.parse(read('core/immersive-copy.json')),
 draft:JSON.parse(read('core/immersive-draft-copy.json')),
 selection:JSON.parse(read('core/immersive-selection-copy.json')),
 pricing:JSON.parse(read('core/immersive-pricing-copy.json')),
 explainer:JSON.parse(read('core/immersive-explainer-copy.json')),
 market:JSON.parse(read('core/immersive-native-market-copy.json')),
 nativeFallback:JSON.parse(read('core/immersive-native-fallback-copy.json'))
});
function moduleIife(file,name,deps={}){
 let src=read(file),imports='',exports=[];
 src=src.replace(/^import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];\s*$/gm,(_,symbols,path)=>{if(!deps[path])throw Error('unbundled_import:'+file+':'+path);imports+='const {'+symbols+'}='+deps[path]+';\n';return ''});
 src=src.replace(/\bexport\s+(?=(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|const\s+([A-Za-z_$][\w$]*))/g,(_,a,b)=>{exports.push(a||b);return ''});
 // Multiple const declarations in one export are used by the MP4 module.
 if(file.endsWith('immersive-upload.mjs'))exports.push('MAX_VIDEO_HEADER','MAX_VIDEO_SECONDS');
 if(/^\s*(import|export)\s/m.test(src))throw Error('unbundled_export:'+file);
 return 'const '+name+'=(()=>{\n'+imports+src+'\nreturn {'+[...new Set(exports)].join(',')+'};\n})();\n';
}
function exact(s,a,b){if(s.split(a).length!==2)throw Error('assembly_anchor_changed:'+a.slice(0,100));return s.replace(a,b)}
function patchRuntimeFlag(s){
 // Move validation out of the private guide closure so the public query can use it.
 const start=s.indexOf(' function pgiImmersiveDescriptors(rows)'),end=s.indexOf('\n function pgiImmersiveCard(',start);
 if(start<0||end<0)throw Error('descriptor_anchor');
 const fn=s.slice(start,end);s=s.slice(0,start)+s.slice(end);
 const anchor='function pgiCreateGuideEngine(';
 s=exact(s,anchor,fn+'\n'+anchor);
 s=exact(s,"photo_slots,price_per_m2_minor,premium_rank,advertiser_type,immersive_media';","photo_slots,price_per_m2_minor,premium_rank,advertiser_type';");
 s=exact(s,'function pgiPublicQuery(url,base,budgetRates=null){','function pgiPublicQuery(url,base,budgetRates=null,includeImmersive=false){const fields=pgiPublicFields+(includeImmersive?",immersive_media":"");');
 s=exact(s,"p.set('select',pgiPublicFields+',description')","p.set('select',fields+',description')");
 s=exact(s,"p.set('select',pgiPublicFields);","p.set('select',fields);");
 s=exact(s,'async function pgiPublicCatalogue(request,base,authBase,headers={},fetcher=fetch){','async function pgiPublicCatalogue(request,base,authBase,headers={},fetcher=fetch,includeImmersive=false){');
 s=exact(s,'let query=pgiPublicQuery(request.url,base);','let query=pgiPublicQuery(request.url,base,null,includeImmersive);');
 s=exact(s,'query=pgiPublicQuery(request.url,base,rates)','query=pgiPublicQuery(request.url,base,rates,includeImmersive)');
 s=exact(s,'const rows=rawRows.map(x=>{const m=pgiImmersiveDescriptors','const rows=includeImmersive?rawRows.map(x=>{const m=pgiImmersiveDescriptors');
 s=exact(s,'return old});if(id)return rows.length','return old}):rawRows;if(id)return rows.length');
 s=exact(s,'async function pgiCataloguePage(request,l,base,authBase,headers,engine){','async function pgiCataloguePage(request,l,base,authBase,headers,engine,includeImmersive=false){');
 s=exact(s,'pgiPublicCatalogue(new Request(q.href),base,authBase,headers);status=res.status;','pgiPublicCatalogue(new Request(q.href),base,authBase,headers,fetch,includeImmersive);status=res.status;');
 s=exact(s,'return pgiCataloguePage(request,l,PGI_DATA_BASE,PGI_AUTH_BASE,secure,pgiGuideEngine);','return pgiCataloguePage(request,l,PGI_DATA_BASE,PGI_AUTH_BASE,secure,pgiGuideEngine,PGI_IMM_RUNTIME.immersiveEnabled(env));');
 s=exact(s,'pgiPublicCatalogue(new Request(target.href),PGI_DATA_BASE,PGI_AUTH_BASE,secure);if(!res.ok)','pgiPublicCatalogue(new Request(target.href),PGI_DATA_BASE,PGI_AUTH_BASE,secure,fetch,PGI_IMM_RUNTIME.immersiveEnabled(env));if(!res.ok)');
 s=exact(s,'pgiPublicCatalogue(new Request(query.href),PGI_DATA_BASE,PGI_AUTH_BASE,secure);\n   if(!result.ok)','pgiPublicCatalogue(new Request(query.href),PGI_DATA_BASE,PGI_AUTH_BASE,secure,fetch,PGI_IMM_RUNTIME.immersiveEnabled(env));\n   if(!result.ok)');
 s=exact(s,'pgiPublicCatalogue(new Request(query.href),PGI_DATA_BASE,PGI_AUTH_BASE,secure);\n  let rows','pgiPublicCatalogue(new Request(query.href),PGI_DATA_BASE,PGI_AUTH_BASE,secure,fetch,PGI_IMM_RUNTIME.immersiveEnabled(env));\n  let rows');
 // Header only on detail pages which actually carry approved media.
 s=exact(s,"headers:{...secure,'Content-Type':'text/html; charset=utf-8','Content-Language':l,'Cache-Control':'private, no-store','X-Robots-Tag':u.hostname", "headers:{...Object.fromEntries(PGI_IMM_RUNTIME.immersiveCsp(secure,env,{listing:Array.isArray(x.immersive_media)&&x.immersive_media.length>0})),'Content-Type':'text/html; charset=utf-8','Content-Language':l,'Cache-Control':'private, no-store','X-Robots-Tag':u.hostname");
 return s;
}
export function buildImmersiveWorker({original,tail,portal,css}){
 if(!original.endsWith(tail))throw Error('actual_worker_tail_mismatch');
 const prefix=original.slice(0,original.length-tail.length);
 let s=patchRuntimeFlag(patchImmersiveAnalytics(patchImmersivePublic(patchNativePlanner(tail),{enabled:true})));
 s=exact(s,'<div class="pgi-home-rate-card-head"><h3>\'+e(label)+\'</h3><span class="pgi-home-rate-price">','<div class="pgi-home-rate-card-head">\'+(kind===\'premium\'?\'<h3 class="pgi-rate-premium-title"><span>\'+e(label)+\'</span><span class="pgi-rate-premium-ribbon" aria-hidden="true"><span class="pgi-premium-word">PREMIUM</span></span></h3>\':\'<h3>\'+e(label)+\'</h3>\')+\'<span class="pgi-home-rate-price">');
 const portalPatches=[];const portalAsset=patchImmersivePortal(portal,{enabled:true,onPatch:(a,b)=>portalPatches.push([a,b])}),cssAsset=css+'\n'+read('core/immersive-view.css');
 const routeAssets={'/pgi-immersive-copy.json':JSON.stringify(assetsCopy),'/pgi-immersive-view.css':read('core/immersive-view.css')};
 for(const n of ['immersive-media','immersive-upload','immersive-draft-view','immersive-native-upload-view','immersive-selection-view','immersive-view','immersive-measurement'])routeAssets['/'+n+'.mjs']=read('core/'+n+'.mjs');
 for(const n of ['portal','public','moderation','cockpit'])routeAssets['/pgi-immersive-'+n+'-entry.mjs']=read('core/immersive-'+n+'-entry.mjs');
 let server='';
 server+=moduleIife('core/immersive-media.mjs','PGI_IMM_MEDIA');
 server+=moduleIife('core/immersive-upload.mjs','PGI_IMM_UPLOAD');
 server+=moduleIife('server/immersive-storage-signer.mjs','PGI_IMM_SIGNER',{'../core/immersive-upload.mjs':'PGI_IMM_UPLOAD'});
 server+=moduleIife('server/immersive-edge.mjs','PGI_IMM_DRAFT',{'../core/immersive-media.mjs':'PGI_IMM_MEDIA'});
 server+=moduleIife('server/immersive-native-edge.mjs','PGI_IMM_NATIVE',{'../core/immersive-upload.mjs':'PGI_IMM_UPLOAD','./immersive-storage-signer.mjs':'PGI_IMM_SIGNER'});
 server+=moduleIife('server/immersive-crm.mjs','PGI_IMM_CRM');
 server+=moduleIife('server/immersive-worker-adapter.mjs','PGI_IMM_RUNTIME',{'./immersive-edge.mjs':'PGI_IMM_DRAFT','./immersive-native-edge.mjs':'PGI_IMM_NATIVE','./immersive-storage-signer.mjs':'PGI_IMM_SIGNER','./immersive-crm.mjs':'PGI_IMM_CRM'});
 server+='const PGI_IMM_ASSETS='+JSON.stringify(routeAssets)+';\nconst PGI_IMM_PORTAL_PATCHES='+JSON.stringify(portalPatches)+';\n';
 server+=`const PGI_IMM_HUB=env=>({verifyPortal:()=>pgiHubVerify(env?.HUBSPOT_SERVICE_KEY),readContact:async(id,fields)=>(await pgiHubCall(env?.HUBSPOT_SERVICE_KEY,'/crm/v3/objects/contacts/'+encodeURIComponent(id)+'?properties='+encodeURIComponent(fields.join(',')))).data,patchContact:async(id,properties)=>(await pgiHubCall(env?.HUBSPOT_SERVICE_KEY,'/crm/v3/objects/contacts/'+encodeURIComponent(id),'PATCH',{properties})).data});
 let PGI_IMM_PORTAL=null,PGI_IMM_CSS=null;
 function pgiImmPortalAsset(){if(PGI_IMM_PORTAL===null){let s=new TextDecoder().decode(Uint8Array.from(atob(assets['portal.js'][1]),x=>x.charCodeAt(0)));for(const [a,b] of PGI_IMM_PORTAL_PATCHES){if(s.split(a).length!==2)throw Error('portal_anchor_changed');s=s.replace(a,b)}PGI_IMM_PORTAL=s}return PGI_IMM_PORTAL}
 function pgiImmCssAsset(){if(PGI_IMM_CSS===null)PGI_IMM_CSS=new TextDecoder().decode(Uint8Array.from(atob(assets['portal.css'][1]),x=>x.charCodeAt(0)))+'\\n'+PGI_IMM_ASSETS['/pgi-immersive-view.css'];return PGI_IMM_CSS}
 const PGI_IMM_ROUTER=PGI_IMM_RUNTIME.createImmersiveWorkerRouter({pgiCookie,pgiSession,pgiRpc,pgiSafeError,pgiJson,pgiBoundedJson,dataBase:PGI_DATA_BASE,assets:PGI_IMM_ASSETS,portalAsset:pgiImmPortalAsset,cssAsset:pgiImmCssAsset,hub:PGI_IMM_HUB});
 const PGI_IMM_PRICE_COPY=${JSON.stringify(assetsCopy.pricing)},PGI_IMM_MEDIA_COPY=${JSON.stringify(assetsCopy.media)};
 const PGI_IMM_EXPLAINER_COPY=${JSON.stringify(assetsCopy.explainer)};
 const PGI_IMM_MARKET_COPY=${JSON.stringify(JSON.parse(read('core/immersive-native-market-copy.json')))};
 const PGI_IMM_LOCAL_PRICES=${JSON.stringify(JSON.parse(read('core/immersive-native-price-map.json')).currencies)};
 const PGI_IMM_OFFER_TITLES=${JSON.stringify(JSON.parse(read('core/immersive-offer-titles.json')))};
 function pgiImmPricingBlock(l,market,currency,canPay){const c=PGI_IMM_PRICE_COPY[l]||PGI_IMM_PRICE_COPY.en,labels=PGI_IMM_OFFER_TITLES[l]||PGI_IMM_OFFER_TITLES.en,info=PGI_IMM_EXPLAINER_COPY[l]||PGI_IMM_EXPLAINER_COPY.en;const esc=pgiMetricEscape,cur=Object.hasOwn(PGI_IMM_LOCAL_PRICES,currency)?currency:'EUR',prices=PGI_IMM_LOCAL_PRICES[cur],fmt=new Intl.NumberFormat(l,{style:'currency',currency:cur});const codes=['immersive_video','immersive_360','immersive_3d','immersive_pack'];const note=canPay?'':(PGI_IMM_MARKET_COPY[l]||PGI_IMM_MARKET_COPY.en).replace('{c}',cur);return '<section class="pgi-immersive-draft"><link rel="stylesheet" href="/pgi-immersive-view.css"><h2>'+esc(c[0])+'</h2><p>'+esc(info[0])+'</p><div class="pgi-immersive-service-grid">'+codes.map((sku,i)=>'<article class="pgi-immersive-price-card"><div class="pgi-immersive-price-head"><h3>'+esc(labels[i])+'</h3><strong class="pgi-price-amount pgi-immersive-price-amount"><span class="pgi-price-number">'+esc(fmt.format(prices[sku]/100))+'</span><span class="pgi-price-tax">'+esc(pgiTaxSuffix(l))+'</span></strong></div><p>'+esc(info[i+1])+'</p></article>').join('')+'</div><p>'+esc(c[2])+'</p>'+(note?'<p class="live-muted">'+esc(note)+'</p>':'')+'<a class="gold" href="/'+esc(l)+'/?country='+esc(market)+'&amp;view=publish">'+esc(c[3])+'</a></section>'}
 function pgiImmHtmlTransform(req,u,res,env){if(!PGI_IMM_RUNTIME.immersiveEnabled(env)||req.method!=='GET'||res.status!==200||!res.headers.get('Content-Type')?.includes('text/html')||u.origin!=='https://pgi-estate.com')return res;
 const mod=u.pathname==='/moderation.html',cockpit=u.pathname==='/cockpit.html',owner=mod||['publish','account','cart'].includes(u.searchParams.get('view')),showPricing=(env?.PGI_IMMERSIVE_PREVIEW_PRICING==='1'||env?.PGI_IMMERSIVE_SALE_ENABLED==='1')&&!owner;const mc=showPricing?pgiLocalSiteContext(req,u,res):null;
 if(!mod&&!cockpit&&!owner&&!showPricing)return res;const h=PGI_IMM_RUNTIME.immersiveCsp(res.headers,env,{listing:mod,owner});h.delete('ETag');h.delete('Content-Length');const lang=u.pathname.match(/^\\/([a-z]{2})(?:[-/]|$)/)?.[1]||'fr',loc=Object.hasOwn(PGI_IMM_PRICE_COPY,lang)?lang:'en';
 const extra=(mod||cockpit)?'<link rel="stylesheet" href="/pgi-immersive-view.css"><script type="module" src="/pgi-immersive-'+(mod?'moderation':'cockpit')+'-entry.mjs"></script>':'';
 let rewrite=new HTMLRewriter();if(owner||showPricing){const rev='imm-'+${JSON.stringify(sha(portalAsset).slice(0,12))};const update=(el,attr,name)=>{try{const raw=el.getAttribute(attr);if(!raw)return;const url=new URL(raw,u.origin);if(url.origin===u.origin&&url.pathname===name){url.searchParams.set('imm',rev);el.setAttribute(attr,url.pathname+url.search+url.hash)}}catch{}};rewrite=rewrite.on('script[src]',{element(el){update(el,'src','/portal.js')}}).on('link[href]',{element(el){update(el,'href','/portal.css')}});}if(extra)rewrite=rewrite.on('head',{element(e){e.append(extra,{html:true})}});if(showPricing&&mc)rewrite=rewrite.on('#pgi-pricing-options',{element(e){e.after(pgiImmPricingBlock(loc,mc.market||mc.defaultMarket||'FR',mc.market==='FR'?'EUR':mc.currency,mc.market==='FR'&&env?.PGI_IMMERSIVE_SALE_ENABLED==='1'),{html:true})}});
 return rewrite.transform(new Response(res.body,{status:res.status,headers:h}));
 }\n`;
 s=exact(s,'export default {\n async scheduled(controller,env,ctx){return pgiProductionWorker.scheduled(controller,env,ctx)},',server+'export default {\n async scheduled(controller,env,ctx){const job=PGI_IMM_RUNTIME.syncImmersiveCrmDue(env,{hub:PGI_IMM_HUB}).catch(()=>console.warn("immersive_crm_retry"));if(ctx?.waitUntil)ctx.waitUntil(job);else await job;return pgiProductionWorker.scheduled(controller,env,ctx)},');
 s=exact(s,"const u=new URL(request.url);if(u.origin==='https://pgi-estate.com'&&u.pathname===PGI_RESEND_ENDPOINT)","const u=new URL(request.url);const imm=await PGI_IMM_ROUTER(request,env);if(imm)return imm;if(PGI_IMM_RUNTIME.immersiveEnabled(env)&&u.origin==='https://pgi-estate.com'&&u.pathname==='/catalog/listings')return pgiPublicCatalogue(request,PGI_DATA_BASE,PGI_AUTH_BASE,secure,fetch,true);if(u.origin==='https://pgi-estate.com'&&u.pathname===PGI_RESEND_ENDPOINT)");
 s=exact(s,'res=await pgiLocalSiteTransform(request,u,res);','res=await pgiLocalSiteTransform(request,u,res);res=pgiImmHtmlTransform(request,u,res,env);');
 // Cache version changes for enabled candidate assets via HTTP no-cache; the
 // globally disabled route returns original live bytes and headers unchanged.
 const cleaned=removeEuroReferenceNotices(prefix+s);
 return {source:cleaned.source,tail:cleaned.source.slice(cleaned.source.indexOf(s.slice(0,100))),summary:{originalSha:sha(original),candidateSha:sha(cleaned.source),bytes:Buffer.byteLength(cleaned.source),portalSha:cleaned.portalSha,cssSha:sha(cssAsset),locales:Object.keys(assetsCopy.pricing).length,assetCount:Object.keys(routeAssets).length}};
}
