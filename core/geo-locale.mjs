// Country-first discovery on the language-neutral home page only.
// Locale paths remain explicitly addressable; no nationality/access filtering.
// Country is Cloudflare's approximate request.cf.country, never a user header.
export const GEO_COUNTRIES=Object.freeze({
 AD:['ca'],AT:['de'],AU:['en'],BE:['nl','fr','de'],BG:['bg'],BR:['pt'],CA:['en','fr'],CH:['de','fr','it','rm'],CY:['el'],CZ:['cs'],DE:['de'],DK:['da'],EE:['et'],ES:['es'],FI:['fi','sv'],FR:['fr'],GB:['en'],GR:['el'],HR:['hr'],HU:['hu'],IE:['en','ga'],IL:['he'],IS:['is'],IT:['it'],LI:['de'],LT:['lt'],LU:['lb','fr','de'],LV:['lv'],MC:['fr'],MT:['mt','en'],MX:['es'],NL:['nl'],NO:['nb'],NZ:['en'],PL:['pl'],PT:['pt'],RO:['ro'],SE:['sv'],SI:['sl'],SK:['sk'],SM:['it'],US:['en'],VA:['it']
});
export const GEO_COOKIE='__Host-pgi-locale';
function geoLanguageTag(tag,supported){
 if(typeof tag!=='string')return null;
 const base=tag.trim().toLowerCase().split('-')[0];
 const alias={iw:'he',no:'nb',nn:'nb'}[base]||base;
 return supported.has(alias)?alias:null;
}
function geoBrowserLanguages(header,supported){
 return String(header||'').slice(0,2048).split(',').map((item,i)=>{
  const [tag,...params]=item.trim().split(';');
  const qparam=params.find(p=>p.trim().startsWith('q='));
  const q=qparam===undefined?1:Number(qparam.trim().slice(2));
  return {locale:geoLanguageTag(tag,supported),q,i};
 }).filter(x=>x.locale&&Number.isFinite(x.q)&&x.q>0&&x.q<=1).sort((a,b)=>b.q-a.q||a.i-b.i).map(x=>x.locale);
}
export function geoChooseLocale({country,acceptLanguage,cookie,explicit},supported){
 const direct=geoLanguageTag(explicit,supported);if(direct)return direct;
 const pref=String(cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(GEO_COOKIE+'='));
 const stored=pref?.slice(GEO_COOKIE.length+1);if(supported.has(stored))return stored;
 const browser=geoBrowserLanguages(acceptLanguage,supported);
 const candidates=Object.hasOwn(GEO_COUNTRIES,country)?GEO_COUNTRIES[country].filter(x=>supported.has(x)):[];
 // A multilingual market uses the visitor's preference among that country's languages.
 // Spain defaults to Spanish even when the browser is set to English.
 return browser.find(x=>candidates.includes(x))||candidates[0]||browser[0]||(supported.has('en')?'en':[...supported][0]);
}
export function geoLandingLocale(request,supported){
 const url=new URL(request.url);
 if(request.method!=='GET'||url.pathname!=='/')return null;
 // The x-default page remains directly crawlable; never redirect explicit localized URLs.
 if(request.headers.get('sec-fetch-mode')!=='navigate'||request.headers.get('sec-fetch-dest')!=='document')return null;
 if(!String(request.headers.get('accept')||'').includes('text/html'))return null;
 return geoChooseLocale({country:request.cf?.country,acceptLanguage:request.headers.get('accept-language'),cookie:request.headers.get('cookie'),explicit:url.searchParams.get('lang')},supported);
}
// Serve the already translated HTML on the neutral URL, without redirecting.
// The separate localized page keeps its own canonical URL and SEO metadata.
export function geoRootResponse(html,locale,secure){
 const canonical='https://pgi-estate.com/'+locale+'/';
 const attr='data-locale="'+locale+'"';
 if(!html.includes(attr)||!html.includes('<link rel="canonical" href="'+canonical+'">'))throw Error('invalid_geo_template');
 const body=html.replace(attr,'data-geo-locale="'+locale+'"')
   .replace('<link rel="canonical" href="'+canonical+'">','<link rel="canonical" href="https://pgi-estate.com/">')
   .replace('<meta property="og:url" content="'+canonical+'">','<meta property="og:url" content="https://pgi-estate.com/">');
 return new Response(body,{status:200,headers:{...secure,'Content-Type':'text/html; charset=utf-8','Content-Language':locale,'Cache-Control':'private, no-store','Vary':'Accept-Language, Cookie, Sec-Fetch-Mode, Sec-Fetch-Dest','Link':'<https://pgi-estate.com/>; rel=canonical'}});
}
