// PGI Estate International: signature-verified, idempotent webhook receipt only.
// No publication or payment mutation occurs in this module.
const PGI_STRIPE_ACCOUNT='acct_1UmytlL1YDD20vyK';
const PGI_STRIPE_WEBHOOK_PATH='/api/stripe/webhook';
const PGI_STRIPE_WEBHOOK_EVENTS=Object.freeze({"checkout.session.completed":"cs_live_","checkout.session.async_payment_succeeded":"cs_live_","checkout.session.async_payment_failed":"cs_live_","checkout.session.expired":"cs_live_","invoice.paid":"in_","invoice.payment_failed":"in_","customer.subscription.created":"sub_","customer.subscription.updated":"sub_","customer.subscription.deleted":"sub_","customer.subscription.paused":"sub_","customer.subscription.resumed":"sub_","charge.refunded":"ch_","charge.dispute.created":"dp_","radar.early_fraud_warning.created":"issfr_"});
// Published Stripe webhook source IPs, 2026-12-19; maintain against https://docs.stripe.com/ips#webhook-notifications.
const PGI_STRIPE_WEBHOOK_IPS=new Set(["3.18.12.63","3.130.192.231","13.235.14.237","13.235.122.149","18.211.135.69","35.154.171.200","52.15.183.38","54.88.130.119","54.88.130.237","54.187.174.169","54.187.205.235","54.187.216.72","35.157.207.129","3.69.109.8","3.120.168.93"]);
const PGI_STRIPE_NEON_HOST='ep-proud-sky-bgmni7eq.c-9.eu-central-1.aws.neon.tech';
const PGI_STRIPE_WEBHOOK_LIMIT=1048576;
const pgiStripeWebhookResponse=status=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
async function pgiStripeWebhookBody(req){
 const reader=req.body?.getReader();if(!reader)throw Error('missing_body');
 const chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>PGI_STRIPE_WEBHOOK_LIMIT){await reader.cancel();throw Error('body_too_large')}chunks.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength}return bytes
}
async function pgiStripeWebhookVerify(bytes,header,secret,now=Math.floor(Date.now()/1000)){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>PGI_STRIPE_WEBHOOK_LIMIT||typeof header!=='string'||header.length>4096||typeof secret!=='string'||!/^whsec_[A-Za-z0-9_]{12,}$/.test(secret))throw Error('invalid_signature');
 const entries=header.split(',').map(p=>p.trim().split('=')),stamps=entries.filter(p=>p[0]==='t').map(p=>p[1]),sigs=entries.filter(p=>p[0]==='v1').map(p=>p[1]);
 if(stamps.length!==1||!/^\d{1,12}$/.test(stamps[0])||Math.abs(now-Number(stamps[0]))>300||sigs.length<1||sigs.length>10)throw Error('invalid_signature');
 const enc=new TextEncoder(), prefix=enc.encode(stamps[0]+'.'),payload=new Uint8Array(prefix.length+bytes.length);payload.set(prefix);payload.set(bytes,prefix.length);
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);let ok=false;
 for(const sig of sigs){if(!/^[a-f0-9]{64}$/i.test(sig||''))continue;const candidate=Uint8Array.from(sig.match(/../g),v=>parseInt(v,16));const checked=await crypto.subtle.verify('HMAC',key,candidate,payload);ok=checked||ok}
 if(!ok)throw Error('invalid_signature');
 const event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 if(!event||event.livemode!==true||typeof event.id!=='string'||!/^evt_[A-Za-z0-9_]{1,150}$/.test(event.id)||(event.account&&event.account!==PGI_STRIPE_ACCOUNT)||!Object.hasOwn(PGI_STRIPE_WEBHOOK_EVENTS,event.type))throw Error('invalid_event');
 const object=event.data?.object,id=object?.id,expected=PGI_STRIPE_WEBHOOK_EVENTS[event.type];
 if(typeof id!=='string'||!id.startsWith(expected)||!/^[A-Za-z0-9_]{3,180}$/.test(id)||object.livemode===false)throw Error('invalid_resource');
 return {id:event.id,type:event.type,resource:id,signedAt:Number(stamps[0])}
}
async function pgiStripeWebhookStore(event,connectionString,fetcher=fetch){
 if(typeof connectionString!=='string')throw Error('db_unavailable');
 const c=new URL(connectionString);
 if(c.protocol!=='postgresql:'||c.hostname!==PGI_STRIPE_NEON_HOST||c.username!=='pgi_stripe_webhook_ingest'||c.pathname!=='/neondb'||!c.password||c.searchParams.get('sslmode')!=='require')throw Error('db_unavailable');
 const r=await fetcher('https://'+PGI_STRIPE_NEON_HOST+'/sql',{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':connectionString,'Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},body:JSON.stringify({query:'SELECT pgi_ops.pgi_stripe_ingest_verified_event($1::text,$2::text,$3::text,$4::boolean,$5::bigint) AS accepted',params:[event.id,event.type,event.resource,'true',String(event.signedAt)]}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('db_write_failed');const j=await r.json();if(j?.rows?.length!==1||!['t',true].includes(j.rows[0].accepted))throw Error('db_write_failed')
}
async function pgiStripeWebhook(req,env){
 const u=new URL(req.url);
 if(u.origin!=='https://pgi-estate.com'||u.pathname!==PGI_STRIPE_WEBHOOK_PATH||u.search)return pgiStripeWebhookResponse(404);
 if(req.method!=='POST')return pgiStripeWebhookResponse(405);
 if(!PGI_STRIPE_WEBHOOK_IPS.has(req.headers.get('CF-Connecting-IP')||''))return pgiStripeWebhookResponse(403);
 if(req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')return pgiStripeWebhookResponse(415);
 const sig=req.headers.get('Stripe-Signature');if(!sig)return pgiStripeWebhookResponse(400);
 const secret=env?.PGI_STRIPE_WEBHOOK_SIGNING_SECRET,db=env?.PGI_STRIPE_WEBHOOK_DATABASE;
 if(typeof secret!=='string'||typeof db!=='string')return pgiStripeWebhookResponse(503);
 let event;try{const bytes=await pgiStripeWebhookBody(req);event=await pgiStripeWebhookVerify(bytes,sig,secret)}catch{return pgiStripeWebhookResponse(400)}
 try{await pgiStripeWebhookStore(event,db);return pgiStripeWebhookResponse(204)}catch{return pgiStripeWebhookResponse(503)}
}

export {pgiStripeWebhook,pgiStripeWebhookVerify,pgiStripeWebhookStore};
