// Run with node --test tests/practice.test.cjs. No DOM emulation or downloaded packages.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname,'../practice',file),'utf8');
const hands = JSON.parse(read('hands.json'));
const source = read('cuoti.html').match(/<script>([\s\S]*?)<\/script>/)[1];
const engine = read('majiang.min.js');
const bindings = source.indexOf("if(typeof ResizeObserver");
assert.ok(bindings > 0);
new vm.Script(source); // also check the DOM startup code for syntax errors

function app(store=new Map()){
  const context = vm.createContext({window:{},location:{hash:''},matchMedia:()=>({matches:false}),
    document:{getElementById:()=>({addEventListener(){}})},console,
    localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},clearTimeout,assert,questions:hands});
  vm.runInContext(engine,context);
  vm.runInContext(read('score.js'),context);
  vm.runInContext(source.slice(0,bindings),context);
  vm.runInContext(`renderAll=()=>{}; renderStage=()=>{};
    let seed=98311; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const start=str=>{const hand=parseMpsz(str);assert.ok(!hand.err,hand.err);newAiSession('mid',hand.tiles);return aiSession};`,context);
  return code=>vm.runInContext(code,context);
}

test('赤黑并存不能替切；只持赤五的旧题兼容普通五牌码',()=>app()(`
  for(const id of ['20261222-E4-1-6','20261222-E4-1-7']){
    const q=questions.find(x=>x.id===id);
    assert.ok(isAns(q,'5s')); assert.ok(!isAns(q,'5sr'));
    perm={m:'s',p:'m',s:'p'};
    assert.ok(!isAns(view(q),'5pr')); assert.ok(isAns(view(q),'5p'));
  }
  assert.ok(isAns({type:'discard',hand:['5mr'],answers:['5m']},'5mr'));
  assert.equal(resolveDapaiCode('5mr',1,['m5','s2']),null);
  assert.equal(resolveDapaiCode('5m',1,['m0','m5_']),'m5_');
  assert.ok(parseMpsz('00m123456p123456s').err);
  assert.ok(parseMpsz('5555m123456p1234s').err);
  assert.ok(parseMpsz('123456789m123p88z').err);
  assert.ok(start('0555m123456p1234s').game._model.shoupai[0].toString().includes('0555'));
`));

test('所有适用题的引擎进张与牌谱回放一致，未估算项不伪装成 0',()=>app()(`
  let counted=0, skipped=0;
  for(const q of questions){
    if(q.type!=='discard'||!q.draw||q.hand.length!==13||q.table.seats[0].melds.length) continue;
    const rows=analyzePairi(q);
    for(const o of q.options){
      const r=rows.find(x=>x.cut===o.cut), label=q.id+' '+o.cut;
      assert.ok(r,label);
      assert.equal(r.s,o.shanten,label);
      if(o.ukeire!=null) assert.equal(r.u,o.ukeire,label);
      if(r.hasEv) assert.ok(Number.isFinite(r.ev),label);
      else {assert.equal(r.ev,null,label);skipped++}
    }
    counted++;
  }
  assert.ok(counted>0&&skipped>0);
  console.log('全牌桌进张比对：'+counted+' 题');
`));

test('副露威胁与立直并存时逐家判安全，临界攻守不记明显失误',()=>app()(`
  const S=start('123456m123p567s12z'),m=S.game._model;
  const l=(S.myL()+1)%4, r=(l+1)%4;
  m.shoupai[l]._fulou=['m777-','s333+'];
  m.shan._pai.length=14+25;
  const dc=S.wait.legalDapai[0];
  let fb=evaluateAiDiscard(S,fromKoba(dc.slice(0,2)),dc,false,0);
  assert.equal(fb.tactic,'balance');assert.ok(fb.threats.some(x=>x.l===l));
  const best=fb.bestNetCut;
  const cut=S.wait.legalDapai.find(p=>base(fromKoba(p.slice(0,2)))===best);
  fb=evaluateAiDiscard(S,fromKoba(cut.slice(0,2)),cut,false,0);
  assert.equal(fb.grade,'best');assert.ok(fb.ok);
  S.game._lizhi[r]=1; S.postRiichi[r]=['m1']; S.postPassBy[r].m1=l;
  const d=analyzeLiveDefense(S), row=d.rows.find(x=>x.cut==='1m');
  assert.equal(d.threats.length,2);assert.equal(row.isTrueGen,false);
  assert.ok(row.tag.includes('见逃现物'));assert.ok(row.tag.includes('下家'));
  assert.equal(fmtDealPct(0.081),'约8%');
  assert.ok(!judgeEffCut([{uScore:30,u:30,s:2}],{uScore:29,u:29,s:2}).warn);
`));

test('双副露终盘：进攻 EV 首选并不等于综合最优',()=>app()(`
  // 固定牌山序列复现：两家各两副露，余 11 张，切 8 万亏损大于切 1 索。
  // 直接走到同一牌山的第 43 步，避免依赖随机中盘筛选过程消耗的随机数。
  seed=2121762853;
  const S=aiSession=randomPracticeGame('mid');
  for(let i=0;i<43;i++) commitAiStep(S);
  S.roundSeed.humanFrom=S.stepReplies.length;
  S.humanActive=true; pumpAiGame(S);
  for(let j=0;j<=15;j++){
    const w=S.wait;
    if(w.type==='call'){commitAiStep(S,{});pumpAiGame(S);continue}
    const top=analyzeLiveAttack(S).rows[0];
    const dc=w.legalDapai.find(p=>base(fromKoba(p.slice(0,2)))===top.cut);
    if(j===15){
      const fb=evaluateAiDiscard(S,fromKoba(dc.slice(0,2)),dc,false,S.stepReplies.length);
      assert.equal(S.game._model.shan.paishu,11);
      assert.equal(fb.cut,'8m'); assert.equal(fb.threats.length,2);
      assert.equal(fb.bestNetCut,'1s'); assert.ok(fb.bestNetEv-fb.netEv>320);
      assert.equal(fb.grade,'review'); assert.ok(fb.ok);
      playAiDiscard(fb.cut,0);assert.equal(aiState.mistakes.length,0);
      break;
    }
    commitAiStep(S,{dapai:dc});pumpAiGame(S);
  }
  assert.equal(aiState.tries,1);
`));

test('随机中盘取点有界，保留真实牌河和至少两个合法选择，代打不计成绩',()=>app()(`
  const counts={},seenHands=new Set(),before=JSON.stringify(aiState);
  for(let i=1;i<=36;i++){
    seed=(i*2654435761)>>>0;
    newAiSession('mid');
    const S=aiSession,m=S.game._model,sp=m.shoupai[S.myL()],w=S.wait,meta=S.startMeta;
    assert.equal(w.type,'zimo'); assert.ok(!w.canTsumo&&!sp.lizhi);
    assert.ok(m.shan.paishu>=24&&m.shan.paishu<=51&&m.he.every(h=>h._pai.length));
    assert.ok(window.KobalabMajiang.Majiang.Util.xiangting(sp)<=2);
    const cuts=new Set(w.legalDapai.map(p=>base(fromKoba(p.slice(0,2)))));
    assert.ok(cuts.size>=2);
    assert.ok(meta.attempts<=5&&meta.evals<=14&&meta.steps<=400);
    assert.equal(S.roundSeed.humanFrom,S.stepReplies.length);
    seenHands.add(sp.toString());
    const kind=meta.sub||meta.mode;
    counts[kind]=(counts[kind]||0)+1;
    if(meta.mode==='fallback') continue;
    assert.equal(meta.mode,'strict');
    assert.ok(cuts.has(meta.cut)&&cuts.has(meta.altCut)&&meta.cut!==meta.altCut);
    assert.equal(liveThreats(S).length>0,kind==='open'||kind==='riichi');
    assert.equal(S.oppRiichiSeats().length>0,kind==='riichi');
  }
  assert.equal(JSON.stringify(aiState),before);
  assert.ok(seenHands.size>=34);
  for(const k of ['value','efficiency','open','riichi','fallback']) assert.ok(counts[k],k);
  assert.ok(counts.fallback<=9,JSON.stringify(counts));
`));

test('固定中盘用完整教练验证牌效、役牌和押引，首切后悔棋、失误重打保持原局',()=>app()(`
  const snapshot=S=>JSON.stringify([S.roundSeed,S.stepReplies,S.wait,S.game._model.he.map(h=>h._pai),
    S.game._model.shoupai[S.myL()].toString()]);
  for(const [n,kind] of [[2654435761,'efficiency'],[1697034193,'value'],[3428989595,'open'],[1309757276,'riichi'],[1013904226,'fallback']]){
    seed=n; newAiSession('mid');
    const before=snapshot(aiSession);
    seed=n; newAiSession('mid');
    const S=aiSession,meta=S.startMeta,cp=S.stepReplies.length;
    assert.equal(snapshot(S),before); assert.equal(meta.sub||meta.mode,kind);
    if(meta.mode==='strict'){
      const [a,b]=[meta.cut,meta.altCut].map(cut=>{
        const dc=S.wait.legalDapai.find(p=>base(fromKoba(p.slice(0,2)))===cut);
        const fb=evaluateAiDiscard(S,fromKoba(dc.slice(0,2)),dc,false,cp);
        assert.ok(fb.ok,fb.headline); return fb;
      });
      if(kind==='open'||kind==='riichi'){
        assert.equal(b.tactic,'balance');assert.ok(b.pDeal>a.pDeal&&b.attRow.s<a.attRow.s);
        if(kind==='riichi') assert.ok(b.attRow.s===0&&b.attRow.ronTiles>0);
      }else{
        assert.equal(a.attRow.s,b.attRow.s);assert.equal(a.attRow.u,b.attRow.u);
        if(kind==='value') assert.notEqual(a.attRow.isYaku,b.attRow.isYaku);
      }
    }
    const item=JSON.parse(JSON.stringify({preset:'mid',seed:S.roundSeed,replies:S.stepReplies}));
    const dc=S.wait.legalDapai[0];
    playAiDiscard(fromKoba(dc.slice(0,2)),dc.endsWith('_')?'d':0);
    assert.ok(S.stepReplies.length>cp&&S.lastFb&&S.log.length===1);
    rewindAiToCheckpoint(cp); assert.equal(snapshot(S),before);
    replayAiMistakeItem(item); assert.ok(aiSession.reviewOnly);assert.equal(snapshot(aiSession),before);
  }
`));

test('中盘筛选无需读取对手暗手、未摸牌或里宝，副露无役的空听不能作为押牌',()=>app()(`
  for(const n of [2654435761,3428989595,1309757276]){
    seed=n;newAiSession('mid');
    const S=aiSession,m=S.game._model;
    S.humanActive=false;
    const forbidden=()=>assert.fail('筛选读了非公开信息');
    for(const [l,sp] of m.shoupai.entries()) if(l!==S.myL()){
      Object.defineProperty(sp,'_bingpai',{get:forbidden});
      Object.defineProperty(sp,'_zimo',{get:forbidden});
    }
    Object.defineProperty(m.shan,'_fubaopai',{get:forbidden});
    m.shan._pai=new Proxy(m.shan._pai,{get:(p,k)=>k==='length'?p.length:forbidden()});
    const result=evaluateMidStart(S);
    assert.equal(result.sub,S.startMeta.sub);assert.equal(result.altCut,S.startMeta.altCut);
  }
  const S=start('123456m456p135s22z');
  S.humanActive=false;
  const sp=S.game._model.shoupai[0];
  // 把 123 万改成吃进的明顺。无役时即使有形听进张，也没有立直补役的机会。
  for(const i of [1,2,3]) sp._bingpai.m[i]--;
  sp._fulou.push('m1-23');
  assert.equal(analyzeLiveAttack(S).rows[0].s,0);
  assert.equal(evaluateMidStart(S),null);
`));

test('强制耗尽候选仍可打，安牌残局、东风战、自定义手牌不走中盘筛选',()=>app()(`
  let calls=0;
  evaluateMidStart=()=>{calls++;return null};
  seed=43;newAiSession('mid');
  const S=aiSession,cp=S.stepReplies.length,dc=S.wait.legalDapai[0];
  assert.ok(calls>0&&calls<=14);assert.equal(S.startMeta.mode,'emergency');
  assert.ok(!S.wait.canTsumo&&S.wait.legalDapai.length>=2);
  playAiDiscard(fromKoba(dc.slice(0,2)),dc.endsWith('_')?'d':0);
  assert.ok(S.stepReplies.length>cp&&S.lastFb);rewindAiToCheckpoint(cp);
  assert.equal(S.stepReplies.length,cp);
  evaluateMidStart=()=>assert.fail('其他入口触发了随机中盘筛选');
  seed=4;newAiSession('def');assert.ok(aiSession.oppRiichiSeats().length);
  newAiSession('east');assert.ok(aiSession.matchEligible);
  assert.ok(start('123456789m123p55s').wait.canTsumo);
`));

test('七对子、振听、默听役种与自家被鸣舍牌的可见信息',()=>app()(`
  const {Majiang}=window.KobalabMajiang;
  const S=start('1122m3344p5566s17z'),m=S.game._model;
  const l=S.myL();
  m.he[l]._pai.push('z1+'); m.shoupai[(l+1)%4]._fulou.push('z111-');
  const counts=computeLiveVisAndGen(S);
  assert.equal(counts.gen[l].has('z1'),true);
  assert.equal(counts.vis[EFF_IDX.E],4);
  const row=analyzeLiveAttack(S).rows.find(r=>r.cut==='C');
  assert.equal(row.s,0);assert.equal(row.sc,0);assert.equal(row.u,0);assert.ok(row.furiten0);
  assert.ok(checkTenpaiHasDamaYaku(S,Majiang.Shoupai.fromString('m1122p3344s5566z1')));
  assert.ok(!checkTenpaiHasDamaYaku(S,Majiang.Shoupai.fromString('m123456p456s13z22')));
`));

test('实战、回退、重打及失误本分开计数',()=>app()(`
  const S=start('123456789m123p55s');
  assert.ok(S.wait.canTsumo);
  const cp=S.stepReplies.length, before=S.game._model.shoupai[S.myL()].toString();
  playAiZimoAction('tsumo');assert.equal(aiState.rounds,1);assert.equal(aiState.wins,1);
  rewindAiToCheckpoint(cp);
  assert.equal(S.game._model.shoupai[S.myL()].toString(),before);
  playAiZimoAction('tsumo');assert.equal(aiState.rounds,1);assert.equal(aiState.wins,1);
  const T=start('123456789m123p55s');
  playAiDiscard('1m',0);
  assert.equal(T.lastFb.grade,'error');assert.equal(aiState.tries,1);
  const mistake=aiState.mistakes[0];assert.ok(mistake);
  rewindAiToCheckpoint(mistake.replies.length);playAiDiscard('1m',0);
  assert.equal(aiState.tries,1);assert.equal(aiState.reviewTries,2);
  replayAiMistakeItem(mistake);playAiZimoAction('tsumo');
  assert.equal(aiState.reviewTries,3);assert.equal(aiState.reviewOk,2);
  assert.equal(aiState.rounds,1);assert.equal(aiState.wins,1);
`));

test('逐步播放帧：动作说明、自然延时、长链压缩与鸣牌命名',()=>app()(`
  let captured=null;
  const oldStart=startAiPacing;
  startAiPacing=(s,trace,done)=>{captured=buildAiPaceFrames(s,trace);oldStart(s,trace,done)};
  const S=start('123456789m123p55s');
  playAiDiscard('1m',0);
  assert.ok(captured&&captured.length>=3);
  assert.equal(captured[0].info.kind,'discard');
  assert.equal(captured[0].info.txt,'你打出 1万');
  assert.ok(captured[0].delay>=220&&captured[0].delay<=300);
  assert.ok(captured.some(f=>f.info.kind==='draw'));
  const aiDiscard=captured.find(f=>f.info.kind==='discard'&&f.info.who!==aiSession.myL());
  assert.ok(aiDiscard&&aiDiscard.delay>=560&&aiDiscard.delay<=760);
  assert.deepEqual(paceMeldEvent('m555-','fulou'),{label:'碰',called:'5m'});
  assert.deepEqual(paceMeldEvent('m234+','fulou'),{label:'吃',called:'4m'});
  assert.equal(paceMeldEvent('m1111','gang').label,'暗杠');
  assert.equal(paceMeldEvent('m111+1','gang').label,'加杠');
  // 立直后连续自动摸切：压缩掉过渡摸牌帧，总时长有上限，点击跳过只是 UI 的事
  let sd=98311; Math.random=()=>((sd=(Math.imul(sd,1664525)+1013904223)>>>0)/4294967296);
  const R=start('123456789m123p55s');
  playAiZimoAction('riichi_toggle');
  const liz=R.wait.lizhiList[0];
  playAiDiscard(fromKoba(liz.slice(0,2)),liz.endsWith('_')?'d':0);
  assert.equal(captured[0].info.kind,'riichi');
  assert.ok(captured.length>4&&captured.slice(0,-1).every(f=>f.info.kind!=='draw'));
  const total=captured.reduce((a,f)=>a+f.delay,0);
  assert.ok(total<=11000&&captured.every(f=>f.delay>=70));
`));


test('全题库六种换色同步转换手牌、正解、牌河与中文解析',()=>app()(`
  let count=0;
  for(const order of ['mps','msp','pms','psm','smp','spm']){
    perm={m:order[0],p:order[1],s:order[2]};
    const tileCode=t=>t?.replace(/[mps]/g,c=>perm[c]);
    const label=c=>'万筒索'['mps'.indexOf(perm[c])];
    for(const q of questions){
      const v=view(q);
      assert.equal(v.id,q.id);
      assert.deepEqual([...v.hand].sort(),[...q.hand].map(tileCode).sort());
      if(q.draw) assert.equal(v.draw,tileCode(q.draw));
      if(q.callTile) assert.equal(v.callTile,tileCode(q.callTile));
      assert.equal(v.pick,tileCode(q.pick));
      assert.equal(JSON.stringify(v.answers),JSON.stringify(q.answers.map(tileCode)));
      assert.equal(JSON.stringify(v.table),JSON.stringify(q.table).replace(/([0-9])([mps])/g,(_,n,u)=>n+perm[u]));
      const text=h=>[h.situation,h.lesson,...h.explain,...h.options.map(o=>o.safe)].join('|');
      const expected=text(q).replace(/([0-9]+)([mps万筒索])|([万筒索])子/g,(_,n,u,w)=>{
        if(w) return label('mps'['万筒索'.indexOf(w)])+'子';
        return n+(perm[u]||label('mps'['万筒索'.indexOf(u)]));
      });
      assert.equal(text(v),expected,q.id+' '+order);
      if(q.id==='20261226-E1-0-5-c20daea7'){
        assert.ok(v.situation.includes('摸进1'+label('m')));
        assert.ok(v.explain[0].includes('234'+label('m')+'、888'+label('m')+'、456'+label('p')));
      }
      if(q.id==='20261226-E3-1-1-c20daea7') assert.ok(v.explain[1].includes('111'+label('p')));
      count++;
    }
    assert.equal(permText('1 万分，两条路线，5mr'), '1 万分，两条路线，5'+perm.m+'r');
  }
  console.log('六种换色核验',count);
`));

test('错题中被鸣走的自家赤五仍算振听，不重复扣牌，别家舍牌不算',()=>app()(`
  const q=JSON.parse(JSON.stringify(questions[0]));
  q.hand=parseMpsz('1122m3344p66775s1z').tiles.filter(t=>t!=='E');q.draw='E';
  q.table.dora=['N'];
  for(const seat of q.table.seats){seat.river=[];seat.melds=[]}
  for(const [seat,f,own] of [[1,3,true],[2,2,true],[3,1,true],[2,1,false],[3,0,false]]){
    q.table.seats.forEach(x=>x.melds=[]);
    q.table.seats[seat].melds=[{t:f?['5s','5s','5sr']:['1p','1p','1p','1p'],f}];
    const row=analyzePairi(q).find(r=>r.cut==='E');
    assert.equal(row.s,0);assert.equal(row.furiten0,own);
  }
`));

test('同牌山同一步号的不同路径分别保存，重打恢复各自的手牌与建议',()=>app()(`
  const S=start('123456789m123p56s'), cp=S.stepReplies.length;
  const paths=[];
  for(const [first,second] of [['5s','4m'],['1m','5s']]){
    playAiDiscard(first,0);
    const hand=S.game._model.shoupai[0].toString(), step=S.stepReplies.length;
    playAiDiscard(second,0);
    assert.equal(S.lastFb.grade,'error');
    paths.push({hand,step,second,advice:S.lastFb.bestTxt});
    rewindAiToCheckpoint(cp);
  }
  assert.equal(paths[0].step,paths[1].step);assert.notEqual(paths[0].advice,paths[1].advice);
  const entries=aiState.mistakes.filter(x=>x.replies.length===paths[0].step);
  assert.equal(entries.length,2);assert.notEqual(entries[0].id,entries[1].id);
  for(const p of paths){
    const item=entries.find(x=>x.wrongTxt==='切'+tname(p.second));
    assert.equal(item.bestTxt,p.advice); assert.ok(item.summary.includes(item.wrongTxt));
    replayAiMistakeItem(JSON.parse(JSON.stringify(item)));
    assert.equal(aiSession.game._model.shoupai[0].toString(),p.hand);
    playAiDiscard(p.second,0);assert.equal(aiSession.lastFb.bestTxt,p.advice);
    assert.equal(item.count,2);
  }
`));

test('立直和牌的净收支和复制日志计入立直棒，最后一笔只加一次',()=>app()(`
  const S=start('23456789m123p55s1z'); S.riichiArmed=true; playAiDiscard('E','d');
  assert.equal(S.game._model.defen[0],24000); assert.ok(S.wait.canRon);
  playAiCallAction('ron');assert.equal(S.wait.type,'round_end');
  assert.deepEqual(seatBalance(S,0),{score:37000,delta:12000});
  assert.ok(buildAiLogText(S).includes('自己(东·37000（+12000）'));
  assert.equal([0,1,2,3].reduce((n,l)=>n+seatBalance(S,l).delta,0),0);
  const rotated={wait:{type:'round_end'},preScores:[25000,25000,25000,25000],
    game:{_model:{player_id:[2,3,0,1],defen:[24000,25000,33000,17000]},_fenpei:[0,-3000,4000,0]}};
  assert.deepEqual(seatBalance(rotated,2),{score:28000,delta:3000});
  assert.deepEqual(seatBalance(rotated,0),{score:33000,delta:8000});
`));

test('无役默听、合法立直、点数不足和多家立直的高危对攻',()=>app()(`
  const S=start('123456m456p135s22z'),g=S.game,m=g._model;
  const cut=declare=>evaluateAiDiscard(S,'5s','s5',declare,0);
  const dama=cut(false),declared=cut(true);
  assert.equal(dama.warn,'dama_noyaku');assert.equal(dama.grade,'review');
  assert.equal(dama.attRow.ronTiles,0);assert.equal(declared.attRow.ronTiles,4);
  assert.ok(dama.attRow.ev<declared.attRow.ev);assert.notEqual(dama.netEv,declared.netEv);
  m.defen[0]=900; pumpAiGame(S);
  assert.equal(cut(false).attRow.tenpaiMode,'不能立直');assert.equal(cut(false).ok,true);
  m.defen[0]=25000;
  for(const l of [1,2]){g._lizhi[l]=1; S.postRiichi[l]=['s1']}
  m.shan._pai.length=26;pumpAiGame(S);
  const push=cut(false);
  assert.ok(judgeEffCut(push.attRows,push.attRow).ok);
  assert.equal(push.tactic,'balance');assert.equal(push.reason,'reckless_push');
  assert.equal(push.grade,'error');assert.equal(push.bestNetCut,'1s');
  assert.ok(evaluateAiDiscard(S,'1s','s1',false,0).ok);
`));

// 庄家由 AI 担任，固定庄家起手、玩家起手和庄家第一摸，其余牌从完整牌山分配。
const firstTurn=`
  const {Majiang:M}=window.KobalabMajiang;
  function opening(hand,draw,first=[],nextDraws=[]){
    const S=makeSessionBase('mid'), rule=M.rule(), wall=new M.Shan(rule);
    S.initQijia=3; S.humanActive=true; createAiGameEngine(S,rule,null);
    const mine=M.Shoupai.fromString(hand);
    const own=parseKobaShoupai(mine).hand.map(toKoba);
    assert.equal(own.length,13);
    const pool=wall._pai.slice();
    for(const p of [...first,...own,draw,...nextDraws]){
      const i=pool.indexOf(p);assert.ok(i>=0,p);pool.splice(i,1);
    }
    const deal=[...first,...pool.splice(0,13-first.length),...own,...pool.splice(0,26),draw,...nextDraws];
    wall._pai=pool.concat(deal.reverse());wall._baopai=[pool[4]];wall._fubaopai=[pool[9]];
    S.game.qipai(wall);commitAiStep(S);aiSession=S;return S;
  }
`;

test('普通手不可抢暗杠，跳过不误罚。国士可抢暗杠且实际结算',()=>app()(firstTurn+`
  for(const kind of ['普通','国士','振听']){
    const kokushi=kind==='国士'||kind==='振听';
    const S=opening(kokushi?'m9p19s19z11234567':'m23p456s123789z55','m1',['m1','m1','m1']);
    const g=S.game,l=S.myL();
    g._reply[3]={gang:'m1111'};commitAiStep(S);
    assert.equal(g._status,'gang');assert.equal(g.allow_hule(l),true);
    if(kind==='振听') g._neng_rong[l]=false;
    if(kind==='普通'||kind==='振听'){
      assert.equal(canRobKan(g,l),false);
      S.wait={type:'call',canRon:true,isChankan:true,rawPai:'m1',fromL:0};
      assert.equal(evaluateAiCallDecision(S,'skip',null,0),null);
      pumpAiGame(S);assert.ok(!S.wait.isChankan);assert.equal(aiState.mistakes.length,0);
    }else{
      pumpAiGame(S);assert.ok(S.wait.isChankan&&S.wait.canRon);
      assert.equal(S.wait.isAnkan,kokushi);
      playAiCallAction('ron');assert.equal(S.wait.kind,'hule');
      const hu=g._paipu.log.at(-1).at(-1).hule;
      assert.equal(hu.l,l);assert.equal(hu.baojia,0);
      assert.ok(hu.hupai.some(y=>y.name.includes('国士')));
    }
  }
`));

test('正常吃碰、明杠均可单步撤回，恢复时 AI 在产生待定响应前启用完整策略',()=>app()(firstTurn+`
  for(const [kind,draw] of [['chi','m4'],['peng','m5'],['gang','z7']]){
    const S=opening('m2355p123s459z777',draw),g=S.game;
    g._reply[3]={dapai:draw+'_'};commitAiStep(S);pumpAiGame(S);
    assert.equal(S.wait.type,'call');
    const replies=JSON.stringify(g._reply), cp=S.stepReplies.length,wait=JSON.stringify(S.wait);
    const option=S.wait[kind+'List'][0];assert.ok(option,kind);
    playAiCallAction(kind,option);
    assert.equal(S.log.at(-1).cpIdx,cp);assert.ok(S.lastFb.ok,S.lastFb.headline);
    assert.equal(S.game._model.shoupai[S.myL()]._fulou[0],option);
    const nextHand=S.game._model.shoupai[S.myL()].toString();
    const before=M.Game.prototype.next, flags=[];
    M.Game.prototype.next=function(){flags.push(S.humanActive);return before.call(this)};
    rewindAiToCheckpoint(S.lastFb.cpIdx);
    M.Game.prototype.next=before;
    assert.equal(flags.at(-1),true);assert.equal(S.humanActive,true);
    assert.equal(JSON.stringify(S.wait),wait);assert.equal(JSON.stringify(S.game._reply),replies);
    assert.equal(S.log.length,0);
    playAiCallAction(kind,option);
    assert.equal(S.game._model.shoupai[S.myL()].toString(),nextHand);
    assert.equal(aiState.mistakes.length,0);
  }
`));

test('暗杠与九种九牌保留操作提示和检查点，不把策略选择记为失误',()=>app()(`
  const S=start('1111m234p567s1234z');
  assert.ok(S.wait.gangList.includes('m1111'));
  playAiZimoAction('gang','m1111');assert.ok(S.lastFb.headline.includes('暗杠'));
  rewindAiToCheckpoint(S.lastFb.cpIdx);assert.ok(S.wait.gangList.includes('m1111'));
  const T=start('19m19p19s123457z24m');assert.equal(T.wait.canKyushu,true);
  playAiZimoAction('kyushu');assert.equal(T.wait.kind,'pingju');
  assert.ok(T.lastFb.headline.includes('九种九牌'));assert.equal(T.lastFb.grade,'info');
  rewindAiToCheckpoint(T.lastFb.cpIdx);assert.ok(T.wait.canKyushu);
  assert.equal(aiState.mistakes.length,0);assert.equal(aiState.tries,0);
`));


test('先碰再加杠，原本无役的手牌可抢杠和',()=>app()(firstTurn+`
  scoreBook.afterWin=true;
  const S=opening('m23p456s123789z55','z1',['m1','m1'],['z2','m1','z3','z4','z6','m1']);
  const g=S.game;
  function step(l,reply){
    g._reply=[{},{},{},{}];
    if(reply) g._reply[g._model.player_id[l]]=reply;
    commitAiStep(S);
  }
  step(0,{dapai:'z1_'});step();
  step(1,{dapai:'z2_'});step();
  step(2,{dapai:'m1_'});assert.equal(g.allow_hule(1),false);
  step(0,{fulou:'m111='});assert.equal(g._status,'fulou');
  step(0,{dapai:g.get_dapai()[0]});step();
  for(let l=1;l<=3;l++){step(l,{dapai:g._model.shoupai[l]._zimo+'_'});step()}
  assert.ok(g.get_gang_mianzi().includes('m111=1'));
  step(0,{gang:'m111=1'});pumpAiGame(S);
  assert.equal(S.wait.isAnkan,false);assert.ok(S.wait.canRon&&S.wait.isChankan);
  playAiCallAction('ron');assert.equal(S.wait.kind,'hule');
  assert.ok(g._paipu.log.at(-1).at(-1).hule.hupai.some(y=>y.name==='槍槓'));
  assert.ok(S.scoreQuiz.q.qianggang);assert.equal(scoreHand(S.scoreQuiz.q).result.defen,S.scoreQuiz.fields[0].value);
`));


test('东风战从非庄家打到终局，跨局换庄时分数按玩家结转',()=>app()(`
  newAiSession('east');
  const S=aiSession;
  assert.notEqual(S.myL(),0);
  for(let i=0;i<320&&S.wait.type!=='match_end';i++){
    const w=S.wait;
    if(w.type==='round_end'){
      const scores=[];
      S.game._model.player_id.forEach((pid,l)=>scores[pid]=seatBalance(S,l).score);
      advanceAiRound();
      if(S.wait.type!=='match_end') assert.deepEqual(S.preScores,scores);
    } else if(w.type==='call') playAiCallAction(w.canRon?'ron':'skip');
    else if(w.canTsumo) playAiZimoAction('tsumo');
    else {
      const dc=w.lizhiList?.[0]||w.legalDapai.at(-1);
      S.riichiArmed=!!w.lizhiList?.length;
      playAiDiscard(fromKoba(dc.slice(0,2)),dc.endsWith('_')?'d':0);
    }
  }
  assert.equal(S.wait.type,'match_end');assert.equal(aiState.eastMatches,1);
  assert.equal(S.game._paipu.defen.reduce((x,y)=>x+y),100000);
`));

// 固定牌例的番、符和付款独立列出，不通过被测函数计算期望值。
const scoreFixture=`
  const pin='m123456p33678s45s3',red='m234067p22678s34s5',kan='m234p34s66p5,m888+,z1111';
  const question=(hand,extra={})=>({hand,menfeng:1,zhuangfeng:0,from:2,baopai:['z3'],fubaopai:[],changbang:0,lizhibang:0,...extra});
  const reach={lizhi:1,fubaopai:['z2']};
  function known(hand,extra,han,fu,pay,why){
    const q=question(hand,extra),round=makeScoreRound(q,2),scored=round.scored,r=scored.result;
    assert.deepEqual([r.fanshu,r.fu,...round.fields.map(f=>f.value)],[han,fu,...pay],JSON.stringify(q));
    assert.equal(bestScoreForm(q,scored).fu,fu);
    const text=scoreExplanation(q,scored).flat().join(' ');
    assert.ok(text.includes(why),why+' / '+text);
    return r;
  }
`;

test('算点：庄闲荣和、自摸、分别进位、本场与供托',()=>app()(scoreFixture+`
  known(pin,{},1,30,[1000],'门清荣和');
  known(pin,{menfeng:0},1,30,[1500],'放铳者付');
  known(pin,{from:null},2,20,[400,700],'平和自摸不加符');
  known(pin,{from:null,menfeng:0},2,20,[700],'每家付');
  const ts=known(pin,{from:null,changbang:2,lizhibang:3},2,20,[600,900],'另领供托 3000');
  assert.deepEqual(ts.fenpei,[-900,5100,-600,-600]);
  const ron=known(pin,{changbang:2,lizhibang:1},1,30,[1600],'加本场 600');
  assert.deepEqual(ron.fenpei,[0,2600,-1600,0]);
`));

test('算点：不切上满贯、杠宝、赤牌、里宝、一发、最高点拆法与各档封顶',()=>app()(scoreFixture+`
  known(red,reach,4,30,[7700],'赤宝牌 1 番');
  known(red,{...reach,menfeng:0},4,30,[11600],'不切上');
  known(kan,{baopai:['s5','z3']},3,60,[7700],'东暗杠 +32');
  known(kan,{baopai:['s5','z3'],menfeng:0,zhuangfeng:1},3,60,[11600],'8万明刻 +2');
  known(kan,{baopai:['s5','m1']},4,60,[8000],'满贯');
  known(red,{...reach,yifa:true},5,30,[8000],'一发');
  known(red,{lizhi:1,baopai:['p5'],fubaopai:['s4']},6,30,[12000],'里宝牌 1 番');
  const many='m1122334455667m7';
  known(many,{},10,30,[16000],'两杯口');
  known(many,reach,11,30,[24000],'三倍满');
  known(many,{lizhi:1,fubaopai:['m1']},13,30,[32000],'累计役满');
  assert.ok(scoreHand(question(many)).forms.some(f=>f.length===7));
  assert.equal(scoreHand(question('m123p34566s34s5,m678-',{baopai:['p5']})),null,'仅有宝牌无役');
`));

test('算点：七对、边嵌单骑、双风、明暗刻杠、包牌与双倍役满',()=>app()(scoreFixture+`
  known('m1133p5577s2299z4z4',{baopai:['z4']},2,25,[1600],'七对子固定 25');
  known('m345p23466s34s5,m678-',{},1,30,[1000],'副露荣和最低');
  known('m123456789p77s13s2',{},2,40,[2600],'嵌张 +2');
  known('m456p22345678s12s3',reach,1,40,[1300],'边张 +2');
  known('m123p345s678z1z1,z555+',{menfeng:0},1,30,[1500],'场风雀头 +2，自风雀头 +2，单骑 +2');
  known('m222p456s12355z55z5',{},1,40,[1300],'白荣和成刻按明刻 +4');
  known('m222p456s12355z55z5',{from:null},2,40,[700,1300],'白暗刻 +8');
  known('m333p66s34s5,z7777-,p234-',{baopai:['z3','m7']},1,40,[1300],'中明杠 +16');
  known('m123p678s22z66z6,s4444',{baopai:['z3','p2']},1,50,[1600],'4索暗杠 +16');
  const double=makeScoreRound(question('m111333p444s888z2z2'),2);
  assert.equal(double.scored.result.damanguan,2);assert.equal(double.fields[0].value,64000);
  const pao=makeScoreRound(question('m11p34p5,z555+,z666=,z777-',{changbang:2}),2);
  assert.deepEqual(pao.fields.map(f=>[f.label,f.value]),[['东家付',16000],['西家付',16600]]);
  assert.ok(scoreExplanation(pao.q,pao.scored).flat().join('').includes('各付一半'));
`));

test('算点：固定种子 3000 题逐张核对库存、状态、宝牌和四家账目',()=>app()(`
  const {Majiang:M}=window.KobalabMajiang,seen=new Set(),counts=[0,0,0,0];
  for(let i=0;i<3000;i++){
    const first=i<100,q=generateScore('all',first),scored=scoreHand(q),r=scored.result;
    const sp=M.Shoupai.fromString(q.hand),kans=sp._fulou.filter(m=>m.match(/[0-9]/g).length===4).length;
    const tiles=[];
    for(const [,s,ds] of q.hand.matchAll(/([mpsz])([0-9+=-]+)/g))for(const n of ds.match(/[0-9]/g))tiles.push(s+n);
    assert.equal(tiles.length,14+kans);assert.equal(sp._zimo.length,2);
    assert.equal(q.baopai.length,1+kans);assert.equal(q.fubaopai.length,q.lizhi?1+kans:0);
    assert.ok(!q.lizhi||sp.menqian);assert.ok(!q.yifa||q.lizhi&&!kans);
    assert.ok(!q.lingshang||q.from==null&&/^[mpsz][0-9]{4}$/.test(sp._fulou.at(-1)));
    assert.notEqual(q.from,q.menfeng);assert.equal(q.changbang+q.lizhibang,0);
    const used={};
    for(const p of [...tiles,...q.baopai,...q.fubaopai]){
      const max=p[0]==='z'?4:p[1]==='0'?1:p[1]==='5'?3:4;
      used[p]=(used[p]||0)+1;assert.ok(used[p]<=max,p+' / '+q.hand);
    }
    function bonus(inds){
      return inds.reduce((sum,p)=>{
        const n=Number(p[1])||5,next=p[0]+(n===(p[0]==='z'?7:9)?(p[0]==='z'?5:1):p==='z4'?1:n+1);
        return sum+tiles.filter(t=>t.replace('0','5')===next).length;
      },0);
    }
    const extra=bonus(q.baopai)+bonus(q.fubaopai)+tiles.filter(t=>t.endsWith('0')).length;
    const normal=r.hupai.filter(y=>!y.name.endsWith('ドラ')).reduce((n,y)=>n+y.fanshu,0);
    assert.ok(normal>0);assert.equal(r.fanshu,normal+extra);
    assert.equal(bestScoreForm(q,scored)?.fu,r.fu,q.hand);
    if(first)assert.ok(r.fanshu<=4&&r.fu<=40&&!q.yifa&&!kans);
    const n=r.fanshu,b=n>=13?8000:n>=11?6000:n>=8?4000:n>=6?3000:Math.min(2000,r.fu*(4<<n));
    const ledger=[0,0,0,0];
    for(let l=0;l<4;l++){
      if(l===q.menfeng||q.from!=null&&l!==q.from)continue;
      const multiplier=q.from!=null?(q.menfeng?4:6):l&&q.menfeng?1:2;
      ledger[l]=-100*Math.floor((b*multiplier+99)/100);ledger[q.menfeng]-=ledger[l];
    }
    assert.deepEqual(r.fenpei,ledger);assert.equal(r.defen,ledger[q.menfeng]);
    counts[(q.from==null?2:0)+(q.menfeng===0?1:0)]++;seen.add(q.hand);
  }
  assert.ok(counts.every(n=>n>300));assert.ok(seen.size>150);
  console.log('算点抽样，子荣/庄荣/子摸/庄摸',counts,'不同手牌码',seen.size);
`));

test('算点：分栏判错、本机恢复、轮换重练与薄弱专项不改旧进度',()=>{
  const store=new Map([['mj-ai-v1','{"tries":17}'],['mj-cuoti-v1','{}']]);
  app(store)(scoreFixture+`
    assert.equal(scoreBook.afterWin,false);assert.equal(makeScoreRound(question(pin),0).fields.length,1);
    const round=makeScoreRound(question(pin),1);round.values[0]='1';
    assert.equal(checkScore(round),false);assert.equal(round.idx,1);assert.equal(scoreBook.tries,0);
    round.values[1]='20';assert.ok(checkScore(round));assert.equal(checkScore(round),false);
    assert.equal(scoreBook.weak.han.errors,0);assert.equal(scoreBook.weak.fu.errors,1);
    for(const hand of [red,kan]){const bad=makeScoreRound(question(hand),2);bad.values=['0'];checkScore(bad)}
  `);
  app(store)(`
    assert.equal(scoreBook.misses.length,3);const ids=new Set();
    for(let i=0;i<3;i++){scoreRound=newScoreRound('review');ids.add(scoreRound.id)}
    assert.equal(ids.size,3);scoreRound=newScoreRound('review');assert.equal(scoreRound.level,1);
    scoreRound.values=['1','30'];checkScore(scoreRound);assert.equal(scoreBook.misses.length,2);
    for(const topic of ['child','dealer','ron']){
      const round=newScoreRound(topic);assert.equal(round.level,2);assert.equal(scoreKind(round.q),topic);
    }
    assert.equal(newScoreRound('fu').level,1);assert.equal(newScoreRound('han').level,0);
  `);
  assert.equal(store.get('mj-ai-v1'),'{"tries":17}');assert.equal(store.get('mj-cuoti-v1'),'{}');
  assert.equal(JSON.parse(store.get('mj-score-v1')).ok,1);
});

test('实战算点：关闭、跳过和作答后连庄分数与实战次数一致，悔棋不重复计入',()=>{
  function play(action){return app()(`
    mode='ai';scoreBook.afterWin=${action!=='off'};
    const wall=start('123456789m123p55s').roundSeed;
    const S=aiSession=makeSessionBase('east');S.humanActive=true;
    createAiGameEngine(S,window.KobalabMajiang.Majiang.rule({'場数':1}),{...wall,preset:'east',maxJushu:3});
    pumpAiGame(S);const cp=S.stepReplies.length;playAiZimoAction('tsumo');
    assert.equal(!!S.scoreQuiz,scoreBook.afterWin);
    const snapshot=()=>JSON.stringify([S.game._model.defen,S.game._fenpei,S.game._paipu.log,S.stepReplies,aiState]);
    const before=snapshot();
    if(S.scoreQuiz){
      assert.equal(S.scoreQuiz.q.tianhu,1);assert.equal(S.scoreQuiz.fields[0].value,16000);
      advanceAiRound();assert.equal(S.wait.type,'round_end');
      if('${action}'==='answer'){S.scoreQuiz.values=['16000'];checkScore(S.scoreQuiz);assert.ok(S.scoreQuiz.correct)}
      scoreNext();scoreNext();assert.equal(snapshot(),before);
    }
    assert.equal(scoreBook.tries,${Number(action==='answer')});
    if('${action}'==='undo'){
      rewindAiToCheckpoint(cp);playAiZimoAction('tsumo');assert.ok(!S.scoreQuiz);assert.equal(aiState.wins,1);
    }
    advanceAiRound();const g=S.game;assert.equal(g._model.jushu,0);assert.equal(g._model.changbang,1);
    assert.deepEqual(g._model.defen,[73000,9000,9000,9000]);assert.equal(aiState.rounds,1);
    JSON.stringify([g._model.defen,g._model.jushu,g._model.changbang,S.wait.type,aiState.wins]);
  `)}
  const expected=play('off');for(const action of ['skip','answer','undo'])assert.equal(play(action),expected);
});

test('实战算点：真实双立直荣和的供托与里宝可从错题恢复',()=>app()(`
  mode='ai';scoreBook.afterWin=true;
  const S=start('23456789m123p55s1z');S.riichiArmed=true;playAiDiscard('E','d');playAiCallAction('ron');
  const round=S.scoreQuiz,hu=S.game._paipu.log.at(-1).at(-1).hule;
  assert.equal(round.q.lizhi,2);assert.equal(round.q.lizhibang,1);assert.equal(round.q.from,3);
  assert.deepEqual(round.q.fubaopai,hu.fubaopai);assert.equal(hu.fenpei[0],13000);
  assert.equal(round.fields[0].value,12000);round.values=['13000'];checkScore(round);scoreNext();
  const saved=newScoreRound('review');assert.deepEqual(saved.scored.result.fenpei,hu.fenpei);
  assert.equal(saved.fields[0].value,12000);assert.deepEqual(saved.scored.result.hupai,hu.hupai);
`));


test('实战算点：双荣只按本人那笔收付出题，旁观他家和牌不出题',()=>app()(`
  const {Majiang:M}=window.KobalabMajiang;scoreBook.afterWin=true;
  for(const seat of [1,2,3]){
    const S=aiSession=makeSessionBase('east'),rule=M.rule({'場数':1}),wall=new M.Shan(rule);
    S.initQijia=4-seat;S.humanActive=true;createAiGameEngine(S,rule,null);
    const g=S.game,m=g._model,pool=wall._pai.slice();
    const waiting=['m123456p34s67899','m456789p34s22345'].flatMap(hand=>parseKobaShoupai(hand).hand.map(toKoba));
    for(const p of waiting.concat('p5')){const i=pool.indexOf(p);assert.ok(i>=0);pool.splice(i,1)}
    const deal=[...pool.splice(0,13),...waiting,...pool.splice(0,13),'p5'];
    wall._pai=pool.concat(deal.reverse());wall._baopai=[pool[4]];wall._fubaopai=[pool[9]];
    m.changbang=2;m.lizhibang=1;m.defen[0]-=1000;
    g.qipai(wall);commitAiStep(S);assert.equal(S.myL(),seat);
    g._reply=[{},{},{},{}];g._reply[m.player_id[0]]={dapai:'p5_'};commitAiStep(S);
    g._reply=[{},{},{},{}];for(const l of [1,2])g._reply[m.player_id[l]]={hule:'-'};
    commitAiStep(S);pumpAiGame(S);
    const wins=g._paipu.log.at(-1).filter(e=>e.hule).map(e=>e.hule);
    assert.deepEqual(wins.map(h=>h.l),[1,2]);
    if(seat===3){assert.equal(S.scoreQuiz,null);continue}
    const {q,fields}=S.scoreQuiz;
    assert.deepEqual([q.changbang,q.lizhibang],seat===1?[2,1]:[0,0]);
    assert.equal(fields[0].value,wins[seat-1].defen+(seat===1?600:0));
    assert.deepEqual(scoreHand(q).result.fenpei,wins[seat-1].fenpei);
  }
  assert.equal(aiState.wins,2);assert.equal(aiState.rounds,3);
`));
