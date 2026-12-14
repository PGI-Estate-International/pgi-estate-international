// ECB reference rates. Non-transactional, public data, no account, token or paid provider.
// A dated verified snapshot prevents fabricated values if the upstream is temporarily unreachable.
const FX_SOURCE='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const FX_CURRENCIES=['AUD','BRL','CAD','CHF','CZK','DKK','EUR','GBP','HUF','ILS','ISK','MXN','NOK','NZD','PLN','RON','SEK','USD'];
const FX_SNAPSHOT={date:'2026-12-11',rates:{EUR:1,USD:1.0820,CZK:24.495,DKK:7.4751,GBP:0.83505,HUF:368.43,PLN:4.4675,RON:5.3491,SEK:11.2785,CHF:0.9297,ISK:136.80,NOK:10.7260,AUD:1.6561,BRL:6.2078,CAD:1.5524,ILS:3.5935,MXN:21.5423,NZD:2.0065}};
const FX_DAY=86400000;
function fxValid(data,now=Date.now()){
 if(!data||typeof data.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(data.date))return false;
 const date=Date.parse(data.date+'T00:00:00Z');if(!Number.isFinite(date)||new Date(date).toISOString().slice(0,10)!==data.date||date>now||now-date>7*FX_DAY)return false;
 return data.rates?.EUR===1&&FX_CURRENCIES.every(c=>Number.isFinite(data.rates[c])&&data.rates[c]>0&&data.rates[c]<1000000);
}
function fxParse(xml,now=Date.now()){
 if(typeof xml!=='string'||xml.length>65536)throw Error('invalid_fx_xml');const date=xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]\s*>/)?.[1];const rates={EUR:1};
 for(const m of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]\s*\/\s*>/g)){const c=m[1];if(FX_CURRENCIES.includes(c)&&c!=='EUR'){if(Object.hasOwn(rates,c))throw Error('duplicate_fx_currency');rates[c]=Number(m[2]);}}
 const data={date,rates};if(!fxValid(data,now))throw Error('invalid_fx_rates');return data;
}
function fxConvert(amount,from,to,data,now=Date.now()){
 if(!FX_CURRENCIES.includes(from)||!FX_CURRENCIES.includes(to)||!fxValid(data,now)||!Number.isFinite(amount)||amount<0||amount>1e15)throw Error('invalid_fx_amount');return amount*data.rates[to]/data.rates[from];
}
let fxMemo=null,fxPending=null;
async function fxData(now=Date.now(),fetcher=fetch){
 if(fxMemo&&fxMemo.until>now&&fxValid(fxMemo.data,now))return fxMemo.data;
 if(fxPending)return fxPending;
 fxPending=(async()=>{try{const r=await fetcher(FX_SOURCE,{method:'GET',headers:{Accept:'application/xml'},signal:AbortSignal.timeout(4500),cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':3600,'400-599':0}}});if(!r.ok)throw Error('fx_upstream');const data=fxParse(await r.text(),now);if(data.date<FX_SNAPSHOT.date)throw Error('fx_older');fxMemo={data:{...data,source:'ECB',fallback:false},until:now+3600000};return fxMemo.data}catch{const latest=fxMemo?.data&&fxMemo.data.date>=FX_SNAPSHOT.date?fxMemo.data:FX_SNAPSHOT;if(!fxValid(latest,now))return null;fxMemo={data:{...latest,source:'ECB',fallback:true},until:now+300000};return fxMemo.data}finally{fxPending=null}})();return fxPending;
}
async function fxResponse(req,headers={},now=Date.now(),fetcher=fetch){
 const h={...headers,'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
 if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405,headers:{...h,Allow:'GET, HEAD','Cache-Control':'no-store'}});
 // No query-dependent upstream requests, no cookies, no amount, no client identifiers.
 const data=await fxData(now,fetcher);return new Response(req.method==='HEAD'?null:JSON.stringify(data||{code:'fx_unavailable'}),{status:data?200:503,headers:{...h,'Cache-Control':data?(data.fallback?'public, max-age=300':'public, max-age=3600'):'no-store'}});
}
export {FX_SOURCE,FX_CURRENCIES,FX_SNAPSHOT,fxValid,fxParse,fxConvert,fxResponse};
