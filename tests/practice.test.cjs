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

function app(){
  const context = vm.createContext({window:{},location:{hash:''},matchMedia:()=>({matches:false}),
    document:{getElementById:()=>({addEventListener(){}})},console,
    localStorage:{getItem:()=>null,setItem(){}},clearTimeout,assert,questions:hands});
  vm.runInContext(engine,context);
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
  for(let i=0;i<2;i++){
    newAiSession('mid');
    const S=aiSession;
    for(let j=0;j<24;j++){
      const w=S.wait;
      if(w.type.endsWith('end')||w.canRon||w.canTsumo) break;
      if(w.type==='call'){commitAiStep(S,{});pumpAiGame(S);continue}
      const top=analyzeLiveAttack(S).rows[0];
      const dc=w.legalDapai.find(p=>base(fromKoba(p.slice(0,2)))===top.cut);
      if(i===1&&j===15){
        const fb=evaluateAiDiscard(S,fromKoba(dc.slice(0,2)),dc,false,S.stepReplies.length);
        assert.equal(fb.cut,'8m'); assert.equal(fb.threats.length,2);
        assert.equal(fb.bestNetCut,'1s'); assert.ok(fb.bestNetEv-fb.netEv>320);
        assert.equal(fb.grade,'review'); assert.ok(fb.ok);
        playAiDiscard(fb.cut,0);assert.equal(aiState.mistakes.length,0);
        break;
      }
      commitAiStep(S,{dapai:dc});pumpAiGame(S);
    }
  }
  assert.equal(aiState.tries,1);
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
