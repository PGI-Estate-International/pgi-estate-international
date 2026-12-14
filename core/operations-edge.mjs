// Restricted moderation and photo RPC gateway. No admin credential is stored here.
const pgiIdValid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
async function pgiRpc(base,token,name,args){return fetch(base+'/rpc/'+name,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(args),redirect:'manual',signal:AbortSignal.timeout(10000),cache:'no-store'})}
async function pgiBoundedJson(req,max){if(req.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Object.assign(Error('json'),{status:415});const rd=req.body?.getReader();if(!rd)throw Object.assign(Error('body'),{status:400});const parts=[];let n=0;while(true){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>max){await rd.cancel();throw Object.assign(Error('size'),{status:413})}parts.push(value)}const bytes=new Uint8Array(n);let i=0;for(const p of parts){bytes.set(p,i);i+=p.length}try{const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b}catch{throw Object.assign(Error('json'),{status:400})}}
async function pgiOperations(request,base,session,json,error){
 const s=await session(request);if(s.failed)return error(503,s.response);if(!s.user)return error(401,s.response);if(!s.jwt)return error(503,s.response);
 const u=new URL(request.url),m=request.method;let rpc,args={};
 try{
 if(u.pathname==='/customer-overview'){if(m!=='GET')return error(405,s.response);rpc='pgi_customer_overview'}
 else if(u.pathname==='/moderation/cockpit'){if(s.user.email?.toLowerCase()!=='contact.pgi.estate@gmail.com')return error(403,s.response);if(m!=='GET')return error(405,s.response);rpc='pgi_cockpit'}
 else if(u.pathname==='/customer-withdraw'){if(m!=='POST')return error(405,s.response);const b=await pgiBoundedJson(request,1024);if(!pgiIdValid(b.listing_id)||Object.keys(b).length!==1)return error(400,s.response);rpc='pgi_withdraw_listing';args={p_id:b.listing_id}}
 else if(u.pathname==='/moderation/queue'){if(s.user.email.toLowerCase()!=='contact.pgi.estate@gmail.com')return error(403,s.response);if(m!=='GET')return error(405,s.response);rpc='pgi_moderation_queue'}
 else if(u.pathname==='/moderation/decision'){if(s.user.email.toLowerCase()!=='contact.pgi.estate@gmail.com')return error(403,s.response);if(m!=='POST')return error(405,s.response);const b=await pgiBoundedJson(request,2048);if(!pgiIdValid(b.submission_id)||!['approve','reject'].includes(b.action)||typeof b.expected!=='string'||!Number.isFinite(Date.parse(b.expected)))return error(400,s.response);rpc='pgi_moderate';args={p_submission:b.submission_id,p_action:b.action,p_expected:b.expected}}
 else if(u.pathname==='/customer-photos'){if(m==='POST'){const b=await pgiBoundedJson(request,202000);if(!pgiIdValid(b.draft_id)||!Number.isInteger(b.slot)||b.slot<1||b.slot>3||typeof b.image!=='string'||b.image.length>200000||!/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(b.image))return error(400,s.response);rpc='pgi_photo_put';args={p_draft:b.draft_id,p_slot:b.slot,p_image:b.image}}else if(m==='GET'){const id=u.searchParams.get('draft_id'),slot=Number(u.searchParams.get('slot'));if(!pgiIdValid(id)||!Number.isInteger(slot)||slot<1||slot>3)return error(400,s.response);rpc='pgi_photo_get';args={p_draft:id,p_slot:slot}}else return error(405,s.response)}
 else return error(404,s.response);
 const r=await pgiRpc(base,s.jwt,rpc,args);if(!r.ok)return error(r.status===401||r.status===403?403:r.status>=500?503:400,s.response);
 const d=await r.json();return json(rpc==='pgi_moderation_queue'?{items:d}:d,200,s.response);
 }catch(e){return error(e.status||503,s.response)}
}
async function pgiPublicPhoto(request,base,authBase,headers){
 const u=new URL(request.url),match=/^\/listing-photo\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/([1-3])\.webp$/i.exec(u.pathname);
 if(!match||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404});
 try{const token=await pgiAnonymousJwt(authBase,fetch);const r=await pgiRpc(base,token,'pgi_photo_public',{p_listing:match[1],p_slot:Number(match[2])});if(!r.ok)return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});const d=await r.json();if(!d?.image)return new Response(null,{status:404,headers:{'Cache-Control':'public,max-age=30'}});const bytes=Uint8Array.from(atob(d.image),c=>c.charCodeAt(0));return new Response(request.method==='HEAD'?null:bytes,{headers:{...headers,'Content-Type':'image/webp','Cache-Control':'public,max-age=60','X-Content-Type-Options':'nosniff'}})}catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}
}
