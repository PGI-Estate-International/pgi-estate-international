import crypto from 'node:crypto';
const neutral={
fr:"Les conversions de devises sont indicatives.",en:"Currency conversions are indicative.",it:"Le conversioni valutarie sono indicative.",es:"Las conversiones de divisas son orientativas.",pt:"As conversões de moeda são indicativas.",de:"Währungsumrechnungen sind Richtwerte.",nl:"Valutaomrekeningen zijn indicatief.",pl:"Przeliczenia walut są orientacyjne.",el:"Οι μετατροπές νομισμάτων είναι ενδεικτικές.",he:"המרות מטבע הן להערכה בלבד.",sv:"Valutaomräkningar är vägledande.",ro:"Conversiile valutare sunt orientative.",cs:"Přepočty měn jsou orientační.",sk:"Prepočty mien sú orientačné.",da:"Valutaomregninger er vejledende.",fi:"Valuuttamuunnokset ovat suuntaa antavia.",nb:"Valutaomregninger er veiledende.",is:"Gjaldmiðilsumreikningar eru til viðmiðunar.",hu:"A valutaátváltások tájékoztató jellegűek.",bg:"Валутните преобразувания са ориентировъчни.",hr:"Preračunavanja valuta su informativna.",sl:"Preračuni valut so informativni.",et:"Valuutade ümberarvestused on hinnangulised.",lv:"Valūtu pārrēķini ir informatīvi.",lt:"Valiutų perskaičiavimai yra orientaciniai.",ca:"Les conversions de moneda són orientatives.",mt:"Il-konverżjonijiet tal-munita huma indikattivi.",ga:"Is meastacháin iad tiontuithe airgeadra.",lb:"Währungsëmrechnunge si Richtwäerter.",rm:"Conversiuns da valutas èn indicativas."
};
const extras=[
...[["Tarifs du catalogue en {c}. ",""],["Catalogue prices in {c}. ",""],["Prezzi di catalogo in {c}. ",""],["Precios del catálogo en {c}. ",""],["Preços de catálogo em {c}. ",""],["Katalogpreise in {c}. ",""],["Catalogusprijzen in {c}. ",""],["Ceny katalogowe w {c}. ",""],["Τιμές καταλόγου σε {c}. ",""],["מחירי הקטלוג מוצגים ב־{c}. ",""],["Katalogpriser i {c}. ",""],["Prețuri de catalog în {c}. ",""],["Katalogové ceny v {c}. ",""],["Katalógové ceny v {c}. ",""],["Katalogpriser i {c}. ",""],["Luettelohinnat valuutassa {c}. ",""],["Katalogpriser i {c}. ",""],["Verð í verðskrá er í {c}. ",""],["Katalógusárak {c} pénznemben. ",""],["Каталожни цени в {c}. ",""],["Kataloške cijene u valuti {c}. ",""],["Kataloške cene v valuti {c}. ",""],["Kataloogihinnad valuutas {c}. ",""],["Kataloga cenas valūtā {c}. ",""],["Katalogo kainos valiuta {c}. ",""],["Preus del catàleg en {c}. ",""],["Prezzijiet tal-katalgu f’{c}. ",""],["Praghsanna catalóige in {c}. ",""],["Katalogpräisser an {c}. ",""],["Pretschs dal catalog en {c}. ",""]],

["Les tarifs de référence des services sont définis en euros TTC. ",""],
["Les tarifs sont prévisionnels, non commercialisés actuellement et libellés en euros.","Les tarifs sont prévisionnels et non commercialisés actuellement."],
["Tous les prix sont prévisionnels en euros ; paiements non activés.","Tous les prix sont prévisionnels ; paiements non activés."],
[" Publication fees are in euros.",""],
["; la tarifa del anuncio PGI se cobra en euros.", "."],
["Prix de référence en euros TTC.","Prix TTC."],
["Reference prices in EUR, tax included.","Prices include tax."],
["La tabla orientativa en euros todavía","La tabla orientativa todavía"],
["A tabela indicativa em euros ainda","A tabela indicativa ainda"],
["Il tariffario indicativo in euro non","Il tariffario indicativo non"],
["Die nachstehende unverbindliche Preisliste in Euro ist","Die nachstehende unverbindliche Preisliste ist"],
["De indicatieve prijslijst in euro is","De indicatieve prijslijst is"],
["Orientacyjny cennik w euro nie","Orientacyjny cennik nie"],
["Ο ενδεικτικός τιμοκατάλογος σε ευρώ δεν","Ο ενδεικτικός τιμοκατάλογος δεν"],
["Den preliminära prislistan i euro är","Den preliminära prislistan är"],
["Tarifele orientative în euro nu","Tarifele orientative nu"],
["Orientační ceník v eurech zatím","Orientační ceník zatím"],
["Orientačný cenník v eurách ešte","Orientačný cenník ešte"],
["Den vejledende prisliste i euro er","Den vejledende prisliste er"],
["Ohjeellinen eurohinnasto ei","Ohjeellinen hinnasto ei"],
["Den veiledende prislisten i euro er","Den veiledende prislisten er"],
["Leiðbeinandi verðskrá í evrum er","Leiðbeinandi verðskrá er"],
["Az euróban megadott tájékoztató árlista","A tájékoztató árlista"],
["Orijentacijski cjenik u eurima još","Orijentacijski cjenik još"],
["Okvirni cenik v evrih še","Okvirni cenik še"],
["Soovituslik eurohinnakiri ei","Soovituslik hinnakiri ei"],
["Orientējošais cenrādis eiro vēl","Orientējošais cenrādis vēl"],
["Orientacinis kainoraštis eurais dar","Orientacinis kainoraštis dar"],
["La tarifa orientativa en euros encara","La tarifa orientativa encara"],
["Il-lista indikattiva tal-prezzijiet bl-ewro għadha","Il-lista indikattiva tal-prezzijiet għadha"],
["Níl an sceideal táscach praghsanna in euro gníomhach","Níl an sceideal táscach praghsanna gníomhach"],
["Déi indikativ Präislëscht an Euro ass","Déi indikativ Präislëscht ass"],
["La glista indicativa da pretschs en euros n'è","La glista indicativa da pretschs n'è"]
];
const rxEscape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function applyPairs(s,pairs){
 const m=new Map(pairs);
 const r=new RegExp([...m.keys()].sort((a,b)=>b.length-a.length).map(rxEscape).join('|'),'g');
 return s.replace(r,x=>m.get(x));
}
function objectAt(s,anchor){
 const i=s.indexOf(anchor);
 if(i<0)throw Error('missing notice dictionary');
 const start=s.indexOf('{',i);
 const end=s.indexOf('})[',start);
 if(end<0)throw Error('missing dictionary end');
 return JSON.parse(s.slice(start,end+1));
}
function immersiveCopy(s){
 const marker='const PGI_IMM_PRICE_COPY=';
 const i=s.indexOf(marker);
 const end=s.indexOf(',PGI_IMM_MEDIA_COPY=',i);
 if(i<0||end<0)throw Error('missing immersion copy');
 return JSON.parse(s.slice(i+marker.length,end));
}
export function currencyNoticePairs(source,portal){
 const home=objectAt(source,'e(({"fr":"Tarifs de référence en euros.');
 const cart=objectAt(portal,'(({"fr":"Tarifs de référence en euros.');
 if(Object.keys(home).length!==30||Object.keys(cart).length!==30)throw Error('locale coverage mismatch');
 const imm=immersiveCopy(source);
 const pairs=[];
 for(const [l,notice] of Object.entries(home)){
  if(!neutral[l]||!cart[l].startsWith(notice+' '))throw Error('notice mismatch '+l);
  pairs.push([notice,neutral[l]]);
  const line=imm[l][2], idx=line.lastIndexOf('. ');
  if(idx<0)throw Error('immersion suffix '+l);
  if(line.split('. ').length===3)pairs.push([line,line.slice(0,idx+1)]);
 }
 return [...pairs,...extras];
}
export function applyCurrencyNotices(source,pairs){
 const portalMatch=source.match(/"portal\.js":\["([a-f0-9]{64})","([A-Za-z0-9+/=]+)"\]/);
 if(!portalMatch)throw Error('portal asset missing');
 const bytes=Buffer.from(portalMatch[2],'base64');
 if(crypto.createHash('sha256').update(bytes).digest('hex')!==portalMatch[1])throw Error('portal sha mismatch');
 const portal=bytes.toString('utf8');
 const newPortal=applyPairs(portal,pairs);
 const b=Buffer.from(newPortal,'utf8');
 const newAsset='"portal.js":["'+crypto.createHash('sha256').update(b).digest('hex')+'","'+b.toString('base64')+'"]';
 let next=applyPairs(source.replace(portalMatch[0],newAsset),pairs);
 next=next.replace("Les conversions de devises sont indicatives. Le paiement en ligne n’est pas encore ouvert.","Les conversions de devises sont indicatives.").replace("Currency conversions are indicative. Online payment is not available yet.","Currency conversions are indicative.");
 const marker='const PGI_IMM_PORTAL_PATCHES=', start=source.indexOf(marker)+marker.length, end=source.indexOf(';\n',start);
 const patches=JSON.parse(source.slice(start,end));
 const enabled=raw=>{for(const [a,b] of patches){if(raw.split(a).length!==2)throw Error('portal anchor changed');raw=raw.replace(a,b)}return raw};
 const oldHash=crypto.createHash('sha256').update(enabled(portal)).digest('hex');
 const newHash=crypto.createHash('sha256').update(enabled(newPortal)).digest('hex');
 if(next.split(oldHash.slice(0,12)).length!==2)throw Error('portal rev mismatch');
 next=next.replace(oldHash.slice(0,12),newHash.slice(0,12));
 return {source:next,portal:newPortal,portalSha:newHash,oldRev:oldHash.slice(0,12),newRev:newHash.slice(0,12)};
}
export function removeEuroReferenceNotices(source){
 const a=source.match(/"portal\.js":\["([a-f0-9]{64})","([A-Za-z0-9+/=]+)"\]/);
 if(!a)throw Error('portal asset missing');
 return applyCurrencyNotices(source,currencyNoticePairs(source,Buffer.from(a[2],'base64').toString('utf8')));
}
