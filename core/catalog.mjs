import {marketAllowed,marketSQL} from './market-scope.mjs';
// Pure input validation and parameterized queries; shared by future authenticated adapters.
const kinds=new Set(['house','flat','villa','land','office','shop','hotel','garage','building','warehouse','castle','new_development']);
const transactions=new Set(['sale','rent','seasonal','invest']);
const features=new Set(['pool','balcony','terrace','garden','parking','lift','furnished','accessible','air_conditioning','fiber']);
const text=(v,max)=>{if(typeof v!=='string'||v.trim().length===0||v.length>max)throw new Error('invalid_text');return v.trim()};
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>{if(!Number.isSafeInteger(v)||v<min||v>max)throw new Error('invalid_integer');return v};
const decimal=(v,min=0)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min)throw new Error('invalid_number');return v};
function code(v,re){if(typeof v!=='string'||!re.test(v))throw new Error('invalid_code');return v}
function oneOf(v,s){if(!s.has(v))throw new Error('invalid_enum');return v}
export function validateDraft(input){if(!marketAllowed(input.country))throw new Error('market_outside_scope');return {country:code(input.country,/^[A-Z]{2}$/),city:text(input.city,150),type:oneOf(input.type,kinds),transaction_type:oneOf(input.transaction_type,transactions),price_minor:integer(input.price_minor,1),currency:code(input.currency,/^[A-Z]{3}$/),area_m2:decimal(input.area_m2,0.01),title:input.title?text(input.title,150):'',description:input.description?text(input.description,20000):'',original_lang:code(input.original_lang,/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/)}}
export function searchQuery(q={},now=Date.now()){
 const where=["l.state='active'","m.enabled=1","l.rule_version=m.rule_version","l.expires_at>?",`l.country IN (${marketSQL})`],params=[integer(now)];
 const eq=(column,value)=>{where.push('l.'+column+'=?');params.push(value)};
 if(q.country){if(!marketAllowed(q.country))throw new Error('market_outside_scope');eq('country',code(q.country,/^[A-Z]{2}$/))};if(q.type)eq('type',oneOf(q.type,kinds));if(q.transaction)eq('transaction_type',oneOf(q.transaction,transactions));if(q.currency)eq('currency',code(q.currency,/^[A-Z]{3}$/));
 if(q.city){where.push("l.city LIKE ? ESCAPE '\\' COLLATE NOCASE");params.push('%'+text(q.city,150).replace(/[\\%_]/g,'\\$&')+'%')}
 if((q.minPrice!==undefined||q.maxPrice!==undefined||q.sort==='priceAsc'||q.sort==='priceDesc')&&!q.currency)throw new Error('currency_required');
 const bound=(key,col,op,fn)=>{if(q[key]!==undefined){where.push('l.'+col+op+'?');params.push(fn(q[key]))}};
 bound('minPrice','price_minor','>=',integer);bound('maxPrice','price_minor','<=',integer);bound('minArea','area_m2','>=',decimal);bound('maxArea','area_m2','<=',decimal);bound('minBeds','bedrooms','>=',integer);bound('minRooms','rooms','>=',integer);bound('minBaths','bathrooms','>=',integer);
 if(q.minPrice>q.maxPrice||q.minArea>q.maxArea)throw new Error('invalid_range');
 if(q.features!==undefined){if(!Array.isArray(q.features)||q.features.length>10)throw new Error('invalid_features');for(const f of new Set(q.features)){where.push('EXISTS (SELECT 1 FROM features f WHERE f.listing_id=l.id AND f.name=? AND f.value=1)');params.push(oneOf(f,features))}}
 const orders={newest:'l.published_at DESC,l.id',priceAsc:'l.price_minor ASC,l.id',priceDesc:'l.price_minor DESC,l.id',areaDesc:'l.area_m2 DESC,l.id'};
 const sort=q.sort??'newest';if(!Object.hasOwn(orders,sort))throw new Error('invalid_sort');const limit=integer(q.limit??24,1,100),offset=integer(q.offset??0,0,10000);
 return {sql:'SELECT l.id,l.country,l.city,l.type,l.transaction_type,l.price_minor,l.currency,l.area_m2,l.rooms,l.bedrooms,l.bathrooms,l.title,l.description,l.original_lang,l.published_at FROM listings l JOIN markets m ON m.country=l.country WHERE '+where.join(' AND ')+' ORDER BY '+orders[sort]+' LIMIT ? OFFSET ?',params:[...params,limit,offset]};
}
export function canEdit(actor,listing){return Boolean(actor?.verified===true&&typeof actor.tenantId==='string'&&actor.tenantId===listing.tenant_id&&['owner','editor'].includes(actor.role))}
// Deliberately fail closed: activation waits for verified entitlement and legal service integration.
export function draftTransition(actor,listing,target){if(!canEdit(actor,listing))throw new Error('forbidden');const allowed={draft:['review','archived'],review:['draft','archived'],awaiting_payment:['draft','archived'],active:['inactive','archived'],inactive:['draft','archived'],expired:['draft','archived'],suspended:[],archived:[]};if(!allowed[listing.state]?.includes(target))throw new Error('transition_not_allowed');return {state:target,version:integer(listing.version,1)+1}}
