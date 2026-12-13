// RFC 4180-style bounded CSV reader. No formulas evaluated, no external references fetched.
const fail=()=>{throw Object.assign(new Error('invalid_csv'),{status:400,code:'invalid_csv'})};
const fields=['country','city','type','transaction_type','price_minor','currency','area_m2','title','description','original_lang'];
const required=['source','externalId',...fields];
export function parseImportCsv(text){
 if(typeof text!=='string'||text.length>65536)fail();text=text.replace(/^\uFEFF/,'');
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 function pushCell(){row.push(cell);cell='';closed=false;if(row.length>20)fail()}
 function pushRow(){pushCell();if(row.some(v=>v!==''))rows.push(row);row=[];if(rows.length>26)fail()}
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}if(c==='"'&&!closed&&!cell){quoted=true;continue}if(c===','){pushCell();continue}if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;pushRow();continue}if(closed||c==='"')fail();cell+=c}
 if(quoted)fail();if(cell||row.length||closed)pushRow();const header=rows.shift()?.map(v=>v.trim());if(!header||new Set(header).size!==header.length||!required.every(x=>header.includes(x))||header.some(x=>![...required,'version'].includes(x))||!rows.length)fail();
 return {items:rows.map(r=>{if(r.length!==header.length)fail();const data=Object.fromEntries(header.map((k,i)=>[k,r[i]]));const listing=Object.fromEntries(fields.map(k=>[k,['price_minor','area_m2'].includes(k)?(data[k].trim()?Number(data[k]):null):data[k]]));return {source:data.source,externalId:data.externalId,...(data.version?.trim()?{version:Number(data.version)}:{}),listing}})}
}
