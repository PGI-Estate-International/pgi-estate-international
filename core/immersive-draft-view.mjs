import {parseMedia} from './immersive-media.mjs';
const kinds=['video','360','3d'];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
// In account/draft editor only, after validating ownership via API. The individual
// options are not charged here. Existing cart integration is a separate verified step.
export function mountImmersiveDraft({doc,host,draftId,mediaCopy,copy,request,enabled=false,onSaved=()=>{},preferredKind='video'}){
 if(enabled!==true||!uuid.test(draftId||'')||!Array.isArray(copy)||copy.length!==10||!Array.isArray(mediaCopy)||mediaCopy.length!==6||typeof request!=='function')return null;
 const create=(tag,text,klass)=>{const a=doc.createElement(tag);if(text!==undefined)a.textContent=text;if(klass)a.className=klass;return a};
 const root=create('section',undefined,'pgi-immersive-draft');root.append(create('h3',copy[0]),create('p',copy[9]));
 const body=create('div'),form=create('div',undefined,'pgi-immersive-draft-form'),sel=create('select');sel.required=true;
 for(const [i,k] of kinds.entries()){let o=create('option',mediaCopy[i]);o.value=k;sel.append(o)}
 const link=create('input');link.type='url';link.required=true;link.maxLength=700;link.autocomplete='off';const duration=create('input');duration.type='number';duration.min='1';duration.max='60';duration.step='1';duration.value='30';duration.required=true;
 const rights=create('input');rights.type='checkbox';rights.required=true;
 const label=(title,input)=>{const l=create('label');l.append(create('span',title),input);return l};
 const durationLabel=label(copy[2],duration);const rightLabel=label(copy[3],rights);const submit=create('button',copy[4]);submit.type='button';submit.className='pgi-immersive-badge';
 const status=create('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const sync=()=>{const v=sel.value==='video';durationLabel.hidden=!v;duration.disabled=!v;duration.required=v};sel.addEventListener('change',sync);sel.value=kinds.includes(preferredKind)?preferredKind:'video';sync();
 form.append(label(copy[0],sel),label(copy[1],link),durationLabel,rightLabel,submit,status);root.append(form,body);host.append(root);
 async function refresh(){try{const rows=await request('/customer-immersive?id='+encodeURIComponent(draftId),'GET');if(!Array.isArray(rows))throw Error('invalid') ;const list=create('ul');for(const r of rows.slice(0,36)){if(!kinds.includes(r?.kind)||!['pending','approved','rejected'].includes(r.state))continue;const i=kinds.indexOf(r.kind),j={pending:5,approved:6,rejected:7}[r.state];list.append(create('li',mediaCopy[i]+' · '+copy[j]))}body.replaceChildren(list)}catch{status.textContent=copy[8]}}
 let busy=false;submit.addEventListener('click',async ev=>{ev.preventDefault();if(busy)return;try{const kind=sel.value;const sec=kind==='video'?Number(duration.value):null;parseMedia(kind,link.value.trim());if(!rights.checked||kind==='video'&&(!Number.isInteger(sec)||sec<1||sec>60))throw Error('invalid');busy=true;submit.disabled=true;const res=await request('/customer-immersive','POST',{id:draftId,kind,url:link.value.trim(),rights:true,duration:sec});if(!res||!['pending','approved'].includes(res.state))throw Error('invalid');status.textContent=copy[res.state==='approved'?6:5];link.value='';rights.checked=false;await refresh();await onSaved()}catch{status.textContent=copy[8]}finally{busy=false;submit.disabled=false}});
 void refresh();return root;
}
