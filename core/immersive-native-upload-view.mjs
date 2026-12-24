import {inspectMp4Prefix,MAX_VIDEO_BYTES,MAX_VIDEO_HEADER} from './immersive-upload.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function validPost(t,storageOrigin,bucket){
 try{const u=new URL(t.url),o=new URL(storageOrigin);return t.method==='POST'&&uuid.test(t.assetId)&&o.protocol==='https:'&&/^br-[a-z0-9-]+\.storage\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(o.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash&&u.origin===o.origin&&u.pathname==='/'+bucket&&t.fields?.key==='staged/'+t.assetId+'.mp4'&&t.fields?.['Content-Type']==='video/mp4'&&Object.keys(t.fields).every(k=>['key','Content-Type','X-Amz-Algorithm','X-Amz-Credential','X-Amz-Date','Policy','X-Amz-Signature'].includes(k))}catch{return false}
}
export async function uploadNativeMedia({file,draftId,rights,request,storageOrigin,bucket,fetcher=fetch}){
 if(!file||file.type!=='video/mp4'||!Number.isSafeInteger(file.size)||file.size<32||file.size>MAX_VIDEO_BYTES||rights!==true||!uuid.test(draftId))throw Error('unsupported_video');
 // Local bounded validation is for UX only; the server checks the checked copy independently.
 const prefix=new Uint8Array(await file.slice(0,MAX_VIDEO_HEADER).arrayBuffer()),info=inspectMp4Prefix(prefix,file.size);
 const t=await request('/customer-immersive/upload','POST',{draftId,bytes:file.size,duration:Math.ceil(info.durationSeconds),rights:true});
 if(!validPost(t,storageOrigin,bucket))throw Error('invalid_ticket');
 const data=new FormData();for(const [k,v] of Object.entries(t.fields))data.append(k,v);data.append('file',file,'video.mp4');
 const r=await fetcher(t.url,{method:'POST',body:data,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});if(!r.ok)throw Error('upload_failed');
 const done=await request('/customer-immersive/complete','POST',{assetId:t.assetId});if(!uuid.test(done?.id||'')||done.state!=='pending')throw Error('review_required');return done;
}
export function mountNativeUpload({doc,host,draftId,copy,rightsCopy,fallbackCopy,request,storageOrigin,bucket,enabled=false,onSaved=()=>{}}){
 if(!enabled||!Array.isArray(copy)||copy.length!==9||typeof rightsCopy!=='string'||!uuid.test(draftId||'')||!storageOrigin||!bucket)return null;
 const el=(tag,text)=>{const a=doc.createElement(tag);if(text!==undefined)a.textContent=text;return a},root=el('section'),file=el('input'),rights=el('input'),label=el('label',copy[6]),rlabel=el('label',rightsCopy),b=el('button',copy[7]),status=el('p');root.className='pgi-immersive-draft';file.type='file';file.accept='video/mp4';rights.type='checkbox';b.type='button';b.className='pgi-immersive-badge';status.setAttribute('role','status');label.append(file);rlabel.append(rights);root.append(label,rlabel,b,status);if(typeof fallbackCopy==='string')root.append(el('p',fallbackCopy));host.append(root);
 let busy=false;b.addEventListener('click',async()=>{if(busy)return;busy=true;b.disabled=true;try{const done=await uploadNativeMedia({file:file.files?.[0],draftId,rights:rights.checked,request,storageOrigin,bucket});file.value='';rights.checked=false;status.textContent='✓';await onSaved(done)}catch{status.textContent=copy[8]}finally{busy=false;b.disabled=false}});
 return root;
}
