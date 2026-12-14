// An authenticated owner can request review of a saved draft, not publish or pay.
export async function pgiSubmissionEdge(request,base,session,jsonResponse,safeError){
 const s=await session(request);if(s.failed)return safeError(503,s.response);if(!s.user)return safeError(401,s.response);if(!s.jwt)return safeError(503,s.response);
 const target=new URL(base+'/pgi_listing_submissions');target.searchParams.set('select','id,draft_id,state,created_at,reviewed_at');
 const h=new Headers({Accept:'application/json',Authorization:'Bearer '+s.jwt,Prefer:'return=representation'});
 const m=request.method;if(!['GET','POST'].includes(m))return safeError(405,s.response);
 let body;try{if(m==='POST'){const raw=await request.text();if(raw.length>1024)return safeError(400,s.response);const d=JSON.parse(raw);if(!d||Object.keys(d).length!==1||typeof d.draft_id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(d.draft_id))return safeError(400,s.response);h.set('Content-Type','application/json');body=JSON.stringify({draft_id:d.draft_id})}else{target.searchParams.set('order','created_at.desc');target.searchParams.set('limit','50')}
 const response=await fetch(m==='POST'?base+'/rpc/pgi_request_review':target,{method:m,headers:h,body:m==='POST'?JSON.stringify({p_draft:JSON.parse(body).draft_id}):body,redirect:'manual',signal:AbortSignal.timeout(10000),cache:'no-store'});if(!response.ok){if(response.status===409)return jsonResponse({code:'already_requested'},409,s.response);return safeError(response.status===403||response.status===401?403:response.status>=500?503:400,s.response)}
 const rows=await response.json();if(m==='POST')return jsonResponse({item:rows},201,s.response);if(!Array.isArray(rows))return safeError(503,s.response);return jsonResponse(m==='GET'?{items:rows}:{item:rows[0]},m==='GET'?200:201,s.response)
 }catch{return safeError(503,s.response)}
}
