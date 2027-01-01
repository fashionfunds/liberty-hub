from playwright.sync_api import sync_playwright
from PIL import Image
s=open('art/logo.svg').read().replace('<svg','<svg width="250" height="250"',1)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome'); g=b.new_page(viewport={'width':256,'height':256},device_scale_factor=2)
    g.set_content(f'<body style="margin:0;background:transparent"><div style="width:256px;height:256px;border-radius:56px;background:#444950;display:grid;place-items:center;overflow:hidden">{s}</div>')
    g.screenshot(path='site/icon.png',omit_background=True); b.close()
im=Image.open('site/icon.png'); im.resize((256,256)).save('app/icon.ico',sizes=[(n,n) for n in (16,24,32,48,64,128,256)])
