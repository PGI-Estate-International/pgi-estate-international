// Stripe transport and validation primitives; server-side only.
// A trusted database adapter must supply frozen orders and mapped Stripe resources.
// This module deliberately cannot activate payment or publish listings by itself.
const API_VERSION='2026-11-18.endive';
const ID=/^[a-zA-Z0-9_]+$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const validMinor=n=>Number.isSafeInteger(n)&&n>0;
const positive=(v,msg)=>{if(!v)throw Error(msg);return v};
export function buildPaymentCheckout(order,lines,config){
 positive(config?.checkoutEnabled===true&&config?.taxPolicyVerified===true,'checkout_closed');
 positive(uuid.test(order?.id||'')&&uuid.test(order?.idempotency_key||'')&&/^[A-Z]{3}$/.test(order.currency),'invalid_order');
 positive(validMinor(order.total_minor)&&Array.isArray(lines)&&lines.length>0&&lines.length<=100,'invalid_cart');
 const currency=order.currency.toLowerCase(),body=new URLSearchParams({mode:'payment',client_reference_id:order.id,'metadata[pgi_order_id]':order.id,'payment_intent_data[metadata][pgi_order_id]':order.id,success_url:'https://pgi-estate.com/fr/?view=cart&payment=processing',cancel_url:'https://pgi-estate.com/fr/?view=cart&payment=cancelled',integration_identifier:'pgi_cart_qnmwvrta','adaptive_pricing[enabled]':'false'});
 if(config.automaticTax===true)body.set('automatic_tax[enabled]','true');
 let total=0;
 for(const [i,l] of lines.entries()){
  positive(l.currency===order.currency&&validMinor(l.unit_minor)&&Number.isSafeInteger(l.quantity)&&l.quantity>=1&&l.quantity<=8&&/^prod_[a-zA-Z0-9]+$/.test(l.stripe_product),'invalid_order_line');
  const prefix='line_items['+i+']';
  body.set(prefix+'[price_data][product]',l.stripe_product);
  body.set(prefix+'[price_data][currency]',currency);
  body.set(prefix+'[price_data][unit_amount]',String(l.unit_minor));
  body.set(prefix+'[price_data][tax_behavior]','inclusive');
  body.set(prefix+'[quantity]',String(l.quantity));
  total+=l.unit_minor*l.quantity;
 }
 positive(Number.isSafeInteger(total)&&total===order.total_minor,'total_mismatch');
 if(order.stripe_customer_id){positive(/^cus_[a-zA-Z0-9]+$/.test(order.stripe_customer_id),'invalid_customer');body.set('customer',order.stripe_customer_id)}
 else if(order.renewal_consent===true)body.set('customer_creation','always');
 // Saving for later is only requested when the customer explicitly authorizes renewal.
 if(order.renewal_consent===true&&config.billingAuthorized===true)body.set('payment_intent_data[setup_future_usage]','off_session');
 else if(order.renewal_consent===true)throw Error('billing_not_authorized');
 return body
}
export class StripeClient{
 #key;#fetch;
 constructor(key,fetcher=fetch){positive(typeof key==='string'&&/^rk_(live|test)_/.test(key),'restricted_key_required');this.#key=key;this.#fetch=fetcher}
 async createCheckout(order,lines,config){
  const body=buildPaymentCheckout(order,lines,config);
  return this.#request('POST','/v1/checkout/sessions',body,'pgi-checkout-'+order.idempotency_key);
 }
 async checkout(id){positive(/^cs_(?:live|test)_[a-zA-Z0-9]+$/.test(id),'invalid_session');return this.#request('GET','/v1/checkout/sessions/'+encodeURIComponent(id)+'?expand%5B%5D=payment_intent')}
 async #request(method,path,body,idempotency){
  const headers={Authorization:'Bearer '+this.#key,'Stripe-Version':API_VERSION};
  if(body)headers['Content-Type']='application/x-www-form-urlencoded';if(idempotency)headers['Idempotency-Key']=idempotency;
  const r=await this.#fetch('https://api.stripe.com'+path,{method,headers,...(body?{body}:{}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('stripe_http_'+r.status);
  return r.json();
 }
}
export async function verifyStripeWebhook(raw,header,secret,now=Math.floor(Date.now()/1000)){
 positive(typeof raw==='string'&&new TextEncoder().encode(raw).length<=1048576&&typeof header==='string'&&header.length<=4096&&typeof secret==='string'&&secret.startsWith('whsec_'),'invalid_webhook');
 const parts=header.split(',').map(p=>p.trim().split('='));
 const stamps=parts.filter(p=>p[0]==='t').map(p=>p[1]),sigs=parts.filter(p=>p[0]==='v1').map(p=>p[1]);
 positive(stamps.length===1&&/^\d{1,12}$/.test(stamps[0])&&Math.abs(now-Number(stamps[0]))<=300&&sigs.length>0&&sigs.length<=10,'stale_or_invalid_signature');
 const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);let verified=false;
 for(const sig of sigs){if(!/^[a-f0-9]{64}$/i.test(sig||''))continue;const bytes=Uint8Array.from(sig.match(/../g),h=>parseInt(h,16));const ok=await crypto.subtle.verify('HMAC',key,bytes,enc.encode(stamps[0]+'.'+raw));verified=verified||ok}
 positive(verified,'invalid_signature');
 const event=JSON.parse(raw);positive(/^evt_[a-zA-Z0-9]+$/.test(event.id||'')&&typeof event.type==='string'&&typeof event.livemode==='boolean','invalid_event');return event
}
export function isVerifiedCheckout(order,session){
 const pi=session?.payment_intent;
 return !!(order&&session&&session.id===order.session_id&&session.livemode===order.livemode&&session.mode==='payment'&&session.status==='complete'&&session.payment_status==='paid'&&session.currency===order.currency.toLowerCase()&&session.amount_total===order.total_minor&&pi&&typeof pi==='object'&&ID.test(pi.id||'')&&pi.id.startsWith('pi_')&&pi.livemode===order.livemode&&pi.status==='succeeded'&&pi.currency===session.currency&&pi.amount_received===order.total_minor);
}
