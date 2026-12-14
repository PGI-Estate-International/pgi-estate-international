import test from 'node:test';
import assert from 'node:assert/strict';
import {GEO_COUNTRIES,geoChooseLocale,geoLandingLocale,GEO_COOKIE} from './geo-locale.mjs';
import {MARKET_COUNTRIES,MARKET_LANGUAGES} from './market-scope.mjs';
const supported=new Set(MARKET_LANGUAGES);
const choose=(country,acceptLanguage='en-US',cookie='',explicit=null)=>geoChooseLocale({country,acceptLanguage,cookie,explicit},supported);
test('all 43 approved countries have a supported default locale',()=>{
 assert.deepEqual(Object.keys(GEO_COUNTRIES).sort(),[...MARKET_COUNTRIES].sort());
 for(const c of MARKET_COUNTRIES)assert.equal(choose(c,'zz'),GEO_COUNTRIES[c][0],c);
});
test('Spain, Portugal, Italy, Israel and other markets take priority over browser language',()=>{
 for(const [country,lang] of Object.entries({ES:'es',PT:'pt',IT:'it',IL:'he',DE:'de',BR:'pt',MX:'es',FR:'fr',AU:'en',PL:'pl'}))assert.equal(choose(country),lang,country);
});
test('multilingual countries respect eligible browser preference',()=>{
 assert.equal(choose('CH','it-CH,en;q=0.8'),'it');assert.equal(choose('CA','fr-CA,en;q=0.7'),'fr');assert.equal(choose('BE','en;q=1,fr;q=0.8,nl;q=0.9'),'nl');assert.equal(choose('FI','sv-FI'),'sv');
});
test('explicit and saved preferences override location, unsupported values do not',()=>{
 assert.equal(choose('ES','en',GEO_COOKIE+'=fr'),'fr');assert.equal(choose('ES','en',GEO_COOKIE+'=fr','he'),'he');assert.equal(choose('ES','en',GEO_COOKIE+'=zh','ja'),'es');assert.equal(choose('ES','en',GEO_COOKIE+'=https://example.com'),'es');
});
test('unknown locations fall back to weighted supported browser languages then English',()=>{
 assert.equal(choose('XX','ja,fr;q=0.5,de;q=0.9'),'de');assert.equal(choose('ID','id,iw;q=0.7'),'he');assert.equal(choose('XX','zh,es;q=0'),'en');assert.equal(choose('constructor','no'),'nb');
});
const nav={'sec-fetch-mode':'navigate','sec-fetch-dest':'document','accept':'text/html','accept-language':'en-US'};
function req(path='/',headers=nav,method='GET',country='ES'){const r=new Request('https://pgi-estate.com'+path,{method,headers});Object.defineProperty(r,'cf',{value:{country}});return r}
test('only the language-neutral first navigation is localized',()=>{
 assert.equal(geoLandingLocale(req(),supported),'es');assert.equal(geoLandingLocale(req('/?lang=fr'),supported),'fr');assert.equal(geoLandingLocale(req('/he/'),supported),null);assert.equal(geoLandingLocale(req('/sitemap.xml'),supported),null);assert.equal(geoLandingLocale(req('/api/v1/health'),supported),null);assert.equal(geoLandingLocale(req('/',{}),supported),null);assert.equal(geoLandingLocale(req('/',nav,'HEAD'),supported),null);assert.equal(geoLandingLocale(req('/',nav,'POST'),supported),null);
});
test('untrusted incoming geographic headers are ignored',()=>{
 const r=new Request('https://pgi-estate.com/',{headers:{...nav,'CF-IPCountry':'ES'}});assert.equal(geoLandingLocale(r,supported),'en');
});

test('localized root is a non-cacheable HTML response, not a redirect',async()=>{
 const {geoRootResponse}=await import('./geo-locale.mjs');
 const r=geoRootResponse('<html lang="es" data-locale="es"><link rel="canonical" href="https://pgi-estate.com/es/"><meta property="og:url" content="https://pgi-estate.com/es/"><h1>Encuentre su propiedad</h1></html>','es',{'X-Content-Type-Options':'nosniff'});
 assert.equal(r.status,200);assert.equal(r.headers.get('Location'),null);assert.equal(r.headers.get('Content-Language'),'es');assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff');const body=await r.text();assert.match(body,/data-geo-locale="es"/);assert.match(body,/<link rel="canonical" href="https:\/\/pgi-estate\.com\/">/);assert.match(body,/Encuentre su propiedad/);assert.throws(()=>geoRootResponse('bad','es',{}));
});
