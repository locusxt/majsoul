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

async function mobilePage(t){
  const index=fs.readFileSync(path.join(site,'index.html'),'utf8');
  const rawPage=fs.readFileSync(path.join(__dirname,'../practice/cuoti.html'),'utf8');
  const server=http.createServer((req,res)=>{
    res.setHeader('Content-Security-Policy',"default-src 'self' 'unsafe-inline' data:");
    const send=(mime,data)=>{res.setHeader('Content-Type',mime);res.end(data)};
    if(req.url==='/')return send('text/html','<iframe width="420" height="800" src="/app"></iframe><output>pending</output>');
    if(req.url.startsWith('/race?'))return send('text/html; charset=utf-8',`<!doctype html><meta charset="utf-8"><script>
      const realFetch=window.fetch;
      window.fetch=(url,init)=>url!=='hands.json'?realFetch(url,init):new Promise(resolve=>{
        window.finishLoad=ok=>resolve(ok?realFetch(url,init):new Response('',{status:503}));
      });
    </script>`+rawPage);
    if(req.url==='/landscape')return send('text/html; charset=utf-8',index);
    if(req.url==='/app')return send('text/html; charset=utf-8',index.replace('</body>',`<script>
      const report=msg=>parent.document.querySelector('output').textContent=msg;
      (${checkPage.toString()})().then(()=>report('ok'),e=>report(e.stack));
    </script></body>`));
    if(['/hands.json','/tiles.js','/majiang.min.js'].includes(req.url))return send(req.url.endsWith('.js')?'application/javascript':'application/json',fs.readFileSync(path.join(site,req.url)));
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


test('Chrome 触屏横竖切换保留错题、对局、副露选择和结算',{timeout:60000},async t=>{
  const {send,base,evaluate}=await mobilePage(t);
  const portrait=[390,844], wide=[844,320,47,21], small=[568,260];
  async function rotate([width,height,side=0,bottom=0]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,mobile:true,deviceScaleFactor:1});
    await send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:side,right:side,bottom}});
    await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    const sizes=await evaluate(`(()=>{
      const box=q=>document.querySelector(q).getBoundingClientRect();
      const stage=box('.stage'), header=box('header');
      return [innerWidth,innerHeight,stage.width,stage.height,stage.right<=header.left,header.bottom<=stage.top];
    })()`);
    assert.deepEqual(sizes.slice(0,2),[width,height]);
    if(width>height){
      assert.ok(sizes[4]&&sizes[2]>width*.55&&sizes[3]>=height-bottom-12,'横屏没有用足高度 '+sizes);
    }else assert.ok(sizes[5]&&sizes[3]>sizes[2],'竖屏布局未恢复 '+sizes);
    await evaluate(`(()=>{
      const stage=document.querySelector('.stage').getBoundingClientRect();
      const within=(r,b)=>r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;
      const safe={left:${side},right:innerWidth-${side},top:0,bottom:innerHeight-${bottom}};
      for(const el of document.querySelectorAll('.stage,header,.coachbar:not([hidden]),.mini,.card,.sheet:not([hidden]) .sheet-in')){
        if(!within(el.getBoundingClientRect(),safe))throw Error(el.className+' 超出安全区');
      }
      for(const el of document.querySelectorAll('.myrow .tile,.actions button,.combo-bar button,.console,.river .tile,.ohand .tile')){
        const r=el.getBoundingClientRect();
        if(!within(r,stage)||!r.width)throw Error(el.className+' 超出牌桌 '+JSON.stringify(r));
        if(innerWidth>innerHeight&&el.matches('.hand button')&&r.width<22)throw Error('手牌过小');
      }
    })()`);
  }
  async function tap(selector){
    const point=await evaluate(`(async()=>{
      const el=document.querySelector(${JSON.stringify(selector)});
      if(!el) throw Error('缺少 '+${JSON.stringify(selector)});
      el.scrollIntoView({block:'nearest',inline:'nearest'});
      await new Promise(r=>requestAnimationFrame(r));
      const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;
      if(!el.contains(document.elementFromPoint(x,y)))throw Error(el.outerHTML.slice(0,100)+' 被遮挡');
      return {x,y};
    })()`);
    await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
    await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
  }
  async function finishPace(){
    if(await evaluate('!!aiPace'))await tap('.pace-layer');
    assert.equal(await evaluate('aiSession.presenting'),false);
  }
  await send('Page.navigate',{url:base+'/landscape'});
  await evaluate(`(async()=>{
    while(!document.querySelector('.hand button')||!window.KobalabMajiang)await new Promise(r=>setTimeout(r,30));
    curId=hands.find(q=>q.order===72).id;perm={m:'m',p:'p',s:'s'};renderAll();
  })()`);
  await rotate(small);
  // 各题的手牌、副露和河牌都要留在桌面内，检查完成后恢复原题。
  const checked=await evaluate(`(()=>{
    const saved=curId;
    for(const q of hands){
      curId=q.id;renderStage();
      const stage=document.querySelector('.stage').getBoundingClientRect();
      for(const el of document.querySelectorAll('.stage .tile,.actions button')){
        const r=el.getBoundingClientRect();
        if(r.x<stage.x||r.y<stage.y||r.right>stage.right||r.bottom>stage.bottom)throw Error(q.id+' '+el.className+' 越界');
      }
    }
    curId=saved;renderStage();return hands.length;
  })()`);
  assert.equal(checked,JSON.parse(fs.readFileSync(path.join(site,'hands.json'),'utf8')).length);
  await rotate(portrait);
  const tile='.hand button[data-k="1m"]';
  await tap(tile);
  const selection=await evaluate('[curId,sel,JSON.stringify(perm)]');
  assert.notEqual(selection[1],null);
  await rotate(wide);
  assert.deepEqual(await evaluate('[curId,sel,JSON.stringify(perm)]'),selection);
  await tap(tile);
  assert.ok(await evaluate('answered.ok&&rec(curId).tries===1'));
  await evaluate(`window.openPanel=document.querySelector('.card');openPanel.scrollTop=openPanel.scrollHeight`);
  await rotate(portrait);await rotate(small);
  assert.ok(await evaluate(`openPanel===document.querySelector('.card')&&openPanel.scrollHeight>openPanel.clientHeight&&answered.ok&&rec(curId).tries===1`));
  await tap('.card .head .btn');await rotate(wide);
  await tap('.mini .btn');await tap('.card .head .btn');await tap('#listbtn');
  await rotate(portrait);await rotate(wide);
  assert.ok(await evaluate(`!document.querySelector('#sheet').hidden&&document.querySelectorAll('#index tr').length===hands.length`));
  await tap('#closelist');await tap('#modesw');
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
    await tap(nine);await rotate(portrait);await rotate(wide);await tap(nine);
    await finishPace();
    assert.ok(await evaluate(`currentGame===aiSession&&aiSession.wait.type==='call'&&aiSession.log.length===1`));
    const btn=`.actions button[data-key="${action}"]`;
    await tap(btn);await tap(btn);
    if(action==='chi'){
      await rotate(portrait);await rotate(small);
      assert.ok(await evaluate(`aiSession.comboPick.list.length===2`));
      await tap('.combo-btn .tile');
    }
    await finishPace();
    assert.ok(await evaluate(`aiSession.game._model.shoupai[aiSession.myL()]._fulou.length===1`),action);
    await tap('.cb-acts button:last-child');
    assert.equal(await evaluate('aiSession.wait.type'),'call');
  }
  await startHand(98311,'23456789m123p55s1z');
  await rotate([915,412]);await tap('.actions .riichi');await rotate(wide);
  assert.ok(await evaluate('aiSession.riichiArmed'));
  await tap('.hand .riichi-hint');await tap('.hand .riichi-hint');await finishPace();
  await tap('.cb-acts button:first-child');await rotate(portrait);await rotate(small);
  assert.ok(await evaluate(`aiSession.showDetail&&!!document.querySelector('.card .result')`));
  await tap('.card .head .btn:last-child');
  await tap('[data-key="ron"]');await tap('[data-key="ron"]');await finishPace();
  await rotate(portrait);await rotate(wide);
  assert.ok(await evaluate(`currentGame===aiSession&&aiSession.wait.type==='round_end'&&document.querySelector('.card').textContent.includes('37000')`));
  await tap('.card .head .btn:nth-last-child(2)');await rotate(small);await tap('.mini .btn');
  assert.ok(await evaluate(`document.querySelector('.card').textContent.includes('12000')`));
  // 同样的窗口尺寸，桌面鼠标环境应继续使用原来的纵向排列。
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Emulation.setDeviceMetricsOverride',{width:844,height:320,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.app')).display`),'flex');
});
