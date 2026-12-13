from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,re,json,os
root=Path(__file__).resolve().parents[1]
assets={f'assets/{p.name}': 'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode() for p in (root/'assets').glob('*.webp')}
css=(root/'styles.css').read_text()
html=(root/'preview.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+css+'</style>').replace('<script defer src="assets/regions.js"></script>','').replace('<script defer src="app.js"></script>','')
for src,data in assets.items(): html=html.replace(src,data)
js=(root/'app.js').read_text()
# Local execution harness: embed assets, memory-only storage. No external traffic or payment.
js=js.replace("'assets/'+d.photo+'.webp'", "window.__assets['assets/'+d.photo+'.webp']").replace("'linear-gradient(transparent,#201b15ba),url(assets/'+img+'.webp)'", "'linear-gradient(transparent,#201b15ba),url('+window.__assets['assets/'+img+'.webp']+')'")
html=html.replace('</body>','<script>window.__assets='+json.dumps(assets)+';const mem=new Map();Object.defineProperty(window,"localStorage",{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)}});</script><script>'+(root/'assets/regions.js').read_text()+'</script><script>'+js+'</script></body>')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1000},locale='fr-FR');errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_content(html);page.wait_for_selector('.listing',timeout=3000);assert page.locator('.listing').count()==4;page.locator('.listing-open').first.click();page.get_by_role('button',name='Italiano').click();assert page.locator('#modal-title').inner_text()=='Casa di charme';page.locator('#modal-close').click();assert page.locator('html').get_attribute('lang')=='fr';page.locator('.favorite').first.click();page.locator('#favorites').click();assert page.locator('.listing').count()==1;page.locator('#reset').click();page.locator('#country').select_option('AU');page.locator('#search button.search-button').click();assert page.locator('.listing').count()==1;page.locator('#locale-open').click();page.get_by_role('button',name='English').click();page.get_by_role('button',name='Appliquer').click();assert page.locator('html').get_attribute('lang')=='en';assert page.locator('#country').input_value()=='AU';page.locator('#reset').click();page.locator('#publish').click();f=page.locator('.draft-form');f.locator('select').nth(0).select_option('FR');f.locator('select').nth(1).select_option('house');f.locator('input').nth(0).fill('Paris');f.locator('input').nth(1).fill('70');f.locator('input').nth(2).fill('300000');f.locator('select').nth(2).select_option('EUR');f.get_by_role('button',name='Continue').click();f.locator('input').fill('Example house');f.get_by_role('button',name='Continue').click();f.get_by_role('button',name='Save draft').click();assert 'saved on this device' in page.locator('#modal-content').inner_text();page.locator('#modal-close').click();for_width=[320,375,768,1024,1440,1920]
 for w in for_width:
  page.set_viewport_size({'width':w,'height':900});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
 assert not errors,errors
 print('PASS: 4 fictional listings, per-listing Italian, interface independence, favourites, filters, English, local draft simulated storage, responsive widths '+str(for_width)+', no JS errors'); b.close()
