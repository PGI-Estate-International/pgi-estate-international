import {mediaEmbed,validMediaDescriptor} from './immersive-media.mjs';
import {validNativeViewUrl} from './immersive-view.mjs';
const request=async(path,body)=>{const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});if(!r.ok)throw Error('request_failed');return r.json()};
const el=(tag,text,klass)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(klass)a.className=klass;return a};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
async function mount(){
 const host=document.querySelector('main')||document.body;if(!host||document.getElementById('pgi-immersive-review'))return;
 const root=el('section',undefined,'pgi-immersive-draft');root.id='pgi-immersive-review';root.append(el('h2','Médias immersifs à vérifier'));const refresh=el('button','Actualiser','outline'),list=el('div'),status=el('p');refresh.type='button';status.setAttribute('role','status');root.append(refresh,status,list);host.append(root);
 let conf=null;try{conf=await request('/listing-immersive-config')}catch{}
 async function render(){status.textContent='';list.replaceChildren();let rows;try{rows=await request('/moderation/immersive');if(!Array.isArray(rows))throw Error()}catch{status.textContent='Accès ou données indisponibles.';return}
  if(!rows.length){status.textContent='Aucun média en attente.';return}
  for(const row of rows){const item={kind:row.kind,provider:row.provider,providerId:row.provider_id};if(!uuid.test(row.id)||!validMediaDescriptor(item))continue;
   const box=el('article',undefined,'pgi-immersive-draft');box.append(el('h3',row.title||'Annonce'),el('p',row.kind+' · '+row.provider));const player=el('div'),open=el('button','Ouvrir pour vérification','outline');open.type='button';let media=null,shown=false;
   const rights=el('input');rights.type='checkbox';const label=el('label','Média visionné, contenu et droits vérifiés, disponible.');label.prepend(rights);
   const duration=el('input');duration.type='number';duration.min='1';duration.max='60';duration.step='1';duration.value='';duration.hidden=row.kind!=='video';duration.setAttribute('aria-label','Durée réelle en secondes (1–60)');
   const approve=el('button','Valider le média','gold'),reject=el('button','Refuser le média','outline');approve.type=reject.type='button';approve.disabled=true;
   const verify=()=>{approve.disabled=!shown||!rights.checked||(row.kind==='video'&&(!Number.isInteger(Number(duration.value))||Number(duration.value)<1||Number(duration.value)>60))};rights.addEventListener('change',verify);duration.addEventListener('input',verify);
   open.addEventListener('click',async()=>{if(media){if(media.tagName==='VIDEO'){media.pause();media.removeAttribute('src');media.load()}media.remove();media=null;shown=false;rights.checked=false;verify();return}
    try{if(row.provider==='native'){if(!conf?.nativeEnabled||!row.verified_object)throw Error('unavailable');const ticket=await request('/moderation/immersive-preview',{id:row.id});const asset=new URL(ticket.url).pathname.split('/').pop()?.replace(/\.mp4$/,'');if(!uuid.test(asset||'')||!validNativeViewUrl(ticket.url,asset,conf.storageOrigin,conf.bucket))throw Error('ticket');media=el('video');media.controls=true;media.preload='metadata';media.playsInline=true;media.addEventListener('loadedmetadata',()=>{if(!media||!Number.isFinite(media.duration)||Math.ceil(media.duration)!==row.duration_seconds){status.textContent='Durée réelle incohérente. Validation interdite.';return}duration.value=String(Math.ceil(media.duration));shown=true;verify()});media.addEventListener('error',()=>{shown=false;verify();status.textContent='Lecture impossible.'});media.src=ticket.url}
     else{media=el('iframe');media.title='Vérifier le média';media.referrerPolicy='no-referrer';media.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');media.src=mediaEmbed(item);shown=true}
     player.className='pgi-immersive-frame';player.append(media);verify()
    }catch{status.textContent='Média indisponible. Ne pas valider.'}});
   let busy=false;const submit=async accepted=>{if(busy||accepted&&approve.disabled)return;if(!accepted&&!confirm('Refuser définitivement ce média ?'))return;busy=true;approve.disabled=reject.disabled=true;try{const result=await request('/moderation/immersive',{id:row.id,approved:accepted,available:accepted,duration:accepted&&row.kind==='video'?Number(duration.value):null});if(result.confirmed!==true)throw Error('review');box.remove();status.textContent='Décision enregistrée.'}catch{status.textContent='Enregistrement non confirmé.';verify();reject.disabled=false}finally{busy=false}};
   approve.addEventListener('click',()=>submit(true));reject.addEventListener('click',()=>submit(false));box.append(open,player,label,duration,approve,reject);list.append(box)
  }
 }
 refresh.addEventListener('click',render);await render();
}
void mount();
