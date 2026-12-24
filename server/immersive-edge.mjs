import {parseMedia} from '../core/immersive-media.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const keys=(obj,expected)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===expected.length&&expected.every(k=>Object.hasOwn(obj,k));
// Additive candidate aligned with the existing authenticated customer API. Inject only
// existing session/RPC adapters; never accept an identity or moderation state from the request.
export function createImmersiveDraftEdge({enabled,origin='https://pgi-estate.com',pgiSession,pgiCookie,pgiRpc,pgiSafeError,pgiJson,pgiBoundedJson,dataBase,publicConfig={enabled:true,nativeEnabled:false}}){
 return async request=>{
  const u=new URL(request.url),renewal=u.pathname==='/customer-immersive/renewal',selection=u.pathname==='/customer-immersive/selection'||renewal,receipt=u.pathname==='/customer-immersive/receipts',config=u.pathname==='/customer-immersive/config';if(enabled!==true||(!selection&&!receipt&&!config&&u.pathname!=='/customer-immersive'))return pgiSafeError(404);
  if(u.origin!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return pgiSafeError(403);
  const method=request.method;if((receipt||config)&&(method!=='GET'||u.search))return pgiSafeError(405);if(!['GET','POST'].includes(method))return pgiSafeError(405);
  if(method==='POST'&&(u.search||request.headers.get('Origin')!==origin))return pgiSafeError(403);
  if(!pgiCookie(request))return pgiSafeError(401);
  let name,args;
  try{
   if(receipt||config){name='pgi_immersive_recent_receipts';args={};}else if(method==='GET'){
    const pairs=[...u.searchParams];if(pairs.length!==1||pairs[0][0]!=='id'||!uuid.test(pairs[0][1]))return pgiSafeError(400);
    name=renewal?'pgi_immersive_renewal_state':selection?'pgi_immersive_selection_state':'pgi_immersive_draft_candidates';args=renewal?{p_quote:pairs[0][1].toLowerCase()}:{p_draft:pairs[0][1].toLowerCase()};
   }else{
    const b=await pgiBoundedJson(request,1500);if(selection){
     const skus=['immersive_video','immersive_360','immersive_3d','immersive_pack'];
     if(!keys(b,['id','sku','mediaIds','remove'])||!uuid.test(b.id)||!skus.includes(b.sku)||typeof b.remove!=='boolean'||!Array.isArray(b.mediaIds)||b.mediaIds.some(x=>typeof x!=='string'||!uuid.test(x))||new Set(b.mediaIds).size!==b.mediaIds.length||b.mediaIds.length!==(b.remove?0:b.sku==='immersive_pack'?3:1))return pgiSafeError(400);
     name=renewal?'pgi_immersive_renewal_select':'pgi_immersive_select';args={...(renewal?{p_quote:b.id.toLowerCase()}:{p_draft:b.id.toLowerCase()}),p_sku:b.sku,p_media_ids:b.mediaIds.map(x=>x.toLowerCase()),p_remove:b.remove};
    }else{
    if(!keys(b,['id','kind','url','rights','duration'])||!uuid.test(b.id)||b.rights!==true||!['video','360','3d'].includes(b.kind))return pgiSafeError(400);
    if(b.kind==='video'?(!Number.isInteger(b.duration)||b.duration<1||b.duration>60):b.duration!==null)return pgiSafeError(400);
    let x;try{x=parseMedia(b.kind,b.url)}catch{return pgiSafeError(400)}
    name='pgi_immersive_submit_candidate';args={p_draft:b.id.toLowerCase(),p_kind:x.kind,p_provider:x.provider,p_provider_id:x.providerId,p_rights:true,p_duration:b.duration};
    }
   }
   const s=await pgiSession(request);if(s.failed||!s.jwt&&s.user)return pgiSafeError(503,s.response);if(!s.user)return pgiSafeError(401,s.response);
   if(config){const response=pgiJson(publicConfig,200,s.response);response.headers.set('Cache-Control','private, no-store');return response;}
   const result=await pgiRpc(dataBase,s.jwt,name,args);if(!result.ok)return pgiSafeError([401,403].includes(result.status)?403:result.status===400?400:503,s.response);
   const data=await result.json();if(receipt?!Array.isArray(data):selection?(method==='GET'?(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.totalMinor)||data.currency!=='EUR'||typeof data.ready!=='boolean'):(!data||typeof data.selected!=='boolean'||typeof data.sku!=='string')):(method==='GET'?!Array.isArray(data):!data||!uuid.test(data.id||'')||!['pending','approved'].includes(data.state)))return pgiSafeError(503,s.response);
   const response=pgiJson(data,200,s.response);response.headers.set('Cache-Control','private, no-store');return response;
  }catch{return pgiSafeError(503)}
 };
}
