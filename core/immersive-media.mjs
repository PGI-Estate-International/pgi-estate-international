// Additive candidate, not wired to live checkout. IDs, amounts and approval are server-owned.
export const IMMERSIVE_SKUS=Object.freeze({immersive_video:290,immersive_360:490,immersive_3d:690,immersive_pack:990});
export const MEDIA_KINDS=Object.freeze(['video','360','3d']);
const skuKind={immersive_video:['video'],immersive_360:['360'],immersive_3d:['3d'],immersive_pack:MEDIA_KINDS};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const idRe={youtube:/^[A-Za-z0-9_-]{11}$/,kuula:/^[A-Za-z0-9_-]{4,24}$/,matterport:/^[A-Za-z0-9]{8,20}$/};
const fail=(code)=>{throw Object.assign(new Error(code),{code})};
export function parseMedia(kind,input){
 if(!MEDIA_KINDS.includes(kind)||typeof input!=='string'||input.length>700||/[\u0000-\u0020\u007f\\]/.test(input))fail('invalid_media');
 let u;try{u=new URL(input)}catch{fail('invalid_media')};if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)fail('invalid_media');
 const h=u.hostname,p=u.pathname;let id,provider;
 if(kind==='video'){
  provider='youtube';if(h==='youtu.be'&&/^\/[A-Za-z0-9_-]{11}$/.test(p))id=p.slice(1);
  else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(h)&&p==='/watch'&&u.searchParams.getAll('v').length===1)id=u.searchParams.get('v');
  else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(h)&&/^\/shorts\/[A-Za-z0-9_-]{11}$/.test(p))id=p.split('/')[2];
 }else if(kind==='360'&&['kuula.co','www.kuula.co'].includes(h)){
  provider='kuula';const m=p.match(/^\/(?:share|post)\/([A-Za-z0-9_-]{4,24})\/?$/);if(m)id=m[1];
 }else if(kind==='3d'&&h==='my.matterport.com'&&p==='/show/'&&u.searchParams.getAll('m').length===1){provider='matterport';id=u.searchParams.get('m')}
 if(!provider||!idRe[provider].test(id||''))fail('unsupported_media_provider');
 // All user query options are discarded, not forwarded. No network request or redirect follow.
 return Object.freeze({kind,provider,providerId:id});
}
export function mediaEmbed(row){
 if(!row||!idRe[row.provider]?.test(row.providerId)||!MEDIA_KINDS.includes(row.kind))fail('invalid_media_record');
 const id=row.providerId; if(row.kind==='video'&&row.provider==='youtube')return `https://www.youtube-nocookie.com/embed/${id}?autoplay=0&playsinline=1&end=60`;
 if(row.kind==='360'&&row.provider==='kuula')return `https://kuula.co/share/${id}?initload=0`;
 if(row.kind==='3d'&&row.provider==='matterport')return `https://my.matterport.com/show/?m=${id}&play=0`;
 fail('invalid_media_record');
}
export function validMediaDescriptor(row){
 if(row?.kind==='video'&&row.provider==='native'&&uuid.test(row.providerId||'')&&row.providerId===row.providerId.toLowerCase())return true;
 try{mediaEmbed(row);return true}catch{return false}
}
export function quoteImmersive({draftId,selection,media,market,enabledMarkets,owned,listingDurationDays,renewal=false,renewalConsent=false}){
 if(!uuid.test(draftId||'')||owned!==true||!Array.isArray(enabledMarkets)||!enabledMarkets.includes(market)||!Number.isInteger(listingDurationDays)||listingDurationDays<1||listingDurationDays>180)fail('invalid_listing_scope');
 if(!Array.isArray(selection)||!selection.length||selection.length>3||new Set(selection).size!==selection.length||selection.some(s=>!Object.hasOwn(IMMERSIVE_SKUS,s))||selection.includes('immersive_pack')&&selection.length!==1)fail('invalid_selection');
 if(renewal&&renewalConsent!==true)fail('renewal_consent_required');
 const kinds=selection.flatMap(s=>skuKind[s]);if(!Array.isArray(media)||media.length>3||new Set(media.map(m=>m.kind)).size!==media.length)fail('invalid_media_records');
 for(const kind of kinds){const m=media.find(x=>x.kind===kind);if(!m||m.approval!=='approved'||m.rightsConfirmed!==true||m.available!==true||m.draftId!==draftId)fail('media_review_required');if(!validMediaDescriptor(m))fail('invalid_media_record');if(kind==='video'&&(!Number.isFinite(m.durationSeconds)||m.durationSeconds<1||m.durationSeconds>60))fail('video_duration');}
 const lines=selection.map(sku=>Object.freeze({draftId,sku,quantity:1,unitMinor:IMMERSIVE_SKUS[sku],currency:'EUR',durationDays:listingDurationDays,kind:'one_time'}));return Object.freeze({draftId,market,currency:'EUR',totalMinor:lines.reduce((a,b)=>a+b.unitMinor,0),lines:Object.freeze(lines),renewal:Boolean(renewal)});
}
// Mapping fetched from the correct Stripe catalogue by trusted backend adapter. Never accept it from the browser.
export function stripeImmersiveLines(quote,prices){if(!quote||!Array.isArray(quote.lines)||!quote.lines.length)fail('invalid_quote');let sum=0;const seen=new Set(),out=quote.lines.map(x=>{const p=prices?.[x.sku];if(seen.has(x.sku)||!Object.hasOwn(IMMERSIVE_SKUS,x.sku)||x.quantity!==1||x.unitMinor!==IMMERSIVE_SKUS[x.sku]||x.currency!=='EUR'||!p||!/^price_[A-Za-z0-9]+$/.test(p.id)||p.active!==true||p.livemode!==false||p.type!=='one_time'||p.currency!=='eur'||p.unit_amount!==x.unitMinor)fail('stripe_price_mismatch');seen.add(x.sku);sum+=x.unitMinor;return {price:p.id,quantity:1}});if(sum!==quote.totalMinor||quote.currency!=='EUR'||seen.has('immersive_pack')&&seen.size>1)fail('invalid_quote');return out;}
export function publicMedia(rows,now=Date.now()){
 if(!Array.isArray(rows))return [];const seen=new Set();return rows.filter(x=>{if(!x||!MEDIA_KINDS.includes(x.kind)||seen.has(x.kind)||x.published!==true||x.approval!=='approved'||x.paymentStatus!=='paid'||x.available!==true||!Number.isFinite(Date.parse(x.expiresAt))||Date.parse(x.expiresAt)<=now)return false;if(!validMediaDescriptor(x))return false;seen.add(x.kind);return true}).map(({kind,provider,providerId})=>({kind,provider,providerId}));
}
