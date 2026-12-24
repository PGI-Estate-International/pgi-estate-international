import {mountImmersiveDraft} from './immersive-draft-view.mjs';
import {mountImmersiveSelection} from './immersive-selection-view.mjs';
import {mountNativeUpload} from './immersive-native-upload-view.mjs';
// All copy is served as local first-party static assets, only when needed.
async function copySet(){const r=await fetch('/pgi-immersive-copy.json',{cache:'no-cache'});if(!r.ok)throw Error('copy_unavailable');return r.json()}
let copies;
async function config(){const r=await fetch('/customer-immersive/config',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('config_unavailable');return r.json()}
const preferenceCopy={
fr:"Vous ajouterez vos médias après avoir enregistré votre annonce.",
en:"You can add your media after saving your listing.",
it:"Potrai aggiungere i tuoi contenuti multimediali dopo aver salvato l’annuncio.",
es:"Podrá añadir sus contenidos multimedia después de guardar el anuncio.",
pt:"Poderá adicionar os seus conteúdos multimédia depois de guardar o anúncio.",
de:"Nach dem Speichern Ihrer Anzeige können Sie Ihre Medien hinzufügen.",
nl:"U kunt uw media toevoegen nadat u uw advertentie hebt opgeslagen.",
pl:"Multimedia możesz dodać po zapisaniu ogłoszenia.",
el:"Μπορείτε να προσθέσετε τα πολυμέσα σας αφού αποθηκεύσετε την αγγελία.",
he:"תוכלו להוסיף את המדיה לאחר שמירת המודעה.",
sv:"Du kan lägga till dina medier när du har sparat annonsen.",
ro:"Puteți adăuga materialele media după ce salvați anunțul.",
cs:"Média můžete přidat po uložení inzerátu.",
sk:"Médiá môžete pridať po uložení inzerátu.",
da:"Du kan tilføje dine medier, når du har gemt annoncen.",
fi:"Voit lisätä mediatiedostot ilmoituksen tallentamisen jälkeen.",
nb:"Du kan legge til mediene etter at du har lagret annonsen.",
is:"Þú getur bætt við miðlum eftir að þú hefur vistað auglýsinguna.",
hu:"A médiatartalmakat a hirdetés mentése után adhatja hozzá.",
bg:"Можете да добавите медийните файлове, след като запазите обявата.",
hr:"Medijske sadržaje možete dodati nakon spremanja oglasa.",
sl:"Predstavitvene vsebine lahko dodate po shranjevanju oglasa.",
et:"Saate oma meedia lisada pärast kuulutuse salvestamist.",
lv:"Multivides saturu varēsiet pievienot pēc sludinājuma saglabāšanas.",
lt:"Medžiagą galėsite pridėti išsaugoję skelbimą.",
ca:"Podràs afegir els continguts multimèdia després de desar l’anunci.",
mt:"Tista’ żżid il-midja wara li tissejvja r-reklam.",
ga:"Is féidir na meáin a chur leis tar éis duit d’fhógra a shábháil.",
lb:"Dir kënnt Är Medien derbäisetzen, nodeems Dir Är Annonce gespäichert hutt.",
rm:"Vus pudais aschuntar Vossas medias suenter avair memorisà Voss'annunzia."
};
export async function immersiveOptionDetails(lang){copies||=await copySet();const get=k=>copies[k][lang]||copies[k].en;return {title:lang==='fr'?'Visites immersives (facultatives)':get('draft')[0],labels:get('media').slice(0,4),info:get('explainer'),choice:get('pricing')[2],afterSave:preferenceCopy[lang]||preferenceCopy.en,note:get('market')}}
export function mountImmersivePreferences({doc,host,details,offers,formatPrice,onChange=()=>{}}){
 const expected=['immersive_video','immersive_360','immersive_3d','immersive_pack'];
 if(!details||!Array.isArray(details.labels)||details.labels.length!==4||!expected.every(k=>Object.hasOwn(offers,k)))return null;
 const el=(tag,text,klass)=>{const a=doc.createElement(tag);if(text!==undefined)a.textContent=text;if(klass)a.className=klass;return a};
 const fields=new Map(),rows=el('div',undefined,'pgi-immersive-choice-rows');
 host.append(el('legend',details.title,'pgi-immersive-option-title'),el('p',details.choice,'pgi-immersive-option-intro'));
 expected.forEach((sku,i)=>{const row=el('label',undefined,'pgi-immersive-choice-row'),input=el('input');input.type='checkbox';input.value=sku;fields.set(sku,input);
  row.append(input,el('span',details.labels[i]),el('strong',formatPrice(offers[sku],sku)));rows.append(row);
  input.addEventListener('change',()=>{if(input.checked){if(sku==='immersive_pack'){for(const k of expected.slice(0,3))fields.get(k).checked=false}else fields.get('immersive_pack').checked=false}onChange(expected.filter(k=>fields.get(k).checked))});
 });
 host.append(rows,el('p',details.afterSave,'pgi-immersive-option-note'));return fields;
}
export async function immersiveOptionLabel(lang){copies||=await copySet();return (copies.draft[lang]||copies.draft.en)[0]}
export async function mountPortalImmersive({doc,host,draftId,lang,request,formatPrice,onChanged,preferredSkus=[]}){
 copies||=await copySet();const c=await config();if(c?.enabled!==true)return null;
 const mediaCopy=copies.media[lang]||copies.media.en,copy=copies.draft[lang]||copies.draft.en,selectionCopy=copies.selection[lang]||copies.selection.en;
 const root=doc.createElement('section'),nativeArea=doc.createElement('div'),candidates=doc.createElement('div'),selection=doc.createElement('div');
 root.append(candidates,nativeArea,selection);host.append(root);
 const preferredKind=preferredSkus.includes('immersive_pack')||preferredSkus.includes('immersive_video')?'video':preferredSkus.includes('immersive_360')?'360':preferredSkus.includes('immersive_3d')?'3d':'video';
 const refresh=()=>{candidates.replaceChildren();selection.replaceChildren();mountImmersiveDraft({doc,host:candidates,draftId,copy,mediaCopy,request,enabled:true,preferredKind,onSaved:refreshSelection});refreshSelection()};
 const refreshSelection=()=>{selection.replaceChildren();mountImmersiveSelection({doc,host:selection,draftId,request,copy:selectionCopy,labels:mediaCopy,formatPrice,enabled:true,onChanged,preferredSkus})};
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
