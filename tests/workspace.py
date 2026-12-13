from pathlib import Path
from playwright.sync_api import sync_playwright
import base64,json,os
root=Path(__file__).resolve().parents[1]
assets={f'assets/{p.name}':'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode() for p in (root/'assets').glob('*.webp')}
css=(root/'styles.css').read_text()+(root/'workspace.css').read_text()
html=(root/'workspace.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+css+'</style>').replace('<link rel="stylesheet" href="workspace.css">','').replace('<script defer src="workspace.js"></script>','')
for src,data in assets.items(): html=html.replace(src,data)
seed={'pgi-preview-prefs':{'lang':'fr','currency':'EUR'},'pgi-preview-favorites':['provence'],'pgi-preview-draft':{'country':'FR','city':'Paris','area':'75','price':'350000','currency':'EUR'},'pgi-preview-alert':{'country':'IT','city':'Rome','currency':'EUR'}}
html=html.replace('</body>','<script>const mem=new Map(Object.entries('+json.dumps(seed)+').map(([k,v])=>[k,JSON.stringify(v)]));Object.defineProperty(window,"localStorage",{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)}});</script><script>'+(root/'workspace.js').read_text()+'</script></body>')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1000},locale='fr-FR');errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept());page.set_content(html);assert page.locator('.workspace-metric').all_inner_texts()==['1','1','1'];page.locator('[data-panel=drafts]').click();assert 'Paris' in page.locator('#workspace-panel').inner_text();page.get_by_role('button',name='Supprimer localement').click();assert 'Aucun brouillon' in page.locator('#workspace-panel').inner_text();page.locator('[data-panel=alerts]').click();assert 'Rome' in page.locator('#workspace-panel').inner_text();page.locator('[data-panel=billing]').click();assert 'Aucun abonnement' in page.locator('#workspace-panel').inner_text();page.locator('[data-panel=cockpit]').click();assert page.locator('.workspace-card').count()==9;page.screenshot(path=os.getenv('PGI_SCREENSHOT',str(root/'workspace-preview.png')),full_page=True);page.locator('#w-lang').select_option('it');assert page.locator('html').get_attribute('lang')=='it';assert 'Mercati' in page.locator('#workspace-panel').inner_text();
 for w in [320,375,768,1024,1440,1920]:
  page.set_viewport_size({'width':w,'height':900});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
 assert not errors,errors
 print('PASS: workspace, local deletion, billing unavailable, nine cockpit modules, Italian localization, 6 viewport widths, no JS error.');b.close()
