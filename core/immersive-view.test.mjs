import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {mountImmersiveViewer,mountImmersiveCardBadge} from './immersive-view.mjs';
const copy=JSON.parse(readFileSync(new URL('./immersive-copy.json',import.meta.url)));const languages='fr en it es pt de nl pl el he sv ro cs sk da fi nb is hu bg hr sl et lv lt ca mt ga lb rm'.split(' ');
class El{constructor(tag,doc){this.tagName=tag;this.doc=doc;this.children=[];this.handlers={};this.open=false;this.attrs={}}append(...els){for(const x of els){x.parent=this;this.children.push(x)}}setAttribute(k,v){this.attrs[k]=v}addEventListener(k,v){this.handlers[k]=v}remove(){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}focus(){this.doc.focused=this}showModal(){this.open=true}close(){this.open=false;this.handlers.close?.()}click(){this.handlers.click?.()}}
function stub(){let doc={created:[],createElement(tag){let e=new El(tag,doc);doc.created.push(e);return e}};return {doc,host:doc.createElement('div')}}
const media=[{kind:'video',provider:'youtube',providerId:'AbCdEfG1234'},{kind:'360',provider:'kuula',providerId:'abc12'},{kind:'3d',provider:'matterport',providerId:'Zh14WDtkjdC'}];
for(const lang of languages)test('localized viewer no network until click '+lang,()=>{assert.equal(copy[lang].length,6);const {doc,host}=stub();const root=mountImmersiveViewer({doc,host,media,copy:copy[lang]});assert.ok(root);assert.equal(doc.created.filter(x=>x.tagName==='iframe').length,0);root.children[0].click();let f=doc.created.find(x=>x.tagName==='iframe');assert.match(f.src,/youtube-nocookie/);assert.equal(root.children[3].children[1].children.length,1);root.children[3].close();assert.equal(root.children[3].children[1].children.length,0);assert.equal(doc.focused,root.children[0]);const badge=mountImmersiveCardBadge({doc,host,media,copy:copy[lang]});assert.equal(badge.textContent,copy[lang].slice(0,3).join(' · '));});
test('no badge or viewer for no media and reject unsafe descriptors',()=>{let {doc,host}=stub();for(const media of [[],[{kind:'video',provider:'youtube',providerId:'<script>'}]]){assert.equal(mountImmersiveViewer({doc,host,media,copy:copy.fr}),null);assert.equal(mountImmersiveCardBadge({doc,host,media,copy:copy.fr}),null)}assert.equal(host.children.length,0)});
test('native private video only requests a ticket and constructs a video after click',async()=>{
 const {doc,host}=stub();const id='12345678-1234-1234-1234-123456789abc',storageOrigin='https://br-test.storage.c-1.eu-central-1.aws.neon.tech',bucket='pgi-immersive-private';let requests=0;
 const root=mountImmersiveViewer({doc,host,copy:copy.fr,media:[{kind:'video',provider:'native',providerId:id}],storageOrigin,bucket,nativeTicket:async()=>{requests++;return {url:storageOrigin+'/'+bucket+'/checked/'+id+'.mp4?X-Amz-Expires=60&X-Amz-Signature='+'1'.repeat(64)}}});
 assert.equal(requests,0);assert.equal(doc.created.filter(x=>x.tagName==='video').length,0);
 root.children[0].click();await new Promise(r=>setImmediate(r));assert.equal(requests,1);assert.equal(doc.created.filter(x=>x.tagName==='video').length,1);root.children[1].close();assert.equal(root.children[1].children[1].children.length,0);
});
test('native ticket from a different host never loads',async()=>{
 const {doc,host}=stub();const id='12345678-1234-1234-1234-123456789abc';
 const root=mountImmersiveViewer({doc,host,copy:copy.fr,media:[{kind:'video',provider:'native',providerId:id}],storageOrigin:'https://br-test.storage.c-1.eu-central-1.aws.neon.tech',bucket:'pgi-immersive-private',nativeTicket:async()=>({url:'https://outside.invalid/checked/'+id+'.mp4'})});
 root.children[0].click();await new Promise(r=>setImmediate(r));assert.equal(doc.created.filter(x=>x.tagName==='video').length,0);
});
test('native budget failure falls back to the verified same-video link only after click',async()=>{
 const {doc,host}=stub();const id='12345678-1234-1234-1234-123456789abc';let requested=0;const media=[{kind:'video',provider:'native',providerId:id,fallbackProviderId:'AbCdEfG1234'}];
 const root=mountImmersiveViewer({doc,host,copy:copy.fr,media,storageOrigin:'https://br-test.storage.c-1.eu-central-1.aws.neon.tech',bucket:'pgi-immersive-private',nativeTicket:async()=>{requested++;throw Error('quota')}});
 assert.equal(requested,0);assert.equal(doc.created.filter(x=>x.tagName==='iframe').length,0);root.children[0].click();await new Promise(r=>setImmediate(r));assert.equal(requested,1);const iframe=doc.created.find(x=>x.tagName==='iframe');assert.match(iframe.src,/youtube-nocookie\.com\/embed\/AbCdEfG1234/);assert.match(iframe.src,/autoplay=0/);root.children[1].close();assert.equal(root.children[1].children[1].children.length,0);
});
test('fallback survives no native config and never accepts arbitrary destination',async()=>{
 const id='12345678-1234-1234-1234-123456789abc';
 for(const [fallbackProviderId,allowed] of [['AbCdEfG1234',true],['https://evil.invalid',false]]){const {doc,host}=stub();const root=mountImmersiveViewer({doc,host,copy:copy.fr,media:[{kind:'video',provider:'native',providerId:id,fallbackProviderId}]});if(!allowed){assert.equal(root,null);continue}root.children[0].click();await new Promise(r=>setImmediate(r));assert.ok(doc.created.some(x=>x.tagName==='iframe'))}
});

test('paid pack public descriptor order: all 3 controls independently open and close without preload',()=>{
 const {doc,host}=stub();const pack=[{kind:'360',provider:'kuula',providerId:'QATest360'},{kind:'3d',provider:'matterport',providerId:'QATest3D1'},{kind:'video',provider:'youtube',providerId:'QATest00001'}];
 const root=mountImmersiveViewer({doc,host,media:pack,copy:copy.fr});const dlg=root.children[3],panel=dlg.children[1];
 assert.deepEqual(root.children.slice(0,3).map(x=>x.textContent),[copy.fr[1],copy.fr[2],copy.fr[0]]);
 assert.equal(doc.created.filter(x=>x.tagName==='iframe').length,0);
 const domains=['kuula.co','my.matterport.com','www.youtube-nocookie.com'];
 for(const [i,domain] of domains.entries()){root.children[i].click();assert.equal(panel.children.length,1);const iframe=panel.children[0];assert.equal(new URL(iframe.src).hostname,domain);assert.equal(dlg.open,true);dlg.close();assert.equal(panel.children.length,0);assert.equal(doc.focused,root.children[i]);}
 const badge=mountImmersiveCardBadge({doc,host,media:pack,copy:copy.fr});assert.equal(badge.textContent,[copy.fr[1],copy.fr[2],copy.fr[0]].join(' · '));
});
