
// Read-only cockpit card: Stripe account-specific, Paris civil days, no payout/fee counted as receipts.
async function pgiStripeDailySummaryEdge(request,env){
 const u=new URL(request.url);
 if(u.origin!=='https://pgi-estate.com'||u.search||request.headers.get('Sec-Fetch-Site')==='cross-site')return pgiSafeError(403);
 if(request.method!=='GET')return pgiSafeError(405);
 try{
 const s=await pgiSession(request);if(s.failed)return pgiSafeError(503,s.response);if(!s.user)return pgiSafeError(401,s.response);
 if(s.user.email.toLowerCase()!=='contact.pgi.estate@gmail.com'||!s.jwt)return pgiSafeError(403,s.response);
 const gate=await pgiRpc(PGI_DATA_BASE,s.jwt,'pgi_is_moderator',{});if(!gate.ok||await gate.json()!==true)return pgiSafeError(403,s.response);
 const now=Date.now(),fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}),today=fmt.format(now),previous=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const start=day=>{const t=Date.parse(day+'T00:00:00Z')/1000;let lo=t-86400,hi=t+86400;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(fmt.format(mid*1000)<day)lo=mid+1;else hi=mid;}return lo*1000};
 const mid=start(today),before=start(previous),iso=x=>new Date(x).toISOString();
 const runs=[stripeAggregate(env,iso(before),iso(mid),{now,maxPages:4}),stripeAggregate(env,iso(mid),iso(Math.max(mid+1,now)),{now,maxPages:4})];
 const data=await Promise.all(runs);if(data.some(x=>x.status!=='ok'||!Array.isArray(x.rows)))return pgiSafeError(503,s.response);
 const sum=d=>d.rows.filter(x=>x.category==='charge'&&x.currency==='EUR').reduce((n,x)=>n+x.amountMinor,0);
 const amounts=data.map(sum),other=data.some(d=>d.rows.some(x=>x.category==='charge'&&x.currency!=='EUR'));
 if(!amounts.every(x=>Number.isSafeInteger(x)&&x>=0))return pgiSafeError(503,s.response);
 return pgiJson({basis:'stripe_gross_balance_charges',today,currency:'EUR',as_of:iso(now),amounts_minor:amounts,other_currencies:other},200,s.response);
 }catch{return pgiSafeError(503)}
}

export const COCKPIT_REPLACEMENTS = [
  [
    "Encaissements confirmés du portail",
    "Encaissements bruts Stripe en euros",
    1
  ],
  [
    "const pgiHeading=e('h2','Encaissements confirmés');",
    "const pgiHeading=e('h2','Encaissements Stripe');",
    1
  ],
  [
    "const d=await api('/moderation/accounting?view=daily-summary');",
    "const d=await api('/moderation/stripe-daily');",
    1
  ],
  [
    "d?.basis!=='verified_receipt_cohorts'",
    "d?.basis!=='stripe_gross_balance_charges'",
    1
  ],
  [
    "pgiTime.textContent='À '+pgiClock.format(asOf)+' · Paris';",
    "pgiTime.textContent='Brut EUR · '+pgiClock.format(asOf)+' · Paris'+(d.other_currencies?' · autres devises exclues':'');",
    1
  ],
  [
    "Stripe non raccordé.",
    "Relevé Stripe distinct du registre interne.",
    1
  ],
  [
    "Stripe reste non raccordé.",
    "Le relevé Stripe est affiché séparément.",
    1
  ]
];
