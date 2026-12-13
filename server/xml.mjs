// Strict, bounded interchange format. No DTD, entities beyond predefined XML entities,
// attributes, namespaces, XInclude, processing instructions or remote resources.
const fields=['country','city','type','transaction_type','price_minor','currency','area_m2','title','description','original_lang'];
const fail=()=>{throw Object.assign(new Error('invalid_xml'),{status:400,code:'invalid_xml'})};
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
function decode(value){if(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(value)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))fail();return value.replace(/&(amp|lt|gt|quot|apos);/g,(_,k)=>entities[k])}
export function parseImportXml(source){
 if(typeof source!=='string'||new TextEncoder().encode(source).length>65536)fail();
 source=source.replace(/^\uFEFF/,'').trim();source=source.replace(/^<\?xml version="1\.0"(?: encoding="UTF-8")?\?>\s*/,'');
 if(!source.startsWith('<listings>')||!source.endsWith('</listings>')||source.includes('<!')||source.includes('<?'))fail();
 let rest=source.slice(10,-11).trim(),items=[];
 while(rest){const m=rest.match(/^<listing>([\s\S]*?)<\/listing>/);if(!m||items.length>=25)fail();let inner=m[1].trim();const data=Object.create(null);
  while(inner){const f=inner.match(/^<([A-Za-z_][A-Za-z_0-9]*)>([^<]*)<\/\1>/);if(!f||![...fields,'source','externalId','version'].includes(f[1])||Object.hasOwn(data,f[1]))fail();data[f[1]]=decode(f[2]);inner=inner.slice(f[0].length).trim()}
  if(!['source','externalId',...fields].every(k=>Object.hasOwn(data,k)))fail();
  const listing=Object.fromEntries(fields.map(k=>[k,['price_minor','area_m2'].includes(k)?(data[k].trim()?Number(data[k]):null):data[k]]));
  items.push({source:data.source,externalId:data.externalId,...(data.version?.trim()?{version:Number(data.version)}:{}),listing});rest=rest.slice(m[0].length).trim();
 }
 if(!items.length)fail();return {items};
}
