// Transactional sign-in adapter, disabled until a professional sender is verified.
// The LWS inbox and DNS are configured separately. No Gmail fallback.
const copy={fr:{subject:'Votre connexion sécurisée à PGI Estate International',text:'Pour vous connecter, utilisez le lien suivant. Il est valable 15 minutes et ne peut être utilisé qu’une seule fois. Si vous n’avez rien demandé, ignorez ce message.'},en:{subject:'Your secure PGI Estate International sign-in',text:'Use the following link to sign in. It is valid for 15 minutes and can only be used once. If you did not request it, ignore this message.'},it:{subject:'Il tuo accesso sicuro a PGI Estate International',text:'Usa il seguente link per accedere. È valido per 15 minuti e può essere utilizzato una sola volta. Se non lo hai richiesto, ignora il messaggio.'}};
export const PROFESSIONAL_FROM='no-reply@pgi-estate.com';
const REPLY='contact@pgi-estate.com', OFFICIAL_ORIGIN='https://pgi-estate.com';
export const MAIL_LIMITS=Object.freeze({daily:80,monthly:2400});
// Count attempts, not just successful sends. Shared across Workers, fail closed; UTC periods.
// Reuse the existing compact rate bucket table, no message bodies or recipient addresses stored.
export async function reserveMailBudget(db,now=Date.now(),limits=MAIL_LIMITS){
 if(!db?.transaction)throw Error('mail_budget_unavailable');
 const stamp=new Date(now).toISOString(),window=Math.floor(now/3600000);
 const sql='INSERT INTO rate_buckets(key,"window",hits) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET hits=rate_buckets.hits+1 WHERE rate_buckets.hits<? RETURNING hits';
 return db.transaction(async tx=>{
  for(const [key,limit] of [['mail:month:'+stamp.slice(0,7),limits.monthly],['mail:day:'+stamp.slice(0,10),limits.daily]]){
   if(!Number.isSafeInteger(limit)||limit<1)throw Error('mail_budget_unavailable');
   if(!await tx.prepare(sql).bind(key,window,limit).first())throw Error('mail_budget_exhausted');
  }
 });
}
const digest=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
export function mailerFor(env){
 if(env.MAIL_ENABLED!=='true')return null;
 if(env.MAILER?.send)return env.MAILER;
 if(env.MAIL_PROVIDER!=='resend'||!env.RESEND_API_KEY||env.PROFESSIONAL_SENDER_VERIFIED!=='true'||env.APP_ORIGIN!==OFFICIAL_ORIGIN||!env.DB?.transaction)return null;
 return {async send(m){
  const u=new URL(m.url);
  if(u.origin!==OFFICIAL_ORIGIN||u.username||u.password||u.pathname!=='/portal.html'||u.search||!/^#login=[a-f0-9]{64}$/.test(u.hash)||m.from!==PROFESSIONAL_FROM||typeof m.to!=='string'||m.to.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(m.to))throw Error('invalid_mail_identity');
  const c=copy[m.locale.split('-')[0]]||copy.en;
  const payload={from:'PGI Estate International <'+PROFESSIONAL_FROM+'>',to:[m.to],...(m.to.toLowerCase()===REPLY?{}:{reply_to:REPLY}),subject:c.subject,text:c.text+'\n\n'+u.href+'\n\nPGI Estate International\n'+OFFICIAL_ORIGIN};
  await reserveMailBudget(env.DB);
  const response=await (env.MAIL_FETCH||fetch)('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'login/'+await digest(u.hash.slice(7))},body:JSON.stringify(payload)});
  if(!response.ok)throw Error('mail_provider_unavailable');
 }};
}
