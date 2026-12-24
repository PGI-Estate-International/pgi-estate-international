import {mediaEmbed,validMediaDescriptor} from './immersive-media.mjs';
const kinds=['video','360','3d'];
// The signed private-storage URL is fetched exclusively on an explicit click.
// Its origin and exact object path must match the configured isolated store.
export function validNativeViewUrl(raw,assetId,storageOrigin,bucket){
 try{const u=new URL(raw),o=new URL(storageOrigin);return o.protocol==='https:'&&/^br-[a-z0-9-]+\.storage\.c-[0-9]+\.[a-z0-9-]+\.aws\.neon\.tech$/.test(o.hostname)&&!o.port&&o.pathname==='/'&&u.origin===o.origin&&!u.username&&!u.password&&!u.hash&&/^[a-z0-9-]{3,63}$/.test(bucket)&&u.pathname===('/'+bucket+'/checked/'+assetId+'.mp4')&&u.searchParams.get('X-Amz-Expires')==='60'&&/^[a-f0-9]{64}$/.test(u.searchParams.get('X-Amz-Signature')||'')}catch{return false}
}
export function mountImmersiveViewer({doc,host,media,copy,nativeTicket,storageOrigin,bucket,unavailable,metric=()=>{}}){
 if(!doc||!host||!Array.isArray(media)||!Array.isArray(copy)||copy.length!==6)return null;
 const seen=new Set(),verified=[];
 for(const row of media){if(!validMediaDescriptor(row)||seen.has(row.kind))continue;if(row.provider==='native'&&(typeof nativeTicket!=='function'||!storageOrigin||!bucket)&&!/^[A-Za-z0-9_-]{11}$/.test(row.fallbackProviderId||''))continue;verified.push(row);seen.add(row.kind)}
 if(!verified.length)return null;
 const root=doc.createElement('section');root.className='pgi-immersive';const dialog=doc.createElement('dialog');dialog.className='pgi-immersive-dialog';const panel=doc.createElement('div');panel.className='pgi-immersive-frame';const close=doc.createElement('button');close.type='button';close.textContent=copy[5];close.className='pgi-immersive-close';
 let active=null,origin=null,seq=0;function cleanup(){seq++;if(active){if(active.tagName?.toLowerCase()==='video'){active.pause?.();active.removeAttribute?.('src');active.load?.()}active.remove();active=null}if(origin){origin.focus();origin=null}}dialog.addEventListener('close',cleanup);dialog.addEventListener('cancel',cleanup);close.addEventListener('click',()=>dialog.close());dialog.append(close,panel);
 const mark=(kind,action)=>{try{metric(kind,action)}catch{}};
 for(const row of verified){const b=doc.createElement('button');b.type='button';b.className='pgi-immersive-badge';b.textContent=copy[kinds.indexOf(row.kind)];b.setAttribute('aria-label',copy[4]+' · '+b.textContent);b.addEventListener('click',()=>{
  cleanup();origin=b;const current=seq;mark(row.kind,'open');
  if(row.provider==='native'){
   const fallback=()=>{if(seq!==current||!dialog.open)return;mark(row.kind,'error');if(active){if(active.tagName?.toLowerCase()==='video'){active.pause?.();active.removeAttribute?.('src');active.load?.()}active.remove();active=null}
    if(/^[A-Za-z0-9_-]{11}$/.test(row.fallbackProviderId||'')){const f=doc.createElement('iframe');f.title=b.textContent;f.referrerPolicy='strict-origin-when-cross-origin';f.setAttribute('allow','fullscreen; encrypted-media');f.setAttribute('allowfullscreen','');f.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');f.src=mediaEmbed({kind:'video',provider:'youtube',providerId:row.fallbackProviderId});active=f;panel.append(f);}else{const m=doc.createElement('p');m.textContent=unavailable||copy[5];active=m;panel.append(m)}
   };
   if(!dialog.open)dialog.showModal();
   // No video element, preload, URL or media fetch until the explicit click.
   Promise.resolve().then(()=>{if(typeof nativeTicket!=='function'||!storageOrigin||!bucket)throw Error('native_unavailable');return nativeTicket(row.providerId)}).then(ticket=>{if(seq!==current||!dialog.open)return;if(!validNativeViewUrl(ticket?.url,row.providerId,storageOrigin,bucket))throw Error('invalid_ticket');const v=doc.createElement('video');v.controls=true;v.preload='metadata';v.playsInline=true;v.setAttribute('aria-label',b.textContent);v.addEventListener('loadedmetadata',()=>mark(row.kind,'ready'));v.addEventListener('error',()=>{if(active===v)fallback()});active=v;panel.append(v);v.src=ticket.url;}).catch(fallback);return;
  }
  const f=doc.createElement('iframe');f.title=b.textContent;f.referrerPolicy='strict-origin-when-cross-origin';f.setAttribute('allow','fullscreen; encrypted-media');f.setAttribute('allowfullscreen','');f.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');f.src=mediaEmbed(row);active=f;panel.append(f);if(!dialog.open)dialog.showModal();
 });root.append(b)}
 root.append(dialog);host.append(root);return root;
}
export function mountImmersiveCardBadge({doc,host,media,copy}){
 if(!doc||!host||!Array.isArray(media)||!Array.isArray(copy))return null;
 const visible=[];for(const row of media){if(!validMediaDescriptor(row)||visible.includes(row.kind))continue;visible.push(row.kind)}
 if(!visible.length)return null;const span=doc.createElement('span');span.className='pgi-immersive-card-mark';span.textContent=visible.map(k=>copy[kinds.indexOf(k)]).join(' · ');host.append(span);return span;
}
