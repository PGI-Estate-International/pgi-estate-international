// Public, read-only catalogue; private customer drafts are never queried here.
export const PGI_CATALOG_COUNTRIES='AD AT AU BE BG BR CA CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IL IS IT LI LT LU LV MC MT MX NL NO NZ PL PT RO SE SI SK SM US VA'.split(' ');
export const PGI_CATALOG_TYPES='house flat villa land office shop hotel garage building warehouse castle new_development'.split(' ');
export const PGI_CATALOG_CURRENCIES='AUD BRL CAD CHF CZK DKK EUR GBP HUF ILS ISK MXN NOK NZD PLN RON SEK USD'.split(' ');
export const PGI_AMENITIES='balcony terrace garden parking garage elevator pool cellar accessible furnished'.split(' ');
export const PGI_EXTRA_FIELDS=['postal_code','rooms','bedrooms','amenities','energy_class'];
const pgiPublicFields='id,country,city,postal_code,type,transaction_type,currency,price_minor,area_m2,rooms,bedrooms,amenities,energy_class,title,published_at';
const pgiBad=()=>Object.assign(Error('invalid_criteria'),{status:400});
const pgiText=(x,max)=>typeof x==='string'&&x.length<=max&&/^[\p{L}\p{N}\p{M} .'\u2019-]+$/u.test(x);
export function pgiExtraDraft(b){const out={};for(const k of PGI_EXTRA_FIELDS){if(!Object.hasOwn(b,k))continue;const v=b[k];if(k==='postal_code'){if(v===null||v==='')out[k]=null;else if(pgiText(v,20))out[k]=v.trim();else throw pgiBad()}
else if(k==='rooms'||k==='bedrooms'){if(v===null||v==='')out[k]=null;else if(Number.isInteger(v)&&v>=0&&v<=100)out[k]=v;else throw pgiBad()}
else if(k==='amenities'){if(!Array.isArray(v)||v.length>PGI_AMENITIES.length||v.some(x=>!PGI_AMENITIES.includes(x)))throw pgiBad();out[k]=[...new Set(v)]}
else if(k==='energy_class'){if(v===null||v==='')out[k]=null;else if(typeof v==='string'&&/^[A-G]$/.test(v))out[k]=v;else throw pgiBad()}}return out}
export function pgiPublicQuery(url,base){const q=new URL(url).searchParams,target=new URL(base+'/pgi_public_listings');const p=target.searchParams;const id=q.get('id');p.set('published','eq.true');if(id){if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))throw pgiBad();p.set('id','eq.'+id);p.set('select',pgiPublicFields+',description');p.set('limit','1');return {target,id,page:1}}
 p.set('select',pgiPublicFields);
 const exact=(key,allowed,column=key)=>{const v=q.get(key);if(!v||v==='all')return '';if(!allowed.includes(v))throw pgiBad();p.set(column,'eq.'+v);return v};
 exact('country',PGI_CATALOG_COUNTRIES);exact('type',PGI_CATALOG_TYPES);exact('transaction',['sale','rent','seasonal','invest'],'transaction_type');
 const cur=exact('currency',PGI_CATALOG_CURRENCIES);for(const [k,col] of [['city','city'],['postal','postal_code']]){const v=q.get(k)?.trim();if(v){if(!pgiText(v,k==='postal'?20:150))throw pgiBad();p.set(col,'ilike.*'+v+'*')}}
 const num=(key,col,op,max,integer=false)=>{const s=q.get(key);if(s===null||s==='')return null;const n=Number(s);if(!Number.isFinite(n)||n<0||n>max||(integer&&!Number.isSafeInteger(n)))throw pgiBad();p.append(col,op+'.'+n);return n};
 const minPrice=num('minPrice','price_minor','gte',1e15,true),maxPrice=num('maxPrice','price_minor','lte',1e15,true);
 const minArea=num('minArea','area_m2','gte',1e10),maxArea=num('maxArea','area_m2','lte',1e10);
 num('rooms','rooms','gte',100,true);num('bedrooms','bedrooms','gte',100,true);
 if(minPrice!==null&&maxPrice!==null&&minPrice>maxPrice||minArea!==null&&maxArea!==null&&minArea>maxArea)throw pgiBad();
 const energy=q.get('energy');if(energy){if(!/^[A-G]$/.test(energy))throw pgiBad();p.set('energy_class','eq.'+energy)}
 const amen=q.get('amenities');if(amen){const list=amen.split(',');if(list.length>PGI_AMENITIES.length||list.some(x=>!PGI_AMENITIES.includes(x)))throw pgiBad();p.set('amenities','cs.{'+[...new Set(list)].join(',')+'}')}
 const sort=q.get('sort')||'recent',orders={recent:'published_at.desc,id.desc',price_asc:'price_minor.asc,id.asc',price_desc:'price_minor.desc,id.asc',area_asc:'area_m2.asc,id.asc',area_desc:'area_m2.desc,id.asc'};if(!Object.hasOwn(orders,sort))throw pgiBad();if((minPrice!==null||maxPrice!==null||sort.startsWith('price'))&&!cur)throw pgiBad();
 const page=Number(q.get('page')||'1');if(!Number.isInteger(page)||page<1||page>1000)throw pgiBad();
 p.set('order',orders[sort]);p.set('limit','25');p.set('offset',String((page-1)*24));return {target,id:null,page}
}
export async function pgiPublicCatalogue(request,base,headers={},fetcher=fetch){const respond=(body,status=200)=>new Response(request.method==='HEAD'?null:JSON.stringify(body),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8','Cache-Control':status===200?'public, max-age=30':'no-store','X-Content-Type-Options':'nosniff'}});if(!['GET','HEAD'].includes(request.method))return respond({code:'method_not_allowed'},405);try{const {target,id,page}=pgiPublicQuery(request.url,base);const r=await fetcher(target,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)});if(!r.ok)return respond({code:'catalogue_unavailable'},503);const rows=await r.json();if(!Array.isArray(rows))return respond({code:'catalogue_unavailable'},503);if(id)return rows.length?respond({listing:rows[0]}):respond({code:'not_found'},404);return respond({items:rows.slice(0,24),page,has_more:rows.length>24})}catch(err){return respond({code:err?.status===400?'invalid_criteria':'catalogue_unavailable'},err?.status===400?400:503)}}
