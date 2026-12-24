// QA patch to the actual existing GA collector, preserving consent and its
// privacy-safe routes. No separate measurement ID, pixels, or analytics cookies.
export function patchImmersiveAnalytics(source){
 let s=source;const once=(from,to)=>{if(s.split(from).length!==2)throw Error('analytics_anchor_changed:'+from.slice(0,60));s=s.replace(from,to)};
 function literal(name,fn){const needle='const '+name+'=',i=s.indexOf(needle);if(i<0)throw Error('missing_literal');const start=i+needle.length,m=s.slice(start).match(/^"(?:[^"\\]|\\.)*"/);if(!m)throw Error('literal_changed');const value=JSON.parse(m[0]),changed=fn(value);s=s.slice(0,start)+JSON.stringify(changed)+s.slice(start+m[0].length)}
 literal('PGI_METRIC_CLIENT',x=>{const a='function emit(name,p={})';if(x.split(a).length!==2)throw Error('emit_anchor');return x.replace(a,"window.__pgiImmersivePublicMetric=(kind,action)=>{if(!['video','360','3d'].includes(kind)||!['open','ready','error'].includes(action))return false;return emit('immersive_'+action,{media_kind:kind})};\n "+a)});
 literal('PGI_METRIC_SCHEMA',x=>{const a="pagination_click section_view');",b='const rules={';if(x.split(a).length!==2||x.split(b).length!==2)throw Error('schema_anchor');return x.replace(a,"pagination_click section_view immersive_open immersive_ready immersive_error');").replace(b,b+"media_kind:v=>['video','360','3d'].includes(v),")});
 // Private collector and sender: include one real purchase, from the owner's
 // server-derived receipt; retain old EUR cart event validation unchanged.
 const start=s.indexOf('function pgiCartCollector(){'),end=s.indexOf('function pgiPrivateAnalyticsClient(){',start);if(start<0||end<0)throw Error('private_collector_anchor');
 let c=s.slice(start,end);
 const rep=(x,a,b)=>{if(x.split(a).length!==2)throw Error('private_anchor:'+a.slice(0,60));return x.replace(a,b)};
 c=rep(c,"photo:'Extra photo'","photo:'Extra photo',renewal:'Listing renewal',stay_renewal:'Short stay renewal',bump:'Bump',premium7:'Premium 7 days',premium30:'Premium 30 days',immersive_video:'Video',immersive_360:'360 tour',immersive_3d:'3D tour',immersive_pack:'Immersive tour pack'");
 c=rep(c,'"stay_calendar_saved"]','"stay_calendar_saved","purchase"]');
 c=rep(c,"if(!started){started=true;","if(m.name==='purchase'){const currencies=new Set('EUR USD GBP AUD BRL CAD COP CRC DKK HUF ISK ILS CHF MXN NOK NZD PLN DOP RON SEK CZK'.split(' '));if(!/^pgi-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(m.transaction_id||'')||!currencies.has(m.currency)||!Array.isArray(m.items)||!m.items.length||m.items.length>60)return;let sum=0;const items=[];for(const x of m.items){if(!Object.hasOwn(sku,x.item_id)||!Number.isFinite(x.price)||x.price<0||x.price>100000000||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>31)return;sum+=x.price*x.quantity;items.push({item_id:x.item_id,item_name:sku[x.item_id],price:x.price,quantity:x.quantity})}if(!items.some(x=>x.item_id.startsWith('immersive_'))||!Number.isFinite(sum)||sum<=0)return;params.currency=m.currency;params.transaction_id=m.transaction_id;params.value=Math.round(sum*100)/100;params.items=items} if(!started){started=true;");
 s=s.slice(0,start)+c+s.slice(end);
 const p=s.indexOf('function pgiPrivateAnalyticsClient(){'),q=s.indexOf('window.__pgiPrivateMetric=send;',p);if(p<0||q<0)throw Error('private_client_anchor');let v=s.slice(p,q);
 v=rep(v,'"stay_calendar_saved"]),screens','"stay_calendar_saved","purchase"]),screens');
 v=rep(v,'client_id:clientId()};','client_id:clientId(),...(m.name==="purchase"?{transaction_id:m.transaction_id,currency:m.currency}: {})};');
 return s.slice(0,p)+v+s.slice(q);
}
