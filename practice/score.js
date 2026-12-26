// 题目只保存和牌时的公开条件。hand 用引擎的完整和牌码，和牌张始终单独放在副露前的末尾。
const SCORE_KEY='mj-score-v1';
const scoreLevels=['初级 · 番数','中级 · 番符','高级 · 点数'];
const scoreTopics={han:'役与宝牌',fu:'符与进位',ron:'荣和付款',child:'子家自摸',dealer:'庄家自摸'};
const scoreBook={level:0,afterWin:false,tries:0,ok:0,misses:[],weak:{}};
let scoreRound=null, scoreFilter='all', scoreSaveFailed=false;
try{
  const data=JSON.parse(localStorage.getItem(SCORE_KEY));
  if(data&&Array.isArray(data.misses)&&Number.isInteger(data.level)&&scoreLevels[data.level]&&data.weak&&typeof data.weak==='object'){
    scoreBook.afterWin=data.afterWin===true;
    scoreBook.level=data.level;
    for(const k of ['tries','ok']) if(Number.isSafeInteger(data[k])) scoreBook[k]=data[k];
    scoreBook.misses=data.misses.filter(x=>x?.q?.hand&&Array.isArray(x.q.baopai)&&scoreLevels[x.level]).slice(-100);
    for(const key of Object.keys(scoreTopics)){
      const v=data.weak[key];
      if(Number.isSafeInteger(v?.tries)&&Number.isSafeInteger(v.errors)) scoreBook.weak[key]=v;
    }
  }
}catch{}
function saveScore(){
  try{localStorage.setItem(SCORE_KEY,JSON.stringify(scoreBook));scoreSaveFailed=false}
  catch{scoreSaveFailed=true}
}
const scoreWind=n=>'东南西北'[n];
const scorePick=list=>list[Math.floor(Math.random()*list.length)];
const scoreKind=q=>q.from!=null?'ron':q.menfeng===0?'dealer':'child';
function scoreHand(q){
  const {Majiang:M}=window.KobalabMajiang;
  const sp=M.Shoupai.fromString(q.hand);
  let ron=null;
  if(q.from!=null){
    ron=sp._zimo+'_+=-'[(4+q.from-q.menfeng)%4];
    sp.dapai(sp._zimo);
  }
  const param=M.Util.hule_param(q);
  const result=M.Util.hule(sp,ron,param);
  if(!result?.hupai?.length||!result.defen) return null; // 宝牌不构成役
  return {result,forms:M.Util.hule_mianzi(sp,ron),closed:sp.menqian};
}

// 每组为一个完整的合法骨架。第一段最后一张为和牌张；逗号后为固定吃碰杠。
// 先练常见两面、断幺、役牌、立直；后续混入特殊等待、七对、杠和多种拆法。
const scoreCommon=[
  'm234567p22678s34s5','m123456p33678s45s3','m345678p456s2267s8',
  'm345p23466s34s5,m678-', 'm234p456s6789s9,z555=',
  'm345p234678s46z33s5','m123567p345s67z22s8','m456p22345s67s8,z666+',
  'm234p56788s23s4,z777-', 'm456p22345678s12s3'
];
const scoreExtra=[
  'm1133p5577s2299z4z4','m112233p445566s7s7','m1122334455667m7',
  'm222p456s12355z55z5','m111p345s67899z66z6','m123p345s678z1z1,z555+',
  'm234p34s66p5,m888+,z1111', 'm333p66s34s5,z7777-,p234-',
  'm234567p33456s78s9','m23455p678s345z11m5',
  'm111p333s7s7,z666+,m999=', 'm123p678s22z66z6,s4444',
  'm123456789p77s13s2','m223344p66789s67s5'
];
function generateScore(topic='all',first=false){
  const {Majiang:M}=window.KobalabMajiang;
  const pool=first?scoreCommon:topic==='fu'?scoreExtra:scoreCommon.concat(scoreCommon,scoreExtra);
  for(let trial=0;trial<32;trial++){
    const pattern=scorePick(pool), suits=scorePick(['mps','msp','pms','psm','smp','spm']);
    const available={};
    for(const s of 'mpsz') for(let n=s==='z'?1:0;n<=(s==='z'?7:9);n++){
      available[s+n]=s==='z'?4:n===0?1:n===5?3:4;
    }
    const draw=p=>{
      if(p===''){
        const rest=Object.keys(available).flatMap(k=>Array(available[k]).fill(k));
        p=scorePick(rest);
      }else if(p[0]!=='z'&&p[1]==='5'&&available[p[0]+'0']&&Math.random()<1/(available[p]+1)) p=p[0]+'0';
      available[p]--;return p;
    };
    // 同一门的数牌可整体镜像（1↔9、2↔8…）。有固定面子的门保留原顺序和鸣牌位置。
    const mirror=[...'mps'].filter(s=>!pattern.includes(','+s)&&Math.random()<0.5);
    const raw=pattern.replace(/([mpsz])([0-9+\-=]+)/g,(_,s,ds)=>{
      const suit=s==='z'?s:suits['mps'.indexOf(s)];
      return suit+ds.replace(/\d/g,n=>draw(suit+(mirror.includes(s)?10-n:n))[1]);
    });
    const sp=M.Shoupai.fromString(raw);
    const menfeng=topic==='dealer'?0:topic==='child'?scorePick([1,2,3]):scorePick([0,0,1,2,3]);
    const tsumo=topic==='dealer'||topic==='child'||(topic!=='ron'&&Math.random()<0.5);
    const kans=sp._fulou.filter(m=>m.match(/\d/g).length===4).length;
    // 明杠的杠宝牌后翻。生成的岭上题限定最后一次鸣牌为暗杠，且未立直。
    const lastAnkan=/^[mpsz]\d{4}$/.test(sp._fulou.at(-1));
    const lizhi=sp.menqian&&Math.random()<(topic==='han'?0.85:0.53)?1:0;
    const indicators=()=>Array.from({length:kans+1},()=>draw(''));
    const q={hand:sp.toString(),menfeng,zhuangfeng:scorePick([0,1]),from:tsumo?null:(menfeng+scorePick([1,2,3]))%4,
      lizhi,yifa:!!(lizhi&&!kans&&!first&&Math.random()<0.1),lingshang:!!(lastAnkan&&!lizhi&&tsumo&&!first&&Math.random()<0.25),
      baopai:indicators(),fubaopai:lizhi?indicators():[],changbang:0,lizhibang:0};
    const scored=scoreHand(q);
    if(!scored||scored.result.damanguan) continue;
    if(first&&(scored.result.fanshu>4||scored.result.fu>40)) continue;
    return q;
  }
  return {hand:'m234567p22678s34s5',menfeng:topic==='dealer'?0:1,zhuangfeng:0,from:topic==='ron'?2:null,
    baopai:['z4'],fubaopai:[],changbang:0,lizhibang:0};
}

// 只解释引擎给出的拆法，不以自己计算的番符替代引擎判分。+! =! -! 是荣和，_! 是自摸。
function scoreFu(q,form,closed){
  if(form.length===7) return {fu:25,parts:['七对子固定 25 符，不进位']};
  if(form.length!==5) return null;
  let sum=20, concealed=0;
  const parts=['底符 20'];
  function add(label,n){sum+=n;parts.push(`${label} +${n}`)}
  const pair=form[0], name=tname(fromKoba(pair.slice(0,2)));
  if(pair[0]==='z'){
    if(+pair[1]>=5) add(`${name}雀头`,2);
    if(+pair[1]===q.zhuangfeng+1) add('场风雀头',2);
    if(+pair[1]===q.menfeng+1) add('自风雀头',2);
  }
  if(pair.includes('!')) add('单骑',2);
  for(const group of form.slice(1)){
    const ds=group.match(/\d/g), tileName=tname(fromKoba(group.slice(0,2)));
    if(ds[0]===ds[1]){
      const open=/[+=-]/.test(group),kan=ds.length===4,terminal=/[z19]/.test(group);
      if(!open) concealed++;
      const label=/[+=-]!/.test(group)?'荣和成刻按明刻':(open?'明':'暗')+(kan?'杠':'刻');
      add(`${tileName}${label}`,2*(terminal?2:1)*(open?1:2)*(kan?4:1));
    }else if(group.includes('!')){
      const win=group[group.indexOf('!')-2];
      if(win===ds[1]) add('嵌张',2);
      else if((ds[0]==='1'&&win==='3')||(ds[2]==='9'&&win==='7')) add('边张',2);
      else parts.push('两面 +0');
    }
  }
  const pinfu=closed&&sum===20;
  if(q.from==null){if(pinfu) parts.push('平和自摸不加符');else add('自摸',2)}
  else if(closed) add('门清荣和',10);
  else if(sum===20) add('副露荣和最低 30 符',10);
  const fu=Math.ceil(sum/10)*10;
  parts.push(sum===fu?`合计 ${fu} 符`:`${sum} 符向上进位到 ${fu} 符`);
  return {fu,parts,pinfu,concealed};
}
function bestScoreForm(q,scored){
  const {result:r,forms,closed}=scored;
  if(r.damanguan) return null;
  const has=name=>r.hupai.some(y=>y.name===name);
  for(const form of forms){
    const info=scoreFu(q,form,closed);
    if(!info||info.fu!==r.fu||!!info.pinfu!==has('平和')||!!(info.concealed>=3)!==has('三暗刻')) continue;
    if(form.length===5){
      const groups=form.slice(1).map(g=>g[0]+g.match(/\d/g).join(''));
      const seq=groups.filter(g=>g[1]!==g[2]);
      const doubles=seq.length-new Set(seq).size;
      if((has('一盃口')&&doubles<1)||(has('二盃口')&&doubles<2)||(has('対々和')&&seq.length)) continue;
      if(has('三色同順')&&!seq.some(g=>['m','p','s'].every(s=>seq.includes(s+g.slice(1))))) continue;
      if(has('一気通貫')&&!seq.some(g=>['123','456','789'].every(n=>seq.includes(g[0]+n)))) continue;
      if((has('混全帯幺九')||has('純全帯幺九'))&&!form.every(g=>/[z19]/.test(g))) continue;
    }
    return {...info,form};
  }
  return null;
}
function scoreBase(r){
  const n=r.fanshu;
  if(r.damanguan) return [8000*r.damanguan,r.damanguan===1?'役满':`${r.damanguan} 倍役满`];
  if(n>=13) return [8000,'累计役满'];
  if(n>=11) return [6000,'三倍满'];
  if(n>=8) return [4000,'倍满'];
  if(n>=6) return [3000,'跳满'];
  const raw=r.fu*2**(n+2);
  return n>=5||raw>=2000?[2000,'满贯']:[raw,''];
}
function scorePayers(q,r){
  const make=(l,label,factor)=>({l,label,factor,value:-r.fenpei[l]});
  // 包牌时按引擎实际分摊列出付款人，不能按普通自摸均摊。
  if(r.hupai.some(y=>y.baojia)) return r.fenpei.flatMap((p,l)=>p<0?[make(l,scoreWind(l)+'家付',null)]:[]);
  if(q.from!=null) return [make(q.from,'放铳者付',q.menfeng===0?6:4)];
  if(q.menfeng===0) return [make(1,'每家付',2)];
  return [make(q.menfeng===1?2:1,'另两子家各付',1),make(0,'庄家付',2)];
}
function scoreFields(q,r,level){
  if(level===2||r.damanguan) return scorePayers(q,r).map(x=>({...x,topic:scoreKind(q)}));
  const fields=[{label:'总番数',value:r.fanshu,topic:'han'}];
  if(level===1) fields.push({label:'总符数',value:r.fu,topic:'fu'});
  return fields;
}
function scoreExplanation(q,scored){
  const r=scored.result,[basePoint,limit]=scoreBase(r), lines=[];
  const yaku=[],bonus=[];
  const reasons={
    '断幺九':'全是 2 到 8 的数牌','七対子':'七组不同的对子','対々和':'四组刻子或杠',
    '一盃口':'门清，两组相同的顺子','二盃口':'门清，两对相同的顺子','三色同順':'三门都有相同顺子',
    '一気通貫':'同一门有 123、456、789','混一色':'一种数牌加字牌','清一色':'只有一种数牌',
    '三暗刻':'三组暗刻或暗杠','一発':'立直后一巡内无人鸣牌或开杠','ダブル立直':'首巡无人鸣牌即立直',
    '海底摸月':'最后一张自摸','河底撈魚':'最后一打荣和','嶺上開花':'杠后补牌自摸','槍槓':'荣和他家加杠的牌',
    '天和':'庄家起手和牌','地和':'无人鸣牌，子家第一摸和牌'
  };
  for(const y of r.hupai){
    if(y.name.endsWith('ドラ')) bonus.push(`${YAKU_ZH[y.name]} ${y.fanshu} 番`);
    else{
      const value=typeof y.fanshu==='string'?(y.fanshu.length>1?'双倍役满':'役满'):y.fanshu+' 番';
      const reason=reasons[y.name]||(/^(場風|自風|翻牌) /.test(y.name)?'刻子或杠':'');
      yaku.push(`${fmtYakuItem(y)} ${value}${reason?'（'+reason+'）':''}`);
    }
  }
  lines.push(['役种',yaku.join(' · ')]);
  if(r.hupai.some(y=>y.name==='平和')) lines.push(['平和','门清、四顺子、非役牌雀头、两面听。']);
  for(const y of r.hupai.filter(y=>y.baojia)){
    const seat=scoreWind((q.menfeng+'_+=-'.indexOf(y.baojia))%4);
    lines.push(['包牌',`${seat}家打出的牌促成${fmtYakuItem(y)}，该役满${q.from==null||seat===scoreWind(q.from)?'由其全付':'由其与放铳者各付一半'}。`]);
  }
  const tiles=Array.from(q.hand.matchAll(/([mpsz])([\d+=-]+)/g)).flatMap(([,s,ds])=>
    ds.match(/\d/g).map(d=>base(fromKoba(s+d))));
  const indicators=inds=>(inds||[]).map(k=>{
    const dora=nextDora(fromKoba(k)),n=tiles.filter(t=>t===dora).length;
    return `${tname(fromKoba(k))}→${tname(dora)} ×${n}`;
  }).join('、');
  lines.push(['宝牌',r.damanguan?'役满不另计宝牌':`${indicators(q.baopai)}${q.fubaopai?.length?'；里 '+indicators(q.fubaopai):''}。${bonus.join(' · ')||'没有宝牌加番'}`]);
  const info=bestScoreForm(q,scored);
  if(scored.forms.length>1){
    const shape=info?.form.map(g=>g[0]==='z'?tname(fromKoba(g.slice(0,2))).repeat(g.match(/\d/g).length):g.match(/\d/g).join('')+NAME_SUIT[g[0]]).join(' ');
    lines.push(['拆法',`共 ${scored.forms.length} 种，取和牌点数最高者${shape?'，'+shape:''}`]);
  }
  lines.push(['符数',r.damanguan?'役满不计算符':info?info.parts.join('，'):`按引擎最高点拆法计 ${r.fu} 符`]);
  const calc=!r.damanguan&&r.fanshu<5?`${r.fu} × 2^(${r.fanshu}+2) = ${r.fu*2**(r.fanshu+2)}，`:'';
  lines.push(['基本点',`${calc}${limit?limit+'，基本点 '+basePoint:'未满贯，不切上'}`]);
  for(const p of scorePayers(q,r)){
    const extra=q.changbang*(q.from==null?100:300);
    const raw=basePoint*p.factor,up=Math.ceil(raw/100)*100;
    lines.push([p.label,p.factor?`${basePoint} × ${p.factor} = ${raw}${raw===up?'':'，进位到 '+up}${extra?'，加本场 '+extra+' = '+p.value:''} 点`:`包牌，按实际责任分摊（含本场）${p.value} 点`]);
  }
  lines.push(['合计',`各家共付 ${r.defen+q.changbang*300} 点。${q.lizhibang?'另领供托 '+q.lizhibang*1000+' 点，供托不由付款人支付。':'无供托。'}`]);
  return lines;
}

// AI 已结算的和牌只读取一次。多家荣和时本场、供托只归第一家，不能用结算后的桌面棒数。
function aiScoreQuiz(S,hu){
  const g=S.game,m=g._model,l=hu.l,tsumo=hu.baojia==null;
  const sticks=hu.fenpei.reduce((a,b)=>a+b,0);
  const q={hand:hu.shoupai,menfeng:l,zhuangfeng:m.zhuangfeng,from:hu.baojia,
    baopai:[...m.shan.baopai],fubaopai:hu.fubaopai||[],lizhi:g._lizhi[l],yifa:g._yifa[l],
    lingshang:g._hule_option==='lingshang',qianggang:g._hule_option==='qianggang',
    haidi:m.shan.paishu||g._hule_option==='lingshang'?0:tsumo?1:2,
    tianhu:g._diyizimo&&tsumo?(l===0?1:2):0,
    changbang:(hu.fenpei[l]-hu.defen-sticks)/300,lizhibang:sticks/1000};
  // 题目读取实际日志对应的得分与分摊，不回写牌局状态，也不再驱动引擎。
  const scored=scoreHand(q);
  if(!scored) return null;
  scored.result=hu;
  return makeScoreRound(q,2,scored);
}
function makeScoreRound(q,level,scored=scoreHand(q)){
  if(!scored) return null;
  const fields=scoreFields(q,scored.result,level);
  return {q,scored,level,fields,values:fields.map(()=>''),idx:0,done:false};
}
function activeScore(){return mode==='score'?scoreRound:mode==='ai'?aiSession?.scoreQuiz:null}
function newScoreRound(topic,first=false){
  if(topic==='review'){
    // 顺序轮换，不泄露错因，答对后自动移出。
    const list=scoreBook.misses;
    let index=list.findIndex(x=>x.id===scoreRound?.id)+1;
    while(list.length){
      index%=list.length;
      const item=list[index];
      try{
        const round=makeScoreRound(item.q,item.level);
        if(round){round.id=item.id;return round}
      }catch{} // 跳过本机损坏的牌码
      list.splice(index,1);
    }
    scoreFilter=topic='all';
  }
  const level=topic==='han'?0:topic==='fu'?1:topic==='all'?scoreBook.level:2;
  return makeScoreRound(generateScore(topic,first),level);
}
function checkScore(round){
  if(round.done) return false;
  const empty=round.values.indexOf('');
  if(empty>=0){round.idx=empty;return false}
  round.done=true;
  const {q,fields,level,values}=round;
  const wrong=fields.filter((f,i)=>+values[i]!==f.value);
  round.correct=!wrong.length;
  scoreBook.tries++;
  if(round.correct) scoreBook.ok++;
  for(const f of fields){
    const stats=scoreBook.weak[f.topic]??={tries:0,errors:0};
    stats.tries++;
    if(wrong.includes(f)) stats.errors++;
  }
  const id=round.id||JSON.stringify([level,q]);
  scoreBook.misses=scoreBook.misses.filter(x=>x.id!==id);
  if(wrong.length) scoreBook.misses.push({id,q,level});
  scoreBook.misses=scoreBook.misses.slice(-100);
  saveScore();return true;
}
function scoreNext(){
  if(mode==='ai'){
    // 即使连按也只退出问答，不触发下一局或再次结算。
    if(!aiSession?.scoreQuiz) return;
    aiSession.scoreQuiz=null;cardOpen=true;renderAll();return;
  }
  scoreRound=newScoreRound(scoreFilter);renderScore();
}
function scoreButton(label,click,cls=''){
  const b=h('button',cls,label);b.type='button';b.onclick=click;return b;
}
function scoreAction(key){
  const round=activeScore();
  if(!round||round.done) return;
  const {values,idx,fields}=round;
  const note=document.getElementById('score-note');
  if(note){note.textContent=note.dataset.hint;note.classList.remove('sc-miss')}
  if(key==='submit'){
    if(checkScore(round)){renderScore();return}
    note.textContent='请填写'+fields[round.idx].label;note.classList.add('sc-miss');
  }else if(key==='erase') values[idx]=values[idx].slice(0,-1);
  else if(key==='switch') round.idx=(idx+1)%fields.length;
  else if(/^\d{1,2}$/.test(key)) values[idx]=(values[idx]+key).replace(/^0+(?=\d)/,'').slice(0,6);
  updateScoreFields(round);
}
function scoreKeydown(e){
  if(document.querySelector('.sc-topics')){
    if(e.key==='Escape') renderScore();
    return;
  }
  if(e.target.tagName==='BUTTON'&&e.key==='Enter'&&!e.target.closest('.sc-input')) return;
  const round=activeScore();
  if(e.key==='Escape'&&mode==='ai') scoreNext();
  else if(e.key==='Enter') round.done?scoreNext():scoreAction('submit');
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft') scoreAction('switch');
  else if(e.key==='Backspace') scoreAction('erase');
  else if(/^\d$/.test(e.key)) scoreAction(e.key);
  else return;
  e.preventDefault();
}
function updateScoreFields(round){
  document.querySelectorAll('.score-field').forEach((el,i)=>{
    el.setAttribute('aria-pressed',round.idx===i);
    el.querySelector('b').textContent=round.values[i]||'—';
  });
}
function scoreBoard(round){
  const {q,scored}=round,tsumo=q.from==null;
  const sp=window.KobalabMajiang.Majiang.Shoupai.fromString(q.hand);
  const {hand,draw}=parseKobaShoupai(sp);
  const board=h('div','sc-board');
  const flags=[scored.closed?'门清':'副露',q.lizhi===2?'双立直':q.lizhi?'立直':'未立直',q.yifa&&'一发',
    q.haidi===1&&'最后一摸',q.haidi===2&&'最后一打',q.lingshang&&'岭上摸牌',q.qianggang&&'抢杠',
    q.tianhu&&'首巡无人鸣牌 · 第一摸'].filter(Boolean);
  const top=h('div','sc-line');
  top.append(h('b',null,`${scoreWind(q.zhuangfeng)}场 · 自风${scoreWind(q.menfeng)}（${q.menfeng?'子家':'庄家'}）`),
    h('strong',null,tsumo?'自摸':'荣和 · '+scoreWind(q.from)+'家放铳'));
  board.append(top,h('div','sc-flags',flags.join(' · ')));
  const tiles=h('div','sc-tiles');
  // 不沿用上一张牌桌的宝牌高亮，也不提前标出本题宝牌。
  const face=t=>tile(t,'in').cloneNode(true);
  hand.forEach(t=>tiles.append(face(t)));
  const win=h('span','sc-win');win.append(face(draw));tiles.append(win);
  board.append(tiles);
  if(sp._fulou.length){
    const groups=h('div','sc-melds');
    for(const meld of sp._fulou){
      const group=h('span','sc-strip'),ds=meld.match(/\d/g);
      const kind=ds.length===4?(/[+=-]/.test(meld)?'明杠':'暗杠'):kobaNorm(meld.slice(0,2))===kobaNorm(meld[0]+ds[1])?'碰':'吃';
      const source=parseKobaMeld(meld).f;
      group.append(h('small',null,source?kind+'·'+scoreWind((q.menfeng+source)%4):kind));
      ds.forEach(d=>group.append(face(fromKoba(meld[0]+d))));groups.append(group);
    }
    board.append(groups);
  }
  const row=h('div','sc-indicators');
  for(const [label,inds] of [['宝牌指示',q.baopai],['里宝指示',q.fubaopai]]){
    if(!inds?.length) continue;
    const set=h('span','sc-strip');set.append(h('small',null,label));
    inds.forEach(k=>set.append(face(fromKoba(k))));row.append(set);
  }
  board.append(row,h('div','sc-rule',`含 ${q.changbang} 本场 · 不含 ${q.lizhibang} 根供托`));
  return board;
}
function scoreAnswer(round){
  const panel=h('div','sc-input');
  const fields=h('div','sc-fields');
  round.fields.forEach((f,i)=>{
    const b=scoreButton('',()=>{round.idx=i;updateScoreFields(round)},'score-field');
    b.append(h('span',null,f.label),h('b'));fields.append(b);
  });
  const note=h('div','sc-note',round.level===2?'按各家实际支付填写，分别进位到百点':round.level===1?'番数含宝牌 · 填进位后的符数':'填总番数，含赤牌、宝牌和里宝');
  note.dataset.hint=note.textContent;note.id='score-note';note.setAttribute('aria-live','polite');
  const pad=h('div','sc-pad');
  for(const k of ['1','2','3','4','5','6','7','8','9',round.level===2?'00':'换栏','0','⌫']){
    const key=k==='⌫'?'erase':k==='换栏'?'switch':k;
    const b=scoreButton(k,()=>scoreAction(key));b.dataset.digit=key;
    if(k==='换栏'&&round.fields.length===1){b.textContent='清空';b.onclick=()=>{round.values[0]='';updateScoreFields(round)}}
    pad.append(b);
  }
  const submit=scoreButton('提交答案',()=>scoreAction('submit'),'sc-primary'); submit.id='score-submit';
  panel.append(fields,note,pad,submit);return panel;
}
function scoreReview(round){
  const {q,scored,correct}=round,r=scored.result;
  const panel=h('div','sc-review');
  const headline=h('div','sc-line');
  headline.append(h('strong',correct?'sc-pass':'sc-miss',correct?'回答正确':'已存入错题'),
    h('b',null,r.damanguan?scoreBase(r)[1]:`${r.fanshu} 番 ${r.fu} 符 · ${r.defen} 点${q.changbang?'（本体）':''}`));
  panel.append(headline);
  round.fields.forEach((f,i)=>{
    const entered=+round.values[i];
    if(f.value!==entered){
      const delta=entered-f.value,unit=f.topic==='han'?'番':f.topic==='fu'?'符':'点';
      panel.append(h('div','sc-miss',`${f.label}：你填 ${entered}，应为 ${f.value}（${delta>0?'多':'少'} ${Math.abs(delta)} ${unit}）`));
    }
  });
  for(const [title,text] of scoreExplanation(q,scored)){
    const line=h('div','sc-explain');line.append(h('b',null,title),h('span',null,text));panel.append(line);
  }
  return panel;
}
function scoreMenu(){
  const panel=h('div','sc-topics');
  panel.append(h('b',null,'针对练习'),h('p',null,'答错次数多的项目排在前面。选择专项后自动切换难度。'));
  const topics=Object.keys(scoreTopics).sort((a,b)=>(scoreBook.weak[b]?.errors||0)-(scoreBook.weak[a]?.errors||0));
  for(const key of ['all',...topics]){
    const stats=scoreBook.weak[key]||{tries:0,errors:0};
    const b=scoreButton(scoreTopics[key]||'综合随机',()=>{scoreFilter=key;scoreNext()});
    b.dataset.topic=key;
    b.append(h('span',null,key==='all'?'全部牌型':`${stats.errors} 错 / ${stats.tries} 栏`));panel.append(b);
  }
  panel.append(h('p',null,'错题自动保存在本机，最多 100 题，重练答对后移出。'),scoreButton('返回本题',renderScore));
  return panel;
}
function renderScore(){
  const room=document.getElementById('score-room'),round=activeScore(),ai=mode==='ai';
  room.replaceChildren();
  const nav=h('div','sc-nav');nav.append(h('b',null,ai?'实战算点':'算点训练'));
  if(ai) nav.append(scoreButton(round.done?'查看结算':'跳过算点',scoreNext,'sc-skip'));
  else nav.append(scoreButton('错题本',()=>setMode('cuoti')),scoreButton('AI 实战',()=>setMode('ai')));
  const body=h('div','sc-body');room.append(nav,body);
  const content=h('div','sc-content');body.append(content);
  if(!ai){
    const levels=h('div','sc-levels');
    scoreLevels.forEach((text,i)=>{
      const b=scoreButton(text,()=>{
        scoreBook.level=i;saveScore();scoreFilter='all';
        scoreRound=round.done||round.id?newScoreRound('all'):makeScoreRound(round.q,i);renderScore();
      });
      b.setAttribute('aria-pressed',round.level===i);levels.append(b);
    });content.append(levels);
    const tools=h('div','sc-tools');
    const misses=scoreButton(`错题重练 ${scoreBook.misses.length}`,()=>{scoreFilter='review';scoreNext()});
    misses.id='score-retry';misses.disabled=!scoreBook.misses.length;misses.setAttribute('aria-pressed',scoreFilter==='review');
    const focus=scoreButton(scoreTopics[scoreFilter]||'薄弱专项',()=>{content.replaceChildren(scoreMenu());body.scrollTop=0});focus.id='score-focus';
    tools.append(h('span',null,`答对 ${scoreBook.ok} / ${scoreBook.tries}`),focus,misses);
    content.append(tools);
  }
  const grid=h('div','sc-grid');content.append(grid);
  grid.append(scoreBoard(round),round.done?scoreReview(round):scoreAnswer(round));
  const foot=h('div','sc-foot');
  foot.append(h('span',null,scoreSaveFailed?'本机保存失败，请检查存储空间':ai?'只练习，不改变牌局得点':'四人日麻 · 不切上满贯'));
  const nextBtn=scoreButton(ai?(round.done?'查看结算':'跳过，查看结算'):(round.done?'下一题 →':'换一题'),scoreNext,round.done?'sc-primary':'');
  nextBtn.id='score-next';foot.append(nextBtn);content.append(foot);
  updateScoreFields(round);
  if(round.done&&grid.offsetHeight) body.scrollTop=Math.max(0,grid.offsetTop-content.offsetTop);
}
