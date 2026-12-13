import {parseImportCsv} from './csv.mjs';
import {parseImportXml} from './xml.mjs';
import {validateDraft} from '../core/catalog.mjs';
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const fail=(status,code)=>{throw Object.assign(new Error(code),{status,code})};
const check=(x,s,c)=>{if(!x)fail(s,c)};
const stmt=(env,sql,...p)=>env.DB.prepare(sql).bind(...p);
const one=(env,sql,...p)=>stmt(env,sql,...p).first();
const all=async(env,sql,...p)=>(await stmt(env,sql,...p).all()).results;
const run=(env,sql,...p)=>stmt(env,sql,...p).run();
const batch=(env,items)=>env.DB.batch(items.map(([sql,...p])=>stmt(env,sql,...p)));
const token=()=>`pgi_${hex(crypto.getRandomValues(new Uint8Array(32)))}`;
const clean=(s,max=100)=>{check(typeof s==='string'&&s.trim().length&&s.length<=max,400,'invalid_text');return s.trim()};
const ident=s=>{check(typeof s==='string'&&/^[a-zA-Z0-9._:-]{1,100}$/.test(s),400,'invalid_external_id');return s};
const scopeSet=new Set(['catalog:read','catalog:write']);
const draftFields=['country','city','type','transaction_type','price_minor','currency','area_m2','title','description','original_lang'];
const projection='id,country,city,type,transaction_type,price_minor,currency,area_m2,title,description,original_lang,state,version,updated_at';
function validate(b){try{const d=validateDraft(b);check(Intl.supportedValuesOf('currency').includes(d.currency),400,'invalid_currency');return d}catch(e){fail(400,e.code||'invalid_listing')}}
export async function keyManagement(env,a,m,method,b,now){
 check(m.role==='owner'&&m.kind==='professional',403,'forbidden');
 if(method==='GET')return {items:await all(env,'SELECT id,name,scopes,created_at,expires_at,revoked_at,last_used_at FROM integration_keys WHERE tenant_id=? ORDER BY created_at DESC LIMIT 100',m.tenantId)};
 if(method==='DELETE'){await run(env,'UPDATE integration_keys SET revoked_at=? WHERE id=? AND tenant_id=? AND revoked_at IS NULL',now,ident(b.id),m.tenantId);return {status:'revoked'}};
 const entitlement=await one(env,'SELECT draft_limit,expires_at FROM integration_entitlements WHERE tenant_id=? AND enabled=1 AND expires_at>?',m.tenantId,now);check(entitlement,403,'integration_not_entitled');
 check(Array.isArray(b.scopes)&&b.scopes.length>0&&b.scopes.length<=2&&b.scopes.every(s=>scopeSet.has(s)),400,'invalid_scopes');
 const days=b.days??90;check(Number.isSafeInteger(days)&&days>=1&&days<=365,400,'invalid_expiry');
 check((await one(env,'SELECT count(*) n FROM integration_keys WHERE tenant_id=? AND revoked_at IS NULL AND expires_at>?',m.tenantId,now)).n<10,409,'key_quota');
 const secret=token(),id=crypto.randomUUID(),expires=Math.min(now+days*86400000,entitlement.expires_at);
 await run(env,'INSERT INTO integration_keys(id,tenant_id,digest,name,scopes,created_at,expires_at) VALUES(?,?,?,?,?,?,?)',id,m.tenantId,await hash(secret),clean(b.name),JSON.stringify([...new Set(b.scopes)]),now,expires);
 return {id,token:secret,expires_at:expires};
}
async function authenticate(req,env,scope,now){
 check(env.INTEGRATIONS_ENABLED==='true',503,'integrations_disabled');
 const auth=req.headers.get('authorization')||'';check(/^Bearer pgi_[a-f0-9]{64}$/.test(auth),401,'authentication_required');
 const k=await one(env,`SELECT k.id,k.tenant_id,k.scopes FROM integration_keys k JOIN integration_entitlements e ON e.tenant_id=k.tenant_id JOIN tenants t ON t.id=k.tenant_id WHERE k.digest=? AND k.revoked_at IS NULL AND k.expires_at>? AND e.enabled=1 AND e.expires_at>? AND t.kind='professional'`,await hash(auth.slice(7)),now,now);
 check(k,401,'authentication_required');check(JSON.parse(k.scopes).includes(scope),403,'scope_denied');
 const key=await hash('integration:'+k.id),w=Math.floor(now/3600000);const hits=await one(env,'INSERT INTO rate_buckets(key,window,hits) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN window=excluded.window THEN hits+1 ELSE 1 END,window=excluded.window RETURNING hits',key,w);check(hits.hits<=120,429,'rate_limited');await run(env,'UPDATE integration_keys SET last_used_at=? WHERE id=?',now,k.id);return k;
}
async function importItem(env,k,item,now){
 check(item&&typeof item==='object'&&!Array.isArray(item),400,'invalid_item');const source=ident(item.source),external=ident(item.externalId),d=validate(item.listing||{});check(await one(env,'SELECT country FROM markets WHERE country=?',d.country),400,'unknown_market');
 const existing=await one(env,`SELECT l.id,l.version,l.state,${draftFields.map(x=>'l.'+x).join(',')} FROM external_listings x JOIN listings l ON l.id=x.listing_id AND l.tenant_id=x.tenant_id WHERE x.tenant_id=? AND x.source=? AND x.external_id=?`,k.tenant_id,source,external);
 if(existing){if(draftFields.every(x=>existing[x]===d[x]))return {id:existing.id,version:existing.version,state:existing.state,status:'unchanged'};check(existing.state==='draft',409,'listing_not_editable');check(Number.isSafeInteger(item.version)&&item.version===existing.version,409,'version_conflict');const r=await run(env,'UPDATE listings SET '+draftFields.map(x=>x+'=?').join(',')+',version=version+1,updated_at=? WHERE id=? AND tenant_id=? AND state=\'draft\' AND version=?',...draftFields.map(x=>d[x]),now,existing.id,k.tenant_id,existing.version);check(Number(r.meta?.changes)===1,409,'version_conflict');return {id:existing.id,version:existing.version+1,state:'draft',status:'updated'}}
 check(item.version===undefined,409,'version_conflict');const lid=crypto.randomUUID();try{await batch(env,[['INSERT INTO listings(id,tenant_id,'+draftFields.join(',')+',created_at,updated_at) VALUES('+Array(draftFields.length+4).fill('?').join(',')+')',lid,k.tenant_id,...draftFields.map(x=>d[x]),now,now],['INSERT INTO external_listings VALUES(?,?,?,?,?)',k.tenant_id,source,external,lid,now],['INSERT INTO audit_events VALUES(?,?,?,?,?,?)',crypto.randomUUID(),k.tenant_id,null,lid,'integration_draft_created',now]])}catch(e){if(String(e.message).includes('integration_quota'))fail(409,'integration_quota');fail(409,'import_conflict')}return {id:lid,version:1,state:'draft',status:'created'};
}
async function textBody(req,xml=false){check((xml?['application/xml','text/xml']:['text/csv']).includes(req.headers.get('content-type')?.split(';')[0]),415,xml?'xml_required':'csv_required');const reader=req.body?.getReader();check(reader,400,'invalid_csv');const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();fail(413,'body_too_large')}chunks.push(value)}const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength}let source;try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{fail(400,'invalid_csv')}return xml?parseImportXml(source):parseImportCsv(source)}
export async function integrationRequest(req,env,u,body,now){
 const path=u.pathname.replace(/^\/api\/v1\/integrations/,'');
 if(path==='/listings'&&req.method==='GET'){const k=await authenticate(req,env,'catalog:read',now);const limit=Number(u.searchParams.get('limit')||50),offset=Number(u.searchParams.get('offset')||0);check(Number.isSafeInteger(limit)&&limit>=1&&limit<=100&&Number.isSafeInteger(offset)&&offset>=0&&offset<=10000,400,'invalid_page');return {status:200,data:{items:await all(env,'SELECT '+projection+' FROM listings WHERE tenant_id=? ORDER BY id LIMIT ? OFFSET ?',k.tenant_id,limit,offset)}}}
 if(['/import','/import.csv','/import.xml'].includes(path)&&req.method==='POST'){
 const k=await authenticate(req,env,'catalog:write',now),b=path.endsWith('.xml')?await textBody(req,true):path.endsWith('.csv')?await textBody(req):await body(req),rid=ident(req.headers.get('idempotency-key'));check(Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=25,400,'invalid_batch');const digest=await hash(JSON.stringify(b.items));const prior=await one(env,'SELECT digest,result_json FROM import_operations WHERE tenant_id=? AND key_id=? AND request_id=?',k.tenant_id,k.id,rid);if(prior){check(prior.digest===digest,409,'idempotency_conflict');check(prior.result_json!==null,409,'import_in_progress');return {status:200,data:JSON.parse(prior.result_json)}}
 const reservation=await run(env,'INSERT OR IGNORE INTO import_operations VALUES(?,?,?,?,NULL,?)',k.tenant_id,k.id,rid,digest,now);check(Number(reservation.meta?.changes)===1,409,'import_in_progress');
 const results=[];for(const [index,item] of b.items.entries()){try{results.push({index,...await importItem(env,k,item,now)})}catch(e){results.push({index,status:'error',code:e.code||'import_error'})}}
 const result={items:results};await run(env,'UPDATE import_operations SET result_json=? WHERE tenant_id=? AND key_id=? AND request_id=? AND digest=? AND result_json IS NULL',JSON.stringify(result),k.tenant_id,k.id,rid,digest);const stored=await one(env,'SELECT digest,result_json FROM import_operations WHERE tenant_id=? AND key_id=? AND request_id=?',k.tenant_id,k.id,rid);check(stored.digest===digest,409,'idempotency_conflict');return {status:200,data:JSON.parse(stored.result_json)};
 }
 fail(404,'not_found');
}
