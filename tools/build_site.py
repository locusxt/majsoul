"""把错题本打包成静态网站（GitHub Pages 用）：site/index.html + hands.json + tiles.js + tiles/。
用法: python tools/build_site.py [输出目录，默认 site]"""
import os,shutil,sys
root=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); src=os.path.join(root,'practice')
out=sys.argv[1] if len(sys.argv)>1 else os.path.join(root,'site')
shutil.rmtree(out,ignore_errors=True); os.makedirs(out)
page=open(os.path.join(src,'cuoti.html'),encoding='utf-8').read()
head=('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
      '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
      '<meta name="theme-color" content="#081224">'
      '<meta name="apple-mobile-web-app-capable" content="yes">'
      '<meta name="mobile-web-app-capable" content="yes">'
      '<meta name="apple-mobile-web-app-status-bar-style" content="black">'
      '<meta name="apple-mobile-web-app-title" content="雀魂错题">'
      '<link rel="manifest" href="manifest.webmanifest">'
      '<link rel="apple-touch-icon" sizes="180x180" href="icon-180.png">'
      '<link rel="icon" type="image/png" href="icon-180.png">'
      '<style>body{margin:0}[hidden]{display:none!important}</style></head><body>')
sw_reg="<script>if('serviceWorker'in navigator){const had=!!navigator.serviceWorker.controller;let r=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!r){r=true;location.reload()}});navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(x=>x.update()).catch(()=>{});}</script>"
open(os.path.join(out,'index.html'),'w',encoding='utf-8').write(head+page+sw_reg+'</body></html>')
for fn in ('hands.json','tiles.js','majiang.min.js','manifest.webmanifest','sw.js','icon-180.png','icon-512.png'):
    shutil.copy(os.path.join(src,fn),out)
shutil.copytree(os.path.join(src,'tiles'),os.path.join(out,'tiles'))
open(os.path.join(out,'.nojekyll'),'w').close()
print('site →',os.path.abspath(out))
