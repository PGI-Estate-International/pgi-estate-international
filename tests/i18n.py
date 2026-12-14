"""Public portal browser tests, with offline API stub (no data submission)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,base64
root=Path(__file__).resolve().parents[1]
js=(root/'portal.js').read_text();css=(root/'portal.css').read_text()+(root/'styles.css').read_text()
html=(root/'index.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+css+'</style>').replace('<link rel="stylesheet" href="portal.css">','').replace('<script defer src="portal.js"></script>','')
for a in (root/'assets').glob('*.webp'):
 html=html.replace('assets/'+a.name,'data:image/webp;base64,'+base64.b64encode(a.read_bytes()).decode())
checks=[('fr-FR','fr','EUR','Votre prochain bien'),('en-AU','en','AUD','Your next property'),('es-MX','es','MXN','Tu próximo inmueble'),('pt-BR','pt','BRL','O seu próximo imóvel'),('de-CH','de','CHF','Ihre nächste Immobilie'),('it-IT','it','EUR','Il tuo prossimo immobile'),('ar-AE','ar','AED','عقارك القادم'),('zh-CN','zh-Hans','CNY','在世界各地'),('zh-TW','zh-Hant','TWD','在世界各地'),('ja-JP','ja','JPY','世界中から'),('ko-KR','ko','KRW','세계 어디에서든'),('hi-IN','hi','INR','आपकी अगली संपत्ति'),('nl-NL','nl','EUR','Uw volgende woning'),('sv-SE','sv','SEK','Din nästa fastighet'),('pl-PL','pl','PLN','Twoja następna nieruchomość'),('tr-TR','tr','TRY','Dünyanın her yerinde'),('el-GR','el','EUR','Το επόμενο ακίνητό'),('he-IL','he','ILS','הנכס הבא'),('th-TH','th','THB','อสังหาริมทรัพย์แห่งต่อไป'),('vi-VN','vi','VND','Bất động sản tiếp theo'),('id-ID','id','IDR','Properti Anda berikutnya'),('ro-RO','ro','RON','Următoarea ta proprietate')]

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);
 for locale,lang,currency,heading in checks:
  page=b.new_page(locale=locale,viewport={'width':360,'height':800});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  boot='window.__requests=[];window.fetch=async (path,options={})=>{window.__requests.push([path,options.method]);return new Response(null,{status:404})};window.__mem=new Map();Object.defineProperty(window,"localStorage",{configurable:true,value:{getItem:k=>window.__mem.get(k)??null,setItem:(k,v)=>window.__mem.set(k,v)}});'
  page.set_content(html.replace('</body>','<script>'+boot+'</script><script>'+js+'</script></body>'))
  page.locator('#page h1').wait_for();assert heading in page.locator('#page h1').inner_text(),(locale,page.locator('#page h1').inner_text());assert page.locator('#language').input_value()==lang;assert page.locator('#language option').count()==22;assert page.locator('select[name=currency]').input_value()==currency,(locale,page.locator('select[name=currency]').input_value());assert page.locator('select[name=country] option').count()==258
  assert page.locator('#publish').is_disabled() and page.locator('#account').is_disabled();assert page.locator('html').get_attribute('dir')==('rtl' if lang in ('ar','he') else 'ltr');assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(locale,page.evaluate('document.documentElement.scrollWidth'))
  page.locator('select[name=country]').select_option('AU');page.locator('form button[type=submit]').click();page.locator('#language').select_option('fr');page.wait_for_function("document.querySelector('#page h1').textContent.includes('Votre prochain bien')")
  assert page.locator('select[name=country]').input_value()=='AU';assert page.locator('select[name=currency]').input_value()==currency
  assert page.evaluate('window.__requests.length')==1;assert not errors,errors;page.close();print('PASS',locale,lang,currency)
 # Every localized page has indexable, pre-rendered metadata and explicit locale wins over browser.
 for _,lang,_,heading in checks:
  page=b.new_page(locale='en-US',viewport={'width':390,'height':844});src=(root/'dist'/lang/'index.html').read_text();assert 'data-locale="'+lang+'"' in src and 'https://pgi-estate.com/'+lang+'/' in src;assert src.count('hreflang=')==23;assert heading in src;assert '<button id="publish" disabled' in src
  src=src.replace('<link rel="stylesheet" href="/styles.css">','<style>'+css+'</style>').replace('<link rel="stylesheet" href="/portal.css">','').replace('<script defer src="/portal.js?v=20261214-0100"></script>','')
  page.set_content(src.replace('</body>','<script>'+boot+'</script><script>'+js+'</script></body>'))
  page.wait_for_function("document.querySelector('#page h1') && document.querySelectorAll('select[name=country] option').length===258");assert page.locator('#language').input_value()==lang;assert page.locator('select[name=currency]').input_value()=='USD';assert heading in page.locator('#page h1').inner_text();page.close()
 print('PASS 22 explicit locale landing pages')
 b.close()
