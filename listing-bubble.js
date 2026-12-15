/* Draggable, keyboard-accessible listing link. No dependencies or network. */
'use strict';
(()=>{
 const refreshYear=()=>{for(const node of document.querySelectorAll('[data-pgi-year]'))node.textContent=String(new Date().getFullYear())};
 refreshYear();addEventListener('pageshow',refreshYear);document.addEventListener('visibilitychange',refreshYear);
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
