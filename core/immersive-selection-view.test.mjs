import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountImmersiveSelection} from './immersive-selection-view.mjs';
const copy=JSON.parse(readFileSync(new URL('./immersive-selection-copy.json',import.meta.url))),labels=JSON.parse(readFileSync(new URL('./immersive-copy.json',import.meta.url))),id='12345678-1234-1234-1234-123456789abc',media='12345678-1234-1234-1234-123456789abd';
class El{constructor(t){this.tagName=t;this.children=[];this.handlers={}}append(...els){this.children.push(...els)}replaceChildren(...els){this.children=els}setAttribute(){}addEventListener(k,v){this.handlers[k]=v}}
const doc={createElement:t=>new El(t)};
test('30 localized option sets and hidden by default',()=>{assert.equal(Object.keys(copy).length,30);for(const l of Object.keys(labels))assert.equal(copy[l].length,9);const host=new El('div');assert.equal(mountImmersiveSelection({doc,host,draftId:id,request:async()=>{},copy:copy.fr,labels:labels.fr,formatPrice:x=>x}),null);assert.equal(host.children.length,0)});
test('approved media only, pack overlap and confirmed server selection',async()=>{
 const host=new El('div');let selected=false,calls=[];const request=async(path,method,p)=>{calls.push([path,method,p]);if(method==='POST'){selected=true;return {sku:p.sku,selected:true}}if(path.includes('/selection'))return {items:selected?[{sku:'immersive_video',mediaIds:[media]}]:[],totalMinor:selected?290:0,currency:'EUR',ready:false};return [{id:media,kind:'video',provider:'native',state:'approved',available:true},{id,kind:'360',provider:'kuula',state:'pending',available:false}]};
 const root=mountImmersiveSelection({doc,host,draftId:id,request,copy:copy.fr,labels:labels.fr,formatPrice:x=>(x/100).toFixed(2),enabled:true});await new Promise(r=>setImmediate(r));const cards=root.children[1].children;assert.equal(cards[1].children.at(-1).disabled,true);assert.equal(cards[3].children.at(-1).disabled,true);const sel=cards[0].children[1].children[0];sel.value=media;await cards[0].children.at(-1).handlers.click();assert.equal(calls.find(x=>x[1]==='POST')[2].sku,'immersive_video');assert.equal(root.children[1].children[3].children.at(-1).disabled,true);
});
test('approved native media without verified fallback cannot be selected, but direct link remains selectable',async()=>{
 const host=new El('div');const request=async(path)=>path.includes('/selection')?{items:[],totalMinor:0,currency:'EUR',ready:false}:[{id:media,kind:'video',provider:'native',state:'approved',available:true,saleEligible:false},{id,kind:'video',provider:'youtube',state:'approved',available:true,saleEligible:true}];
 const root=mountImmersiveSelection({doc,host,draftId:id,request,copy:copy.fr,labels:labels.fr,formatPrice:x=>x,enabled:true});await new Promise(r=>setImmediate(r));const choices=root.children[1].children[0].children[1].children[0].children;assert.equal(choices.length,2);assert.equal(choices[1].value,id);
});
