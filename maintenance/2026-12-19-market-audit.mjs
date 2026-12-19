// PGI Estate International - corrective maintenance of the market UX, 2026-12-19.
// This helper applies exact, counted substitutions. It does not publish or change bindings.
export const PORTAL_REPLACEMENTS = [
  [
    "const fixed=document.documentElement.dataset.marketCountry;if(Object.hasOwn(currencyByRegion,fixed||''))return fixed;",
    "const resolved=document.documentElement.dataset.pgiMarket;if(Object.hasOwn(currencyByRegion,resolved||''))return resolved;const fixed=document.documentElement.dataset.marketCountry;if(Object.hasOwn(currencyByRegion,fixed||''))return fixed;",
    1
  ],
  [
    "function drawResults(){const r=$('results');if(!r)return;r.replaceChildren(",
    "function drawResults(){const r=$('results');if(!r)return;const explicit=[...new URLSearchParams(location.search).keys()].some(k=>['search','transaction','type','city','postal','minPrice','maxPrice','minArea','maxArea','rooms','bedrooms','energy','amenities','advertiser_type','sort','page'].includes(k));if(!explicit&&!catalogError&&!catalog.length){r.replaceChildren();r.hidden=true;r.style.display='none';return}r.hidden=false;r.style.removeProperty('display');r.replaceChildren(",
    1
  ],
  [
    "field(f,'transaction',t('transaction'),'select',query.transaction||'',[['',t('all')],",
    "field(f,'transaction',t('transaction'),'select',query.transaction||'',[['',({\"fr\":\"Toutes les transactions\",\"en\":\"All transactions\",\"it\":\"Tutte le operazioni\",\"es\":\"Todas las operaciones\",\"pt\":\"Todas as transações\",\"de\":\"Alle Transaktionen\",\"nl\":\"Alle transacties\",\"pl\":\"Wszystkie transakcje\",\"el\":\"Όλες οι συναλλαγές\",\"he\":\"כל העסקאות\",\"sv\":\"Alla transaktioner\",\"ro\":\"Toate tranzacțiile\",\"cs\":\"Všechny transakce\",\"sk\":\"Všetky transakcie\",\"da\":\"Alle transaktioner\",\"fi\":\"Kaikki tapahtumat\",\"nb\":\"Alle transaksjoner\",\"is\":\"Öll viðskipti\",\"hu\":\"Minden tranzakció\",\"bg\":\"Всички сделки\",\"hr\":\"Sve transakcije\",\"sl\":\"Vse transakcije\",\"et\":\"Kõik tehingud\",\"lv\":\"Visi darījumi\",\"lt\":\"Visi sandoriai\",\"ca\":\"Totes les operacions\",\"mt\":\"It-tranżazzjonijiet kollha\",\"ga\":\"Gach idirbheart\",\"lb\":\"All Transaktiounen\",\"rm\":\"Tut las transacziuns\"})[lang]||'All transactions'],",
    1
  ],
  [
    ".map(k=>[k,t(k)]));const cur=field(f,'currency',t('currency'),'select',d.currency||currencyByRegion[nation]||'EUR'",
    " .map(k=>[k,k==='sale'?(pgiSellTabs[lang]||pgiSellTabs.en):t(k)]));const cur=field(f,'currency',t('currency'),'select',d.currency||currencyByRegion[nation]||'EUR'",
    1
  ],
  [
    ".map(k=>[k,t(k)]));const cur=field(f,'currency',t('currency'),'select',cached.currency||currencyByRegion[nation]||'EUR'",
    " .map(k=>[k,k==='sale'?(pgiSellTabs[lang]||pgiSellTabs.en):t(k)]));const cur=field(f,'currency',t('currency'),'select',cached.currency||currencyByRegion[nation]||'EUR'",
    1
  ],
  [
    "money:n=>fmt.format(n/scale)+' '+pgiTaxSuffix(lang)",
    "money:n=>(fx.code==='EUR'?'':'≈ ')+fmt.format(n/scale)+' '+pgiTaxSuffix(lang)",
    1
  ],
  [
    "box.append(total,e('p',fr?'Identifiez-vous pour conserver votre panier dans votre espace client. Aucun paiement à cette étape.':'Sign in to save this cart to your account. No payment at this stage.','live-muted')",
    "box.append(total,e('p',({\"fr\":\"Tarifs de référence en euros. Les montants dans d’autres devises sont des estimations. Le paiement en ligne n’est pas encore ouvert.\",\"en\":\"Reference prices are in euros. Amounts in other currencies are estimates. Online payment is not available yet.\",\"it\":\"Prezzi di riferimento in euro. Gli importi in altre valute sono indicativi. Il pagamento online non è ancora disponibile.\",\"es\":\"Precios de referencia en euros. Los importes en otras monedas son estimaciones. El pago en línea aún no está disponible.\",\"pt\":\"Preços de referência em euros. Os valores noutras moedas são estimativas. O pagamento online ainda não está disponível.\",\"de\":\"Referenzpreise in Euro. Beträge in anderen Währungen sind Schätzwerte. Online-Zahlungen sind noch nicht verfügbar.\",\"nl\":\"Referentieprijzen in euro. Bedragen in andere valuta zijn schattingen. Online betalen is nog niet beschikbaar.\",\"pl\":\"Ceny referencyjne w euro. Kwoty w innych walutach są szacunkowe. Płatności online nie są jeszcze dostępne.\",\"el\":\"Τιμές αναφοράς σε ευρώ. Τα ποσά σε άλλα νομίσματα είναι ενδεικτικά. Η ηλεκτρονική πληρωμή δεν είναι ακόμη διαθέσιμη.\",\"he\":\"מחירי הייחוס הם באירו. סכומים במטבעות אחרים הם אומדנים. תשלום מקוון עדיין אינו זמין.\",\"sv\":\"Referenspriser i euro. Belopp i andra valutor är uppskattningar. Betalning online är ännu inte tillgänglig.\",\"ro\":\"Prețuri de referință în euro. Sumele în alte monede sunt estimative. Plata online nu este încă disponibilă.\",\"cs\":\"Referenční ceny v eurech. Částky v jiných měnách jsou orientační. Online platba zatím není dostupná.\",\"sk\":\"Referenčné ceny v eurách. Sumy v iných menách sú orientačné. Online platby zatiaľ nie sú dostupné.\",\"da\":\"Referencepriser i euro. Beløb i andre valutaer er vejledende. Onlinebetaling er endnu ikke tilgængelig.\",\"fi\":\"Viitehinnat euroissa. Muiden valuuttojen määrät ovat arvioita. Verkkomaksu ei ole vielä käytettävissä.\",\"nb\":\"Referansepriser i euro. Beløp i andre valutaer er anslag. Nettbetaling er ennå ikke tilgjengelig.\",\"is\":\"Viðmiðunarverð í evrum. Upphæðir í öðrum gjaldmiðlum eru áætlaðar. Netgreiðsla er ekki enn í boði.\",\"hu\":\"Referenciaárak euróban. A más pénznemben megadott összegek tájékoztató jellegűek. Az online fizetés még nem elérhető.\",\"bg\":\"Референтни цени в евро. Сумите в други валути са ориентировъчни. Онлайн плащането все още не е достъпно.\",\"hr\":\"Referentne cijene u eurima. Iznosi u drugim valutama su procjene. Internetsko plaćanje još nije dostupno.\",\"sl\":\"Referenčne cene v evrih. Zneski v drugih valutah so okvirni. Spletno plačevanje še ni na voljo.\",\"et\":\"Võrdlushinnad eurodes. Muudes valuutades summad on hinnangulised. Veebimaksed ei ole veel saadaval.\",\"lv\":\"Atsauces cenas eiro. Summas citās valūtās ir aptuvenas. Tiešsaistes maksājumi vēl nav pieejami.\",\"lt\":\"Orientacinės kainos eurais. Sumos kitomis valiutomis yra apytikslės. Mokėjimai internetu dar negalimi.\",\"ca\":\"Preus de referència en euros. Els imports en altres monedes són estimacions. El pagament en línia encara no està disponible.\",\"mt\":\"Prezzijiet ta’ referenza f’euro. Ammonti f’muniti oħra huma stimi. Il-ħlas online għadu mhux disponibbli.\",\"ga\":\"Praghsanna tagartha in euro. Meastacháin is ea suimeanna in airgeadraí eile. Níl íocaíocht ar líne ar fáil fós.\",\"lb\":\"Referenzpräisser an Euro. Beträg an anere Währunge si Schätzungen. Online Bezuele ass nach net disponibel.\",\"rm\":\"Pretschs da referenza en euros. Imports en autras valutas èn stimaziuns. Il pajament online n'è anc betg disponibel.\"})[lang]||\"Reference prices are in euros. Amounts in other currencies are estimates. Online payment is not available yet.\",'pgi-cart-notice'),e('p',fr?'Identifiez-vous pour conserver votre panier dans votre espace client. Aucun paiement à cette étape.':'Sign in to save this cart to your account. No payment at this stage.','live-muted')",
    1
  ]
];
export const WORKER_REPLACEMENTS = [
  [
    "Tous les prix sont prévisionnels en euros ; paiements non activés. Les conditions définitives seront communiquées avant commande.",
    "Tarifs de référence en euros. Les montants dans d’autres devises sont des estimations. Le paiement en ligne n’est pas encore ouvert.",
    1
  ],
  [
    "All prices are proposed euro amounts; payments are not active. Final conditions will be provided before ordering.",
    "Reference prices are in euros. Amounts in other currencies are estimates. Online payment is not available yet.",
    1
  ],
  [
    "Les options de diffusion payantes restent soumises à activation.",
    "Votre brouillon reste privé avant la confirmation du paiement et la validation de l’annonce.",
    1
  ],
  [
    "Paid publication options remain subject to activation.",
    "Your draft remains private until payment is confirmed and the listing is approved.",
    1
  ],
  [
    "e(copy?copy[10]:v[3])",
    "e(({\"fr\":\"Tarifs de référence en euros. Les montants dans d’autres devises sont des estimations. Le paiement en ligne n’est pas encore ouvert.\",\"en\":\"Reference prices are in euros. Amounts in other currencies are estimates. Online payment is not available yet.\",\"it\":\"Prezzi di riferimento in euro. Gli importi in altre valute sono indicativi. Il pagamento online non è ancora disponibile.\",\"es\":\"Precios de referencia en euros. Los importes en otras monedas son estimaciones. El pago en línea aún no está disponible.\",\"pt\":\"Preços de referência em euros. Os valores noutras moedas são estimativas. O pagamento online ainda não está disponível.\",\"de\":\"Referenzpreise in Euro. Beträge in anderen Währungen sind Schätzwerte. Online-Zahlungen sind noch nicht verfügbar.\",\"nl\":\"Referentieprijzen in euro. Bedragen in andere valuta zijn schattingen. Online betalen is nog niet beschikbaar.\",\"pl\":\"Ceny referencyjne w euro. Kwoty w innych walutach są szacunkowe. Płatności online nie są jeszcze dostępne.\",\"el\":\"Τιμές αναφοράς σε ευρώ. Τα ποσά σε άλλα νομίσματα είναι ενδεικτικά. Η ηλεκτρονική πληρωμή δεν είναι ακόμη διαθέσιμη.\",\"he\":\"מחירי הייחוס הם באירו. סכומים במטבעות אחרים הם אומדנים. תשלום מקוון עדיין אינו זמין.\",\"sv\":\"Referenspriser i euro. Belopp i andra valutor är uppskattningar. Betalning online är ännu inte tillgänglig.\",\"ro\":\"Prețuri de referință în euro. Sumele în alte monede sunt estimative. Plata online nu este încă disponibilă.\",\"cs\":\"Referenční ceny v eurech. Částky v jiných měnách jsou orientační. Online platba zatím není dostupná.\",\"sk\":\"Referenčné ceny v eurách. Sumy v iných menách sú orientačné. Online platby zatiaľ nie sú dostupné.\",\"da\":\"Referencepriser i euro. Beløb i andre valutaer er vejledende. Onlinebetaling er endnu ikke tilgængelig.\",\"fi\":\"Viitehinnat euroissa. Muiden valuuttojen määrät ovat arvioita. Verkkomaksu ei ole vielä käytettävissä.\",\"nb\":\"Referansepriser i euro. Beløp i andre valutaer er anslag. Nettbetaling er ennå ikke tilgjengelig.\",\"is\":\"Viðmiðunarverð í evrum. Upphæðir í öðrum gjaldmiðlum eru áætlaðar. Netgreiðsla er ekki enn í boði.\",\"hu\":\"Referenciaárak euróban. A más pénznemben megadott összegek tájékoztató jellegűek. Az online fizetés még nem elérhető.\",\"bg\":\"Референтни цени в евро. Сумите в други валути са ориентировъчни. Онлайн плащането все още не е достъпно.\",\"hr\":\"Referentne cijene u eurima. Iznosi u drugim valutama su procjene. Internetsko plaćanje još nije dostupno.\",\"sl\":\"Referenčne cene v evrih. Zneski v drugih valutah so okvirni. Spletno plačevanje še ni na voljo.\",\"et\":\"Võrdlushinnad eurodes. Muudes valuutades summad on hinnangulised. Veebimaksed ei ole veel saadaval.\",\"lv\":\"Atsauces cenas eiro. Summas citās valūtās ir aptuvenas. Tiešsaistes maksājumi vēl nav pieejami.\",\"lt\":\"Orientacinės kainos eurais. Sumos kitomis valiutomis yra apytikslės. Mokėjimai internetu dar negalimi.\",\"ca\":\"Preus de referència en euros. Els imports en altres monedes són estimacions. El pagament en línia encara no està disponible.\",\"mt\":\"Prezzijiet ta’ referenza f’euro. Ammonti f’muniti oħra huma stimi. Il-ħlas online għadu mhux disponibbli.\",\"ga\":\"Praghsanna tagartha in euro. Meastacháin is ea suimeanna in airgeadraí eile. Níl íocaíocht ar líne ar fáil fós.\",\"lb\":\"Referenzpräisser an Euro. Beträg an anere Währunge si Schätzungen. Online Bezuele ass nach net disponibel.\",\"rm\":\"Pretschs da referenza en euros. Imports en autras valutas èn stimaziuns. Il pajament online n'è anc betg disponibel.\"})[l]||\"Reference prices are in euros. Amounts in other currencies are estimates. Online payment is not available yet.\")",
    1
  ],
  [
    "if(PGI_LOCAL_FX_CODES.includes(asked))return asked;if(regional&&pgiVisitorCurrencies[regional])",
    "if(PGI_LOCAL_FX_CODES.includes(asked))return asked;if(/^\\/(?:[a-z]{2}(?:-[a-z]{2})?\\/)?$/.test(u.pathname)&&u.searchParams.get('country')!=='all'){const selected=pgiVisitorCurrencies[pgiSelectedMarket(request,l)];if(selected)return selected}if(regional&&pgiVisitorCurrencies[regional])",
    1
  ],
  [
    "const rewriter=new HTMLRewriter();\n rewriter.on('.pgi-home-price-value[data-pgi-eur]'",
    "const rewriter=new HTMLRewriter();\n if(/^\\/(?:[a-z]{2}(?:-[a-z]{2})?\\/)?$/.test(u.pathname)&&m.market){rewriter.on('html',{element(el){el.setAttribute('data-pgi-market',m.market)}}).on('script[src^=\"/portal.js\"]',{element(el){el.setAttribute('src','/portal.js?v=20261219-market-audit1')}})}\n rewriter.on('a.pgi-price-cart-button[data-pgi-cart-eur]',{element(el){const label=el.getAttribute('aria-label'),amount=Number(el.getAttribute('data-pgi-cart-eur'));if(!label||!Number.isFinite(amount)||amount<0)return;const pos=label.lastIndexOf(' · ');if(pos!==-1)el.setAttribute('aria-label',label.slice(0,pos)+' · '+(rate?localMoney(amount):original(amount))+' '+pgiTaxSuffix(m.locale))}});\n rewriter.on('.pgi-home-price-value[data-pgi-eur]'",
    1
  ],
  [
    "+'&offer='+offerIds[i])+'\" aria-label=\"'+e((pgiAddToCartLabels[l]",
    "+'&offer='+offerIds[i])+'\" data-pgi-cart-eur=\"'+(prices[i]/100)+'\" aria-label=\"'+e((pgiAddToCartLabels[l]",
    1
  ],
  [
    "if(to.pathname===pgiGuideEngine.cataloguePath(m.locale)&&!to.searchParams.has('currency'))",
    "if(to.searchParams.get('view')==='cart'&&to.searchParams.has('offer')){if(!to.searchParams.has('country')&&m.market)to.searchParams.set('country',m.market);if(!to.searchParams.has('currency'))to.searchParams.set('currency',m.currency);changed=true}if(to.pathname===pgiGuideEngine.cataloguePath(m.locale)&&!to.searchParams.has('currency'))",
    1
  ],
  [
    "const PGI_LOCAL_FX_REV='20261219-bubbleunified';",
    "const PGI_LOCAL_FX_REV='20261219-market-audit1';",
    1
  ]
];
export function applyReplacements(source, replacements) {
  for (const [from,to,expected] of replacements) {
    const count = source.split(from).length - 1;
    if(count!==expected) throw new Error('Unexpected base: '+ count +' occurrences instead of '+expected);
    source=source.split(from).join(to);
  }
  return source;
}
// After patching the public portal.js asset, rebuild its SHA-256 and embedded base64.
// Never blindly overwrite a deployed bundle. Preserve all prior bindings and verify rendered routes.
