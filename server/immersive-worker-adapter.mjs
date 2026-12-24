import {createImmersiveDraftEdge} from './immersive-edge.mjs';
import {createNativeMediaEdge} from './immersive-native-edge.mjs';
import {createViewGet} from './immersive-storage-signer.mjs';
import {syncImmersiveCrm} from './immersive-crm.mjs';
const APP='https://pgi-estate.com', ROLE='pgi_immersive_runtime';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fixedQueries=Object.freeze({
 'pgi_immersive.claim_checked_copy':['SELECT pgi_immersive.claim_checked_copy($1::uuid) AS result',['p_asset']],
 'pgi_immersive.finalize_checked':['SELECT pgi_immersive.finalize_checked($1::uuid,$2::integer,$3::integer,$4::integer,$5::integer,$6::text) AS result',['p_asset','p_bytes','p_duration','p_width','p_height','p_etag']],
 'pgi_immersive.reserve_native_view':['SELECT pgi_immersive.reserve_native_view($1::uuid,$2::uuid) AS result',['p_listing','p_asset']],
 'pgi_immersive.reserve_admin_native_view':['SELECT pgi_immersive.reserve_admin_native_view($1::uuid) AS result',['p_media']],
 'pgi_immersive.admin_candidates':['SELECT pgi_immersive.admin_candidates() AS result',[]],
 'pgi_immersive.admin_fallback_candidates':['SELECT pgi_immersive.admin_fallback_candidates() AS result',[]],
 'pgi_immersive.review_native_fallback':['SELECT pgi_immersive.review_native_fallback($1::uuid,$2::uuid) AS result',['p_native','p_youtube']],
 'pgi_immersive.review_candidate':['SELECT pgi_immersive.review_candidate($1::uuid,$2::boolean,$3::integer,$4::boolean) AS result',['p_media','p_approve','p_verified_duration','p_available']],
 'pgi_immersive.paid_option_report':['SELECT coalesce(jsonb_agg(to_jsonb(r)),\'[]\'::jsonb) AS result FROM pgi_immersive.paid_option_report($1::timestamptz,$2::timestamptz) r',['p_from','p_to']],
 'pgi_immersive.crm_option_snapshot':['SELECT pgi_immersive.crm_option_snapshot($1::text) AS result',['p_contact']],
 'pgi_immersive.crm_due_contacts':['SELECT pgi_immersive.crm_due_contacts() AS result',[]],
 'pgi_immersive.crm_mark':['SELECT pgi_immersive.crm_mark($1::text,$2::text) AS result',['p_contact','p_digest']],
 'pgi_immersive.record_storage_usage':['SELECT pgi_immersive.record_storage_usage($1::bigint,$2::timestamptz) AS result',['p_provider_bytes','p_checked_at']]
});
export const immersiveEnabled=env=>env?.PGI_IMMERSIVE_ENABLED==='1';
export function storageConfig(env){
 try{const endpoint=new URL(env?.PGI_IMMERSIVE_STORAGE_ENDPOINT);if(endpoint.protocol!=='https:'||!/^br-[a-z0-9-]+\.storage\.c-[0-9]+\.eu-central-1\.aws\.neon\.tech$/.test(endpoint.hostname)||endpoint.pathname!=='/'||endpoint.search||endpoint.hash||endpoint.username||endpoint.password)return null;
 const bucket=env?.PGI_IMMERSIVE_STORAGE_BUCKET;if(bucket!=='pgi-estate-immersive-private'||typeof env?.PGI_IMMERSIVE_STORAGE_ACCESS!=='string'||typeof env?.PGI_IMMERSIVE_STORAGE_SECRET!=='string'||env.PGI_IMMERSIVE_STORAGE_ACCESS.length<8||env.PGI_IMMERSIVE_STORAGE_SECRET.length<16)return null;
 return {endpoint:endpoint.origin+'/',bucket,region:'eu-central-1',accessKeyId:env.PGI_IMMERSIVE_STORAGE_ACCESS,secretAccessKey:env.PGI_IMMERSIVE_STORAGE_SECRET};
 }catch{return null}
}
export function publicImmersiveConfig(env){const sc=storageConfig(env);const nativeEnabled=immersiveEnabled(env)&&env?.PGI_IMMERSIVE_NATIVE_ENABLED==='1'&&Boolean(sc)&&Boolean(env?.PGI_IMMERSIVE_DB)&&Boolean(env?.INTAKE_WATCH);return {enabled:immersiveEnabled(env),nativeEnabled,...(nativeEnabled?{storageOrigin:new URL(sc.endpoint).origin,bucket:sc.bucket}:{})}}
export function createImmersivePrivateRpc(env,fetcher=fetch){
 return async(name,args={})=>{
  if(!Object.hasOwn(fixedQueries,name)||Object.keys(args).length!==fixedQueries[name][1].length||!fixedQueries[name][1].every(k=>Object.hasOwn(args,k)))throw Error('private_rpc_forbidden');
  const raw=env?.PGI_IMMERSIVE_DB;if(typeof raw!=='string')throw Error('private_db_unavailable');const c=new URL(raw);
  if(c.protocol!=='postgresql:'||c.username!==ROLE||!c.password||c.pathname!=='/neondb'||c.searchParams.get('sslmode')!=='require'||c.hostname!==env?.PGI_IMMERSIVE_DB_HOST||!/^ep-[a-z0-9-]+\.c-[0-9]+\.eu-central-1\.aws\.neon\.tech$/.test(c.hostname)||c.port||c.hash)throw Error('private_db_unavailable');
  const [query,fields]=fixedQueries[name];const result=await fetcher('https://'+c.hostname+'/sql',{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':raw,'Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},body:JSON.stringify({query,params:fields.map(k=>args[k]===null?null:String(args[k]))}),redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(result.status>=300&&result.status<400)throw Object.assign(Error('private_rpc_redirect'),{upstreamStatus:result.status});
  if(!result.ok)throw Object.assign(Error('private_rpc_failed'),{upstreamStatus:result.status});const j=await result.json();if(j?.rows?.length!==1||!Object.hasOwn(j.rows[0],'result'))throw Error('private_rpc_invalid');
  const value=j.rows[0].result;if(value===null)return null;if(typeof value!=='string')return value;if(value==='t'||value==='f')return value==='t';try{return JSON.parse(value)}catch{return value}
 };
}
function safeHeaders(response){const h=new Headers(response.headers);h.set('Cache-Control','private, no-store');h.set('X-Robots-Tag','noindex, nofollow');h.set('X-Content-Type-Options','nosniff');return new Response(response.body,{status:response.status,headers:h})}
export function immersiveCsp(headers,env,{listing=false,owner=false}={}){
 const h=new Headers(headers);if(!immersiveEnabled(env))return h;const policy=h.get('Content-Security-Policy');if(!policy)return h;const rules=new Map(policy.split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const [key,...v]=x.split(/\s+/);return [key,v]}));
 const add=(key,values)=>{let existing=rules.get(key)??rules.get('default-src')??["'self'"];rules.set(key,[...new Set([...existing.filter(v=>v!=="'none'"),...values])])};
 if(listing)add('frame-src',['https://www.youtube-nocookie.com','https://kuula.co','https://my.matterport.com']);
 const cfg=publicImmersiveConfig(env);if(cfg.nativeEnabled){if(listing)add('media-src',[cfg.storageOrigin]);if(owner)add('connect-src',[cfg.storageOrigin]);}
 h.set('Content-Security-Policy',[...rules].map(([k,v])=>k+' '+v.join(' ')).join('; '));return h;
}
async function boundedRate(env,request,action){
 if(!env?.INTAKE_WATCH)return false;
 const ip=request.headers.get('CF-Connecting-IP');if(!ip||ip.length>100)return false;
 // hash + daily bucket only; no raw IP stored, cap views globally and by network.
 const day=new Date().toISOString().slice(0,10),hashed=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(day+'|'+ip)));const h=Array.from(hashed.slice(0,16),x=>x.toString(16).padStart(2,'0')).join('');const slot=Math.floor(Date.now()/60000),limit=action==='view'?8:4;
 try{const r=await env.INTAKE_WATCH.prepare('INSERT INTO pgi_immersive_rate(k,slot,n) VALUES(?,?,1) ON CONFLICT(k,slot) DO UPDATE SET n=n+1 WHERE n<? RETURNING n').bind(action+':'+h,slot,limit).first();return Number.isInteger(r?.n)&&r.n<=limit}catch{return false}
}
export function createImmersiveWorkerRouter(deps){
 const {pgiCookie,pgiSession,pgiRpc,pgiSafeError,pgiJson,pgiBoundedJson,dataBase,assets,originalPortal,originalCss,portalAsset,cssAsset,hub,fetcher=fetch}=deps;
 const staticPaths=new Set(Object.keys(assets));
 const ownerRpc=async(req,name,args)=>{if(!pgiCookie(req))throw Error('auth');const s=await pgiSession(req);if(s.failed||!s.user||!s.jwt)throw Error('auth');const r=await pgiRpc(dataBase,s.jwt,name,args);if(!r.ok)throw Error('rpc_failed');return r.json()};
 const admin=async req=>{if(!pgiCookie(req))return null;try{const s=await pgiSession(req);return !s.failed&&s.user?.email?.toLowerCase()==='contact.pgi.estate@gmail.com'&&s.jwt?s:null}catch{return null}};
 function file(req,data,type){if(!['GET','HEAD'].includes(req.method))return pgiSafeError(405);return new Response(req.method==='HEAD'?null:data,{headers:{'Content-Type':type,'Cache-Control':'public,max-age=0,must-revalidate','X-Content-Type-Options':'nosniff'}})}
 return async(req,env)=>{
  const u=new URL(req.url);if(u.origin!==APP)return null;
  const on=immersiveEnabled(env),cfg=publicImmersiveConfig(env),path=u.pathname;
  if(path==='/portal.js'&&on)return file(req,(typeof portalAsset==='function'?portalAsset():portalAsset),'text/javascript; charset=utf-8');
  if(path==='/portal.css'&&on)return file(req,(typeof cssAsset==='function'?cssAsset():cssAsset),'text/css; charset=utf-8');
  if(staticPaths.has(path)){if(!on)return pgiSafeError(404);if(u.search)return pgiSafeError(400);return file(req,assets[path],path.endsWith('.mjs')||path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.json')?'application/json; charset=utf-8':'text/css; charset=utf-8')}
  if(path==='/listing-immersive-config'){if(!on||u.search)return pgiSafeError(404);if(req.method!=='GET')return pgiSafeError(405);return pgiJson(cfg.nativeEnabled?{nativeEnabled:true,storageOrigin:cfg.storageOrigin,bucket:cfg.bucket}:{nativeEnabled:false},200)}
  if(['/customer-immersive/upload','/customer-immersive/complete','/listing-immersive-video'].includes(path)){
   if(!cfg.nativeEnabled)return pgiSafeError(404);
   const edge=createNativeMediaEdge({enabled:true,origin:APP,ownerRpc,privateRpc:createImmersivePrivateRpc(env,fetcher),storage:storageConfig(env),fetcher,rateLimit:(r,a)=>boundedRate(env,r,a)});return safeHeaders(await edge(req))
  }
  if(path==='/customer-immersive'||path.startsWith('/customer-immersive/')){
   const edge=createImmersiveDraftEdge({enabled:on,origin:APP,pgiCookie,pgiSession,pgiRpc,pgiSafeError,pgiJson,pgiBoundedJson,dataBase,publicConfig:cfg});return edge(req)
  }
  if(['/moderation/immersive','/moderation/immersive-preview','/moderation/immersive-report','/moderation/immersive-crm','/moderation/immersive-fallback'].includes(path)){
   if(!on||u.search||req.headers.get('Sec-Fetch-Site')==='cross-site')return pgiSafeError(404);
   if(req.method!=='GET'&&(req.method!=='POST'||req.headers.get('Origin')!==APP))return pgiSafeError(403);
   const s=await admin(req);if(!s)return pgiSafeError(403);const rpc=createImmersivePrivateRpc(env,fetcher);
   try{
    if(path==='/moderation/immersive'){
     if(req.method==='GET')return pgiJson(await rpc('pgi_immersive.admin_candidates'),200,s.response);
     const b=await pgiBoundedJson(req,512);if(!b||Object.keys(b).length!==4||!uuid.test(b.id)||typeof b.approved!=='boolean'||typeof b.available!=='boolean'||!(b.duration===null||Number.isInteger(b.duration)&&b.duration>=1&&b.duration<=60)||b.approved&&!b.available)return pgiSafeError(400,s.response);
     return pgiJson({confirmed:await rpc('pgi_immersive.review_candidate',{p_media:b.id,p_approve:b.approved,p_verified_duration:b.duration,p_available:b.available})===true},200,s.response)
    }
    if(path==='/moderation/immersive-fallback'){
     if(req.method==='GET')return pgiJson(await rpc('pgi_immersive.admin_fallback_candidates'),200,s.response);
     const b=await pgiBoundedJson(req,256);if(!b||Object.keys(b).length!==3||!uuid.test(b.id||'')||!uuid.test(b.fallbackId||'')||b.sameVideo!==true)return pgiSafeError(400,s.response);
     return pgiJson({confirmed:await rpc('pgi_immersive.review_native_fallback',{p_native:b.id,p_youtube:b.fallbackId})===true},200,s.response)
    }
    if(path==='/moderation/immersive-preview'){if(req.method!=='POST'||!cfg.nativeEnabled)return pgiSafeError(405,s.response);const b=await pgiBoundedJson(req,256);if(Object.keys(b).length!==1||!uuid.test(b.id||''))return pgiSafeError(400,s.response);const ticket=await rpc('pgi_immersive.reserve_admin_native_view',{p_media:b.id});if(!uuid.test(ticket?.assetId||''))return pgiSafeError(503,s.response);return pgiJson(await createViewGet({...storageConfig(env),assetId:ticket.assetId,now:Date.now()}),200,s.response)}
    if(path==='/moderation/immersive-report'){if(req.method!=='GET')return pgiSafeError(405,s.response);const now=new Date(),start=new Date(now.getTime()-30*86400000);return pgiJson({from:start.toISOString(),to:now.toISOString(),rows:await rpc('pgi_immersive.paid_option_report',{p_from:start.toISOString(),p_to:now.toISOString()})},200,s.response)}
    if(req.method!=='POST'||!hub)return pgiSafeError(405,s.response);const b=await pgiBoundedJson(req,256);if(Object.keys(b).length!==1||!/^\d{1,30}$/.test(b.contactId||''))return pgiSafeError(400,s.response);const snap=await rpc('pgi_immersive.crm_option_snapshot',{p_contact:b.contactId});const result=await syncImmersiveCrm(snap,{...hub(env),enabled:true});return pgiJson(result,200,s.response)
   }catch(e){const allowed=['private_rpc_redirect','private_rpc_failed','private_rpc_invalid','private_rpc_forbidden','private_db_unavailable'];const stage=allowed.includes(e?.message)?e.message:'private_rpc_transport';const detail=String(e?.message||'');const fault=/illegal invocation|incorrect this|incompatible receiver/i.test(detail)?'binding':/cache.*(not implemented|unsupported|invalid)|not supported.*cache/i.test(detail)?'cache_option':/abort|timeout|timed out/i.test(detail)||['TimeoutError','AbortError'].includes(e?.name)?'timeout':/redirect/i.test(detail)?'redirect':/invalid url|failed to parse url/i.test(detail)?'url':/network|fetch failed|connection lost|dns|tls/i.test(detail)?'network':/subrequest|limit exceeded/i.test(detail)?'quota':/json|unexpected token/i.test(detail)?'json':'other';return pgiJson({code:'service_unavailable',stage,fault,errorType:['TypeError','Error','TimeoutError','AbortError','SyntaxError','ReferenceError'].includes(e?.name)?e.name:'unknown',...(Number.isInteger(e?.upstreamStatus)?{upstreamStatus:e.upstreamStatus}:{})},503,s.response)}
  }
  return null;
 };
}

export async function syncImmersiveCrmDue(env,{hub,fetcher=fetch}){if(!immersiveEnabled(env)||env?.PGI_IMMERSIVE_CRM_ENABLED!=='1'||!hub)return [];const rpc=createImmersivePrivateRpc(env,fetcher),rows=await rpc('pgi_immersive.crm_due_contacts'),statuses=[];if(!Array.isArray(rows)||rows.length>20)throw Error('invalid_crm_queue');for(const row of rows){try{if(!/^[a-f0-9]{64}$/.test(row?.digest||''))continue;const r=await syncImmersiveCrm(row.snapshot,{...hub(env),enabled:true});if(['synced','unchanged'].includes(r.status))await rpc('pgi_immersive.crm_mark',{p_contact:row.snapshot.contactId,p_digest:row.digest});statuses.push(r.status)}catch{statuses.push('retry')}}return statuses}
