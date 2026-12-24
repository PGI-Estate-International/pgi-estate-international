// Update only dedicated, explicitly provisioned PGI fields on an already linked
// contact in the correct HubSpot portal. No contact/deal creation or email use.
// Inject existing authenticated HubSpot bridge adapter (same verified account).
const COUNTS=['pgi_immersive_video_count','pgi_immersive_360_count','pgi_immersive_3d_count','pgi_immersive_pack_count'];
const LAST='pgi_immersive_last_paid';
export function crmOptionProperties(s){
 if(!s||!/^\d{1,30}$/.test(s.contactId||''))return null;
 const fields={};
 for(const k of COUNTS){if(!Number.isSafeInteger(s[k])||s[k]<0)return null;fields[k]=String(s[k]);}
 const date=s[LAST];if(date!==null&&(typeof date!=='string'||!Number.isFinite(Date.parse(date))))return null;
 fields[LAST]=date===null?'':new Date(date).toISOString();
 return fields;
}
export async function syncImmersiveCrm(snapshot,{verifyPortal,readContact,patchContact,enabled=false}){
 if(enabled!==true)return {status:'disabled'};
 const properties=crmOptionProperties(snapshot);if(!properties)return {status:'invalid_snapshot'};
 const portal=await verifyPortal();if(Number(portal?.hub_id)!==149997061)return {status:'wrong_portal'};
 const contact=await readContact(snapshot.contactId,Object.keys(properties));
 if(String(contact?.id)!==snapshot.contactId||!contact.properties||Object.keys(properties).some(k=>!Object.hasOwn(contact.properties,k)))return {status:'fields_or_contact_unavailable'};
 if(Object.entries(properties).every(([k,v])=>String(contact.properties[k]??'')===v))return {status:'unchanged'};
 await patchContact(snapshot.contactId,properties);
 const actual=await readContact(snapshot.contactId,Object.keys(properties));
 if(String(actual?.id)!==snapshot.contactId||!Object.entries(properties).every(([k,v])=>String(actual.properties?.[k]??'')===v))return {status:'unconfirmed'};
 return {status:'synced'};
}
