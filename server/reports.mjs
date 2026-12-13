// Read-only management subledger: no fiscal invoice, no live payments, no fabricated profit.
const stmt=(e,s,...p)=>e.DB.prepare(s).bind(...p);
const all=async(e,s,...p)=>(await stmt(e,s,...p).all()).results;
export async function financeReport(env,from,to){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from||to-from>366*86400000)throw Object.assign(new Error('invalid_period'),{status:400,code:'invalid_period'});
 const orders=await all(env,`SELECT currency,state,COUNT(*) n,SUM(amount_minor) amount_minor FROM orders WHERE created_at>=? AND created_at<? GROUP BY currency,state ORDER BY currency,state`,from,to);
 const journal=await all(env,`SELECT currency,kind,COUNT(*) n,SUM(amount_minor) amount_minor FROM journal WHERE created_at>=? AND created_at<? GROUP BY currency,kind ORDER BY currency,kind`,from,to);
 return {from,to,mode:'test_only',orders,journal,profit:null,tax:null,mrr:null,bankReconciled:false,statutory:false};
}

// Export of the existing TEST subledger; no statutory format, no inferred VAT or FX.
export async function financeJournal(env,from,to,limit=500,offset=0){
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to<=from||to-from>366*86400000||!Number.isSafeInteger(limit)||limit<1||limit>1000||!Number.isSafeInteger(offset)||offset<0||offset>100000)throw Object.assign(new Error('invalid_period_or_page'),{status:400,code:'invalid_period_or_page'});
 const rows=await all(env,`SELECT id,order_id,kind,currency,amount_minor,debit_account,credit_account,source_ref,created_at FROM journal WHERE created_at>=? AND created_at<? ORDER BY created_at,id LIMIT ? OFFSET ?`,from,to,limit+1,offset);
 const balances=await all(env,`SELECT currency,account,SUM(debit_minor) debit_minor,SUM(credit_minor) credit_minor FROM (SELECT currency,debit_account account,amount_minor debit_minor,0 credit_minor FROM journal WHERE created_at>=? AND created_at<? UNION ALL SELECT currency,credit_account account,0 debit_minor,amount_minor credit_minor FROM journal WHERE created_at>=? AND created_at<?) GROUP BY currency,account ORDER BY currency,account`,from,to,from,to);
 return {mode:'test_only',statutory:false,from,to,items:rows.slice(0,limit),nextOffset:rows.length>limit?offset+limit:null,balances};
}
function cell(v){const s=String(v??'');return '"'+(/^[\s\u0000-\u001f]*[=+@-]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'}
export function journalCsv(report){const keys=['mode','id','order_id','kind','currency','amount_minor','debit_account','credit_account','source_ref','created_at'];return '\uFEFF'+keys.join(',')+'\r\n'+report.items.map(r=>keys.map(k=>cell(k==='mode'?report.mode:r[k])).join(',')).join('\r\n')+'\r\n'}
