'use strict';(()=>{
 const page=document.getElementById('page'),header=document.querySelector('.live-header.pgi-home-header');
 if(!page||!header)return;
 let title=header.querySelector(':scope > .pgi-page-title'),created=false;
 const original=title?.textContent||'',originalAria=title?.getAttribute('aria-hidden')??null;
 const view=new URLSearchParams(location.search).get('view'),accountRoute=view==='account'||view==='signup';
 const accountLabel=header.querySelector('.pgi-drawer-account-combined a[href*="view=account"]')?.textContent?.trim()||header.querySelector('#account')?.textContent?.trim()||'';
 const signupLabel=document.documentElement.lang==='fr'?'Créer un compte':header.querySelector('.pgi-drawer-account-combined a[href*="view=signup"]')?.textContent?.trim()||'';
 function sync(){const dashboard=page.querySelector(':scope > .pgi-account-dashboard'),auth=accountRoute&&page.querySelector(':scope > .pgi-account-shell:not(.pgi-account-dashboard) form'),h=page.querySelector(':scope > h1.live-title');if((dashboard||auth)&&h&&h.textContent.trim()){if(!title){title=document.createElement('p');title.className='pgi-page-title';title.dir='auto';header.append(title);created=true}const base=accountLabel||original||h.textContent;const label=auth&&signupLabel?base+' / '+signupLabel:base;title.textContent=label;if(auth)h.textContent=label;title.setAttribute('aria-hidden','true');header.setAttribute('data-pgi-dashboard-chrome','1')}else if(header.hasAttribute('data-pgi-dashboard-chrome')){header.removeAttribute('data-pgi-dashboard-chrome');if(created){title.remove();title=null;created=false}else if(title){title.textContent=original;if(originalAria===null)title.removeAttribute('aria-hidden');else title.setAttribute('aria-hidden',originalAria)}}}
 new MutationObserver(sync).observe(page,{childList:true});sync();
})();
