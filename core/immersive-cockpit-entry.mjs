const el=(tag,text,klass)=>{const a=document.createElement(tag);if(text!==undefined)a.textContent=text;if(klass)a.className=klass;return a};
const names={immersive_video:'Vidéo',immersive_360:'Visite 360°',immersive_3d:'Visite 3D',immersive_pack:'Pack immersif'};
const supported=new Set('EUR USD GBP AUD BRL CAD COP CRC DKK HUF ISK ILS CHF MXN NOK NZD PLN DOP RON SEK CZK'.split(' '));
async function show(){
 const host=document.querySelector('main')||document.body;if(!host||document.getElementById('pgi-immersive-cockpit'))return;
 const box=el('section',undefined,'pgi-immersive-draft');box.id='pgi-immersive-cockpit';const title=el('h2','OPTIONS IMMERSIVES · 30 derniers jours'),status=el('p'),rows=el('div');status.setAttribute('role','status');box.append(title,status,rows);host.append(box);
 try{const r=await fetch('/moderation/immersive-report',{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error();const v=await r.json();if(!Array.isArray(v.rows))throw Error();
  if(!v.rows.length){status.textContent='Aucun achat immersif payé et confirmé sur cette période.';return}
  const fmt=(n,c)=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:c}).format(n/100);
  let eu=0;for(const x of v.rows){if(!Object.hasOwn(names,x.sku)||!supported.has(x.currency)||![x.orders,x.units,x.gross_minor,x.reference_eur_minor].every(n=>Number.isSafeInteger(Number(n))&&Number(n)>=0))throw Error();const line=el('p',names[x.sku]+' · '+String(x.units)+' option(s) · '+fmt(Number(x.gross_minor),x.currency)+' brut');rows.append(line);eu+=Number(x.reference_eur_minor)}
  rows.append(el('strong','Total de référence : '+fmt(eu,'EUR')));status.textContent='Paiements confirmés hors annulations/remboursements. Montants bruts, avant frais Stripe ; le total de référence n’est pas un versement net.';
 }catch{status.textContent='Données immersives momentanément indisponibles.';rows.replaceChildren()}
}
void show();
