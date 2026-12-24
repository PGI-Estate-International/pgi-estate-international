import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {pgiParseGuideData,pgiCreateGuideEngine} from './seo-guides.mjs';

test('localized menus keep signup immediately after account without duplication',async()=>{
 const read=path=>readFile(new URL(path,import.meta.url),'utf8');
 const texts=await Promise.all(['west','central','north','east'].map(x=>read('./seo-guides-'+x+'.txt')));
 const locales=JSON.parse(await read('./public-locales.json')),market=JSON.parse(await read('./local-market-copy.json'));
 const engine=pgiCreateGuideEngine(pgiParseGuideData(texts,await read('./seo-guide-ui.txt'),locales,market));
 for(const l of Object.keys(locales)){
  const drawer=engine.render(l,0).split('id="pgi-site-drawer"')[1].split('</dialog>')[0];
  const links=[...drawer.matchAll(/<a href="([^"]+)"[^>]*>(.*?)<\/a>/g)];
  assert.match(links[0][1],/view=account/,l);assert.match(links[1][1],/view=signup/,l);
  assert.equal(links.filter(x=>x[1].includes('view=signup')).length,1,l);
 }
});
