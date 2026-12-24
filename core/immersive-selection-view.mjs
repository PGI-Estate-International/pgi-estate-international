import {IMMERSIVE_SKUS} from './immersive-media.mjs';
const types=['video','360','3d'],skus=Object.keys(IMMERSIVE_SKUS),uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function mountImmersiveSelection({doc,host,draftId,request,copy,labels,formatPrice,enabled=false,onChanged=()=>{},renewal=false,preferredSkus=[]}){
 if(!enabled||!uuid.test(draftId||'')||typeof request!=='function'||typeof formatPrice!=='function'||!Array.isArray(copy)||copy.length!==9||!Array.isArray(labels)||labels.length!==6)return null;
 const el=(tag,text)=>{const a=doc.createElement(tag);if(text!==undefined)a.textContent=text;return a},root=el('section'),body=el('div'),status=el('p');root.className='pgi-immersive-draft';status.setAttribute('role','status');root.append(el('h3',copy[0]),body,status);host.append(root);
 let busy=false,version=0;
 async function refresh(){
  const rev=++version;
  try{
   const renewalState=renewal?await request('/customer-immersive/renewal?id='+draftId,'GET'):null; const [c,state]=renewal?[renewalState.candidates,renewalState]:await Promise.all([request('/customer-immersive?id='+draftId,'GET'),request('/customer-immersive/selection?id='+draftId,'GET')]);
   if(rev!==version)return;
   if(!Array.isArray(c)||!Array.isArray(state?.items)||!Number.isSafeInteger(state.totalMinor)||state.currency!=='EUR')throw Error('invalid_state');
   const groups=types.map(k=>c.filter(x=>x.kind===k&&x.state==='approved'&&x.available===true&&x.saleEligible!==false&&uuid.test(x.id||'')));
   const selected=new Map(state.items.filter(x=>skus.includes(x.sku)).map(x=>[x.sku,x]));const cards=[];
   const order=skus.map((_,i)=>i).sort((a,b)=>Number(preferredSkus.includes(skus[b]))-Number(preferredSkus.includes(skus[a])));
   for(const i of order){
    const sku=skus[i],items=i===3?[0,1,2]:[i],previous=selected.get(sku),card=el('div'),selectors=[];card.className='pgi-immersive-draft-form';
    card.append(el('strong',labels[i]+' · '+formatPrice(IMMERSIVE_SKUS[sku],sku)));
    for(const n of items){const l=el('label',labels[n]),select=el('select');const placeholder=el('option',copy[1]);placeholder.value='';select.append(placeholder);for(const [j,g] of groups[n].entries()){const o=el('option',labels[n]+' '+(j+1)+' · '+g.provider);o.value=g.id;select.append(o)}const before=previous?.mediaIds?.find(id=>groups[n].some(g=>g.id===id));select.value=before||'';select.disabled=Boolean(previous)||!groups[n].length;l.append(select);selectors.push(select);card.append(l)}
    const button=el('button',previous?copy[3]:copy[2]);button.type='button';button.className='pgi-immersive-badge';button.disabled=!previous&&(items.some(n=>!groups[n].length)||(i===3?selected.size>0:selected.has('immersive_pack')));
    button.addEventListener('click',async()=>{if(busy)return;const mediaIds=previous?[]:selectors.map(s=>s.value);if(!previous&&mediaIds.some(id=>!uuid.test(id||''))){status.textContent=copy[1];return}
     busy=true;button.disabled=true;try{const r=await request(renewal?'/customer-immersive/renewal':'/customer-immersive/selection','POST',{id:draftId,sku,mediaIds,remove:Boolean(previous)});if(r?.sku!==sku||r.selected===Boolean(previous))throw Error('unconfirmed');await refresh();await onChanged()}catch{status.textContent=copy[8];button.disabled=false}finally{busy=false}});card.append(button);cards.push(card);
   }
   cards.push(el('strong',copy[4]+' · '+formatPrice(state.totalMinor,undefined,state.items)));if(selected.size&&!state.ready)cards.push(el('p',copy[5]));body.replaceChildren(...cards);
  }catch{status.textContent=copy[8]}
 }
 void refresh();return root;
}
