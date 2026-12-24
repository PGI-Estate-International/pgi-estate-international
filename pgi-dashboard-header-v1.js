'use strict';(()=>{
 const page=document.getElementById('page'),header=document.querySelector('.live-header.pgi-home-header');
 if(!page||!header)return;
 let title=header.querySelector(':scope > .pgi-page-title'),created=false;
 const original=title?.textContent||'',originalAria=title?.getAttribute('aria-hidden')??null;
 function sync(){const dashboard=page.querySelector(':scope > .pgi-account-dashboard'),h=page.querySelector(':scope > h1.live-title');if(dashboard&&h&&h.textContent.trim()){if(!title){title=document.createElement('p');title.className='pgi-page-title';title.dir='auto';header.append(title);created=true}title.textContent=original||header.querySelector('.pgi-drawer-account-combined a')?.textContent||header.querySelector('#account')?.textContent||h.textContent;title.setAttribute('aria-hidden','true');header.setAttribute('data-pgi-dashboard-chrome','1')}else if(header.hasAttribute('data-pgi-dashboard-chrome')){header.removeAttribute('data-pgi-dashboard-chrome');if(created){title.remove();title=null;created=false}else if(title){title.textContent=original;if(originalAria===null)title.removeAttribute('aria-hidden');else title.setAttribute('aria-hidden',originalAria)}}}
 new MutationObserver(sync).observe(page,{childList:true});sync();
})();
