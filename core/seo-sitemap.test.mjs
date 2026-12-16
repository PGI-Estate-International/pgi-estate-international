import test from 'node:test';
import assert from 'node:assert/strict';
import {localizedSitemap} from './seo-sitemap.mjs';
import {pgiPublicQuery} from './catalog-edge.mjs';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
test('each localized group has reciprocal hreflang and a single canonical sitemap entry',()=>{
 const guides={'/fr/guides/achat/':{l:'fr',i:0},'/en/guides/buy/':{l:'en',i:0},'/fr/guides/location/':{l:'fr',i:1}};
 const input={languages:['fr','en'],guidePaths:Object.keys(guides),matchGuide:p=>({...guides[p],canonical:p})};
 const xml=localizedSitemap(input);
 const entries=[...xml.matchAll(/<url><loc>(.*?)<\/loc>(.*?)<\/url>/g)];
 assert.equal(entries.length,7);
 const group=entries.filter(x=>x[1].endsWith('/achat/')||x[1].endsWith('/buy/'));
 assert.equal(group.length,2);
 assert.equal(group[0][2],group[1][2]);
 assert.match(group[0][2],/hreflang="x-default"/);
 assert.doesNotMatch(entries.find(x=>x[1].endsWith('/location/'))[2],/hreflang="en"/);
 assert.throws(()=>localizedSitemap({...input,guidePaths:[...input.guidePaths,input.guidePaths[0]]}),/duplicate/);
});
test('public search supports monthly shared rentals and nightly short stays',()=>{
 for(const t of ['colocation','short_stay']){
  const {target}=pgiPublicQuery('https://pgi-estate.com/catalog/listings?transaction='+t,'https://api.example.test');
  assert.equal(target.searchParams.get('transaction_type'),'eq.'+t);
 }
});
test('public listing sitemap includes only validated and deduplicated image slots',async()=>{
 const src=await readFile(new URL('./catalogue-pages-edge.mjs',import.meta.url),'utf8');
 const id='aabbccdd-1234-1234-1234-aabbccddeeff';
 const ctx={URL,Request,Response,pgiAnonymousJwt:async()=>'',pgiRpc:async()=>new Response(JSON.stringify({items:[{id,published_at:'2026-12-15T00:00:00Z',photo_slots:[1,1,2,0,11,'3']},{id:'invalid',photo_slots:[1]}]})),pgiIdValid:x=>x===id,fetch:()=>{}};
 vm.createContext(ctx);vm.runInContext(src+'\nthis.listingSitemap=pgiListingSitemap;',ctx);
 const r=await ctx.listingSitemap(new Request('https://pgi-estate.com/sitemap-listings-1.xml'),'','',{}, {cataloguePaths:()=>[]});
 assert.equal(r.status,200);const xml=await r.text();
 assert.match(xml,/xmlns:image="http:\/\/www.google.com\/schemas\/sitemap-image\/1.1"/);
 assert.equal((xml.match(/<image:image>/g)||[]).length,2);
 assert.ok(xml.includes('/listing-photo/'+id+'/1.webp'));assert.ok(xml.includes('/listing-photo/'+id+'/2.webp'));assert.ok(!xml.includes('invalid'));
});
