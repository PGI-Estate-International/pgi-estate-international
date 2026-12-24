import {createUploadPost,createCheckedCopy,createViewGet} from './immersive-storage-signer.mjs';
import {inspectMp4Prefix,MAX_VIDEO_BYTES,MAX_VIDEO_HEADER} from '../core/immersive-upload.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
function response(status,data){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}})}
async function boundedBody(request){const reader=request.body?.getReader();if(!reader)throw Error('bounded_body');let size=0;const chunks=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>512){await reader.cancel();throw Error('bounded_body')}chunks.push(value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
async function readPrefix(response,expected){
 if(response.status!==206)throw Error('range_required');
 if(response.headers.get('Content-Type')?.split(';')[0]!=='video/mp4')throw Error('invalid_content_type');
 const n=Math.min(expected,MAX_VIDEO_HEADER),range=response.headers.get('Content-Range');
 if(range!==('bytes 0-'+(n-1)+'/'+expected)||Number(response.headers.get('Content-Length'))!==n)throw Error('invalid_content_range');
 const etag=response.headers.get('ETag');if(!etag||!/^[A-Za-z0-9"-]{1,128}$/.test(etag))throw Error('invalid_etag');
 const reader=response.body?.getReader();if(!reader)throw Error('empty_object');const bytes=new Uint8Array(n);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>n){await reader.cancel();throw Error('object_too_large')}bytes.set(value,offset);offset+=value.length}}finally{reader.releaseLock()}
 if(offset!==n)throw Error('incomplete_object');return {etag,...inspectMp4Prefix(bytes,expected)};
}
// Routes are off by default. ownerRpc must enforce existing server session/JWT;
// privateRpc uses server-only least-privilege database role. Storage credentials
// must be scoped to the isolated media project, never the main site project.
export function createNativeMediaEdge({enabled=false,origin='https://pgi-estate.com',ownerRpc,privateRpc,storage,fetcher=fetch,now=()=>Date.now(),rateLimit}){
 return async req=>{
  const u=new URL(req.url);const action={'/customer-immersive/upload':'upload','/customer-immersive/complete':'complete','/listing-immersive-video':'view'}[u.pathname];
  if(!enabled||!action)return response(404,{code:'not_available'});
  if(req.method!=='POST'||u.origin!==origin||u.search||req.headers.get('Origin')!==origin||req.headers.get('Sec-Fetch-Site')==='cross-site')return response(403,{code:'invalid_origin'});
  if(!storage||typeof privateRpc!=='function'||typeof ownerRpc!=='function'||typeof rateLimit!=='function')return response(503,{code:'not_available'});
  try{
   if(!await rateLimit(req,action))return response(429,{code:'rate_limit'});
   const b=await boundedBody(req);
   if(action==='view'){
    if(!exact(b,['listingId','assetId'])||!uuid.test(b.listingId)||!uuid.test(b.assetId))return response(400,{code:'invalid_request'});
    const t=await privateRpc('pgi_immersive.reserve_native_view',{p_listing:b.listingId,p_asset:b.assetId});
    if(t?.assetId!==b.assetId||!Number.isInteger(t.bytes)||t.bytes<32||t.bytes>MAX_VIDEO_BYTES)return response(403,{code:'not_available'});
    return response(200,await createViewGet({...storage,assetId:b.assetId,now:now()}));
   }
   if(action==='upload'){
    if(!exact(b,['draftId','bytes','duration','rights'])||!uuid.test(b.draftId)||!Number.isInteger(b.bytes)||b.bytes<32||b.bytes>MAX_VIDEO_BYTES||!Number.isInteger(b.duration)||b.duration<1||b.duration>60||b.rights!==true)return response(400,{code:'invalid_request'});
    const t=await ownerRpc(req,'pgi_immersive_request_upload',{p_draft:b.draftId,p_bytes:b.bytes,p_duration:b.duration,p_rights:true});
    if(!uuid.test(t?.assetId||'')||t.expectedBytes!==b.bytes)return response(403,{code:'not_available'});
    return response(200,{assetId:t.assetId,...await createUploadPost({...storage,assetId:t.assetId,expectedBytes:b.bytes,now:now()})});
   }
   if(!exact(b,['assetId'])||!uuid.test(b.assetId))return response(400,{code:'invalid_request'});
   const t=await ownerRpc(req,'pgi_immersive_upload_state',{p_asset:b.assetId});
   if(t?.assetId!==b.assetId)return response(403,{code:'not_available'});
   if(t.state==='checked'&&uuid.test(t.mediaId||''))return response(200,{id:t.mediaId,state:'pending'});
   if(t.state!=='reserved'||t.copyStarted||!Number.isInteger(t.expectedBytes)||t.expectedBytes<32||t.expectedBytes>MAX_VIDEO_BYTES)return response(409,{code:'review_required'});
   const claim=await privateRpc('pgi_immersive.claim_checked_copy',{p_asset:b.assetId});
   if(claim?.assetId!==b.assetId||claim.expectedBytes!==t.expectedBytes)return response(409,{code:'review_required'});
   const copy=await createCheckedCopy({...storage,assetId:b.assetId,now:now()});
   const copied=await fetcher(copy.url,{method:copy.method,headers:copy.headers,redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!copied.ok)throw Error('copy_failed');
   const xml=await copied.text();if(xml.length>16384||!xml.includes('CopyObjectResult')||xml.includes('<Error>'))throw Error('copy_failed');
   const ticket=await createViewGet({...storage,assetId:b.assetId,now:now()});
   const got=await fetcher(ticket.url,{headers:{Range:'bytes=0-'+(Math.min(t.expectedBytes,MAX_VIDEO_HEADER)-1)},redirect:'error',signal:AbortSignal.timeout(10000)});
   const info=await readPrefix(got,t.expectedBytes);
   const id=await privateRpc('pgi_immersive.finalize_checked',{p_asset:b.assetId,p_bytes:info.bytes,p_duration:Math.ceil(info.durationSeconds),p_width:info.width,p_height:info.height,p_etag:info.etag});
   if(!uuid.test(id||''))throw Error('not_confirmed');
   return response(200,{id,state:'pending'});
  }catch{return response(503,{code:'not_available_or_review_required'})}
 };
}
