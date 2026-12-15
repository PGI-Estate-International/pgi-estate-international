/* Referral service: verified sender, private reservation, single delivery. */
function pgiReferralEscape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])}
async function pgiReferralEdge(request,env){
 const u=new URL(request.url);if(!pgiAllowedOrigin(u.origin))return pgiSafeError(404);
 if(request.method!=='POST')return pgiSafeError(405);
 if(request.headers.get('Origin')!==u.origin||request.headers.get('Sec-Fetch-Site')==='cross-site')return pgiSafeError(403);
 const s=await pgiSession(request);if(s.failed)return pgiSafeError(503,s.response);if(!s.user)return pgiSafeError(401,s.response);if(!s.jwt)return pgiSafeError(503,s.response);
 try{
  const b=await pgiBoundedJson(request,1024);
  if(u.pathname==='/customer-referral/claim'){
   if(Object.keys(b).length!==1||!pgiIdValid(b.id))return pgiSafeError(400,s.response);
   const r=await pgiRpc(PGI_DATA_BASE,s.jwt,'pgi_referral_claim',{p_id:b.id});
   if(!r.ok)return pgiSafeError(503,s.response);
   const claim=await r.json();return pgiJson({claimed:claim.claimed===true},200,s.response);
  }
  if(Object.keys(b).length!==3||b.ack!==true||typeof b.language!=='string'||!Object.hasOwn(pgiReferralCopy,b.language))return pgiSafeError(400,s.response);
  const recipient=pgiEmail(b.recipient),sender=pgiEmail(s.user.email);
  if(recipient===sender)return pgiSafeError(400,s.response);
  const key=env?.PGI_REFERRAL_RESEND_KEY;if(typeof key!=='string'||!key.startsWith('re_'))return pgiSafeError(503,s.response);
  const reserve=await pgiRpc(PGI_DATA_BASE,s.jwt,'pgi_referral_reserve',{p_email:recipient,p_language:b.language,p_ack:true});
  if(!reserve.ok)return pgiSafeError(reserve.status>=500?503:400,s.response);
  const row=await reserve.json();
  if(row.status==='duplicate')return pgiJson({status:'accepted'},200,s.response);
  if(row.status==='limit')return pgiSafeError(429,s.response);
  if(row.status!=='reserved'||!pgiIdValid(row.id))return pgiSafeError(503,s.response);
  const w=pgiReferralCopy[b.language],fr=b.language==='fr',rtl=b.language==='he',esc=pgiReferralEscape;
  const root='https://visite.pgi-estate.com',link=root+'/'+b.language+'/?view=signup&ref='+encodeURIComponent(row.id)+'&utm_source=referral&utm_medium=email&utm_campaign=friend_invite';
  const identity=(s.user.name&&s.user.name.trim().slice(0,100)?s.user.name.trim().slice(0,100)+' · ':'')+sender;
  const notice=fr?'Vous recevez cette invitation unique à la demande de votre proche. Sans démarche de votre part, aucune relance commerciale ne sera effectuée. Pour exercer vos droits ou refuser tout contact : contact@pgi-estate.com.':'You received this one-time invitation at the request of someone who knows you. We will not send further marketing without your permission. Privacy and objections: contact@pgi-estate.com.';
  const price=fr?'Tarif de lancement prévu : dès 1 €.':'Planned launch price: from €1.';
  const html='<html lang="'+esc(b.language)+'" dir="'+(rtl?'rtl':'ltr')+'"><body style="margin:0;background:#f5f0e7;font-family:Arial,sans-serif;color:#40301d"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf9;border:1px solid #d5bd98;border-radius:12px"><tr><td style="padding:24px;text-align:center"><img src="'+root+'/assets/logo-display.webp" alt="PGI Estate International" width="112" style="width:112px;height:auto"><h1 style="font-size:25px;font-weight:500;line-height:1.3;color:#713e24">'+esc(w[0])+'</h1><p style="font-size:15px;line-height:1.6">'+esc(w[5])+': '+esc(identity)+'</p><p style="font-size:15px;line-height:1.6">'+esc(w[1])+'</p><p style="font-size:15px;color:#986c30">'+esc(price)+'</p><p style="margin:25px 0"><a href="'+esc(link)+'" style="display:inline-block;background:#d7b678;color:#40301d;text-decoration:none;padding:14px 20px;border-radius:7px;font-weight:bold">'+esc(w[6])+'</a></p><p style="font-size:12px;line-height:1.5;color:#6b6259">'+esc(notice)+'</p><p style="font-size:12px;color:#6b6259">PGI Estate International · pgi-estate.com</p></td></tr></table></td></tr></table></body></html>';
  const plain=w[0]+'\n\n'+w[5]+': '+identity+'\n\n'+w[1]+'\n'+price+'\n\n'+link+'\n\n'+notice+'\nPGI Estate International · pgi-estate.com';
  const send=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'pgi-referral-'+row.id},body:JSON.stringify({from:'PGI Estate International <no-reply@pgi-estate.com>',to:[recipient],reply_to:'contact@pgi-estate.com',subject:w[0],html,text:plain}),signal:AbortSignal.timeout(10000)});
  if(!send.ok)return pgiSafeError(503,s.response);
  const result=await send.json();if(typeof result.id!=='string'||!result.id)return pgiSafeError(503,s.response);
  await pgiRpc(PGI_DATA_BASE,s.jwt,'pgi_referral_mark',{p_id:row.id});
  return pgiJson({status:'accepted'},200,s.response);
 }catch(e){return pgiSafeError(e.status||503,s.response)}
}
