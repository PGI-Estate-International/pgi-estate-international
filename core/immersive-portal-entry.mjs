import {mountImmersiveDraft} from './immersive-draft-view.mjs';
import {mountImmersiveSelection} from './immersive-selection-view.mjs';
import {mountNativeUpload} from './immersive-native-upload-view.mjs';
// All copy is served as local first-party static assets, only when needed.
async function copySet(){const r=await fetch('/pgi-immersive-copy.json',{cache:'no-cache'});if(!r.ok)throw Error('copy_unavailable');return r.json()}
let copies;
async function config(){const r=await fetch('/customer-immersive/config',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('config_unavailable');return r.json()}
export async function immersiveOptionDetails(lang){copies||=await copySet();const get=k=>copies[k][lang]||copies[k].en;return {title:get('draft')[0],labels:get('media').slice(0,4),info:get('explainer'),note:get('market')}}
export async function immersiveOptionLabel(lang){copies||=await copySet();return (copies.draft[lang]||copies.draft.en)[0]}
export async function mountPortalImmersive({doc,host,draftId,lang,request,formatPrice,onChanged}){
 copies||=await copySet();const c=await config();if(c?.enabled!==true)return null;
 const mediaCopy=copies.media[lang]||copies.media.en,copy=copies.draft[lang]||copies.draft.en,selectionCopy=copies.selection[lang]||copies.selection.en;
 const root=doc.createElement('section'),nativeArea=doc.createElement('div'),candidates=doc.createElement('div'),selection=doc.createElement('div');
 root.append(candidates,nativeArea,selection);host.append(root);
 const refresh=()=>{candidates.replaceChildren();selection.replaceChildren();mountImmersiveDraft({doc,host:candidates,draftId,copy,mediaCopy,request,enabled:true,onSaved:refreshSelection});refreshSelection()};
 const refreshSelection=()=>{selection.replaceChildren();mountImmersiveSelection({doc,host:selection,draftId,request,copy:selectionCopy,labels:mediaCopy,formatPrice,enabled:true,onChanged})};
 refresh();if(c.nativeEnabled===true)mountNativeUpload({doc,host:nativeArea,draftId,copy:selectionCopy,rightsCopy:copy[3],fallbackCopy:copies.nativeFallback?.[lang]||copies.nativeFallback?.en,request,storageOrigin:c.storageOrigin,bucket:c.bucket,enabled:true,onSaved:refresh});return root;
}
import {makeMeasurementDispatch} from './immersive-measurement.mjs';
function analyticsConsent(){try{const c=JSON.parse(localStorage.getItem('pgi_analytics_consent_v1')||'null');return c?.choice==='yes'&&Number.isFinite(c.time)&&c.time<=Date.now()+60000&&Date.now()-c.time<15552000000}catch{return false}}
let receiptPending=false;
const receiptDispatch=makeMeasurementDispatch(ev=>{if(!analyticsConsent()||typeof window.__pgiPrivateMetric!=='function')return false;return window.__pgiPrivateMetric({name:ev.name,screen:'account',language:(document.documentElement.lang||'en').split('-')[0],items:ev.params.items,transaction_id:ev.params.transaction_id,currency:ev.params.currency})===true});
export async function trackImmersiveReceipts(request){
 if(!analyticsConsent()||receiptPending)return;receiptPending=true;try{const rows=await request('/customer-immersive/receipts','GET');if(!Array.isArray(rows)||!analyticsConsent())return;for(const row of rows.slice(0,20))receiptDispatch(row,true)}catch{}finally{receiptPending=false}
}

export async function mountPortalImmersiveRenewal({doc,host,quoteId,lang,request,formatPrice,onChanged}){copies||=await copySet();const c=await config();if(c?.enabled!==true)return null;return mountImmersiveSelection({doc,host,draftId:quoteId,request,copy:copies.selection[lang]||copies.selection.en,labels:copies.media[lang]||copies.media.en,formatPrice,enabled:true,onChanged,renewal:true})}

export async function immersiveSkuLabel(lang,sku){copies||=await copySet();const i=['immersive_video','immersive_360','immersive_3d','immersive_pack'].indexOf(sku);return (copies.media[lang]||copies.media.en)[i]||''}
