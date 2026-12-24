import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {mountImmersivePreferences,immersiveOptionDetails} from './immersive-portal-entry.mjs';
class El{constructor(t){this.tagName=t;this.children=[];this.handlers={};this.checked=false;}append(...els){this.children.push(...els)}setAttribute(k,v){this[k]=v}addEventListener(k,v){this.handlers[k]=v}check(v){this.checked=v;this.handlers.change()}}
const doc={createElement:t=>new El(t)};
const read=n=>JSON.parse(readFileSync(new URL(n,import.meta.url)));
const copy={media:read('./immersive-copy.json'),draft:read('./immersive-draft-copy.json'),pricing:read('./immersive-pricing-copy.json'),explainer:read('./immersive-explainer-copy.json'),market:read('./immersive-native-market-copy.json')};
globalThis.fetch=async()=>Response.json(copy);
const offers={immersive_video:290,immersive_360:490,immersive_3d:690,immersive_pack:990};
for(const l of Object.keys(copy.media))test('optional independent choices '+l,async()=>{
 const host=new El('fieldset'),calls=[],details=await immersiveOptionDetails(l);
 const fields=mountImmersivePreferences({doc,host,details,offers,formatPrice:(n)=>String(n),onChange:a=>calls.push(a)});
 const [v,s,d,p]=[...fields.values()];assert.ok(details.choice&&details.afterSave);assert.equal(fields.size,4);assert.equal([...fields.values()].some(x=>x.checked),false);assert.equal(calls.length,0);
 v.check(true);assert.deepEqual(calls.at(-1),['immersive_video']);s.check(true);assert.deepEqual(calls.at(-1),['immersive_video','immersive_360']);p.check(true);assert.deepEqual(calls.at(-1),['immersive_pack']);assert.equal(v.checked||s.checked||d.checked,false);d.check(true);assert.deepEqual(calls.at(-1),['immersive_3d']);assert.equal(p.checked,false);d.check(false);assert.deepEqual(calls.at(-1),[]);
 assert.deepEqual(host.children[2].children.map(r=>r.children[2].textContent),['290','490','690','990']);assert.deepEqual(host.children[2].children.map(r=>r.children[3].textContent),copy.explainer[l].slice(1));assert.equal(host.children[2].children[0].children[0]['aria-label'],copy.media[l][0]+' 290');
});
