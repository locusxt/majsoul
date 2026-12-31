// Build the static site first. Run: node --test tests/tenhou.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const chrome = process.env.CHROME || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const site = process.env.SITE || path.join(__dirname, '../site');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.wgsl': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.safetensors': 'application/octet-stream'
};

async function openPage(t, customHandler) {
  const server = http.createServer((req, res) => {
    if (customHandler) {
      const respond = (type, body) => { res.writeHead(200, { 'Content-Type': type }); res.end(body); };
      if (customHandler(req, res, respond)) return;
    }
    const urlPath = (req.url || '/').split('?')[0];
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const full = path.join(site, rel);
    if (!full.startsWith(site) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(full).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'th-test-'));
  const proc = spawn(chrome, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const errors = [];
  let ws;
  t.after(async () => {
    ws?.close();
    if (proc.exitCode == null) { proc.kill(); await once(proc, 'exit'); }
    server.close();
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  });
  let dbgUrl;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome startup timeout')), 15000);
    proc.stderr.on('data', buf => {
      const m = buf.toString().match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { dbgUrl = m[1]; clearTimeout(timer); resolve(); }
    });
  });
  const port = new URL(dbgUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const pageTarget = targets.find(x => x.type === 'page');
  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));

  let id = 1;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params?.exceptionDetails?.text || 'exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      const txt = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
      errors.push(txt);
    }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const cid = id++;
    pending.set(cid, { resolve, reject });
    ws.send(JSON.stringify({ id: cid, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
    return r.result?.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  return { base, send, evaluate, errors };
}

test('天凤页面：2D 布局、竖屏/横屏无裁切、断点续玩、终局战绩与复盘一致率', { timeout: 60000 }, async t => {
  const { base, send, evaluate, errors } = await openPage(t, (req, res) => {
    // 布局/状态/复盘回归使用内置 AI 秒跑；真实 Miai WebGPU 由独立 E2E 脚本验证
    if ((req.url || '').endsWith('.safetensors')) { res.writeHead(404); res.end(); return true; }
    return false;
  });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, mobile: false, deviceScaleFactor: 1 });
  await send('Page.navigate', { url: base + '/tenhou.html' });

  // 等待进入首个可操作回合（或 AI 推进到玩家回合）
  for (let i = 0; i < 100; i++) {
    const ok = await evaluate(`!!window.TenhouApp?.active?.game && !!document.querySelector('.th-center')`);
    if (ok) break;
    await new Promise(r => setTimeout(r, 80));
  }
  assert.ok(await evaluate(`document.querySelectorAll('.th-center .th-seat').length===4`));
  assert.ok(await evaluate(`document.querySelectorAll('.th-center .th-dora-wall .th-tile').length===5`), '中央方盘缺少5槽宝牌指示牌');
  assert.equal(await evaluate(`!!document.getElementById('th-hud-dora')`), false, '左上角不应残留旧宝牌指示条');
  assert.ok(await evaluate(`document.querySelectorAll('.th-center .th-sticks .th-stick-item').length===2`), '中央方盘未常驻本场与立直棒');
  assert.ok(await evaluate(`document.querySelectorAll('.th-river').length===4`));
  const pCheck = await evaluate(`(()=>{
    const center=document.querySelector('.th-center').getBoundingClientRect();
    const cx=center.left+center.width/2, cy=center.top+center.height/2;
    const bs=[...document.querySelectorAll('.th-pbadge')].map(el=>{
      const r=el.getBoundingClientRect();
      const children=[...el.children].map(c=>c.className.split(' ')[0]);
      return {
        cls:el.className,
        children,
        text:el.textContent,
        dx:(r.left+r.width/2)-cx,
        dy:(r.top+r.height/2)-cy
      };
    });
    const p0=bs.find(b=>b.cls.includes('p0'));
    const p1=bs.find(b=>b.cls.includes('p1'));
    const p2=bs.find(b=>b.cls.includes('p2'));
    const p3=bs.find(b=>b.cls.includes('p3'));
    const doraTile=document.querySelector('.th-center .th-dora-wall .th-tile');
    return {
      count:bs.length,
      rule:document.getElementById('th-rule')?.textContent||'',
      mode:TenhouApp.active?.mode||'',
      bot:TenhouApp.active?.bot||'',
      allStructOk:bs.every(b=>b.children[0]==='wd'&&b.children[1]==='nm'),
      hasBrackets:bs.some(b=>/[\\[\\]]/.test(b.text)),
      hasRankOrRate:bs.some(b=>/(新人|\\d级|[初二三四五六七八九十]段|天凤|R\\d{4})/.test(b.text)),
      hasTurnEdge:!!document.querySelector('.th-center .th-turn-edge'),
      doraW:doraTile?doraTile.getBoundingClientRect().width:0,
      p0Text:p0?.text||'',
      all:bs.map(b=>b.text).join('|'),
      quadrantsOk:!!(p0&&p1&&p2&&p3 && p0.dx>0&&p0.dy>0 && p1.dx>0&&p1.dy<0 && p2.dx<0&&p2.dy<0 && p3.dx<0&&p3.dy>0)
    };
  })()`);
  assert.equal(pCheck.rule, '四麻东南', '初始左上角应显示四麻东南');
  assert.equal(pCheck.mode, 'south', '应锁定为东南战');
  assert.equal(pCheck.bot, 'C', '应锁定为避四C');
  assert.equal(pCheck.count, 4, '牌桌应显示4名玩家方印');
  assert.equal(pCheck.allStructOk, true, '硬核纯桌玩家方印应仅显示自风与昵称两行');
  assert.equal(pCheck.hasBrackets, false, '玩家方印不应包含方括号');
  assert.equal(pCheck.hasRankOrRate, false, '玩家方印不应再显示段位或R值: ' + pCheck.all);
  assert.equal(pCheck.hasTurnEdge, true, '中央方盘缺少醒目的回合边缘灯带 .th-turn-edge');
  assert.ok(pCheck.doraW >= 21, '1280x720 中央宝牌指示牌宽度未放大至 >=21px: ' + pCheck.doraW);
  assert.equal(pCheck.quadrantsOk, true, '四家方印未处于天凤原版逆时针四角象限(p0右下/p1右上/p2左上/p3左下)');
  assert.ok(pCheck.p0Text.includes('Yuzu') && /[东南西北]/.test(pCheck.p0Text), '自家方印应包含自风与Yuzu: ' + pCheck.p0Text);
  assert.ok(!/Miai-\d/.test(pCheck.all), '不应出现旧 Miai-1/2/3 编号: ' + pCheck.all);
  assert.ok(await evaluate(`document.querySelector('#sw-nocall') && document.querySelector('#sw-autowin') && document.querySelector('#sw-tsumogiri') && !document.querySelector('#sw-tgcolor') && !document.querySelector('#sw-fast')`));
  assert.equal(await evaluate(`document.querySelector('#sw-autowin').getAttribute('aria-pressed')`), 'true', '自动和未默认打开');
  assert.equal(await evaluate(`!!document.querySelector('a[href="./"]')`), false, '不应保留错题本跳转链接');
  assert.ok(await evaluate(`!/[ぁ-んァ-ヶ]/.test(document.body.innerText)`), '界面存在日文假名残留');

  // 确认「新对局」/「设置」纯净硬核（无东风战、段位、桌别、风格切换），且「复盘」与「战绩」独立
  await evaluate(`document.getElementById('btn-new').click()`);
  const newModalTxt = await evaluate(`document.getElementById('th-modal-box').textContent`);
  assert.ok(!/东风战|段位桌别|争一|均衡/.test(newModalTxt), '新对局不应出现东风战/段位桌别/风格选项: ' + newModalTxt);
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent==='关闭').click()`);
  await evaluate(`document.getElementById('btn-review').click()`);
  assert.equal(await evaluate(`document.getElementById('th-modal-box').dataset.kind`), 'replays');
  assert.ok(await evaluate(`document.getElementById('th-modal-box').textContent.includes('牌谱复盘')`));
  await evaluate(`document.getElementById('btn-stats').click()`);
  assert.equal(await evaluate(`document.getElementById('th-modal-box').dataset.kind`), 'stats');
  assert.ok(await evaluate(`document.getElementById('th-modal-box').textContent.includes('牌谱屋')`));
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent==='关闭').click()`);

  // 防双击放大与顶部开关断言
  const layoutMeta = await evaluate(`(()=>{
    const vp=document.querySelector('meta[name="viewport"]')?.content||'';
    const board=document.querySelector('.th-board').getBoundingClientRect();
    const sw=document.querySelector('.th-switches').getBoundingClientRect();
    const ta=getComputedStyle(document.querySelector('.th-board')).touchAction;
    return {
      vp, ta,
      swTopRatio:(sw.top-board.top)/board.height
    };
  })()`);
  assert.ok(layoutMeta.vp.includes('user-scalable=no'), 'viewport 未禁用双击缩放');
  assert.equal(layoutMeta.ta, 'manipulation', '.th-board 未设置 touch-action: manipulation');
  assert.ok(layoutMeta.swTopRatio < 0.22, '辅助开关未移至顶部: ' + layoutMeta.swTopRatio);

  // 通过设置弹窗切换摸切区分与快速出牌（默认全部同色，且不应再出现风格切换）
  assert.equal(await evaluate(`document.querySelector('.th-board').classList.contains('show-tg')`), false, '默认应关闭摸切变暗');
  await evaluate(`document.getElementById('btn-settings').click()`);
  const setTxt = await evaluate(`document.getElementById('th-modal-box').textContent`);
  assert.ok(setTxt.includes('摸切') && setTxt.includes('AI 出牌速度') && !/争一|均衡|默认 Miai 风格/.test(setTxt), '设置弹窗异常: ' + setTxt);
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent.includes('快速')).click()`);
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent.includes('开启（摸切略暗')).click()`);
  assert.equal(await evaluate(`document.querySelector('.th-board').classList.contains('show-tg')`), true);
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent.includes('关闭（全部同色')).click()`);
  assert.equal(await evaluate(`document.querySelector('.th-board').classList.contains('show-tg')`), false);
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent==='关闭').click()`);

  // 验证中央点差切换
  await evaluate(`document.querySelector('.th-center').click()`);
  assert.ok(await evaluate(`/位/.test(document.querySelector('.th-center').textContent)`));
  await evaluate(`document.querySelector('.th-center').click()`);
  assert.ok(await evaluate(`/[东南西北]/.test(document.querySelector('.th-center').textContent)`));

  // 开始一局全新的东南战，打 2 手后模拟关闭重开（断点续玩）
  await evaluate(`window.TenhouApp.startNewMatch()`);
  const waitTurn = async () => {
    for (let i = 0; i < 120; i++) {
      const w = await evaluate(`window.TenhouApp.active?.wait?.type || ''`);
      if (w) return w;
      await new Promise(r => setTimeout(r, 60));
    }
    throw new Error('等待回合超时');
  };
  let played = 0;
  let handLeftBefore = null;
  let handShiftChecked = false;
  for (let step = 0; step < 30 && played < 2; step++) {
    const wt = await waitTurn();
    if (wt === 'zimo' || wt === 'fulou') {
      if (handLeftBefore == null) {
        handLeftBefore = await evaluate(`document.querySelector('.th-hand .th-tile')?.getBoundingClientRect().left ?? null`);
      }
      await evaluate(`(()=>{
        const w=TenhouApp.active.wait;
        const dc=w.legalDapai[w.legalDapai.length-1];
        const tile=dc.startsWith('z')?({z1:'E',z2:'S',z3:'W',z4:'N',z5:'P',z6:'F',z7:'C'}[dc.slice(0,2)]):(dc[1]==='0'?'5'+dc[0]+'r':dc[1]+dc[0]);
        TenhouApp.humanDiscard(tile, dc.endsWith('_')?'d':0);
      })()`);
      if (!handShiftChecked && handLeftBefore != null) {
        const postCheck = await evaluate(`({
          left: document.querySelector('.th-hand .th-tile')?.getBoundingClientRect().left ?? null,
          hasDrawPh: !!document.querySelector('.th-hand .draw-ph'),
          oppSlots: [1,2,3].every(r=>!!document.querySelector('.th-opp.s'+r+' .draw-ph, .th-opp.s'+r+' .draw-tile'))
        })`);
        if (postCheck.hasDrawPh) {
          assert.ok(Math.abs(postCheck.left - handLeftBefore) <= 1, `手牌左右平移! before=${handLeftBefore} after=${postCheck.left}`);
          assert.equal(postCheck.oppSlots, true, '三家对手缺少固定摸牌占位槽');
          handShiftChecked = true;
        }
      }
      played++;
    } else if (wt === 'call') {
      await evaluate(`TenhouApp.humanCallAction('skip')`);
    } else if (wt === 'round_end') {
      await evaluate(`TenhouApp.advanceNextKyoku()`);
    } else break;
  }
  assert.equal(played, 2);
  assert.ok(await evaluate(`(()=>{const t=document.querySelector('.th-river .th-tile.rv');return t&&t.getBoundingClientRect().width>=30})()`), '1280x720 牌河单张宽度未放大至 >=30px');
  assert.ok(await evaluate(`(()=>{const t=document.querySelector('.th-opp .th-tile.om');return t&&t.getBoundingClientRect().width>=38})()`), '1280x720 对手牌宽度未放大至 >=38px');

  // 检查竖屏、物理横屏及锁竖屏手动横屏下无裁切、无重叠、开关始终横排居顶
  const checkLayout = async (label, expectFullLandscape) => {
    const res = await evaluate(`(()=>{
      const board=document.querySelector('.th-board').getBoundingClientRect();
      const tiles=[...document.querySelectorAll('.th-hand .th-tile')];
      if(!tiles.length) return {ok:false, msg:'no tiles'};
      const sws=[...document.querySelectorAll('.th-switches .th-sw')];
      const swEl=document.querySelector('.th-switches');
      const swBox=swEl.getBoundingClientRect();
      const center=document.querySelector('.th-center').getBoundingClientRect();
      const hudTl=document.querySelector('.th-hud-tl').getBoundingClientRect();
      const hudTr=document.querySelector('.th-hud-tr').getBoundingClientRect();
      const hits=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      if(sws.length!==3||!(sws[1].offsetLeft>sws[0].offsetLeft&&sws[2].offsetLeft>sws[1].offsetLeft&&Math.abs(sws[0].offsetTop-sws[1].offsetTop)<=2)){
        return {ok:false, msg:'switches not horizontal row at top'};
      }
      if(swEl.offsetTop>=document.querySelector('.th-board').clientHeight*0.22){
        return {ok:false, msg:'switches not at top edge: '+swEl.offsetTop};
      }
      if(hits(swBox, hudTl)) return {ok:false, msg:'switches overlap hudTl'};
      if(hits(swBox, hudTr)) return {ok:false, msg:'switches overlap hudTr'};
      for(const el of tiles){
        const r=el.getBoundingClientRect();
        if(r.width<=0||r.left<board.left-1||r.right>board.right+1||r.bottom>board.bottom+1){
          return {ok:false, msg:'tile overflow '+JSON.stringify({board,r})};
        }
        if(hits(r, swBox)) return {ok:false, msg:'tile overlaps switches'};
      }
      if(hits(swBox, center)) return {ok:false, msg:'switches overlap center'};
      if(${expectFullLandscape}){
        if(Math.max(board.width, board.height) < Math.max(innerWidth, innerHeight) - 6 ||
           Math.min(board.width, board.height) < Math.min(innerWidth, innerHeight) - 6){
          return {ok:false, msg:'board not full viewport '+JSON.stringify(board)};
        }
      }
      const badges=[...document.querySelectorAll('.th-pbadge')];
      if(badges.length!==4) return {ok:false, msg:'badge count '+badges.length};
      const opps=[...document.querySelectorAll('.th-opp .th-tile:not(.draw-ph)')].map(el=>el.getBoundingClientRect());
      const rivers=[...document.querySelectorAll('.th-river .th-tile.rv')].map(el=>el.getBoundingClientRect());
      for(const bEl of badges){
        const br=bEl.getBoundingClientRect();
        if(br.width<=0||br.left<board.left-1||br.right>board.right+1||br.top<board.top-1||br.bottom>board.bottom+1){
          return {ok:false, msg:'badge overflow '+bEl.className+' '+JSON.stringify({board,br})};
        }
        if(hits(br, center)) return {ok:false, msg:'badge overlaps center: '+bEl.className};
        for(const tr of tiles.map(el=>el.getBoundingClientRect())) if(hits(br, tr)) return {ok:false, msg:'badge overlaps hand: '+bEl.className};
        for(const or of opps) if(hits(br, or)) return {ok:false, msg:'badge overlaps opp: '+bEl.className};
      }
      for(const or of opps){
        if(hits(or, hudTl)) return {ok:false, msg:'opp overlaps hudTl'};
        if(hits(or, hudTr)) return {ok:false, msg:'opp overlaps hudTr'};
        if(hits(or, swBox)) return {ok:false, msg:'opp overlaps switches'};
        if(hits(or, center)) return {ok:false, msg:'opp overlaps center'};
        for(const rr of rivers) if(hits(or, rr)) return {ok:false, msg:'opp overlaps river'};
      }
      for(const rr of rivers) if(hits(rr, swBox)) return {ok:false, msg:'river overlaps switches'};
      return {ok:true, count:tiles.length, swW:Math.round(swBox.width)};
    })()`);
    assert.ok(res.ok, `${label}: ${res.msg}`);
  };
  for (const [w, h] of [[320, 568], [390, 844], [420, 800]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, mobile: true, deviceScaleFactor: 1 });
    await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
    await checkLayout(`${w}x${h} portrait`, false);
  }
  // 关键回归：手机锁竖屏（390x844）点击「横屏」旋转后，开关必须是右下紧凑竖列
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, mobile: true, deviceScaleFactor: 1 });
  await evaluate(`document.getElementById('btn-landscape').click()`);
  await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
  await checkLayout('390x844 rotated landscape', true);
  // 物理横屏
  for (const [w, h] of [[844, 390], [667, 320]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, mobile: true, deviceScaleFactor: 1 });
    await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
    await checkLayout(`${w}x${h} physical landscape`, true);
  }
  // 横屏立直几何回归：无白底方块、横牌贴齐底边、四家立直棒不压点数/宝牌墙
  const checkRiichiGeo = async (label) => {
    const r = await evaluate(`(()=>{
      const S=TenhouApp.active, g=S.game, m=g._model;
      const savedLizhi=[...g._lizhi], savedHe=m.he.map(h=>[...h._pai]);
      g._lizhi=[1,1,1,1];
      m.he.forEach((h,i)=>{ if(!h._pai.length) h._pai.push('m1'); h._pai.push('p5*'); });
      TenhouApp.renderAll();
      const hits=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
      const wraps=[...document.querySelectorAll('.rv-riichi-wrap')];
      let wrapErr='';
      if(wraps.length<4) wrapErr='missing wraps '+wraps.length;
      for(const w of wraps){
        if(w.classList.contains('th-tile')) wrapErr='wrap has th-tile class';
        if(getComputedStyle(w).backgroundColor!=='rgba(0, 0, 0, 0)') wrapErr='wrap bg '+getComputedStyle(w).backgroundColor;
      }
      const row0=document.querySelector('.th-rv-anchor.s0 .th-rv-row');
      let alignErr='';
      if(row0){
        const rTile=row0.querySelector('.rv-riichi-wrap .th-tile.rv')?.getBoundingClientRect();
        const nTile=[...row0.children].find(c=>c.classList.contains('th-tile')&&c.classList.contains('rv'))?.getBoundingClientRect();
        if(rTile&&nTile){
          const rot=document.querySelector('.th-viewport').classList.contains('table-view')&&innerHeight>innerWidth;
          const diff=rot?Math.abs(rTile.left-nTile.left):Math.abs(rTile.bottom-nTile.bottom);
          if(diff>1.5) alignErr='riichi tile baseline diff '+diff.toFixed(2);
        }
      }
      const rsticks=[...document.querySelectorAll('.th-rstick')];
      const seats=[...document.querySelectorAll('.th-seat')].map(el=>el.getBoundingClientRect());
      const dora=document.querySelector('.th-dora-wall')?.getBoundingClientRect();
      let stickErr='';
      if(rsticks.length!==4) stickErr='rstick count '+rsticks.length;
      for(const st of rsticks){
        const sr=st.getBoundingClientRect();
        if(dora&&hits(sr,dora)) stickErr='rstick hits dora '+st.className;
        for(const sRect of seats) if(hits(sr,sRect)) stickErr='rstick hits seat '+st.className;
      }
      g._lizhi=savedLizhi;
      m.he.forEach((h,i)=>{ h._pai=savedHe[i]; });
      TenhouApp.renderAll();
      return {ok:!wrapErr&&!alignErr&&!stickErr, msg:[wrapErr,alignErr,stickErr].filter(Boolean).join('; ')};
    })()`);
    assert.ok(r.ok, `${label} riichi geo: ${r.msg}`);
  };
  await checkRiichiGeo('390x844 rotated landscape');
  await evaluate(`document.getElementById('btn-landscape').click()`);
  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, mobile: true, deviceScaleFactor: 1 });
  await evaluate(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);
  await checkRiichiGeo('844x390 physical landscape');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, mobile: false, deviceScaleFactor: 1 });

  // 记录离开前的局状态，刷新页面验证断点恢复
  const snapBefore = await evaluate(`(()=>{
    const S=TenhouApp.active, m=S.game._model;
    return {
      id:S.id, zf:m.zhuangfeng, js:m.jushu, defen:[...m.defen],
      replies:S.stepReplies.length, decisions:S.decisions.length,
      rivers:m.he.map(h=>h._pai.length)
    };
  })()`);
  await send('Page.reload');
  for (let i = 0; i < 100; i++) {
    if (await evaluate(`!!window.TenhouApp?.active?.game`)) break;
    await new Promise(r => setTimeout(r, 60));
  }
  const snapAfter = await evaluate(`(()=>{
    const S=TenhouApp.active, m=S.game._model;
    return {
      id:S.id, zf:m.zhuangfeng, js:m.jushu, defen:[...m.defen],
      replies:S.stepReplies.length, decisions:S.decisions.length,
      rivers:m.he.map(h=>h._pai.length),
      toast:document.querySelector('.th-toast')?.textContent||''
    };
  })()`);
  assert.equal(snapAfter.id, snapBefore.id);
  assert.equal(snapAfter.zf, snapBefore.zf);
  assert.equal(snapAfter.js, snapBefore.js);
  assert.deepEqual(snapAfter.defen, snapBefore.defen);
  assert.ok(snapAfter.replies >= snapBefore.replies);
  assert.ok(snapAfter.decisions >= snapBefore.decisions);
  assert.ok(snapAfter.toast.includes('已恢复'), '未显示断点恢复提示: ' + snapAfter.toast);

  // 快速打完当前东南战（半庄）至终局，并验证小局结算使用中央悬浮盘不遮挡手牌
  let checkedRoundOverlay = false;
  for (let loop = 0; loop < 1800; loop++) {
    const wt = await waitTurn();
    if (wt === 'match_end') break;
    if (wt === 'round_end') {
      if (!checkedRoundOverlay) {
        const ro = await evaluate(`(()=>{
          const mHidden=document.getElementById('th-modal').hidden;
          const ov=document.querySelector('.th-round-overlay');
          const hand=document.querySelector('.th-hand')?.getBoundingClientRect();
          const ovR=ov?.getBoundingClientRect();
          const hits=ovR&&hand?(ovR.left<hand.right-1&&ovR.right>hand.left+1&&ovR.top<hand.bottom-1&&ovR.bottom>hand.top+1):false;
          return {mHidden, hasOv:!!ov, hitsHand:hits, hasNext:!!ov?.querySelector('button.primary')};
        })()`);
        assert.equal(ro.mHidden, true, '小局结算不应打开全屏模态框遮挡牌局');
        assert.equal(ro.hasOv, true, '小局结算缺少中央悬浮盘 .th-round-overlay');
        assert.equal(ro.hitsHand, false, '小局结算悬浮盘不应遮挡自家手牌');
        assert.equal(ro.hasNext, true, '小局结算悬浮盘缺少下一局按钮');
        // 校验「看牌河」收起为不透明角落条且可通过按钮与点击桌面恢复
        const peekCheck = await evaluate(`(()=>{
          const hits=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
          const findBtn=t=>[...document.querySelectorAll('.th-round-overlay button')].find(b=>b.textContent===t);
          findBtn('看牌河')?.click();
          const ov=document.querySelector('.th-round-overlay');
          const ovR=ov.getBoundingClientRect();
          const centerR=document.querySelector('.th-center').getBoundingClientRect();
          const riverHit=[...document.querySelectorAll('.th-river .th-tile.rv')].some(el=>hits(ovR,el.getBoundingClientRect()));
          const opacity=getComputedStyle(ov).opacity;
          const hasRestore=!!findBtn('恢复结算');
          const peekActive=ov.classList.contains('peek');
          findBtn('恢复结算')?.click();
          const restoredByBtn=!document.querySelector('.th-round-overlay').classList.contains('peek');
          findBtn('看牌河')?.click();
          document.querySelector('.th-board').click();
          const restoredByBoard=!document.querySelector('.th-round-overlay').classList.contains('peek');
          return {peekActive, opacity, hitsCenter:hits(ovR,centerR), riverHit, hasRestore, restoredByBtn, restoredByBoard};
        })()`);
        assert.equal(peekCheck.peekActive, true, '点击看牌河未进入收起态');
        assert.equal(peekCheck.opacity, '1', '看牌河收起态应保持完全不透明');
        assert.equal(peekCheck.hitsCenter, false, '看牌河收起条不应遮挡中央黑盘');
        assert.equal(peekCheck.riverHit, false, '看牌河收起条不应遮挡牌河');
        assert.equal(peekCheck.hasRestore, true, '看牌河收起态缺少恢复结算按钮');
        assert.equal(peekCheck.restoredByBtn, true, '点击恢复结算按钮未能恢复弹窗');
        assert.equal(peekCheck.restoredByBoard, true, '点击牌桌空白处未能恢复结算弹窗');
        checkedRoundOverlay = true;
      }
      await evaluate(`TenhouApp.advanceNextKyoku()`);
    } else if (wt === 'call') {
      await evaluate(`TenhouApp.active.wait.canRon?TenhouApp.humanCallAction('ron'):TenhouApp.humanCallAction('skip')`);
    } else if (wt === 'zimo' || wt === 'fulou') {
      await evaluate(`(()=>{
        const w=TenhouApp.active.wait;
        if(w.canTsumo){TenhouApp.humanZimoAction('tsumo');return}
        const dc=w.legalDapai[w.legalDapai.length-1];
        const tile=dc.startsWith('z')?({z1:'E',z2:'S',z3:'W',z4:'N',z5:'P',z6:'F',z7:'C'}[dc.slice(0,2)]):(dc[1]==='0'?'5'+dc[0]+'r':dc[1]+dc[0]);
        TenhouApp.humanDiscard(tile, dc.endsWith('_')?'d':0);
      })()`);
    }
  }
  const doneCheck = await evaluate(`({
    activeCleared: !localStorage.getItem('mj-tenhou-active-v1'),
    matches: TenhouApp.stats.career.matches,
    histLen: TenhouApp.history.length,
    hist0: TenhouApp.history[0],
    modalText: document.getElementById('th-modal-box')?.textContent || ''
  })`);
  assert.equal(doneCheck.activeCleared, true, '终局后未清除断点存档');
  assert.equal(doneCheck.matches, 1);
  assert.equal(doneCheck.histLen, 1);
  assert.equal(doneCheck.hist0.mode, 'south', '完赛模式应为东南战');
  assert.equal(doneCheck.hist0.bot, 'C', '完赛策略应为避四C');
  assert.ok(doneCheck.hist0.players?.length === 4 && doneCheck.hist0.players[0].name === 'Yuzu', '历史对局缺少4名玩家信息');
  assert.ok(doneCheck.modalText.includes('对局结束') && doneCheck.modalText.includes('东南战') && doneCheck.modalText.includes('Yuzu'), '终局结算框异常: ' + doneCheck.modalText);
  assert.ok(!/R变动|一般桌|Miai-\d|\[[级段新人天凤]/.test(doneCheck.modalText), '终局结算框不应残留段位/R值/桌别: ' + doneCheck.modalText);

  // 注入多场历史对局并校验战绩统计的牌谱屋核心指标与最近10场顺位走势图
  const statsCheck = await evaluate(`(()=>{
    const ranks = [2, 1, 4, 3, 2, 1, 1, 3, 2];
    ranks.forEach((rk, i) => {
      TenhouApp.recordFinishedMatch({
        id: 'mock_m_' + i, finishedAt: Date.now() - (10 - i) * 60000,
        mode: 'south', bot: 'C', rank: rk, defen: 42000 - rk * 8000,
        point: [42, 12, -18, -42][rk - 1],
        kyokus: [{ myDelta: 1000, myWin: rk === 1, myTsumo: rk === 1, myDama: false, myWinPoints: rk === 1 ? 8000 : 0, myDealIn: rk === 4, myDealInPoints: rk === 4 ? 7700 : 0, myRiichi: true, myOpened: false, myDraw: false, myExhaustive: false, myTenpai: false, hules: [] }]
      });
    });
    document.getElementById('btn-stats').click();
    const txt = document.getElementById('th-modal-box')?.textContent || '';
    const pts = [...document.querySelectorAll('.th-trend-svg .th-trend-pt')].map(g => ({
      cls: g.getAttribute('class'),
      cy: Number(g.querySelector('circle')?.getAttribute('cy'))
    }));
    const r1 = pts.find(p => p.cls.includes('r1'));
    const r4 = pts.find(p => p.cls.includes('r4'));
    return {
      txt, ptCount: pts.length, hasLine: !!document.querySelector('.th-trend-svg .th-trend-line'),
      yOrderOk: !!(r1 && r4 && r1.cy < r4.cy)
    };
  })()`);
  assert.equal(statsCheck.ptCount, 10, '走势图应展示最近10场节点');
  assert.equal(statsCheck.hasLine, true, '走势图缺少连接折线');
  assert.equal(statsCheck.yOrderOk, true, '顺位走势图 Y 轴方向错误（1位应在4位上方）');
  for (const label of ['1位率', '2位率', '3位率', '4位率', '和铳差', '自摸率', '立直率', '副露率', '默听和牌率', '平均打点', '平均铳点', '流局听牌率', '被飞率', 'Miai一致率']) {
    assert.ok(statsCheck.txt.includes(label), '战绩统计缺少牌谱屋指标: ' + label);
  }
  assert.ok(!/段位|R\d{4}|凤凰桌|特上桌/.test(statsCheck.txt), '战绩统计不应残留段位或R值');
  await evaluate(`[...document.querySelectorAll('#th-modal-box button')].find(b=>b.textContent==='关闭').click()`);

  // 给历史对局注入模拟 Miai 评分并验证复盘一致率、概率柱、下一恶手和暗手明暗切换
  const reviewOk = await evaluate(`(()=>{
    const h=TenhouApp.history.find(x=>x.kyokus?.[0]?.decisions?.length);
    const k=h.kyokus[0];
    let matched=0, blunders=0;
    k.decisions.forEach((d, i)=>{
      const isOk=(i%2===0);
      if(isOk) matched++; else blunders++;
      const bestKey=isOk?d.chosenKey:(d.phase==='call'?'pon:P,P':'d:9s');
      d.miai={
        bot:'C', bestKey, bestTxt:isOk?d.chosenTxt:'切9索',
        bestProb:isOk?0.8:0.75, bestPt:0.5,
        chosenProb:isOk?0.8:0.01, chosenPt:isOk?0.5:0.1,
        ptLoss:isOk?0:0.4, isMatch:isOk, isClose:isOk, isBlunder:!isOk, dealProb:0.02,
        top:[
          {key:bestKey,type:d.phase==='call'?'pon':'dahai',pai:d.chosenTile||'9s',txt:isOk?d.chosenTxt:'切9索',prob:isOk?0.8:0.75,pt:0.5,deal:0.02},
          ...(!isOk?[{key:d.chosenKey,type:d.phase==='call'?'none':'dahai',pai:d.chosenTile||'1m',txt:d.chosenTxt,prob:0.01,pt:0.1,deal:0.05}]:[])
        ]
      };
    });
    TenhouApp.enterReview(h, 0, 0);
    const meta=document.getElementById('rv-meta').textContent;
    const hasBars=document.querySelectorAll('.th-pbar,.th-act.rv-best,.th-act.rv-pick-ok,.th-act.rv-pick-bad').length>0;
    document.getElementById('rv-blunder').click();
    const afterJumpPos=document.getElementById('rv-pos').textContent;
    document.getElementById('rv-hands').click();
    const openTiles=document.querySelectorAll('.th-opp .th-tile:not(.back)').length;
    return {meta, hasBars, afterJumpPos, openTiles, matched, blunders, total:k.decisions.length, hasKana:/[ぁ-んァ-ヶ]/.test(document.body.innerText)};
  })()`);
  assert.ok(reviewOk.meta.includes('一致率'), '复盘栏未显示一致率: ' + reviewOk.meta);
  assert.ok(reviewOk.meta.includes('评分'), '复盘栏未显示评分: ' + reviewOk.meta);
  assert.equal(reviewOk.hasKana, false, '复盘界面存在日文假名残留');
  assert.ok(reviewOk.hasBars, '复盘模式未显示概率柱或动作角标');
  assert.ok(reviewOk.openTiles >= 20, '切换明牌后未摊开三家暗手: ' + reviewOk.openTiles);
  assert.deepEqual(errors, [], '存在控制台报错: ' + errors.join(' | '));
});

test('天凤页面：断网离线加载并继续对局', { timeout: 45000 }, async t => {
  let online = true;
  const { base, send, evaluate, errors } = await openPage(t, (req, res, respond) => {
    if (!online) { req.socket.destroy(); return true; }
    return false;
  });
  await send('Page.navigate', { url: base + '/tenhou.html' });
  for (let i = 0; i < 120; i++) {
    const ready = await evaluate(`(async()=>!!navigator.serviceWorker?.controller && (await caches.keys()).length>0 && !!window.TenhouApp?.active?.game)()`);
    if (ready) break;
    await new Promise(r => setTimeout(r, 100));
  }
  const activeId = await evaluate(`window.TenhouApp.active.id`);
  assert.ok(activeId);

  // 切断网络后重载 /tenhou.html
  online = false;
  await send('Page.reload');
  for (let i = 0; i < 120; i++) {
    try {
      const ok = await evaluate(`document.readyState==='complete' && !!window.TenhouApp?.active?.game`);
      if (ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  const restoredId = await evaluate(`window.TenhouApp.active.id`);
  assert.equal(restoredId, activeId, '断网重载后未恢复原对局');
  assert.ok(await evaluate(`document.querySelectorAll('.th-hand .th-tile').length>=10`));
  assert.deepEqual(errors, [], '离线模式存在报错: ' + errors.join(' | '));
});
