/* Draggable, keyboard-accessible listing link. No dependencies or network. */
'use strict';
(()=>{
 const refreshYear=()=>{for(const node of document.querySelectorAll('[data-pgi-year]'))node.textContent=String(new Date().getFullYear())};
 refreshYear();addEventListener('pageshow',refreshYear);document.addEventListener('visibilitychange',refreshYear);

 /* Referral requests use only the authenticated same-origin endpoint. */
 for(const form of document.querySelectorAll('form[data-pgi-referral]')){
  if(form.dataset.referralReady)continue;form.dataset.referralReady='true';
  const lang=form.dataset.pgiReferral,fr=lang==='fr',status=form.querySelector('.pgi-referral-status'),login=form.querySelector('.pgi-referral-login'),button=form.querySelector('button[type=submit]');
  form.addEventListener('submit',async ev=>{
   ev.preventDefault();if(!form.reportValidity()||button.disabled)return;
   const recipient=form.elements.recipient.value.trim();button.disabled=true;login.hidden=true;status.textContent=fr?'Envoi en cours…':'Sending…';
   try{
    const r=await fetch('/customer-referral/send',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({recipient,language:lang,ack:form.elements.ack.checked}),signal:AbortSignal.timeout(18000)});
    if(r.status===401){status.textContent=form.dataset.login;login.hidden=false;return}
    if(r.status===429){status.textContent=fr?'Le plafond d’invitations est atteint. Réessayez ultérieurement.':'Invitation limit reached. Please try later.';return}
    if(!r.ok)throw Error('delivery');
    const data=await r.json();if(data.status!=='accepted')throw Error('delivery');
    status.textContent=fr?'Votre demande a été prise en compte. Une seule invitation peut être envoyée à cette adresse.':'Your request has been accepted. Only one invitation may be sent to this address.';form.reset();
   }catch{status.textContent=fr?'L’envoi n’a pas pu être confirmé. Veuillez réessayer ultérieurement.':'Delivery could not be confirmed. Please try again later.'}
   finally{button.disabled=false}
  });
 }

 const link=document.querySelector('[data-pgi-bubble]');
 if(!link||link.dataset.dragReady)return;
 link.dataset.dragReady='true';
 const key='pgi-floating-listing-position-v1',gap=8;
 let saved=null,drag=null,suppress=false;
 try{const p=JSON.parse(localStorage.getItem(key)||'null');if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))saved={x:Math.max(0,Math.min(1,p.x)),y:Math.max(0,Math.min(1,p.y))}}catch{}
 const bounds=()=>{const r=link.getBoundingClientRect(),nav=document.getElementById('pgi-fixed-nav'),n=nav?.getBoundingClientRect();const h=innerHeight-(n&&n.height>0&&n.bottom>=innerHeight-4?n.height:0);return {maxX:Math.max(gap,innerWidth-r.width-gap),maxY:Math.max(gap,h-r.height-gap)}};
 const clamp=(v,max)=>Math.max(gap,Math.min(max,v));
 const place=(x,y)=>{const b=bounds();link.style.left=clamp(x,b.maxX)+'px';link.style.top=clamp(y,b.maxY)+'px';link.style.right='auto';link.style.bottom='auto'};
 const store=()=>{const r=link.getBoundingClientRect(),b=bounds();saved={x:b.maxX===gap?0:(clamp(r.left,b.maxX)-gap)/(b.maxX-gap),y:b.maxY===gap?0:(clamp(r.top,b.maxY)-gap)/(b.maxY-gap)};try{localStorage.setItem(key,JSON.stringify(saved))}catch{}};
 const restore=()=>{if(!saved)return;const b=bounds();place(gap+saved.x*(b.maxX-gap),gap+saved.y*(b.maxY-gap))};
 restore();
 addEventListener('resize',restore,{passive:true});addEventListener('orientationchange',restore,{passive:true});
 link.addEventListener('pointerdown',ev=>{if(!ev.isPrimary||ev.button!==0)return;const r=link.getBoundingClientRect();drag={id:ev.pointerId,startX:ev.clientX,startY:ev.clientY,left:r.left,top:r.top,moved:false};suppress=false;});
 window.addEventListener('pointermove',ev=>{if(!drag||drag.id!==ev.pointerId)return;const dx=ev.clientX-drag.startX,dy=ev.clientY-drag.startY;if(!drag.moved&&Math.hypot(dx,dy)<7)return;if(!drag.moved){drag.moved=true;suppress=true;try{link.setPointerCapture(ev.pointerId)}catch{}}link.classList.add('is-dragging');ev.preventDefault();place(drag.left+dx,drag.top+dy)},{passive:false});
 const finish=ev=>{if(!drag||drag.id!==ev.pointerId)return;if(drag.moved)store();drag=null;link.classList.remove('is-dragging');try{link.releasePointerCapture(ev.pointerId)}catch{}};
 window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);link.addEventListener('lostpointercapture',finish);
 link.addEventListener('click',ev=>{if(suppress&&ev.detail!==0){ev.preventDefault();ev.stopImmediatePropagation();suppress=false}},true);
 link.addEventListener('dragstart',ev=>ev.preventDefault());
 link.addEventListener('keydown',ev=>{if(!ev.altKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(ev.key))return;ev.preventDefault();const r=link.getBoundingClientRect(),dx=ev.key==='ArrowLeft'?-24:ev.key==='ArrowRight'?24:0,dy=ev.key==='ArrowUp'?-24:ev.key==='ArrowDown'?24:0;place(r.left+dx,r.top+dy);store()});
})();

/* Native modal navigation: focus, Escape and backdrop dismissal. */
(()=>{const dialog=document.getElementById('pgi-site-drawer'),toggle=document.querySelector('.pgi-drawer-toggle');if(!dialog||!toggle||typeof dialog.showModal!=='function')return;toggle.addEventListener('click',()=>{if(!dialog.open){dialog.showModal();toggle.setAttribute('aria-expanded','true')}});dialog.addEventListener('close',()=>{toggle.setAttribute('aria-expanded','false');toggle.focus()});dialog.addEventListener('click',event=>{if(event.target===dialog){const b=dialog.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)dialog.close();return}const link=event.target.closest('a');if(!link)return;const locale=link.dataset.pgiDrawerLocale,select=document.getElementById('language');if(locale&&select&&Array.from(select.options).some(o=>o.value===locale)){event.preventDefault();select.value=locale;dialog.close();select.dispatchEvent(new Event('change',{bubbles:true}));return}dialog.close()});addEventListener('pagehide',()=>{if(dialog.open)dialog.close()})})();
