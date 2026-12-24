// Isolated analytics adapter. Only a trusted owner-scoped receipt endpoint may
// supply a payment event. No browser-supplied price, PII or media URL.
const offers=Object.freeze({
 listing:'Listing publication',stay30:'Short stay publication',business30:'Business publication 30 days',business90:'Business publication 90 days',business180:'Business publication 180 days',photo:'Extra photo',renewal:'Listing renewal',stay_renewal:'Short stay renewal',bump:'Bump',premium7:'Premium 7 days',premium30:'Premium 30 days',
 immersive_video:'Video',immersive_360:'360 tour',immersive_3d:'3D tour',immersive_pack:'Immersive package'
});
const immersive=new Set(['immersive_video','immersive_360','immersive_3d','immersive_pack']);
const currencyScale={EUR:100,USD:100,GBP:100,AUD:100,BRL:100,CAD:100,COP:100,CRC:100,DKK:100,HUF:100,ISK:100,ILS:100,CHF:100,MXN:100,NOK:100,NZD:100,PLN:100,DOP:100,RON:100,SEK:100,CZK:100};
const allowedKinds=new Set(['video','360','3d']);
export function immersiveInteraction(kind,action,consent){
 if(consent!==true||!allowedKinds.has(kind)||!['open','ready','error'].includes(action))return null;
 return {name:'immersive_'+action,params:{media_kind:kind}};
}
export function verifiedPurchase(receipt,consent){
 if(consent!==true||receipt?.verified!==true||!/^pgi-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(receipt.transactionId||'')||!Object.hasOwn(currencyScale,receipt.currency)||!Number.isSafeInteger(receipt.totalMinor)||receipt.totalMinor<=0||!Array.isArray(receipt.lines)||receipt.lines.length<1||receipt.lines.length>60)return null;
 const scale=currencyScale[receipt.currency],items=[]; if(receipt.currency==='ISK'&&receipt.totalMinor%100!==0)return null;let total=0,hasImmersive=false;
 for(const l of receipt.lines){
  if(!Object.hasOwn(offers,l?.sku)||!Number.isSafeInteger(l.unitMinor)||l.unitMinor<0||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>31)return null;
  if(receipt.currency==='ISK'&&l.unitMinor%100!==0)return null;
  if(immersive.has(l.sku)){if(l.quantity!==1||l.unitMinor<=0)return null;hasImmersive=true}
  total+=l.unitMinor*l.quantity;if(!Number.isSafeInteger(total))return null;
  items.push({item_id:l.sku,item_name:offers[l.sku],price:l.unitMinor/scale,quantity:l.quantity});
 }
 if(!hasImmersive||total!==receipt.totalMinor)return null;
 return {name:'purchase',params:{transaction_id:receipt.transactionId,currency:receipt.currency,value:total/scale,items}};
}
// GA4 e-commerce transaction_id deduplicates retried events. Use one receipt for
// the whole basket; don't separately count a purchase for each option or page view.
// In-app guard avoids redundant emission during a single active browser session.
export function makeMeasurementDispatch(emit){
 const sent=new Set();
 return (receipt,consent)=>{const event=verifiedPurchase(receipt,consent);if(!event||sent.has(event.params.transaction_id))return false;
  if(emit(event)!==true)return false;sent.add(event.params.transaction_id);return true;};
}
