
// PGI Estate hosted one-time Checkout. The database, not the browser, owns amount, eligibility and order identity.
async function pgiStripePrivateRpc(env,query,params){
 const cs=env?.PGI_STRIPE_WEBHOOK_DATABASE;if(typeof cs!=='string')throw Error('db_unavailable');
 const c=new URL(cs);if(c.protocol!=='postgresql:'||c.hostname!==PGI_STRIPE_NEON_HOST||c.username!=='pgi_stripe_webhook_ingest'||c.pathname!=='/neondb'||!c.password||c.searchParams.get('sslmode')!=='require')throw Error('db_unavailable');
 const r=await fetch('https://'+PGI_STRIPE_NEON_HOST+'/sql',{method:'POST',headers:{'Content-Type':'application/json','Neon-Connection-String':cs,'Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},body:JSON.stringify({query,params}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('db_operation_failed');const j=await r.json();if(j?.rows?.length!==1||!Object.hasOwn(j.rows[0],'result'))throw Error('db_response');
 const val=j.rows[0].result;if(typeof val==='string'){if(val==='t')return true;if(val==='f')return false;return JSON.parse(val)}return val;
}
const PGI_STRIPE_API_VERSION='2026-11-18.endive';
function pgiStripeId(value,prefix){return typeof value==='string'&&value.startsWith(prefix)&&/^[A-Za-z0-9_]{3,180}$/.test(value)}
async function pgiStripeCall(env,path,{form=null,idempotency=null}={}){
 const key=env?.PGI_STRIPE_CHECKOUT_LIVE;if(typeof key!=='string'||!/^rk_live_[A-Za-z0-9]+$/.test(key))throw Error('stripe_not_configured');
 const url=new URL('https://api.stripe.com'+path);if(url.origin!=='https://api.stripe.com'||!/^\/v1\/(checkout\/sessions|payment_intents|invoices|charges|disputes|radar\/early_fraud_warnings)(\/|$)/.test(url.pathname))throw Error('stripe_path');
 const headers={Authorization:'Bearer '+key,Accept:'application/json','Stripe-Version':PGI_STRIPE_API_VERSION};
 if(form){headers['Content-Type']='application/x-www-form-urlencoded';if(!idempotency)throw Error('idempotency_required');headers['Idempotency-Key']=idempotency}
 const r=await fetch(url.href,{method:form?'POST':'GET',headers,...(form?{body:form}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Object.assign(Error('stripe_request_failed'),{stripeStatus:r.status});const data=await r.json();if(!data||typeof data!=='object')throw Error('stripe_response');return data;
}
function pgiStripeCheckoutLink(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='checkout.stripe.com'&&!u.username&&!u.password&&u.pathname.startsWith('/c/pay/')?u.href:null}catch{return null}}
async function pgiStripeCheckoutEdge(request,env){
 const u=new URL(request.url);if(u.origin!=='https://pgi-estate.com'||u.search||request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.get('Origin')!==u.origin)return pgiSafeError(403);
 if(request.method!=='POST')return pgiSafeError(405);
 if(!pgiCookie(request))return pgiSafeError(401);
 try{
 const b=await pgiBoundedJson(request,512);if(Object.keys(b).length!==3||!Number.isSafeInteger(b.amount_minor)||b.amount_minor<=0||b.amount_minor>1500000||b.currency!=='EUR'||typeof b.locale!=='string'||!/^[a-z]{2}$/.test(b.locale))return pgiSafeError(400);
 const s=await pgiSession(request);if(s.failed)return pgiSafeError(503,s.response);if(!s.user)return pgiSafeError(401,s.response);if(!s.jwt)return pgiSafeError(503,s.response);
 const r=await pgiRpc(PGI_DATA_BASE,s.jwt,'pgi_stripe_checkout_reserve',{p_expected_total_minor:b.amount_minor,p_expected_currency:'EUR'});
 if(!r.ok)return pgiJson({code:'checkout_not_ready'},r.status===400?409:r.status===403?403:503,s.response);
 const o=await r.json();if(!pgiIdValid(o?.order_id)||!pgiIdValid(o?.idempotency_key)||o.currency!=='EUR'||o.amount_minor!==b.amount_minor||!Array.isArray(o.lines)||!o.lines.length||o.lines.length>100)throw Error('invalid_reservation');
 const db=await pgiStripePrivateRpc(env,'SELECT pgi_ops.pgi_stripe_reserved_session($1::uuid,$2::uuid) AS result',[o.order_id,o.idempotency_key]);if(db?.amount_minor!==o.amount_minor||db.currency!=='EUR')throw Error('invalid_reservation');
 let session;if(db.session_id){if(!pgiStripeId(db.session_id,'cs_live_'))throw Error('invalid_session');session=await pgiStripeCall(env,'/v1/checkout/sessions/'+db.session_id)}
 else{
 const grouped=new Map();let total=0;for(const line of o.lines){if(!pgiStripeId(line.stripe_price_id,'price_')||!Number.isSafeInteger(line.quantity)||line.quantity<1||line.quantity>8||!Number.isSafeInteger(line.unit_minor)||line.unit_minor<1)throw Error('invalid_line');total+=line.quantity*line.unit_minor;grouped.set(line.stripe_price_id,(grouped.get(line.stripe_price_id)||0)+line.quantity)}
 if(total!==o.amount_minor)throw Error('order_total_mismatch');
 const expires=Math.floor(Date.parse(o.expires_at)/1000);if(!Number.isSafeInteger(expires)||expires-Math.floor(Date.now()/1000)<1800)throw Error('reservation_expiring');
 const locale=['fr','en','it','es','pt','de','nl','pl','sv','ro','cs','sk','da','fi','nb','hu','bg','hr','sl','et','lv','lt','mt'].includes(b.locale)?b.locale:'auto';
 const returnBase='https://pgi-estate.com/'+(locale==='auto'?'fr':locale)+'/?country=FR&currency=EUR&view=cart';
 const form=new URLSearchParams({mode:'payment',currency:'eur',locale,success_url:returnBase+'&checkout=return',cancel_url:returnBase+'&checkout=cancel',client_reference_id:o.order_id,'metadata[pgi_order_id]':o.order_id,'payment_intent_data[metadata][pgi_order_id]':o.order_id,'invoice_creation[enabled]':'true','invoice_creation[invoice_data][footer]':'TVA non applicable, article 293 B du CGI.','invoice_creation[invoice_data][metadata][pgi_order_id]':o.order_id,'adaptive_pricing[enabled]':'false',billing_address_collection:'required',expires_at:String(expires),integration_identifier:'pgi-estate-checkout-qmvzfakd'});
 if(db.stripe_customer_id){if(!pgiStripeId(db.stripe_customer_id,'cus_'))throw Error('customer_link_mismatch');form.set('customer',db.stripe_customer_id);form.set('customer_update[address]','auto');form.set('customer_update[name]','auto')}
 else{form.set('customer_creation','always');form.set('customer_email',s.user.email)}
 let i=0;for(const [price,quantity] of grouped){form.set('line_items['+i+'][price]',price);form.set('line_items['+i+'][quantity]',String(quantity));i++}
 session=await pgiStripeCall(env,'/v1/checkout/sessions',{form,idempotency:'pgi-estate-checkout-'+o.idempotency_key});
 }
 if(!pgiStripeId(session?.id,'cs_live_')||session.livemode!==true||session.mode!=='payment'||session.client_reference_id!==o.order_id||session.metadata?.pgi_order_id!==o.order_id||session.amount_total!==o.amount_minor||session.currency!=='eur')throw Error('stripe_order_mismatch');
 if(await pgiStripePrivateRpc(env,'SELECT pgi_ops.pgi_stripe_bind_session($1::uuid,$2::uuid,$3::text) AS result',[o.order_id,o.idempotency_key,session.id])!==true)throw Error('session_link_failed');
 const url=pgiStripeCheckoutLink(session.url);if(session.status!=='open'||!url)return pgiJson({code:'checkout_not_open'},409,s.response);
 return pgiJson({url,amount_minor:o.amount_minor,currency:'EUR'},200,s.response);
 }catch(e){return pgiSafeError(e.status||503)}
}
async function pgiStripeHandleVerifiedEvent(event,env){
 if(event.type.startsWith('checkout.session.')){
   const session=await pgiStripeCall(env,'/v1/checkout/sessions/'+event.resource);
   if(session.id!==event.resource||session.livemode!==true)throw Error('stripe_event_mismatch');
   const sid=session.id,order_id=session.client_reference_id;
   // Payment-mode sessions only. Ignore unrelated Stripe sessions without granting anything.
   if(session.mode!=='payment'||session.metadata?.pgi_order_id!==order_id||!pgiIdValid(order_id))return pgiStripePrivateRpc(env,'SELECT pgi_ops.pgi_stripe_review_checkout_event($1::text) AS result',[event.id]);
   const normalized={id:sid,order_id,livemode:true,mode:'payment',status:session.status,payment_status:session.payment_status,currency:session.currency,amount_total:session.amount_total,payment_intent:session.payment_intent,customer:session.customer,invoice:session.invoice,billing_country:session.customer_details?.address?.country};
   let prices=[],invoice={};
   if(session.payment_status==='paid'&&event.type!=='checkout.session.expired'&&event.type!=='checkout.session.async_payment_failed'){
     if(!pgiStripeId(session.payment_intent,'pi_')||!pgiStripeId(session.invoice,'in_'))throw Error('paid_objects_pending');
     const [pi,list,inv]=await Promise.all([pgiStripeCall(env,'/v1/payment_intents/'+session.payment_intent+'?expand%5B%5D=latest_charge'),pgiStripeCall(env,'/v1/checkout/sessions/'+sid+'/line_items?limit=100'),pgiStripeCall(env,'/v1/invoices/'+session.invoice)]);
     if(pi.id!==session.payment_intent||pi.livemode!==true||pi.customer!==session.customer||pi.latest_charge?.paid!==true||pi.latest_charge?.captured!==true||pi.latest_charge?.disputed===true||pi.latest_charge?.amount_refunded!==0)throw Error('payment_intent_review');
     normalized.intent_status=pi.status;normalized.amount_received=pi.amount_received;normalized.intent_currency=pi.currency;
     if(!Array.isArray(list.data)||list.has_more!==false||list.data.length<1)throw Error('incomplete_line_items');
     prices=list.data.map(l=>{if(!pgiStripeId(l.price?.id,'price_')||!Number.isSafeInteger(l.quantity)||l.quantity<1||!Number.isSafeInteger(l.amount_total)||l.amount_total!==l.amount_subtotal)throw Error('invalid_line_items');return {price:l.price.id,quantity:l.quantity,amount:l.amount_total}});
     invoice={id:inv.id,status:inv.status,customer:inv.customer,currency:inv.currency,amount_paid:inv.amount_paid,livemode:inv.livemode,paid_at:inv.status_transitions?.paid_at,number:inv.number,pdf:inv.invoice_pdf};
   }
   const outcome=await pgiStripePrivateRpc(env,'SELECT pgi_ops.pgi_stripe_checkout_event($1::text,$2::jsonb,$3::jsonb,$4::jsonb) AS result',[event.id,JSON.stringify(normalized),JSON.stringify(prices),JSON.stringify(invoice)]);
   return typeof outcome?.state==='string';
 }
 let intent=null,full=false;
 if(event.type==='charge.refunded'||event.type==='charge.dispute.created'||event.type==='radar.early_fraud_warning.created'){
   const base=event.type==='charge.refunded'?'/v1/charges/':event.type==='charge.dispute.created'?'/v1/disputes/':'/v1/radar/early_fraud_warnings/';
   const obj=await pgiStripeCall(env,base+event.resource);if(obj.id!==event.resource||obj.livemode===false)throw Error('risk_event_mismatch');
   intent=pgiStripeId(obj.payment_intent,'pi_')?obj.payment_intent:null;full=event.type==='charge.refunded'&&obj.refunded===true&&obj.amount_refunded===obj.amount;
   if(!intent&&pgiStripeId(obj.charge,'ch_')){const ch=await pgiStripeCall(env,'/v1/charges/'+obj.charge);if(ch.id===obj.charge&&pgiStripeId(ch.payment_intent,'pi_'))intent=ch.payment_intent}
 }
 return pgiStripePrivateRpc(env,'SELECT pgi_ops.pgi_stripe_note_noncheckout_event($1::text,$2::text,$3::boolean) AS result',[event.id,intent,full?'true':'false']);
}


// Browser cart replacement (string; scoped to the existing portal script).
export const PORTAL_REPLACEMENT = "const ready=Boolean(c.checkout_enabled===true&&fx.code==='EUR'&&Number.isSafeInteger(Number(c.total_due_minor))&&Number(c.total_due_minor)>0&&(c.items||[]).every(x=>x.country==='FR'&&x.policy_eligible===true&&!x.manual_receipt_review)&&(c.selections||[]).every(x=>x.ready===true));if(ready){const pay=button(lang==='fr'?'Payer avec Stripe':'Pay with Stripe',async()=>{const res=await fetch('/customer-stripe-checkout',{method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json'},body:JSON.stringify({amount_minor:Number(c.total_due_minor),currency:'EUR',locale:lang})});const j=await res.json();if(!res.ok){say(lang==='fr'?'Paiement indisponible : vérifiez les prestations, le pays et la préférence de renouvellement. Aucun débit effectué.':'Payment unavailable. Verify the items, country and renewal preference. No charge made.');return}const target=new URL(j.url);if(target.protocol!=='https:'||target.hostname!=='checkout.stripe.com'||target.username||target.password||j.amount_minor!==Number(c.total_due_minor)||j.currency!=='EUR')throw Error('checkout');location.assign(target.href)},'gold');box.append(pay,e('p',lang==='fr'?'Paiement ponctuel sécurisé. Une annonce ne sera publiée qu’après encaissement confirmé et validation. Les renouvellements automatiques ne sont pas encore actifs.':'Secure one-time payment. Listings are published only after confirmed payment and review. Automatic renewals are not yet active.','pgi-cart-notice'))}else{const pay=button(w.pay,()=>{},'gold');pay.disabled=true;box.append(pay,e('p',c.checkout_enabled?(lang==='fr'?'Complétez les prestations éligibles en France et sélectionnez l’euro pour payer.':'Complete eligible French-market items and select EUR to pay.'):w.unavailable,'pgi-cart-notice'))}const paymentReturn=new URL(location.href).searchParams.get('checkout');if(paymentReturn==='return')box.append(e('p',lang==='fr'?'Votre paiement est en cours de vérification. Retrouvez son statut et votre facture dans votre espace client.':'Payment verification is in progress. Check its status and invoice in your account.','pgi-cart-notice'));else if(paymentReturn==='cancel')box.append(e('p',lang==='fr'?'Paiement interrompu. Votre panier est conservé.':'Checkout interrupted. Your cart is retained.','pgi-cart-notice'));";
