// Build the static site first. Run: node --test tests/mobile.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const chrome = process.env.CHROME || (process.platform==='darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const site = process.env.SITE || path.join(__dirname,'../site');

// Run inside a same-origin iframe to exercise real layout/CSS at each portrait width.
async function checkPage(){
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  for(let i=0;i<100&&(!hands.length||!window.KobalabMajiang);i++) await new Promise(r=>setTimeout(r,40));
  check(hands.length,'题库加载失败');
  check(TWO_TAP,'浏览器未进入触屏模式');
  check(getComputedStyle(document.querySelector('#sheet')).display==='none','hidden 被页面样式覆盖');
  const pressFilter=name=>[...document.querySelectorAll('#filters button')].find(b=>b.textContent===name).click();
  const saved=hands[0].id;
  progress[saved]={tries:2,ok:2,streak:2};save();
  for(const name of ['防守','牌效','立直','副露','未掌握','全部']){
    pressFilter(name);
    const expected=hands.filter(q=>name==='全部'||(name==='未掌握'?q.id!==saved:q.category===name));
    check(document.querySelectorAll('#index tr').length===expected.length,name+' 列表数量');
    for(let i=0;i<4;i++) {next();check(expected.some(q=>q.id===curId),name+' 抽题越界')}
  }
  check(JSON.parse(localStorage.getItem('mj-cuoti-v1'))[saved].streak===2,'旧进度丢失');
  for(const id of ['20261222-E4-1-6','20261222-E4-1-7']){
    curId=id; answered=null; perm={m:'m',p:'p',s:'s'}; renderAll();
    const red=document.querySelector('.hand button[aria-label="5索（赤）"]');
    red.click(); if(!answered) red.click();
    check(answered.t==='5sr'&&!answered.ok,id+' 误判赤五');
    check(document.querySelector('.verdict').textContent.includes('不对'),id+' 判题未更新');
    check(document.querySelector('.optwrap').textContent.includes('进攻EV'),id+' EV 缺失');
  }
  document.querySelector('.card .btn').click();
  for(const [width,height] of [[320,568],[375,667],[420,800],[768,1024]]){
    window.frameElement.width=width;window.frameElement.height=height;window.frameElement.getBoundingClientRect();fitStage();
    const mini=document.querySelector('.mini').getBoundingClientRect();
    const hand=document.querySelector('.hand').getBoundingClientRect();
    check(mini.top>=hand.bottom&&mini.bottom<=height&&mini.left>=0&&mini.right<=width,width+' 收起后遮挡或越界');
  }
  window.frameElement.width=420;window.frameElement.height=800;window.frameElement.getBoundingClientRect();
  cardOpen=true;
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
  const own=document.querySelector('.river .rv-bad');
  own.scrollIntoView({block:'center'});
  const rect=own.getBoundingClientRect(),frame=frameElement.getBoundingClientRect();
  const tap={x:frame.left+frameElement.clientLeft+rect.left+rect.width/2,
    y:frame.top+frameElement.clientTop+rect.top+rect.height/2};
  const output=parent.document.querySelector('output');
  output.textContent=JSON.stringify(tap);
  for(let i=0;i<100&&!own.classList.contains('same');i++) await new Promise(r=>setTimeout(r,30));
  check(own.classList.contains('same')&&S1.stepReplies.length===beforeReplies,'点牌河误悔棋或未高亮');
  own.click();check(!own.classList.contains('same'),'无法取消同牌高亮');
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
  const realCall=playAiCallAction, realZimo=playAiZimoAction;
  let clicked=null;
  playAiCallAction=playAiZimoAction=(kind,mc)=>{clicked=kind+mc};
  for(const [action,code] of [['chi','m123-'],['peng','s555+'],['gang','p7777='],['zimo_gang','z1111']]){
    aiSession.comboPick={action,kind:action,list:[code]};renderStage();
    document.querySelector('.combo-btn .tile').click();
    check(clicked===(action==='zimo_gang'?'gang':action)+code,action+' 组合牌面未触发按钮');
  }
  aiSession.comboPick=null;playAiCallAction=realCall;playAiZimoAction=realZimo;renderAll();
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

// Chrome 在独立临时配置中通过本地管道运行，不开放调试端口。
async function touchBrowser(t){
  const tmp=process.env.CLAUDE_JOB_DIR?path.join(process.env.CLAUDE_JOB_DIR,'tmp'):os.tmpdir();
  const profile=fs.mkdtempSync(path.join(tmp,'majsoul-chrome-'));
  const child=spawn(chrome,['--headless','--disable-background-networking','--disable-sync','--no-first-run',
    '--no-default-browser-check','--disable-extensions',`--user-data-dir=${profile}`,'--remote-debugging-pipe'],
    {stdio:['ignore','ignore','ignore','pipe','pipe']});
  const closed=once(child,'close');
  t.after(async()=>{
    // 先请求 Chrome 落盘退出。仅等待主进程的 exit 会和 Linux 子进程写入 Default 目录竞争。
    if(child.exitCode===null&&!child.signalCode){
      child.stdio[3].write(JSON.stringify({id:++id,method:'Browser.close'})+'\0');
    }
    const timeout=setTimeout(()=>child.kill(),5000);
    try{await closed}finally{clearTimeout(timeout)}
    await fs.promises.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});
  });
  let id=0, sessionId, buffer='';
  const pending=new Map();
  child.stdio[4].setEncoding('utf8').on('data',chunk=>{
    const messages=(buffer+chunk).split('\0');buffer=messages.pop();
    for(const raw of messages){
      const msg=JSON.parse(raw), cb=pending.get(msg.id);
      if(cb){pending.delete(msg.id);msg.error?cb.reject(Error(msg.error.message)):cb.resolve(msg.result)}
    }
  });
  function send(method,params={}){
    return new Promise((resolve,reject)=>{
      pending.set(++id,{resolve,reject});
      child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  ({sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}));
  await send('Emulation.setDeviceMetricsOverride',{width:900,height:1100,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  return send;
}

async function mobilePage(t,serve){
  const index=fs.readFileSync(path.join(site,'index.html'),'utf8');
  const rawPage=fs.readFileSync(path.join(__dirname,'../practice/cuoti.html'),'utf8');
  const server=http.createServer((req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'self' 'unsafe-inline' data:");
    const send=(mime,data)=>{res.setHeader('Content-Type',mime);res.end(data)};
    if(serve)return serve(req,res,send);
    if(req.url==='/')return send('text/html','<iframe width="420" height="800" src="/app"></iframe><output>pending</output>');
    if(req.url.startsWith('/race?'))return send('text/html; charset=utf-8',`<!doctype html><meta charset="utf-8"><script>
      const realFetch=window.fetch;
      window.fetch=(url,init)=>url!=='hands.json'?realFetch(url,init):new Promise(resolve=>{
        window.finishLoad=ok=>resolve(ok?realFetch(url,init):new Response('',{status:503}));
      });
    </script>`+rawPage);
    if(req.url.split('?')[0]==='/landscape')return send('text/html; charset=utf-8',index);
    if(req.url==='/app')return send('text/html; charset=utf-8',index.replace('</body>',`<script>
      const report=msg=>parent.document.querySelector('output').textContent=msg;
      (${checkPage.toString()})().then(()=>report('ok'),e=>report(e.stack));
    </script></body>`));
    if(req.url==='/score.css')return send('text/css',fs.readFileSync(path.join(site,'score.css')));
    if(['/hands.json','/tiles.js','/majiang.min.js','/score.js'].includes(req.url))return send(req.url.endsWith('.js')?'application/javascript':'application/json',fs.readFileSync(path.join(site,req.url)));
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const send=await touchBrowser(t);
  const base=`http://127.0.0.1:${server.address().port}`;
  async function evaluate(expression){
    const {result,exceptionDetails}=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression});
    assert.ok(!exceptionDetails,exceptionDetails?.exception?.description||exceptionDetails?.text);
    return result.value;
  }
  return {send,base,evaluate};
}

test('Chrome：触屏、换题筛选、教练反馈、手机竖屏手牌和异步加载',{timeout:60000},async t=>{
  const {send,base,evaluate}=await mobilePage(t);
  await send('Page.navigate',{url:base+'/'});
  const waitOutput=previous=>evaluate(`new Promise(resolve=>{
    const timer=setInterval(()=>{
      const output=document.querySelector('output')?.textContent;
      if(output&&output!==${JSON.stringify(previous)}){clearInterval(timer);resolve(output)}
    },40);
  })`);
  const point=await waitOutput('pending');
  assert.match(point,/^\{/);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[JSON.parse(point)]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await waitOutput(point),'ok');
  for(const hash of ['#ai','#def']) for(const ok of [true,false]){
    await send('Page.navigate',{url:base+'/race?ok='+ok+hash});
    const result=await evaluate(`(async()=>{
      while(!window.finishLoad) await new Promise(r=>setTimeout(r,30));
      const before=aiSession, node=document.querySelector('.hand button');
      if(!node||getComputedStyle(document.querySelector('#sheet')).display!=='none') return '源页面布局';
      const marker=sel='pending';
      finishLoad(${ok});
      while(bankMessage==='正在加载题库…') await new Promise(r=>setTimeout(r,30));
      if(sel!==marker||aiSession!==before||!node.isConnected) return '加载覆盖正在进行的对局';
      const preset=aiPreset;
      setMode('cuoti');
      const visible=${ok}?!!curId&&!!document.querySelector('.hand .tile'):document.querySelector('#stage').textContent.includes('读取失败');
      setMode('ai');
      return [preset,visible,aiSession===before];
    })()`);
    assert.deepEqual(result,[hash==='#ai'?'mid':'def',true,true],hash+' 加载成功='+ok);
  }
});


// 在浏览器内用屏幕坐标检查，包括页面内旋转后的矩形。
function checkRivers(){
  const boxes=selector=>[...document.querySelectorAll(selector)].filter(el=>el.offsetWidth)
    .map(el=>({el,r:el.getBoundingClientRect()}));
  const rivers=boxes('.river .tile'),scores=boxes('.seat .sc,.seat .wd,.seat .rtag,.rd-row span');
  // 版本文字比退出按钮矮，分别检查实际边界，避免把工具栏的透明留白当成遮挡。
  const controls=boxes('#version,#landscape,.table-tools,.cdora,.ccnt,.actions,.combo-bar,.tip,.eff-pill,.mini');
  const handTiles=boxes('.myrow .tile,.ohand .tile');
  function separate(a,b){
    for(const {el,r} of a)for(const {el:other,r:t} of b){
      if(el===other)continue;
      if(Math.min(r.right,t.right)-Math.max(r.left,t.left)>.5&&Math.min(r.bottom,t.bottom)-Math.max(r.top,t.top)>.5){
        throw Error(`${mode} ${curId} ${innerWidth}×${innerHeight} ${el.className} 遮挡 ${other.className}`);
      }
    }
  }
  separate(rivers,[...handTiles,...controls,...boxes('.rd-row')]);
  separate(controls,handTiles);
  separate(controls,controls);
  separate(scores,scores);
  for(const {el} of boxes('.seat .sc,.rd-row .rd')){
    if(parseFloat(getComputedStyle(el).fontSize)<12)throw Error('点数或局数过小');
  }
  const stage=document.querySelector('.stage');
  for(const {el} of rivers){
    if(el.offsetWidth<Math.min(stage.clientHeight*.048,stage.clientWidth*.03)-.5)throw Error('河牌过小');
  }
  if(mode==='cuoti'){
    const q=view(hands.find(x=>x.id===curId));
    q.table.seats.forEach((seat,i)=>{
      const tiles=document.querySelectorAll(`.p${i} .river .tile`);
      if(tiles.length!==seat.river.length||seat.river.some((d,k)=>tiles[k].dataset.k!==base(d.t)||tiles[k].classList.contains('rot')!==!!d.r)){
        throw Error(`${q.order} 第 ${i} 家出牌顺序或立直横牌错误`);
      }
    });
  }
}

function touchControls(send,evaluate){
  async function tap(selector){
    const point=await evaluate(`(async()=>{
      const selector=${JSON.stringify(selector)};
      document.querySelector(selector)?.scrollIntoView({block:'nearest',inline:'nearest'});
      await new Promise(r=>requestAnimationFrame(r));
      // 回放逐帧替换整层。滚动完成后才取当前节点，若已自然播完则无需跳过。
      if(selector==='.pace-layer'&&!aiPace)return null;
      const el=document.querySelector(selector);
      if(!el) throw Error('缺少 '+selector);
      const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;
      const hit=document.elementFromPoint(x,y);
      if(!el.contains(hit))throw Error(selector+' 被遮挡 '+hit?.outerHTML.slice(0,100));
      return {x,y};
    })()`);
    if(!point)return;
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  }
  async function finishPace(){
    if(await evaluate('!!aiPace'))await tap('.pace-layer');
    assert.equal(await evaluate('aiSession.presenting'),false);
  }
  return {tap,finishPace};
}

test('Chrome 手动横屏、旋转、触摸落点及错题与 AI 牌局状态',{timeout:60000},async t=>{
  const {send,base,evaluate}=await mobilePage(t);
  const portrait=[390,844,0,34,47], wide=[844,320,47,21], small=[568,260];
  const version=fs.readFileSync(path.join(site,'sw.js'),'utf8').match(/majsoul-(v[\w.-]+)/)[1];
  assert.match(version,/^v15-[a-f0-9]{8}(?:\.\d+)*$/);
  async function rotate([width,height,side=0,bottom=0,top=0],enabled=true){
    await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:true,deviceScaleFactor:1});
    await send('Emulation.setSafeAreaInsetsOverride',{insets:{top,left:side,right:side,bottom}});
    await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    const sizes=await evaluate(`(()=>{
      const stage=document.querySelector('.stage'), version=document.querySelector('#version');
      return [innerWidth,innerHeight,landscape.getAttribute('aria-pressed'),version.textContent,
        stage.clientWidth,stage.clientHeight,getComputedStyle(document.querySelector('.view')).transform];
    })()`);
    assert.deepEqual(sizes.slice(0,4),[width,height,String(enabled),version]);
    assert.equal(sizes[6]!=='none',enabled&&width<height,'仅主动开启且物理竖屏时旋转');
    if(!enabled){
      assert.ok(await evaluate(`document.querySelector('h1').offsetHeight>0&&landscape.textContent==='横屏'`));
      return;
    }
    const w=width-2*side,h=height-top-bottom;
    assert.ok(sizes[4]>=Math.max(w,h)-6&&sizes[5]>=Math.min(w,h)-6,'横屏未铺满安全区 '+sizes);
    await evaluate(`(()=>{
      const stage=document.querySelector('.stage').getBoundingClientRect();
      const within=(r,b)=>r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;
      const safe={left:${side},right:innerWidth-${side},top:${top},bottom:innerHeight-${bottom}};
      for(const el of document.querySelectorAll('.stage,#table-menu,.table-tools button,#landscape,#version,.coachbar,.mini,.card,.sheet-in')){
        if(!el.offsetWidth)continue;
        if(!within(el.getBoundingClientRect(),safe))throw Error(el.id+' '+el.className+' 超出安全区');
        if(parseFloat(getComputedStyle(el).fontSize)<(el.id==='version'?11:12))throw Error(el.id+' 字体过小');
      }
      for(const el of document.querySelectorAll('.myrow .tile,.actions button,.combo-bar button,.console,.river .tile,.ohand .tile')){
        const r=el.getBoundingClientRect();
        if(!within(r,stage)||!r.width)throw Error(el.className+' 超出牌桌 '+JSON.stringify(r));
        if(el.matches('.hand button')&&(el.offsetWidth<31||el.offsetHeight<40))throw Error('手牌过小');
        if(el.matches('.actions button')&&parseFloat(getComputedStyle(el.querySelector('.tx')).fontSize)<17)throw Error('动作文字过小');
        if(el.matches('.myrow .tile')&&document.querySelector('#sheet').hidden&&!el.closest('.pace-layer')&&
          !el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))throw Error('手牌被遮挡 '+el.outerHTML.slice(0,90));
      }
    })()`);
  }
  const {tap,finishPace}=touchControls(send,evaluate);
  let visit=0;
  async function load(hash=''){
    await send('Page.navigate',{url:`${base}/landscape?visit=${++visit}${hash}`});
    await evaluate(`(async()=>{
      window.checkRivers=${checkRivers.toString()};
      for(let i=0;i<150;i++){
        if(window.KobalabMajiang&&hands.length&&document.querySelector('.hand .tile'))return;
        await new Promise(r=>setTimeout(r,30));
      }
      throw Error('加载超时 '+location.href+' '+document.body.innerText.slice(0,150));
    })()`);
  }
  await load();await rotate(wide,false);await rotate(portrait,false);
  await tap('#landscape');await rotate(portrait);await load();await rotate(portrait);
  await rotate(wide);await tap('#landscape');await rotate(wide,false);await load();await rotate(wide,false);
  await tap('#landscape');
  await evaluate(`(()=>{
    curId=hands.find(q=>q.order===72).id;perm={m:'m',p:'p',s:'s'};renderAll();
  })()`);
  await rotate(small);
  await tap('#menu-toggle');await rotate(portrait);
  assert.ok(await evaluate(`document.querySelector('#prompt').innerText.includes('#72')&&menuToggle.getAttribute('aria-expanded')==='true'`));
  await tap('#menu-toggle');await rotate(small);
  assert.ok(await evaluate(`!document.querySelector('#table-menu').offsetWidth`));
  // 各题的手牌、副露和河牌都要留在桌面内，检查完成后恢复原题。
  const checked=await evaluate(`(()=>{
    const saved=curId;
    for(const q of hands){
      curId=q.id;renderStage();checkRivers();
      const stage=document.querySelector('.stage').getBoundingClientRect();
      for(const el of document.querySelectorAll('.stage .tile,.actions button')){
        const r=el.getBoundingClientRect();
        if(r.x<stage.x||r.y<stage.y||r.right>stage.right||r.bottom>stage.bottom)throw Error(q.id+' '+el.className+' 越界');
        if(el.matches('.hand button,.actions button')&&!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error(q.id+' 操作被遮挡');
      }
    }
    curId=saved;renderStage();return hands.length;
  })()`);
  assert.equal(checked,JSON.parse(fs.readFileSync(path.join(site,'hands.json'),'utf8')).length);
  // 第 17 题有自家满三排、副露及对家立直，第 31 题在三排牌河上需要鸣牌决策。
  for(const order of [17,31,42,56]){
    await evaluate(`curId=hands.find(q=>q.order===${order}).id;renderAll()`);
    for(const size of [[568,320],[320,568,0,20,25],wide,small]){
      await rotate(size);await evaluate('checkRivers()');
    }
    if(order===17){
      await tap('.rd');assert.ok(await evaluate(`document.querySelector('.p1 .wd').textContent.endsWith('位')`));
      await evaluate('checkRivers()');await tap('.p0 .sc');
      await tap('.hand button:nth-child(6)');await evaluate('checkRivers()');
      await tap('.river .tile.rot');assert.ok(await evaluate(`!!document.querySelector('.river .rot.same')`));
    }
    await evaluate('sel=null;clearHl()');
  }
  // 用副本做极端布局检查，第三行延长到 20 张舍牌，五枚宝牌指示牌分行。
  await evaluate(`(()=>{
    const original=hands;
    try{
      const q=structuredClone(hands.find(q=>q.order===31));
      q.table.dora=['4s','9s','7p','1m','2m'];q.table.honba=2;q.table.kyotaku=1;
      for(const seat of q.table.seats)while(seat.river.length<20)seat.river.push({t:'1s',tg:false,r:false});
      hands=[q];curId=q.id;renderStage();checkRivers();
      if(document.querySelectorAll('.cdora .tile').length!==5)throw Error('宝牌指示牌缺失');
    }finally{hands=original;curId=hands.find(q=>q.order===72).id;renderAll()}
  })()`);
  await rotate(portrait);
  const tile='.hand button[data-k="1m"]';
  await tap(tile);
  const selection=await evaluate('[curId,sel,JSON.stringify(perm)]');
  assert.notEqual(selection[1],null);
  await tap('#landscape');await rotate(portrait,false);await tap('#landscape');
  await rotate(wide);await rotate(portrait);
  assert.deepEqual(await evaluate('[curId,sel,JSON.stringify(perm)]'),selection);
  await tap(tile);
  assert.ok(await evaluate('answered.ok&&rec(curId).tries===1'));
  await evaluate(`window.openPanel=document.querySelector('.card');openPanel.scrollTop=openPanel.scrollHeight`);
  await tap('#landscape');await rotate(portrait,false);await tap('#landscape');
  await rotate(portrait);await rotate(small);
  assert.ok(await evaluate(`openPanel===document.querySelector('.card')&&openPanel.scrollHeight>openPanel.clientHeight&&answered.ok&&rec(curId).tries===1`));
  await tap('.card .head .btn');await rotate(wide);
  await tap('.mini .btn');await tap('.card .head .btn');await tap('#menu-toggle');await tap('#listbtn');
  await rotate(portrait);await rotate(wide);
  assert.ok(await evaluate(`!document.querySelector('#sheet').hidden&&document.querySelectorAll('#index tr').length===hands.length`));
  await tap('#landscape');await rotate(wide,false);await tap('#landscape');
  await tap('#closelist');await tap('#menu-toggle');await tap('#modesw');
  await rotate(portrait);await load('#ai');await rotate(portrait);
  assert.ok(await evaluate(`mode==='ai'&&menuToggle.textContent.includes('对局')&&rec(hands.find(q=>q.order===72).id).tries===1`));
  // 通过横屏菜单原有入口重开，切换布局不能重新抽牌。用真实触摸完成第一打。
  assert.ok(await evaluate(`aiSession.preset==='mid'&&!!aiSession.startMeta`));
  for(const [button,seed,kind] of [['#filters button:first-child',3428989595,'open'],['#nextbtn',1309757276,'riichi']]){
    await tap('#menu-toggle');
    await evaluate(`(()=>{
      window.previousRound=aiSession;
      window.originalRandom=Math.random;
      let n=${seed};Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
    })()`);
    try{await tap(button)}finally{await evaluate('Math.random=window.originalRandom;true')}
    assert.deepEqual(await evaluate(`[
      aiSession!==previousRound,aiSession.preset,aiSession.startMeta.sub,aiSession.wait.type,
      aiSession.wait.canTsumo,document.getElementById('nextbtn').textContent
    ]`),[true,'mid',kind,'zimo',false,'新开一局']);
    await evaluate('checkRivers()');
  }
  const discard='.hand button[data-k="7m"]';
  await evaluate('window.midRound=aiSession;true');
  await tap(discard);await rotate(small);await tap(discard);await finishPace();
  assert.ok(await evaluate(`aiSession===midRound&&aiSession.log.length===1&&aiSession.lastFb.tactic==='balance'`));
  await rotate(portrait);
  // 由引擎实际发牌，覆盖立直后的多行牌河和侧边副露。
  for(const seed of [4,10,15]){
    await evaluate(`(()=>{
      const random=Math.random;let n=${seed};
      Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
      try{newAiSession('def')}finally{Math.random=random}
      renderAll();
    })()`);
    assert.ok(await evaluate(`!!document.querySelector('.pivot.riichi .rtag')&&!!document.querySelector('.river .row:nth-child(2)')`));
    for(const size of [[568,320],small,portrait]){await rotate(size);await evaluate('checkRivers()')}
  }
  await tap('#menu-toggle');
  assert.ok(await evaluate(`document.querySelectorAll('#table-copy button').length===2`));
  await tap('#menu-toggle');await tap('#landscape');
  assert.ok(await evaluate(`document.querySelectorAll('.eff-hud button').length===2`));
  await tap('#landscape');
  // 固定牌山，首切 9 索后由其他玩家实际打出可鸣的牌。
  async function startHand(seed,tiles){
    await evaluate(`(()=>{
      let n=${seed};const random=Math.random;
      Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
      try{newAiSession('mid',parseMpsz('${tiles}').tiles)}finally{Math.random=random}
      window.currentGame=aiSession;renderAll();
    })()`);
  }
  for(const action of ['chi','peng','cgang']){
    await startHand(action==='chi'?40:5,'23456m11223p777z9s');
    await rotate(small);
    const nine='.hand button[data-k="9s"]';
    await tap(nine);await rotate(portrait);await tap('#landscape');await rotate(portrait,false);
    await tap('#landscape');await rotate(portrait);await tap(nine);
    await finishPace();
    assert.ok(await evaluate(`currentGame===aiSession&&aiSession.wait.type==='call'&&aiSession.log.length===1`));
    await rotate(small);await evaluate('checkRivers()');await rotate(wide);
    const btn=`.actions button[data-key="${action}"]`;
    await tap(btn);await tap(btn);
    if(action==='chi'){
      await rotate(portrait);await rotate(small);
      assert.ok(await evaluate(`aiSession.comboPick.list.length===2`));
      await evaluate('checkRivers()');await tap('.combo-btn .tile');
    }
    await finishPace();
    assert.ok(await evaluate(`aiSession.game._model.shoupai[aiSession.myL()]._fulou.length===1`),action);
    await tap('#coach-toggle');await rotate(small);await rotate(portrait);
    assert.ok(await evaluate(`document.querySelector('.cb-msg').offsetWidth>0&&coachToggle.getAttribute('aria-expanded')==='true'`));
    await tap('.cb-acts button:last-child');
    assert.equal(await evaluate('aiSession.wait.type'),'call');
  }
  await startHand(98311,'23456789m123p55s1z');
  await rotate([915,412]);await tap('.actions .riichi');await rotate(wide);
  assert.ok(await evaluate('aiSession.riichiArmed'));
  await tap('.hand .riichi-hint');await tap('.hand .riichi-hint');await finishPace();
  await tap('#coach-toggle');await tap('.cb-acts button:first-child');await rotate(portrait);await rotate([667,375]);await rotate(small);
  assert.ok(await evaluate(`aiSession.showDetail&&!!document.querySelector('.card .result')`));
  await tap('.card .head .btn:last-child');
  await tap('[data-key="ron"]');await tap('[data-key="ron"]');await finishPace();
  await rotate(portrait);await rotate(wide);
  assert.ok(await evaluate(`currentGame===aiSession&&aiSession.wait.type==='round_end'&&document.querySelector('.card').textContent.includes('37000')`));
  await tap('.card .head .btn:nth-last-child(2)');await rotate(small);await tap('.mini .btn');
  assert.ok(await evaluate(`document.querySelector('.card').textContent.includes('12000')`));
  await tap('#landscape');
  // 同样的窗口尺寸，桌面鼠标环境应继续使用原来的纵向排列。
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Emulation.setDeviceMetricsOverride',{width:844,height:320,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.app')).display`),'flex');
});

test('Chrome 算点：触屏答题、重练、横竖切换、实战跳过与查看结算',{timeout:60000},async t=>{
  const {send,base,evaluate:js}=await mobilePage(t);
  const {tap,finishPace}=touchControls(send,js);
  async function size(width,height){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  }
  async function load(id){
    await send('Page.navigate',{url:base+'/landscape?score='+id+'#score'});
    await js(`(async()=>{
      for(let i=0;i<100;i++){
        if(document.querySelector('#score-submit')&&window.KobalabMajiang&&hands.length)return;
        await new Promise(r=>setTimeout(r,30));
      }
      throw Error(document.body.innerText.slice(0,300));
    })()`);
  }
  async function fit(){
    await js(`(()=>{
      const body=document.querySelector('.sc-body');
      if(!body)throw Error(document.body.innerText.slice(0,450));
      if(body.scrollWidth>body.clientWidth+1)throw Error('横向溢出 '+body.scrollWidth+' / '+body.clientWidth);
      for(const el of document.querySelectorAll('.sc-nav button,#landscape,#version,.sc-tiles .tile,.sc-indicators .tile,.score-field,#score-submit')){
        const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        if(!r.width||!el.contains(hit)||r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth)
          throw Error(el.outerHTML.slice(0,80)+' 越界或被遮挡 '+JSON.stringify(r));
      }
      if(document.querySelector('#score-room input,.sc-board .dora,.sc-review')||document.body.innerText.includes('基本点'))throw Error('答题前显示解析或系统键盘');
    })()`);
  }
  async function fill(){
    const values=await js('activeScore().fields.map(f=>String(f.value))');
    for(const [i,v] of values.entries()){
      await tap('.score-field:nth-child('+(i+1)+')');
      for(const digit of v)await tap('[data-digit="'+digit+'"]');
    }
    await tap('#score-submit');
    assert.ok(await js(`document.querySelector('.sc-review').innerText.includes('回答正确')`));
  }
  await size(320,568);await load(1);
  assert.equal(await js('scoreRound.level'),0);
  await tap('.sc-levels button:nth-child(2)');await tap('[data-digit="0"]');await tap('#score-submit');
  assert.equal(await js(`document.querySelector('#score-note').textContent`),'请填写总符数');
  await tap('[data-digit="0"]');await tap('#score-submit');
  assert.ok(await js(`document.querySelector('.sc-review').innerText.includes('你填 0')&&scoreBook.misses.length===1`));
  const missed=await js('scoreRound.q.hand');await tap('#score-next');await load(2);
  await tap('#score-retry');assert.equal(await js('scoreRound.q.hand'),missed);
  await fill();assert.equal(await js('scoreBook.misses.length'),0);
  await tap('#score-focus');await tap('[data-topic="child"]');
  assert.deepEqual(await js('scoreRound.fields.map(f=>f.label)'),['另两子家各付','庄家付']);
  await js(`scoreRound=makeScoreRound({hand:'m123456p33678s45s3',menfeng:1,zhuangfeng:0,from:null,
    baopai:['z4'],fubaopai:[],changbang:0,lizhibang:0},2);renderScore()`);
  await fit();await tap('[data-digit="4"]');await tap('[data-digit="00"]');await tap('#landscape');await fit();
  assert.equal(await js('scoreRound.values[0]'),'400');
  await size(844,390);await fit();await size(568,260);await fit();
  await tap('.score-field:nth-child(2)');await tap('[data-digit="7"]');await tap('[data-digit="00"]');await tap('#score-submit');
  assert.ok(await js(`scoreRound.correct&&document.querySelector('.sc-review').innerText.includes('进位到 700')`));
  await tap('#score-next');await size(390,844);await tap('#landscape');await fit();
  await tap('.sc-nav button:first-of-type');await tap('#score-mode');await tap('.sc-nav button:last-child');
  assert.equal(await js(`document.querySelector('#score-toggle').getAttribute('aria-pressed')`),'false');
  await tap('#landscape');await tap('#menu-toggle');await tap('#score-toggle');
  assert.ok(await js(`scoreBook.afterWin`));await tap('#menu-toggle');await tap('#score-mode');
  await load(3);assert.ok(await js('scoreBook.afterWin'));await tap('.sc-nav button:last-child');
  for(const skip of [true,false]){
    await js(`newAiSession('mid',parseMpsz('123456789m123p55s').tiles);renderAll()`);
    const before=await js('[aiState.wins,scoreBook.tries]');
    const tsumo='.actions button[data-key="tsumo"]';
    await tap(tsumo);await tap(tsumo);await finishPace();await fit();
    assert.ok(await js(`!!aiSession.scoreQuiz&&!/天和|役满|48000|16000/.test(document.body.innerText)`));
    if(skip)await tap('.sc-skip');else{await fill();await tap('#score-next')}
    assert.deepEqual(await js(`[aiState.wins,scoreBook.tries,!!aiSession.scoreQuiz,aiSession.wait.type,document.body.innerText.includes('天和')]`),
      [before[0]+1,before[1]+(skip?0:1),false,'round_end',true]);
  }
});

test('Chrome 离线页面保持自身版本，升级缓存后保留三种学习记录',{timeout:45000},async t=>{
  const worker=fs.readFileSync(path.join(site,'sw.js'),'utf8');
  const version=worker.match(/majsoul-(v[\w.-]+)/)[1];
  let old=true,online=true;
  const {send,base,evaluate}=await mobilePage(t,(req,res,respond)=>{
    if(!online)return req.socket.destroy();
    const file=req.url==='/'?'index.html':path.basename(req.url);
    const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.json':'application/json',
      '.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(file)];
    const full=path.join(site,file);
    if(!mime||!fs.existsSync(full)){res.writeHead(404);return res.end()}
    res.setHeader('Cache-Control','no-store');
    // 模拟已带版本标记的旧页面，仅替换构建号，使用真实安装、接管与离线读取流程。
    if(old&&['sw.js','index.html'].includes(file))return respond(mime,fs.readFileSync(full,'utf8').replace(version,'v14'));
    respond(mime,fs.readFileSync(full));
  });
  async function waitFor(expected){
    for(let i=0;i<120;i++){
      try{
        if(await evaluate(`(async()=>!window.beforeReload&&document.readyState==='complete'&&!!navigator.serviceWorker.controller&&
          document.querySelector('#version').textContent==='${expected}'&&hands.length>0&&
          (await caches.keys()).join()==='majsoul-${expected}')()`))return;
      }catch{} // 接管时浏览器会替换原文档。
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.fail('等待离线版本超时 '+expected);
  }
  await send('Page.navigate',{url:base+'/'});
  await waitFor('v14');
  await evaluate(`localStorage.setItem('mj-cuoti-v1',JSON.stringify({[hands[0].id]:{tries:3,ok:2,streak:2}}));
    localStorage.setItem('mj-ai-v1',JSON.stringify({tries:17,ok:14}));landscape.click();
    scoreBook.level=1;scoreBook.tries=8;scoreBook.ok=6;saveScore()`);
  async function reloadOffline(expected){
    online=false;
    await evaluate('window.beforeReload=true');
    await send('Page.reload');
    await waitFor(expected);
    assert.deepEqual(await evaluate(`(async()=>[!!window.beforeReload,rec(hands[0].id).streak,aiState.tries,
      landscape.getAttribute('aria-pressed'),(await (await caches.open('majsoul-${expected}')).keys()).length])()`),[false,2,17,'true',10]);
  }
  old=false;
  await reloadOffline('v14');
  online=true;
  await evaluate('navigator.serviceWorker.ready.then(r=>r.update());true');
  await waitFor(version);
  await reloadOffline(version);
  assert.deepEqual(await evaluate(`setMode('score');[scoreBook.tries,scoreBook.ok,scoreRound.level,
    document.querySelectorAll('.score-field').length,getComputedStyle(document.querySelector('.sc-pad')).display]`),[8,6,1,2,'grid']);
  assert.ok(await evaluate(`setMode('ai');!!aiSession&&!!window.TILE_SVG&&!!document.querySelector('.hand .tile')`));
});
