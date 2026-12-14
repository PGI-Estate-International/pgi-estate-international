// Same-origin account gateway. Only the public managed Neon Auth and Data API URLs are used.
// No database passwords, API keys, anonymous data access, or client-readable session tokens.
const PGI_AUTH_ORIGIN='https://pgi-estate.com';
const PGI_AUTH_BASE='https://ep-proud-sky-bgmni7eq.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const PGI_DATA_BASE='https://ep-proud-sky-bgmni7eq.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1';
const PGI_DRAFT_FIELDS='id,country,city,type,transaction_type,currency,price_minor,area_m2,title,description,created_at,updated_at';
const PGI_AUTH_COOKIE=/^(?:__Secure-)?neon-auth\.[A-Za-z0-9_.-]+$/;
function pgiCookie(request){return (request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>PGI_AUTH_COOKIE.test(x.slice(0,x.indexOf('=')))).join('; ')}
function pgiSetCookies(headers,upstream){
 if(!upstream)return;
 const cookies=typeof upstream.headers.getSetCookie==='function'?upstream.headers.getSetCookie():typeof upstream.headers.getAll==='function'?upstream.headers.getAll('Set-Cookie'):[upstream.headers.get('Set-Cookie')].filter(Boolean);
 for(const cookie of cookies){const first=cookie.split(';')[0],name=first.slice(0,first.indexOf('='));if(!PGI_AUTH_COOKIE.test(name))continue;const attrs=cookie.split(';').slice(1).map(x=>x.trim()).filter(x=>/^(?:Max-Age|Expires)=/i.test(x));headers.append('Set-Cookie',[first,'Path=/','HttpOnly','Secure','SameSite=Lax',...attrs].join('; '))}
}
function pgiJson(data,status=200,upstream=null){const h=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'});pgiSetCookies(h,upstream);return new Response(JSON.stringify(data),{status,headers:h})}
function pgiSafeError(status,upstream=null){return pgiJson({code:status===429?'rate_limited':status===401?'authentication_required':status===403?'not_authorized':status>=500?'service_unavailable':'request_rejected'},status,upstream)}
async function pgiBody(request){if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Object.assign(Error('json_required'),{status:415});const rd=request.body?.getReader();if(!rd)throw Object.assign(Error('invalid_body'),{status:400});const parts=[];let total=0;while(true){const {done,value}=await rd.read();if(done)break;total+=value.byteLength;if(total>65536){await rd.cancel();throw Object.assign(Error('too_large'),{status:413})}parts.push(value)}const bytes=new Uint8Array(total);let at=0;for(const p of parts){bytes.set(p,at);at+=p.byteLength}let b;try{b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw Object.assign(Error('invalid_json'),{status:400})}if(!b||typeof b!=='object'||Array.isArray(b))throw Object.assign(Error('invalid_body'),{status:400});return b}
function pgiEmail(v){if(typeof v!=='string'||v.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.trim()))throw Object.assign(Error('invalid_email'),{status:400});return v.trim().toLowerCase()}
async function pgiAuthFetch(request,endpoint,method='GET',body){const headers=new Headers({Accept:'application/json',Origin:PGI_AUTH_ORIGIN});const cookie=pgiCookie(request);if(cookie)headers.set('Cookie',cookie);if(body!==undefined)headers.set('Content-Type','application/json');return fetch(PGI_AUTH_BASE+endpoint,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(10000),cache:'no-store'})}
function pgiVerifiedUser(data){const u=data?.user;if(!data?.session||!u||u.emailVerified!==true||typeof u.email!=='string'||typeof u.id!=='string')return null;return {id:u.id,email:u.email,name:typeof u.name==='string'?u.name:''}}
async function pgiSession(request){const r=await pgiAuthFetch(request,'/get-session');if(!r.ok)return {response:r,user:null,jwt:null,failed:r.status!==401};let data;try{data=await r.json()}catch{return {response:r,user:null,jwt:null,failed:true}}return {response:r,user:pgiVerifiedUser(data),jwt:r.headers.get('Set-Auth-Jwt'),failed:false}}
function pgiDraft(b){const countries=new Set('AD AT AU BE BG BR CA CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IL IS IT LI LT LU LV MC MT MX NL NO NZ PL PT RO SE SI SK SM US VA'.split(' '));const types=new Set('house flat villa land office shop hotel garage building warehouse castle new_development'.split(' ')),currencies=new Set('AUD BRL CAD CHF CZK DKK EUR GBP HUF ILS ISK MXN NOK NZD PLN RON SEK USD'.split(' '));const keys=['country','city','type','transaction_type','currency','price_minor','area_m2','title','description'];if(Object.keys(b).some(k=>!keys.includes(k)))throw Object.assign(Error('invalid_draft'),{status:400});const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;if(!countries.has(b.country)||!types.has(b.type)||!currencies.has(b.currency)||!['sale','rent','invest','seasonal'].includes(b.transaction_type)||!str(b.city,150)||!str(b.title,150)||!str(b.description,12000)||!Number.isSafeInteger(b.price_minor)||b.price_minor<1||b.price_minor>1e15||!Number.isFinite(b.area_m2)||b.area_m2<=0||b.area_m2>1e10-1)throw Object.assign(Error('invalid_draft'),{status:400});return Object.fromEntries(keys.map(k=>[k,typeof b[k]==='string'?b[k].trim():b[k]]))}
export async function customerEdge(request){
 try{
 const u=new URL(request.url),p=u.pathname,m=request.method;
 if(u.origin!==PGI_AUTH_ORIGIN)return pgiSafeError(404);
 if(!['GET','POST','PATCH'].includes(m))return pgiSafeError(405);
 if(m!=='GET'&&(request.headers.get('Origin')!==PGI_AUTH_ORIGIN||request.headers.get('Sec-Fetch-Site')==='cross-site'))return pgiSafeError(403);
 if(p==='/customer-auth/session'&&m==='GET'){const s=await pgiSession(request);if(s.failed)return pgiSafeError(503,s.response);return pgiJson({user:s.user},200,s.response)}
 if(p==='/customer-auth/send-code'&&m==='POST'){const b=await pgiBody(request);const r=await pgiAuthFetch(request,'/email-otp/send-verification-otp','POST',{email:pgiEmail(b.email),type:'sign-in'});if(!r.ok)return pgiSafeError(r.status===429?429:r.status>=500?503:400,r);return pgiJson({status:'code_requested'},200,r)}
 if(p==='/customer-auth/verify-code'&&m==='POST'){const b=await pgiBody(request);if(typeof b.otp!=='string'||!/^[0-9]{4,10}$/.test(b.otp))return pgiSafeError(400);const r=await pgiAuthFetch(request,'/sign-in/email-otp','POST',{email:pgiEmail(b.email),otp:b.otp});if(!r.ok)return pgiSafeError(r.status===429?429:r.status>=500?503:400,r);return pgiJson({status:'verified'},200,r)}
 if(p==='/customer-auth/sign-out'&&m==='POST'){const r=await pgiAuthFetch(request,'/sign-out','POST',{});if(!r.ok&&r.status!==401)return pgiSafeError(503,r);return pgiJson({status:'signed_out'},200,r)}
 if(p==='/customer-drafts'){
  const s=await pgiSession(request);if(s.failed)return pgiSafeError(503,s.response);if(!s.user)return pgiSafeError(401,s.response);if(!s.jwt)return pgiSafeError(503,s.response);
  const target=new URL(PGI_DATA_BASE+'/pgi_customer_drafts');target.searchParams.set('select',PGI_DRAFT_FIELDS);
  const headers=new Headers({Accept:'application/json',Authorization:'Bearer '+s.jwt,Prefer:'return=representation'});
  let body;
  if(m==='GET'){target.searchParams.set('order','updated_at.desc');target.searchParams.set('limit','25')}
  else {const b=pgiDraft(await pgiBody(request));headers.set('Content-Type','application/json');body=JSON.stringify(b);if(m==='PATCH'){const id=u.searchParams.get('id');if(!id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return pgiSafeError(400,s.response);target.searchParams.set('id','eq.'+id)}}
  const r=await fetch(target,{method:m,headers,body,redirect:'manual',signal:AbortSignal.timeout(10000),cache:'no-store'});if(!r.ok)return pgiSafeError(r.status===429?429:r.status===401||r.status===403?403:r.status>=500?503:400,s.response);
  const data=await r.json();if(!Array.isArray(data))return pgiSafeError(503,s.response);if(m==='GET')return pgiJson({items:data},200,s.response);if(data.length!==1)return pgiSafeError(404,s.response);return pgiJson({item:data[0]},m==='POST'?201:200,s.response)
 }
 return pgiSafeError(404)
 }catch(e){return pgiSafeError(Number.isInteger(e.status)?e.status:503)}
}
