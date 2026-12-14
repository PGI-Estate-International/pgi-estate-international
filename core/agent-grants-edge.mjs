// First-party key issuance; external requests are scoped to private drafts and review only.
const pgiAgentHash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const pgiNewAgentKey=()=> 'pgi_'+Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
async function pgiAgentKeys(request,base,session,json,error){
 const s=await session(request);if(s.failed)return error(503,s.response);if(!s.user)return error(401,s.response);if(!s.jwt)return error(503,s.response);
 try{let name,args={},token;const m=request.method;if(m==='GET')name='pgi_agent_keys_list';
 else if(m==='POST'){const b=await pgiBoundedJson(request,2048);if(typeof b.label!=='string'||!b.label.trim()||b.label.length>80||typeof b.allow_review!=='boolean')return error(400,s.response);name='pgi_agent_key_create';token=pgiNewAgentKey();args={p_hash:await pgiAgentHash(token),p_label:b.label,p_review:b.allow_review}}
 else if(m==='PATCH'){const b=await pgiBoundedJson(request,2048);if(!pgiIdValid(b.id))return error(400,s.response);name='pgi_agent_key_revoke';args={p_id:b.id}}
 else return error(405,s.response);
 const r=await pgiRpc(base,s.jwt,name,args);if(!r.ok)return error(r.status===401||r.status===403?403:r.status>=500?503:400,s.response);const d=await r.json();return json(m==='GET'?{items:d}:token?{...d,token}:d,m==='POST'?201:200,s.response)
 }catch(e){return error(e.status||503,s.response)}
}
async function pgiAgentAction(request,base,authBase,json,error){
 if(request.method!=='POST')return error(405);const auth=request.headers.get('Authorization')||'',id=request.headers.get('Idempotency-Key')||'',match=/^Bearer (pgi_[a-f0-9]{64})$/.exec(auth);if(!match)return error(401);if(!/^[A-Za-z0-9_.:-]{8,100}$/.test(id))return error(400);
 try{const u=new URL(request.url),op=u.pathname==='/agent/drafts'?'draft':u.pathname==='/agent/submissions'?'review':null;if(!op)return error(404);const body=await pgiBoundedJson(request,65536);const payload=op==='draft'?pgiDraft(body):body;if(op==='review'&&(!pgiIdValid(payload.draft_id)||Object.keys(payload).length!==1))return error(400);const anonymous=await pgiAnonymousJwt(authBase,fetch);const r=await pgiRpc(base,anonymous,'pgi_agent_write',{p_hash:await pgiAgentHash(match[1]),p_request:id,p_operation:op,p_payload:payload});if(!r.ok)return error(r.status===401||r.status===403?403:r.status===409?409:r.status>=500?503:400);return json(await r.json(),201)}catch(e){return error(e.status||503)}
}
