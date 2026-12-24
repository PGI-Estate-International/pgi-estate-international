import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('./immersive-portal-patch.mjs',import.meta.url),'utf8');
const a=src.indexOf('const PGI_IMMERSIVE_CART_PRICES='),b=src.indexOf(' async function pgiImmersiveEdit',a);assert.ok(a>=0&&b>a);
class El{constructor(tag,txt,cls){this.tagName=tag;this.textContent=txt;this.className=cls;this.children=[];this.attributes={};this.isConnected=true;}append(...x){this.children.push(...x)}setAttribute(k,v){this.attributes[k]=v}}
let calls=[],refresh=0,metrics=[],message=[],mode='ok';
const c=vm.createContext({Object,lang:'fr',PGI_CART_REMOVE:{fr:'Retirer'},e:(...a)=>new El(...a),pgiTrashButton:(id,cb)=>Object.assign(new El('button',undefined,'pgi-cart-trash'),{cb,disabled:false}),customerRequest:async(path,method,p)=>{calls.push({path,method,p});if(mode==='error')throw Error('server error');return {sku:p.sku,selected:mode==='ok'?false:true}},pgiCartScreen:async(initial,track)=>{assert.equal(initial,null);assert.equal(track,false);refresh++},pgiPrivateSend:(...args)=>metrics.push(args),pgiCartText:()=>({removed:'Retiré'}),say:x=>message.push(x),t:k=>k,pgiImmersiveEntry:async()=>({immersiveSkuLabel:async(l,sku)=>({immersive_video:'Vidéo',immersive_pack:'Pack visite immersive'})[sku]})});
vm.runInContext(src.slice(a,b)+';this.line=pgiImmersiveCartLine',c);
assert.equal(c.line('draft','unknown','1 €'),null);
for(const [id,sku,price,renewal] of [['draft-1','immersive_video','2,90 €',false],['quote-1','immersive_pack','9,90 €',true]]){
 const row=c.line(id,sku,price,renewal);assert.equal(row.className,'pgi-cart-line');assert.equal(row.children[1].textContent,price);const rm=row.children[2];assert.equal(rm.className,'pgi-cart-trash');await new Promise(r=>setImmediate(r));assert.equal(rm.attributes['aria-label'],'Retirer · '+row.children[0].textContent);
 await Promise.all([rm.cb(),rm.cb()]);const call=calls.at(-1);assert.equal(call.path,renewal?'/customer-immersive/renewal':'/customer-immersive/selection');assert.equal(call.method,'POST');assert.equal(JSON.stringify(call.p),JSON.stringify({id,sku,mediaIds:[],remove:true}));assert.equal(rm.disabled,true);
}
assert.equal(calls.length,2);assert.equal(refresh,2);assert.equal(metrics.length,2);assert.equal(message.at(-1),'Retiré');
for(const m of ['error','unconfirmed']){mode=m;const row=c.line('draft-2','immersive_video','2,90 €');await row.children[2].cb();assert.equal(row.children[2].disabled,false);assert.equal(message.at(-1),'serverError');assert.equal(refresh,2);assert.equal(metrics.length,2)}
console.log('Verified existing cart row/trash, publication + renewal, confirmed server removal, double click, error and unconfirmed response. No local or payment mutation.');
