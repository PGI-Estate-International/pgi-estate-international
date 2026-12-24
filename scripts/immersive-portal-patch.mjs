// Patch only exact known portal anchors. Keep disabled/default behavior unchanged.
// This generates a candidate for QA, never deploys a Worker.
export function patchImmersivePortal(source,{enabled=false}={}){
 let s=source;const once=(from,to)=>{if(s.split(from).length!==2)throw Error('portal_anchor_changed:'+from.slice(0,70));s=s.replace(from,to)};
 const anchor='async function customerDraft(d=null,preset=null){';
 const helper=`const PGI_IMMERSIVE_PORTAL_ENABLED=${enabled===true};function pgiImmersiveEntry(){return PGI_IMMERSIVE_PORTAL_ENABLED?import('/pgi-immersive-portal-entry.mjs'):Promise.resolve(null)}
 async function pgiImmersiveEdit(host,id){if(!PGI_IMMERSIVE_PORTAL_ENABLED)return;try{const m=await pgiImmersiveEntry();if(host.isConnected&&m)await m.mountPortalImmersive({doc:document,host,draftId:id,lang,request:customerRequest,formatPrice:n=>new Intl.NumberFormat(formatLocale(),{style:'currency',currency:'EUR'}).format(n/100),onChanged:()=>{}})}catch{if(host.isConnected)host.append(e('p',t('serverError'),'live-muted'))}}
 `;
 once(anchor,helper+anchor);
 once('if(photoPicker)f.append(photoPicker.box);','if(photoPicker)f.append(photoPicker.box);const immersiveOpt=e("input");immersiveOpt.type="checkbox";if(!d&&PGI_IMMERSIVE_PORTAL_ENABLED){const il=e("label"),it=e("span");il.className="pgi-immersive-option";il.hidden=true;il.append(immersiveOpt,it);f.append(il);pgiImmersiveEntry().then(async m=>{if(m&&il.isConnected){it.textContent=await m.immersiveOptionLabel(lang);il.hidden=false}}).catch(()=>il.remove())}');
 once('try{await add(true);}catch{','try{if(PGI_IMMERSIVE_PORTAL_ENABLED&&immersiveOpt.checked){if(vis.minor)await pgiCartAddVisibility(id,vis.bump,vis.premium);else await pgiCartChange("add",id);await customerDraft(saved.item);say(notice);return;}await add(true);}catch{');
 once('p.append(pgiPhotoEditor(d));p.append(button(w[8],()=>customerAccount()));','p.append(pgiPhotoEditor(d));if(PGI_IMMERSIVE_PORTAL_ENABLED){pgiImmersiveEdit(p,d.id);p.append(button(pgiCartText().add,async()=>{try{const c=await pgiCartChange("add",d.id);await pgiCartScreen(c,true,pgiCartText().added)}catch{say(t("serverError"))}},"outline"));}p.append(button(w[8],()=>customerAccount()));');
 once("async function customerAccount(){const chosen=", "async function customerAccount(){if(PGI_IMMERSIVE_PORTAL_ENABLED&&customerUser&&pgiCartConsent())void pgiImmersiveEntry().then(m=>m?.trackImmersiveReceipts(customerRequest)).catch(()=>{});const chosen=");
 once("if(items.length)pgiPrivateSend(name,'cart',items);else if(name==='view_cart')", "if(PGI_IMMERSIVE_PORTAL_ENABLED){const prices={immersive_video:290,immersive_360:490,immersive_3d:690,immersive_pack:990};for(const row of rows||[]){const xs=Array.isArray(row.immersive_lines)?row.immersive_lines:[];for(const x of xs){if(Object.hasOwn(prices,x?.sku)&&x.unit_minor===prices[x.sku]&&x.quantity===1)items.push({item_id:x.sku,price:x.unit_minor/100,quantity:1})}}}if(items.length)pgiPrivateSend(name,'cart',items);else if(name==='view_cart')");
 return s;
}
