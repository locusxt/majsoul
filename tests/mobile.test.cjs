// Build the static site first. Run: node --test tests/mobile.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFile} = require('node:child_process');
const exec = require('node:util').promisify(execFile);
const chrome = process.env.CHROME || (process.platform==='darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const site = process.env.SITE || path.join(__dirname,'../site');

// Run inside a same-origin iframe to exercise real layout/CSS at each portrait width.
async function checkPage(){
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  for(let i=0;i<100&&(!hands.length||!window.KobalabMajiang);i++) await new Promise(r=>setTimeout(r,40));
  check(hands.length,'题库加载失败');
  for(const id of ['20261222-E4-1-6','20261222-E4-1-7']){
    curId=id; answered=null; perm={m:'m',p:'p',s:'s'}; renderAll();
    const red=document.querySelector('.hand button[aria-label="5索（赤）"]');
    red.click(); if(!answered) red.click();
    check(answered.t==='5sr'&&!answered.ok,id+' 误判赤五');
    check(document.querySelector('.verdict').textContent.includes('不对'),id+' 判题未更新');
    check(document.querySelector('.optwrap').textContent.includes('进攻EV'),id+' EV 缺失');
  }
  for(const type of ['call','riichi']){
    const q=hands.find(q=>q.type===type);
    curId=q.id; answered=null; renderAll();
    const button=[...document.querySelectorAll('.actions button')].find(b=>b.dataset.key===q.answers[0]);
    button.click(); if(!answered) button.click();
    check(answered.ok&&document.querySelector('.verdict.ok'),type+' 正解无法选择');
  }
  const choices=['低吃','中吃','高吃','碰','杠','跳过'];
  hands.push({...hands.find(q=>q.type==='call'),id:'multi-chi',callTile:'4p',choices,answers:['中吃'],
    hand:['2p','3p','4p','4p','4p','5p','6p','7m','8m','9m','1s','2s','3s']});
  curId='multi-chi';answered=null;renderAll();
  const actions=[...document.querySelectorAll('.actions button')];
  check(actions.length===6&&actions.every(b=>b.getBoundingClientRect().left>=0&&b.getBoundingClientRect().right<=innerWidth),'多种吃法按钮溢出');
  check(actions.filter(b=>b.classList.contains('chi')).length===3,'低、中、高吃未独立显示');
  hands.pop();
  mode='ai';newAiSession('mid',parseMpsz('123456789m123p55s').tiles);renderAll();
  const S1=aiSession;
  playAiDiscard('1m',0);
  check(S1.presenting===true,'AI行动未进入逐步播放');
  let layer=document.querySelector('.pace-layer');
  check(layer&&layer.querySelectorAll('.river .tile').length>=1,'逐步播放遮罩或牌河缺失');
  check(document.getElementById('prompt').textContent.includes('你打出 1万'),'回放提示未显示当前动作');
  check(document.getElementById('coachbar').textContent.includes('跳过'),'回放未提示可跳过');
  check(layer.querySelectorAll('.myrow .tile').length===13,'回放手牌数量错误');
  const beforeReplies=S1.stepReplies.length;
  playAiDiscard('2m',0);
  check(S1.stepReplies.length===beforeReplies,'播放期间未锁住出牌');
  window.frameElement.width=320; window.frameElement.height=800; window.frameElement.getBoundingClientRect(); fitStage();
  const stageRect=document.getElementById('stage').getBoundingClientRect();
  for(const t of layer.querySelectorAll('.myrow .tile')){
    const r=t.getBoundingClientRect();
    check(r.width>0&&r.left>=stageRect.left&&r.right<=stageRect.right&&r.bottom<=stageRect.bottom,'回放手牌越界');
  }
  check(!layer.querySelector('.actions, .card, .mini'),'回放层混入可交互操作');
  window.frameElement.width=420; window.frameElement.height=800; window.frameElement.getBoundingClientRect(); fitStage();
  layer.click();
  check(!S1.presenting&&!document.querySelector('.pace-layer'),'点击跳过后回放未结束');
  check(document.querySelector('.cb-msg').textContent.includes('明显失误'),'跳过后教练反馈未刷新');
  rewindAiToCheckpoint(S1.log[0].cpIdx,S1.log[0].fb);
  check(document.querySelector('.cb-msg').textContent.includes('明显失误'),'教练反馈未更新');
  playAiDiscard('1m',0);
  check(S1.presenting===true,'重打未进入逐步播放');
  for(let i=0;i<450&&S1.presenting;i++) await new Promise(r=>setTimeout(r,30));
  check(!S1.presenting,'自然播放超时未结束');
  check(!document.querySelector('.pace-layer'),'自然播放后遮罩残留');
  check(document.querySelector('.cb-msg').textContent.includes('明显失误'),'自然播放后教练反馈未出现');
  rewindAiToCheckpoint(S1.log[0].cpIdx,S1.log[0].fb);
  playAiDiscard('1m',0);
  check(S1.presenting===true,'取消回放测试未启动');
  newAiSession('mid',parseMpsz('123456789m123p55s').tiles);
  renderAll();
  await new Promise(r=>setTimeout(r,80));
  check(!S1.presenting&&!document.querySelector('.pace-layer'),'新开一局未取消旧回放');
  const baseSnap=captureAiPaceFrame(aiSession,[]);
  const snap2=JSON.parse(JSON.stringify(baseSnap)), mySeat=snap2.myL;
  snap2.seats[mySeat].river.push({t:'5m',tg:false,r:false});
  snap2.seats[mySeat].riichi=true;
  snap2.seats[mySeat].melds.push(parseKobaMeld('m555-'));
  const layer2=buildAiPaceLayer(aiSession,{prev:baseSnap,snap:snap2,info:{who:mySeat,kind:'call',txt:'你碰 5万'}});
  check(layer2.querySelector('.tile.newp')&&layer2.querySelector('.g.newm .tile'),'回放新舍牌/鸣牌高亮缺失');
  check(layer2.querySelector('.pivot.riichi .stick')&&layer2.querySelector('.seat.active'),'回放立直/行动者标记缺失');
  for(const width of [320,375,390,420,430,768]){
    window.frameElement.width=width;
    window.frameElement.height=width>500?1024:800;
    window.frameElement.getBoundingClientRect();
    fitStage();
    const rect=el=>el.getBoundingClientRect();
    const tiles=document.querySelectorAll('.hand .tile'), stage=rect(document.querySelector('.stage'));
    check(innerWidth===width&&tiles.length===14&&stage.width>0&&stage.width<=width,width+' 牌桌宽度');
    for(const t of tiles){
      const r=rect(t);
      check(r.width>0&&r.left>=stage.left&&r.right<=stage.right&&r.bottom<=stage.bottom,width+' 手牌裁切');
    }
    const bar=document.getElementById('coachbar');
    check(rect(bar).height>0&&bar.scrollWidth<=bar.clientWidth+1,width+' 教练栏溢出');
  }
}

test('Chrome：赤五判题、教练反馈、手机竖屏手牌',async t=>{
  const index=fs.readFileSync(path.join(site,'index.html'),'utf8');
  const tmp=process.env.CLAUDE_JOB_DIR?path.join(process.env.CLAUDE_JOB_DIR,'tmp'):os.tmpdir();
  const profile=fs.mkdtempSync(path.join(tmp,'majsoul-chrome-'));
  t.after(()=>fs.rmSync(profile,{recursive:true,force:true,maxRetries:3}));
  const server=http.createServer((req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'self' 'unsafe-inline' data:");
    const send=(mime,data)=>{res.setHeader('Content-Type',mime);res.end(data)};
    if(req.url==='/')return send('text/html','<iframe width="420" height="800" src="/app"></iframe><output>pending</output>');
    if(req.url==='/app')return send('text/html; charset=utf-8',index.replace('</body>',`<script>
      const report=msg=>parent.document.querySelector('output').textContent=msg;
      (${checkPage.toString()})().then(()=>report('ok'),e=>report(e.stack));
    </script></body>`));
    if(['/hands.json','/tiles.js','/majiang.min.js'].includes(req.url))return send(req.url.endsWith('.js')?'application/javascript':'application/json',fs.readFileSync(path.join(site,req.url)));
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const {stdout}=await exec(chrome,['--headless','--disable-background-networking','--disable-sync','--no-first-run',
    '--no-default-browser-check','--disable-extensions',`--user-data-dir=${profile}`,'--virtual-time-budget=15000','--dump-dom',
    `http://127.0.0.1:${server.address().port}/`],{timeout:30000});
  assert.match(stdout,/<output>ok<\/output>/);
});
