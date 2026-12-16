// Public catalogue pages are rendered on the server. No account data enters the HTML.
const PGI_PAGE_FILTERS=['country','city','postal','transaction','type','currency','minPrice','maxPrice','minArea','maxArea','rooms','maxRooms','bedrooms','maxBedrooms','energy','energyMax','amenities','sort','page','keyword','photos','days','minUnitPrice','maxUnitPrice'];
function pgiCataloguePageQuery(url){
 const inq=new URL(url).searchParams,out=new URL('https://pgi-estate.com/catalog/listings');
 for(const k of PGI_PAGE_FILTERS){if(k==='amenities')continue;const v=inq.get(k);if(v&&v!=='all')out.searchParams.set(k,v)}
 const amenities=[...new Set(inq.getAll('amenities').flatMap(x=>x.split(',')).filter(Boolean))];if(amenities.length)out.searchParams.set('amenities',amenities.join(','));
 for(const [field,key] of [['budgetMin','minPrice'],['budgetMax','maxPrice'],['unitMin','minUnitPrice'],['unitMax','maxUnitPrice']]){
  if(!inq.has(field))continue;const raw=inq.get(field);if(!raw){out.searchParams.delete(key);continue}const cur=out.searchParams.get('currency');if(!PGI_CATALOG_CURRENCIES.includes(cur)||!/^\d+(?:\.\d{1,4})?$/.test(raw)||raw.length>20)throw pgiBad();const digits=new Intl.NumberFormat('en',{style:'currency',currency:cur}).resolvedOptions().maximumFractionDigits,n=Math.round(Number(raw)*10**digits);if(!Number.isSafeInteger(n)||n<0||n>1e15)throw pgiBad();out.searchParams.set(key,String(n))
 }
 return out;
}
async function pgiCataloguePage(request,l,base,authBase,headers,engine){
 let rows={items:[],page:1,has_more:false},status=200;
 try{const u=pgiCataloguePageQuery(request.url);const res=await pgiPublicCatalogue(new Request(u.href),base,authBase,headers);status=res.status;rows=await res.json();if(!Array.isArray(rows.items))rows={items:[],page:1,has_more:false}}catch(e){status=e.status===400?400:503}
 const html=engine.renderCatalogue(l,request.url,rows,status),u=new URL(request.url),noindex=u.hostname!=='pgi-estate.com'||status!==200||!rows.items.length||u.searchParams.size>0;
 return new Response(request.method==='HEAD'?null:html,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Language':l,'Cache-Control':'public, max-age=0, must-revalidate','X-Robots-Tag':noindex?'noindex, follow':'index, follow, max-image-preview:large','Link':'<https://pgi-estate.com'+engine.cataloguePath(l)+'>; rel=canonical'}});
}
async function pgiListingSitemap(request,base,authBase,headers,engine){
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
 const u=new URL(request.url),m=/^\/sitemap-listings(?:-([1-9]\d{0,3}))?\.xml$/.exec(u.pathname);if(!m)return new Response(null,{status:404});
 const page=Number(m[1]||0);if(page>1000)return new Response(null,{status:404});
 try{const token=await pgiAnonymousJwt(authBase,fetch);const res=await pgiRpc(base,token,'pgi_sitemap_public',{p_page:page});if(!res.ok)throw Error('sitemap');const data=await res.json();const head='<?xml version="1.0" encoding="UTF-8"?>',ns='http://www.sitemaps.org/schemas/sitemap/0.9';let xml;
 if(page===0){const count=Number(data.count);if(!Number.isSafeInteger(count)||count<0)throw Error('count');xml=head+'<sitemapindex xmlns="'+ns+'"><sitemap><loc>https://pgi-estate.com/sitemap.xml</loc></sitemap>'+Array.from({length:Math.min(1000,Math.ceil(count/1000))},(_,i)=>'<sitemap><loc>https://pgi-estate.com/sitemap-listings-'+(i+1)+'.xml</loc></sitemap>').join('')+'</sitemapindex>'}
 else{if(!Array.isArray(data.items)||!data.items.length)return new Response(null,{status:404,headers:{'Cache-Control':'public,max-age=60'}});xml=head+'<urlset xmlns="'+ns+'" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+(page===1?engine.cataloguePaths().map(path=>'<url><loc>https://pgi-estate.com'+path+'</loc></url>').join(''):'')+data.items.filter(x=>pgiIdValid(x.id)).map(x=>'<url><loc>https://pgi-estate.com/listing/'+x.id+'/</loc>'+(typeof x.published_at==='string'&&/^\d{4}-\d{2}-\d{2}/.test(x.published_at)?'<lastmod>'+x.published_at.slice(0,10)+'</lastmod>':'')+(Array.isArray(x.photo_slots)?[...new Set(x.photo_slots)].filter(n=>Number.isInteger(n)&&n>=1&&n<=10).map(n=>'<image:image><image:loc>https://pgi-estate.com/listing-photo/'+x.id+'/'+n+'.webp</image:loc></image:image>').join(''):'')+'</url>').join('')+'</urlset>'}
 return new Response(request.method==='HEAD'?null:xml,{headers:{...headers,'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public,max-age=300'}})
 }catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
}
