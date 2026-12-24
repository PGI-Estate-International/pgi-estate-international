import {mountImmersiveDraft} from './immersive-draft-view.mjs';
import {mountImmersiveSelection} from './immersive-selection-view.mjs';
import {mountNativeUpload} from './immersive-native-upload-view.mjs';
// All copy is served as local first-party static assets, only when needed.
async function copySet(){const r=await fetch('/pgi-immersive-copy.json',{cache:'no-cache'});if(!r.ok)throw Error('copy_unavailable');return r.json()}
let copies;
async function config(){const r=await fetch('/customer-immersive/config',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('config_unavailable');return r.json()}
const preferenceCopy={
  "fr": "À l’étape suivante, ajoutez la vidéo ou les visites virtuelles que vous avez choisies.",
  "en": "At the next step, add the video or virtual tours you have chosen.",
  "it": "Nel passaggio successivo, aggiungi il video o le visite virtuali che hai scelto.",
  "es": "En el siguiente paso, añada el vídeo o las visitas virtuales que ha elegido.",
  "pt": "No passo seguinte, adicione o vídeo ou as visitas virtuais que escolheu.",
  "de": "Fügen Sie im nächsten Schritt das ausgewählte Video oder die ausgewählten virtuellen Rundgänge hinzu.",
  "nl": "Voeg in de volgende stap de video of virtuele rondleidingen toe die u hebt gekozen.",
  "pl": "W kolejnym kroku dodaj wybrany film lub wirtualne spacery.",
  "el": "Στο επόμενο βήμα, προσθέστε το βίντεο ή τις εικονικές περιηγήσεις που επιλέξατε.",
  "he": "בשלב הבא, הוסיפו את הסרטון או את הסיורים הווירטואליים שבחרתם.",
  "sv": "I nästa steg lägger du till videon eller de virtuella visningar du har valt.",
  "ro": "La pasul următor, adăugați videoclipul sau tururile virtuale alese.",
  "cs": "V dalším kroku přidejte vybrané video nebo virtuální prohlídky.",
  "sk": "V ďalšom kroku pridajte vybrané video alebo virtuálne prehliadky.",
  "da": "I næste trin tilføjer du den video eller de virtuelle rundvisninger, du har valgt.",
  "fi": "Lisää seuraavassa vaiheessa valitsemasi video tai virtuaalikierrokset.",
  "nb": "I neste trinn legger du til videoen eller de virtuelle visningene du har valgt.",
  "is": "Í næsta skrefi bætir þú við myndbandinu eða sýndarferðunum sem þú hefur valið.",
  "hu": "A következő lépésben adja hozzá a kiválasztott videót vagy virtuális bejárásokat.",
  "bg": "На следващата стъпка добавете избраното видео или виртуалните обиколки.",
  "hr": "U sljedećem koraku dodajte odabrani video ili virtualne obilaske.",
  "sl": "V naslednjem koraku dodajte izbrani videoposnetek ali virtualne oglede.",
  "et": "Järgmises etapis lisage valitud video või virtuaaltuurid.",
  "lv": "Nākamajā solī pievienojiet izvēlēto video vai virtuālās tūres.",
  "lt": "Kitame žingsnyje pridėkite pasirinktą vaizdo įrašą arba virtualius turus.",
  "ca": "Al pas següent, afegeix el vídeo o les visites virtuals que has triat.",
  "mt": "Fil-pass li jmiss, żid il-filmat jew iż-żjarat virtwali li għażilt.",
  "ga": "Sa chéad chéim eile, cuir leis an bhfíseán nó na turais fhíorúla a roghnaigh tú.",
  "lb": "Füügt am nächste Schrëtt de Video oder déi virtuell Touren derbäi, déi Dir gewielt hutt.",
  "rm": "En il proxim pass aschuntai il video u las visitas virtualas che Vus avais tschernì."
};
const preferenceTitle={"fr":"Démarquez-vous et ajoutez une visite immersive","en":"Stand out and add an immersive tour","it":"Distinguiti e aggiungi una visita immersiva","es":"Destaque y añada una visita inmersiva","pt":"Destaque-se e adicione uma visita imersiva","de":"Heben Sie sich ab und fügen Sie einen immersiven Rundgang hinzu","nl":"Val op en voeg een immersieve rondleiding toe","pl":"Wyróżnij się i dodaj wirtualny spacer","el":"Ξεχωρίστε και προσθέστε μια εικονική περιήγηση","he":"התבלטו והוסיפו סיור וירטואלי","sv":"Stick ut och lägg till en virtuell visning","ro":"Ieșiți în evidență și adăugați un tur imersiv","cs":"Odlište se a přidejte virtuální prohlídku","sk":"Odlíšte sa a pridajte virtuálnu prehliadku","da":"Skil dig ud og tilføj en virtuel rundvisning","fi":"Erotu joukosta ja lisää virtuaaliesittely","nb":"Skil deg ut og legg til en virtuell visning","is":"Skaraðu fram úr og bættu við sýndarferð","hu":"Tűnjön ki, és adjon hozzá virtuális bejárást","bg":"Откроете се и добавете виртуална обиколка","hr":"Istaknite se i dodajte virtualni obilazak","sl":"Izstopajte in dodajte virtualni ogled","et":"Paistke silma ja lisage virtuaaltuur","lv":"Izcelieties un pievienojiet virtuālo apskati","lt":"Išsiskirkite ir pridėkite virtualią apžvalgą","ca":"Diferencia’t i afegeix una visita immersiva","mt":"Spikka u żid żjara virtwali","ga":"Seas amach agus cuir turas fíorúil leis","lb":"Stiecht eraus a füügt eng virtuell Visitt derbäi","rm":"As differenziai ed aschuntai ina visita virtuala"};
export async function immersiveOptionDetails(lang){copies||=await copySet();const get=k=>copies[k][lang]||copies[k].en;return {title:preferenceTitle[lang]||preferenceTitle.en,labels:get('media').slice(0,4),info:get('explainer'),choice:get('pricing')[2],afterSave:preferenceCopy[lang]||preferenceCopy.en,note:get('market')}}
export function mountImmersivePreferences({doc,host,details,offers,formatPrice,onChange=()=>{}}){
 const expected=['immersive_video','immersive_360','immersive_3d','immersive_pack'];
 if(!details||!Array.isArray(details.labels)||details.labels.length!==4||!expected.every(k=>Object.hasOwn(offers,k)))return null;
 const el=(tag,text,klass)=>{const a=doc.createElement(tag);if(text!==undefined)a.textContent=text;if(klass)a.className=klass;return a};
 const fields=new Map(),rows=el('div',undefined,'pgi-immersive-choice-rows');
 host.append(el('legend',details.title,'pgi-immersive-option-title'),el('p',details.choice,'pgi-immersive-option-intro'));
 expected.forEach((sku,i)=>{const row=el('label',undefined,'pgi-immersive-choice-row pgi-immersive-choice-'+sku.slice(10)),input=el('input');input.type='checkbox';input.value=sku;fields.set(sku,input);
  const price=formatPrice(offers[sku],sku),desc=el('span',details.info?.[i+1]||'','pgi-immersive-choice-description');desc.id='pgi-choice-description-'+sku;input.setAttribute('aria-label',details.labels[i]+' '+price);input.setAttribute('aria-describedby',desc.id);
  row.append(input,el('span',details.labels[i],'pgi-immersive-choice-name'),el('strong',price,'pgi-immersive-choice-price pgi-price-number'),desc);rows.append(row);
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
