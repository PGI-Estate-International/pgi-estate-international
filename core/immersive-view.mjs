import {mediaEmbed} from './immersive-media.mjs';
// Mount only on a trusted listing detail that contains active paid, moderated descriptors.
// This creates no iframe, video, remote thumbnail, preconnect or provider request before a click.
const kinds=['video','360','3d'];
export function mountImmersiveViewer({doc,host,media,copy}){
 if(!doc||!host||!Array.isArray(media)||!Array.isArray(copy)||copy.length!==6)return null;
 const seen=new Set(),verified=[];
 for(const row of media){if(!kinds.includes(row?.kind)||seen.has(row.kind))continue;try{verified.push({kind:row.kind,url:mediaEmbed(row)});seen.add(row.kind)}catch{}}
 if(!verified.length)return null;
 const root=doc.createElement('section');root.className='pgi-immersive';const dialog=doc.createElement('dialog');dialog.className='pgi-immersive-dialog';const panel=doc.createElement('div');panel.className='pgi-immersive-frame';const close=doc.createElement('button');close.type='button';close.textContent=copy[5];close.className='pgi-immersive-close';
 let active=null,origin=null;function cleanup(){if(active){active.remove();active=null}if(origin){origin.focus();origin=null}}dialog.addEventListener('close',cleanup);dialog.addEventListener('cancel',cleanup);close.addEventListener('click',()=>dialog.close());dialog.append(close,panel);
 for(const row of verified){const b=doc.createElement('button');b.type='button';b.className='pgi-immersive-badge';b.textContent=copy[kinds.indexOf(row.kind)];b.setAttribute('aria-label',`${copy[4]} — ${b.textContent}`);b.addEventListener('click',()=>{cleanup();origin=b;const f=doc.createElement('iframe');f.title=b.textContent;f.referrerPolicy='strict-origin-when-cross-origin';f.setAttribute('allow','fullscreen; encrypted-media');f.setAttribute('allowfullscreen','');f.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');f.src=row.url;active=f;panel.append(f);if(!dialog.open)dialog.showModal()});root.append(b)}
 root.append(dialog);host.append(root);return root;
}
export function mountImmersiveCardBadge({doc,host,media,copy}){
 if(!doc||!host||!Array.isArray(copy)||!Array.isArray(media))return null;
 const visible=[];for(const row of media){if(!kinds.includes(row?.kind)||visible.includes(row.kind))continue;try{mediaEmbed(row);visible.push(row.kind)}catch{}}
 if(!visible.length)return null;const span=doc.createElement('span');span.className='pgi-immersive-card-mark';span.textContent=visible.map(k=>copy[kinds.indexOf(k)]).join(' · ');host.append(span);return span;
}
