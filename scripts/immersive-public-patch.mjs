import fs from 'node:fs';
const labels=JSON.parse(fs.readFileSync(new URL('../core/immersive-copy.json',import.meta.url),'utf8'));
export function patchImmersivePublic(source,{enabled=false}={}){
 if(!enabled)return source;let s=source;const once=(from,to)=>{if(s.split(from).length!==2)throw Error('catalogue_anchor_changed:'+from.slice(0,70));s=s.replace(from,to)};
 once("photo_slots,price_per_m2_minor,premium_rank,advertiser_type';","photo_slots,price_per_m2_minor,premium_rank,advertiser_type,immersive_media';");
 once("const rows=await r.json();if(!Array.isArray(rows))return respond({code:'catalogue_unavailable'},503);if(id)return rows.length?respond({listing:rows[0]})","const rawRows=await r.json();if(!Array.isArray(rawRows))return respond({code:'catalogue_unavailable'},503);const rows=rawRows.map(x=>{const m=pgiImmersiveDescriptors(x.immersive_media);if(m.length)return {...x,immersive_media:m};const {immersive_media,...old}=x;return old});if(id)return rows.length?respond({listing:rows[0]})");
 const a="function pgiGallery(l,x,id,compact,badge=''){";
 const helpers=`const PGI_IMMERSIVE_LABELS=${JSON.stringify(labels)};
 function pgiImmersiveDescriptors(rows){if(!Array.isArray(rows))return [];const seen=new Set(),out=[];for(const m of rows){if(!m||seen.has(m.kind))continue;const id=m.providerId;let ok=false;if(typeof id==="string"){if(m.kind==="video")ok=m.provider==="youtube"&&/^[A-Za-z0-9_-]{11}$/.test(id)||m.provider==="native"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);else if(m.kind==="360")ok=m.provider==="kuula"&&/^[A-Za-z0-9_-]{4,24}$/.test(id);else if(m.kind==="3d")ok=m.provider==="matterport"&&/^[A-Za-z0-9]{8,20}$/.test(id)}if(ok){seen.add(m.kind);out.push({kind:m.kind,provider:m.provider,providerId:id})}}return out}
 function pgiImmersiveCard(l,x){const m=pgiImmersiveDescriptors(x.immersive_media);if(!m.length)return '';const w=PGI_IMMERSIVE_LABELS[l]||PGI_IMMERSIVE_LABELS.en;const k=['video','360','3d'];return '<span class="pgi-immersive-card-mark" title="'+e(m.map(v=>w[k.indexOf(v.kind)]).join(' · '))+'" aria-label="'+e(m.map(v=>w[k.indexOf(v.kind)]).join(' · '))+'">'+m.map(v=>({"video":"▶","360":"360°","3d":"3D"}[v.kind])).join(' · ')+'</span>'}
 function pgiImmersiveDetail(l,x,id){const m=pgiImmersiveDescriptors(x.immersive_media);if(!m.length)return '';return '<section class="pgi-immersive-detail" data-immersive-listing="'+e(id)+'" data-immersive-media="'+e(JSON.stringify(m))+'" data-immersive-language="'+e(l)+'"></section><link rel="stylesheet" href="/pgi-immersive-view.css"><script type="module" src="/pgi-immersive-public-entry.mjs"></script>'}
 `;
 once(a,helpers+a);
 once("if(!slots.length)return badge;const w=pgiPhotoPublicWords(l),label=w.title;return '<div class=\"pgi-gallery-wrap'+(badge?' pgi-premium-photo':'')+'\">'+badge+'<div class=\"'","const imm=compact?pgiImmersiveCard(l,x):'';if(!slots.length)return badge+imm;const w=pgiPhotoPublicWords(l),label=w.title;return '<div class=\"pgi-gallery-wrap'+(badge?' pgi-premium-photo':'')+(imm?' pgi-immersive-marked':'')+'\">'+badge+imm+'<div class=\"'");
 once("pgiGallery(l,x,id,false,pgiPremiumBadge(l,isPremium))+'<div class=\"pgi-detail-layout\">","pgiGallery(l,x,id,false,pgiPremiumBadge(l,isPremium))+pgiImmersiveDetail(l,x,id)+'<div class=\"pgi-detail-layout\">");
 return s;
}
