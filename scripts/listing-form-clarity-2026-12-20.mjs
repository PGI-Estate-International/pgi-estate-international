// Apply to the live portal after the localized guest form patches of 18 December.
function replaceOnce(source, pairs) {
 for (const [before, after] of pairs) {
  const offset = source.indexOf(before);
  if (offset < 0 || source.indexOf(before, offset + before.length) !== -1) {
   throw Error('Expected one occurrence of ' + before.slice(0, 95));
  }
  source = source.slice(0, offset) + after + source.slice(offset + before.length);
 }
 return source;
}

export function updatePortal(source) {
 const start = source.indexOf('const offerLabels=');
 const end = source.indexOf('const o=offerLabels', start);
 if (start < 0 || end <= start) throw Error('Localized transaction labels missing');
 const existingLabels = source.slice(start,end);
 const listingLabels = replaceOnce(existingLabels, [["'Proposer un court séjour'", "'Proposer un séjour entre particuliers'"]]);
 return replaceOnce(source, [
  ["function pgiQuickPrepare(){",
   "function pgiListingTransactionOptions() {\n " + listingLabels + "\n const labels = offerLabels[lang] || offerLabels.en;\n return ['sale','rent','colocation','short_stay','seasonal','invest'].map((value,index)=>[value,labels[index]]);\n}\nfunction pgiQuickPrepare(){"],
  ["d=Object.keys(saved).length?saved:defaults",
   "d=pgiPublicationDefaults(saved)"],
  ["function pgiPublicationDefaults(d){if(d&&Object.keys(d).length)return d;",
   "function pgiPublicationDefaults(d){"],
  ["includes(tx))result.transaction_type=tx}return result}",
   "includes(tx))result.transaction_type=tx}\n if (!d || !Object.keys(d).length) return result;\n if ((result.type && result.type !== d.type) || (result.transaction_type && result.transaction_type !== d.transaction_type)) return result;\n return d;\n}"],
  ["Renseignez ces quelques informations pour commencer. Aucun mot de passe à créer.",
   "Indiquez où se trouve votre bien et ce que vous souhaitez proposer."],
  ["Votre e-mail vérifié permettra de retrouver votre annonce dans votre espace personnel. Aucun paiement à cette étape.",
   "Vous recevrez un code par e-mail pour continuer. La préparation du brouillon est gratuite."],
  ["Remplir tous les renseignements d’abord",
   "Remplir la fiche avant de vérifier mon e-mail"],
  ["p.append(e('h2',c[0]),e('p',c[1],'pgi-intake-status'))",
   "p.append(e('p',c[1],'pgi-intake-status'))"],
  ["pgiPropertyCountryField(f,nation);\n const city=",
   "const market=pgiPropertyCountryField(f,nation);\n const city="],
  [existingLabels + "const o=offerLabels[lang]||offerLabels.en;",
   ""],
  ["...transactions.map((k,i)=>[k,o[i]])",
   "...pgiListingTransactionOptions()"],
  ["formButton(f,w[6],async fd=>{const countryCode=",
   "formButton(f,fr?'Recevoir mon code par e-mail':w[6],async fd=>{const countryCode="],
  ["const same=saved.country===countryCode",
   "const same=d===saved&&saved.country===countryCode"],
  ["p.append(button(c[3],()=>prepareListing(),'outline'));",
   "p.append(button(c[3],()=>{\n  const details={...d,country:market.value,city:city.value.trim(),transaction_type:tx.value};\n  if (market.value !== d.country) {\n    details.currency=currencyByRegion[market.value]||'EUR';\n    delete details.price;\n  }\n  prepareListing(details,email.value.trim());\n },'outline'));"],
  ["function prepareListing(){current='prepare';const copy=prepCopy(),d=pgiPublicationDefaults(loadLocalListing());",
   "function prepareListing(preset=null,emailValue=''){current='prepare';const copy=prepCopy(),d=preset||pgiPublicationDefaults(loadLocalListing());"],
  ["1. Renseignez votre bien. 2. Identifiez-vous par e-mail. 3. Enregistrez votre brouillon. Aucun paiement à cette étape.",
   "Décrivez votre bien. Vous vérifierez ensuite votre e-mail pour enregistrer votre brouillon privé."],
  ["pgiPrivateSend('listing_form_prepared','prepare');if(customerAvailable){customerIntent='publish';customerAuth('signup');",
   "pgiPrivateSend('listing_form_prepared','prepare');if(customerAvailable){customerIntent='publish';customerAuth('signup',emailValue);"],
  ["Vérifiez votre e-mail, puis complétez votre annonce. Un espace personnel est créé si nécessaire. L’annonce ne sera enregistrée en ligne qu’après avoir complété et validé ses renseignements.",
   "Après vérification, vous pourrez compléter votre fiche et enregistrer votre brouillon privé."],
  ["field(f,'transaction_type',t('transaction'),'select',d.transaction_type||query.transaction,['sale','rent','colocation','short_stay','invest','seasonal'] .map(k=>[k,k==='sale'?(pgiSellTabs[lang]||pgiSellTabs.en):t(k)]))",
   "field(f,'transaction_type',lang==='fr'?'Je souhaite':t('transaction'),'select',d.transaction_type||'',[['',t('choose')||'—'],...pgiListingTransactionOptions()])"],
  ["field(f,'transaction_type',t('transaction'),'select',cached.transaction_type||query.transaction,['sale','rent','colocation','short_stay','invest','seasonal'] .map(k=>[k,k==='sale'?(pgiSellTabs[lang]||pgiSellTabs.en):t(k)]))",
   "field(f,'transaction_type',lang==='fr'?'Je souhaite':t('transaction'),'select',cached.transaction_type||'',[['',t('choose')||'—'],...pgiListingTransactionOptions()])"],
  ["transactions.includes(d.transaction_type)?d.transaction_type:transactions.includes(query.transaction)?query.transaction:''",
   "transactions.includes(d.transaction_type)?d.transaction_type:''"],
  ["const preset=mode==='quick'?pgiGuestPreset:null;",
   "const localDraft=mode==='quick'?null:loadLocalListing();const preset=mode==='quick'?pgiGuestPreset:(localDraft&&Object.keys(localDraft).length?localDraft:null);"]
 ]);
}

export function updatePublishPage(source) {
 return replaceOnce(source, [[" if(view==='publish')out=out.replace('<section id=\"page\">',()=>pgiWorldReach(l)+'<section id=\"page\">');",""]]);
}

export function alignCityLabels(source) {
 return replaceOnce(source, [
 [
  "field(f,'city',t('city'),'text',d.city||'').required=true;field(f,'type',t('type'),'select',d.type",
  "field(f,'city',lang==='fr'?'Ville':t('city'),'text',d.city||'').required=true;field(f,'type',t('type'),'select',d.type"
 ],
 [
  "field(f,'city',t('city'),'text',cached.city||'').required=true;field(f,'type',t('type'),'select',cached.type",
  "field(f,'city',lang==='fr'?'Ville':t('city'),'text',cached.city||'').required=true;field(f,'type',t('type'),'select',cached.type"
 ]
]);
}

export function alignPublicGuide(source) {
 const prefix='e(({"fr":"Tarifs de référence en euros.';
 const start=source.indexOf(prefix);
 const end=source.indexOf('})[l]||',start);
 if (start<0 || end<0) throw Error('Pricing notice unavailable');
 const full=JSON.parse(source.slice(start+3,end+1));
 const concise={};
 for (const [locale, notice] of Object.entries(full)) {
  const sentences=notice.split('. ');
  if (sentences.length!==3) throw Error('Unexpected public notice for '+locale);
  concise[locale]=sentences.slice(0,2).join('. ')+'.';
 }
 const lookup=n=>'e(('+JSON.stringify(n)+')[l]||'+JSON.stringify(n.en)+')';
 return replaceOnce(source, [
  ["Créez votre espace client à l'aide de votre adresse électronique. Choisissez le pays où se trouve le bien, la commune, le type de logement et la nature de la transaction. Un logement situé en Espagne doit être classé en Espagne, même si vous habitez en France.","Choisissez le pays et la ville où se trouve le bien, puis indiquez votre projet. Vous pouvez vérifier votre e-mail maintenant ou remplir la fiche d’abord."],
  ["Le dépôt définitif et la diffusion publique sont des étapes distinctes.","Votre brouillon reste privé. L’annonce sera visible après paiement et validation."],
  [lookup(full),lookup(concise)]
 ]);
}
