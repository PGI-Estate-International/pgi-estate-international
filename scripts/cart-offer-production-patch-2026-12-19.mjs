// Patch the currently deployed Worker; never rebuild it from an older checkout.
// Payment remains disabled until the payment credentials, signed webhook,
// local currency pricing, tax policy and settlement pipeline are verified.
const swap=(s,old,next)=>{const a=s.indexOf(old);if(a<0||s.indexOf(old,a+old.length)>=0)throw Error('Missing or ambiguous patch anchor');return s.slice(0,a)+next+s.slice(a+old.length)};
export function patchPortal(src){
 const helper=`async function pgiCartSelectionChange(action,extra={}){const data=await customerRequest('/customer-cart','POST',{action,...extra});pgiCartBadge(data.count);return data}
const pgiSelectableOffers=new Set(['listing','stay30','business30','business90','business180','renewal','stay_renewal','bump','premium7','premium30']);
function pgiCartSelectionLabel(code){const fr=lang==='fr';const existing=pgiCommercialOffers.find(x=>x[0]===code);return existing?existing[fr?1:2]:({stay30:fr?'Séjour entre particuliers':'Short-stay publication',stay_renewal:fr?'Renouvellement séjour entre particuliers':'Short-stay renewal',business30:fr?'Entreprises · 30 jours':'Business · 30 days',business90:fr?'Entreprises · 90 jours':'Business · 90 days',business180:fr?'Entreprises · 180 jours':'Business · 180 days'})[code]||code}
function pgiCartSelectionCard(item,c,display){
 const fr=lang==='fr',card=e('article',undefined,'pgi-cart-item'),head=e('div',undefined,'pgi-cart-item-head');
 head.append(e('h3',pgiCartSelectionLabel(item.offer_code)),pgiTrashButton(item.id,async()=>{try{const next=await pgiCartSelectionChange('unselect',{selection:item.id});await pgiCartScreen(next,false)}catch{say(t('serverError'))}}));
 card.append(head,e('strong',display.money(display.unit(item.amount_minor))));
 if(item.listing_title)card.append(e('p',item.listing_title,'live-muted'));
 if(item.service_kind==='publication'){
 const a=e('a',t('post'),'outline');a.href=pageHref('publish');card.append(e('p',fr?'Complétez votre annonce pour confirmer cette sélection.':'Complete your listing to confirm this selection.','live-muted'),a)
 }else{
 const eligible=(c.eligible_listings||[]).filter(l=>item.offer_code==='stay_renewal'?l.transaction_type==='short_stay':item.offer_code==='renewal'?l.transaction_type!=='short_stay'&&!pgiIsBusiness(l.type):true);
 if(!item.ready)card.append(e('p',fr?'Associez une annonce éligible avant le paiement.':'Choose an eligible listing before payment.','live-muted'));
 if(eligible.length){const f=e('form',undefined,'live-form');const target=field(f,'listing',fr?'Annonce concernée':'Listing','select',item.listing_id||'',[['',fr?'Choisir':'Select'],...eligible.map(l=>[l.id,l.title])]);target.required=true;formButton(f,fr?'Confirmer':'Confirm',async d=>{try{const next=await pgiCartSelectionChange('associate',{selection:item.id,listing:String(d.get('listing'))});await pgiCartScreen(next,false)}catch{say(fr?'Cette annonce ne peut pas recevoir cette option actuellement.':'This listing is not eligible for this option at present.')}});card.append(f)}
 else card.append(e('p',fr?'Vous devez disposer d’une annonce publiée et éligible.':'An eligible published listing is required.','live-muted'))
 }
 return card
}
`;
 src=swap(src,'async function pgiCartChange(action,id){',helper+'async function pgiCartChange(action,id){');
 src=swap(src,"return {rows,total,money:n=>fmt.format(n/scale)+' '+pgiTaxSuffix(lang)}","return {rows,total,unit,money:n=>fmt.format(n/scale)+' '+pgiTaxSuffix(lang)}");
 src=swap(src,"if(track)pgiCartMetric('view_cart',c.items);const money=display.money;if(!c.items?.length)","if(track&&(c.items?.length||!c.selections?.length))pgiCartMetric('view_cart',c.items);const money=display.money;if(!c.items?.length&&!c.selections?.length)");
 src=swap(src,"const total=e('div',undefined,'pgi-cart-total');total.append(e('span',w.total),e('strong',money(display.total)));","for(const offer of c.selections||[]){box.append(pgiCartSelectionCard(offer,c,display));display.total+=display.unit(offer.amount_minor)}const total=e('div',undefined,'pgi-cart-total');total.append(e('span',w.total),e('strong',money(display.total)));");
 src=swap(src,"async function customerAccount(){if(!customerUser){customerAuth();return}current='account';","async function customerAccount(){if(!customerUser){customerAuth();return}const chosen=pgiSelectedOffer();if(pgiSelectableOffers.has(chosen)){try{await pgiCartSelectionChange('select',{offer:chosen});location.assign(pgiCartHref());return}catch{say(t('serverError'))}}current='account';");
 return src
}
export function patchWorker(src){
 const start=src.indexOf('async function pgiCartEdge(request){'),end=src.indexOf('\nfunction pgiCartCollector()',start);
 if(start<0||end<=start||src.indexOf('async function pgiCartEdge(request){',start+1)>=0)throw Error('Unexpected cart edge');
 const code=`async function pgiCartEdge(request){
 const u=new URL(request.url),m=request.method,count=u.pathname==='/customer-cart/count';
 if(u.origin!=='https://pgi-estate.com'||request.headers.get('Sec-Fetch-Site')==='cross-site')return pgiSafeError(403);
 if(count?m!=='GET':!['GET','POST'].includes(m))return pgiSafeError(405);
 if(m==='POST'&&request.headers.get('Origin')!==u.origin)return pgiSafeError(403);
 try{
 const b=m==='POST'?await pgiBoundedJson(request,512):{};
 if(m==='GET'&&u.search)return pgiSafeError(400);
 let args={};
 if(m==='POST'){
 if(!b||typeof b!=='object'||Array.isArray(b))return pgiSafeError(400);
 const rules={add:['action','id'],remove:['action','id'],select:['action','offer'],unselect:['action','selection'],associate:['action','selection','listing']},keys=rules[b.action];
 if(!Array.isArray(keys)||Object.keys(b).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(b,k)))return pgiSafeError(400);
 if(['add','remove'].includes(b.action)&&!pgiIdValid(b.id)||['unselect','associate'].includes(b.action)&&!pgiIdValid(b.selection)||b.action==='associate'&&!pgiIdValid(b.listing)||b.action==='select'&&(typeof b.offer!=='string'||!/^[a-z0-9]{1,24}$/.test(b.offer)))return pgiSafeError(400);
 args={p_action:b.action,...(b.id?{p_draft:b.id}:{}),...(b.offer?{p_offer:b.offer}:{}),...(b.selection?{p_selection:b.selection}:{}),...(b.listing?{p_listing:b.listing}:{})};
 }else if(!count)args={p_action:'get'};
 if(!pgiCookie(request))return pgiSafeError(401);
 const s=await pgiSession(request);if(s.failed)return pgiSafeError(503,s.response);if(!s.user)return pgiSafeError(401,s.response);if(!s.jwt)return pgiSafeError(503,s.response);
 const r=await pgiRpc(PGI_DATA_BASE,s.jwt,count?'pgi_cart_count_v2':'pgi_cart_v2',args);
 if(!r.ok)return pgiSafeError(r.status===401||r.status===403?403:r.status===400?400:503,s.response);
 return pgiJson(await r.json(),200,s.response)
 }catch(e){return pgiSafeError(e.status||503)}
}`;
 return src.slice(0,start)+code+src.slice(end)
}
