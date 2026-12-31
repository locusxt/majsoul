"""把错题本打包成静态网站（GitHub Pages 用）：site/index.html + hands.json + tiles.js + tiles/。
用法: python tools/build_site.py [输出目录，默认 site]"""
import hashlib,os,shutil,sys
from pathlib import Path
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
html=head+page+sw_reg+'</body></html>'
tenhou_html=open(os.path.join(src,'tenhou.html'),encoding='utf-8').read()
for fn in ('hands.json','tiles.js','majiang.min.js','score.js','score.css','tenhou.css','tenhou.js','manifest.webmanifest','icon-180.png','icon-512.png','nfIb.jpg'):
    shutil.copy(os.path.join(src,fn),out)
shutil.copytree(os.path.join(src,'tiles'),os.path.join(out,'tiles'))
se_src=os.path.join(src,'se')
if os.path.isdir(se_src):
    shutil.copytree(se_src,os.path.join(out,'se'))
miai_src=os.path.join(src,'miai'); miai_out=os.path.join(out,'miai')
if os.path.isdir(miai_src):
    shutil.copytree(miai_src,miai_out)

# 页面与离线缓存共用构建号。相同内容可本地复现，Pages 重发同一内容也有独立编号。
worker=Path(src,'sw.js').read_text(encoding='utf-8')
digest=hashlib.sha256((html+tenhou_html+worker).encode())
for asset in sorted(Path(out).rglob('*')):
    if asset.is_file():
        digest.update(asset.relative_to(out).as_posix().encode())
        digest.update(hashlib.sha256(asset.read_bytes()).digest())
version='v15-'+digest.hexdigest()[:8]
if os.getenv('GITHUB_RUN_NUMBER'):
    version+='.'+os.environ['GITHUB_RUN_NUMBER']
    if os.getenv('GITHUB_RUN_ATTEMPT','1')!='1':
        version+='.'+os.environ['GITHUB_RUN_ATTEMPT']
if html.count('>dev</span>')!=1 or tenhou_html.count('>dev</span>')!=1 or worker.count('majsoul-dev')!=1:
    raise ValueError('构建版本占位符缺失或重复')
Path(out,'index.html').write_text(html.replace('>dev</span>',f'>{version}</span>'),encoding='utf-8')
Path(out,'tenhou.html').write_text(tenhou_html.replace('>dev</span>',f'>{version}</span>'),encoding='utf-8')
Path(out,'sw.js').write_text(worker.replace('majsoul-dev','majsoul-'+version),encoding='utf-8')
cached_w=os.path.join(root,'.cache','miai','riichi-4p-2613.safetensors')
if os.path.isdir(miai_out) and os.path.isfile(cached_w):
    shutil.copy2(cached_w,os.path.join(miai_out,'riichi-4p-2613.safetensors'))
    print('included cached Miai weights →',os.path.join(miai_out,'riichi-4p-2613.safetensors'))
elif os.path.isdir(miai_out):
    print('note: Miai weights not cached yet; run: python3 tools/fetch_miai_weights.py')
Path(out,'.nojekyll').touch()
print('site',version,'→',os.path.abspath(out))
