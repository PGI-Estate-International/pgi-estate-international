// Read-only management subledger: no fiscal invoice, no live payments, no fabricated profit.
const stmt=(e,s,...p)=>e.DB.prepare(s).bind(...p);
const all=async(e,s,...p)=>(await stmt(e,s,...p).all()).results;
export async function financeReport(env,from,to){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from||to-from>366*86400000)throw Object.assign(new Error('invalid_period'),{status:400,code:'invalid_period'});
 const orders=await all(env,`SELECT currency,state,COUNT(*) n,SUM(amount_minor) amount_minor FROM orders WHERE created_at>=? AND created_at<? GROUP BY currency,state ORDER BY currency,state`,from,to);
 const journal=await all(env,`SELECT currency,kind,COUNT(*) n,SUM(amount_minor) amount_minor FROM journal WHERE created_at>=? AND created_at<? GROUP BY currency,kind ORDER BY currency,kind`,from,to);
 return {from,to,mode:'test_only',orders,journal,profit:null,tax:null,mrr:null,bankReconciled:false,statutory:false};
}
