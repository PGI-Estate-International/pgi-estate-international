"""Chromium UI harness + real local HTTP/SQLite service via a test-only bridge.
Direct browser localhost navigation is blocked in this environment; this is not production browser networking.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess, tempfile, os, time, urllib.request, json, socket, re, threading, queue, base64, requests
root=Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
origin=f'http://127.0.0.1:{port}'
with tempfile.TemporaryDirectory() as work:
    proc=subprocess.Popen(['node',str(root/'server/local.mjs'),'--dev-mail'],cwd=work,env={**os.environ,'PORT':str(port)},stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,bufsize=1)
    logs=queue.Queue()
    threading.Thread(target=lambda:[logs.put(line) for line in proc.stdout],daemon=True).start()
    try:
        for i in range(60):
            try:
                with urllib.request.urlopen(origin+'/api/v1/health',timeout=.3) as r:assert json.load(r)['status']=='ok'
                break
            except Exception:time.sleep(.1)
        else:raise AssertionError('local server unavailable')
        with sync_playwright() as p:
            b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1000},locale='fr-FR');errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            http=requests.Session()
            def bridge(path,method,data):
                assert path.startswith('/api/v1/') and not path.startswith('//')
                r=http.request(method,origin+path,headers={'Origin':origin},json=data if data is not None else None,timeout=4)
                return {'status':r.status_code,'data':r.json()}
            page.expose_function('__localApi',bridge)
            css=(root/'styles.css').read_text()+(root/'portal.css').read_text();js=(root/'portal.js').read_text()
            encoded={'assets/'+a.name:'data:image/webp;base64,'+base64.b64encode(a.read_bytes()).decode() for a in (root/'assets').glob('*.webp')}
            js=js.replace("img.src=(document.documentElement.dataset.locale?'/':'')+'assets/'+photo+'.webp'", "img.src=window.__pgiAssets['assets/'+photo+'.webp']")
            html=(root/'portal.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+css+'</style>').replace('<link rel="stylesheet" href="portal.css">','').replace('<script defer src="portal.js"></script>','')
            for asset in (root/'assets').glob('*.webp'):
                html=html.replace('assets/'+asset.name,'data:image/webp;base64,'+base64.b64encode(asset.read_bytes()).decode())
            def load(token=None):
                script=js.replace("const token=location.hash.match(/^#login=([0-9a-f]{64})$/)?.[1];if(token){history.replaceState(null,'',location.pathname);", "const token="+json.dumps(token)+";if(token){")
                bootstrap="window.__pgiAssets="+json.dumps(encoded)+";window.fetch=async (path,options={})=>{const r=await window.__localApi(path,options.method||'GET',options.body?JSON.parse(options.body):null);return new Response(JSON.stringify(r.data),{status:r.status,headers:{'Content-Type':'application/json'}})};window.__pgiMem=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>window.__pgiMem.get(k)??null,setItem:(k,v)=>window.__pgiMem.set(k,v)}});"
                page.set_content(html.replace('</body>','<script>'+bootstrap+'</script><script>'+script+'</script></body>'))
            load()
            page.get_by_role('heading',name='Votre prochain bien, partout dans le monde.').wait_for(timeout=5000)
            page.locator('#status').wait_for();assert 'non' not in page.locator('#status').inner_text() or 'pas activés' in page.locator('#status').inner_text()
            page.locator('#account').click();page.locator('input[name=email]').fill('browser@example.invalid');page.get_by_role('button',name='Recevoir mon lien de connexion').click()
            link=None
            for i in range(20):
                try:line=logs.get(timeout=2)
                except queue.Empty:break
                m=re.search(r'(http://127\.0\.0\.1:\d+/portal\.html#login=[0-9a-f]{64})',line)
                if m:link=m.group(1);break
            assert link,'Local-only token not generated';load(link.rsplit('=',1)[1]);page.get_by_role('heading',name='Mes annonces').wait_for(timeout=5000)
            page.locator('#publish').click();f=page.locator('#draft-form');f.locator('[name=country]').select_option('FR');f.locator('[name=city]').fill('Paris');f.locator('[name=area_m2]').fill('75');f.locator('[name=price]').fill('350000');page.get_by_role('button',name='Continuer').click();f.locator('[name=title]').fill('Annonce de recette');f.locator('[name=description]').fill('Donnée fictive de recette');page.get_by_role('button',name='Continuer').click();page.get_by_role('button',name='Enregistrer',exact=True).click();page.get_by_role('heading',name='Annonce de recette').wait_for(timeout=5000)
            load();page.get_by_role('heading',name='Annonce de recette').wait_for(timeout=5000)
            page.get_by_role('button',name='Modifier').click();page.get_by_role('button',name='Continuer').click();page.locator('[name=title]').fill('Annonce modifiée');page.get_by_role('button',name='Continuer').click();page.get_by_role('button',name='Enregistrer',exact=True).click();page.get_by_role('heading',name='Annonce modifiée').wait_for(timeout=5000)
            page.get_by_role('button',name='Facturation',exact=True).click();page.get_by_text('Paiements non activés. Aucun montant ne sera prélevé.').wait_for(timeout=3000);assert page.get_by_role('button',name='Direction').count()==0
            page.get_by_role('button',name='Déconnexion').click();page.get_by_role('heading',name='Votre prochain bien, partout dans le monde.').wait_for(timeout=3000)
            for w in [320,375,768,1024,1440,1920]:
                page.set_viewport_size({'width':w,'height':900});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),w
            assert not errors,errors
            page.set_viewport_size({'width':1440,'height':1000});page.screenshot(path=os.getenv('PGI_SCREENSHOT',str(root/'portal-local.png')),full_page=True);b.close();print('PASS: local HTTP/SQLite + Chromium bridge, login, persisted draft creation/edit/reload, billing gate, admin denied in UI, logout, six viewport widths, no JS error.')
    finally:proc.terminate();proc.wait(timeout=5)
