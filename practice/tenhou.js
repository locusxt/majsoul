(() => {
  'use strict';

  const { Majiang, AI: KobaAI } = window.KobalabMajiang || {};
  const FILE = { E: 'Ton', S: 'Nan', W: 'Shaa', N: 'Pei', P: 'Haku', F: 'Hatsu', C: 'Chun' };
  const SUITF = { m: 'Man', p: 'Pin', s: 'Sou' };
  const NAME_SUIT = { m: '万', p: '筒', s: '索' };
  const NAME_HON = { E: '东', S: '南', W: '西', N: '北', P: '白', F: '发', C: '中' };
  const EFF_ORDER = [...[...'mps'].flatMap(s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => n + s)), ...'ESWNPFC'];
  const EFF_IDX = Object.fromEntries(EFF_ORDER.map((t, i) => [t, i]));
  const KOBA_Z = { E: 'z1', S: 'z2', W: 'z3', N: 'z4', P: 'z5', F: 'z6', C: 'z7' };
  const KOBA_HON = { z1: 'E', z2: 'S', z3: 'W', z4: 'N', z5: 'P', z6: 'F', z7: 'C' };
  const REL_LABEL = ['自家', '下家', '对家', '上家'];
  const WIND_CHAR = ['东', '南', '西', '北'];
  const YAKU_ZH = {
    '門前清自摸和': '门清自摸', '立直': '立直', 'ダブル立直': '双立直', '一発': '一发', '平和': '平和',
    '断幺九': '断幺九', '一盃口': '一杯口', '二盃口': '两杯口', '七対子': '七对子', '三色同順': '三色同顺',
    '一気通貫': '一气通贯', '混全帯幺九': '混全带幺九', '純全帯幺九': '纯全带幺九', '対々和': '对对和',
    '三暗刻': '三暗刻', '三槓子': '三杠子', '三色同刻': '三色同刻', '混老頭': '混老头', '小三元': '小三元',
    '混一色': '混一色', '清一色': '清一色', '海底摸月': '海底摸月', '河底撈魚': '河底捞鱼',
    '嶺上開花': '岭上开花', '槍槓': '抢杠', 'ドラ': '宝牌', '赤ドラ': '赤宝牌', '裏ドラ': '里宝牌',
    '場風 東': '场风 东', '場風 南': '场风 南', '場風 西': '场风 西', '場風 北': '场风 北',
    '自風 東': '自风 东', '自風 南': '自风 南', '自風 西': '自风 西', '自風 北': '自风 北',
    '翻牌 白': '役牌 白', '翻牌 發': '役牌 发', '翻牌 中': '役牌 中',
    '国士無双': '国士无双', '国士無双十三面': '国士无双十三面', '四暗刻': '四暗刻', '四暗刻単騎': '四暗刻单骑',
    '大三元': '大三元', '字一色': '字一色', '小四喜': '小四喜', '大四喜': '大四喜', '緑一色': '绿一色',
    '清老頭': '清老头', '四槓子': '四杠子', '九蓮宝燈': '九莲宝灯', '純正九蓮宝燈': '纯正九莲宝灯',
    '天和': '天和', '地和': '地和'
  };
  const PINGJU_ZH = {
    '荒牌平局': '荒牌流局', '九種九牌': '九种九牌', '四家立直': '四家立直',
    '四風連打': '四风连打', '四開槓': '四开杠', '三家和': '三家和', '流し満貫': '流局满贯'
  };

  const MIAI_MODEL_SHA256 = '18fcb4e40aab77cb4d652614c27719f87ad446c97b5a6a218fa3cb1c30ef6a69';
  const MIAI_BOTS = {
    C: { label: '天凤避四', short: '避四C', desc: '重罚四位 (1:1:3)' },
    B: { label: '均衡顺位', short: '均衡B', desc: '等距顺位' },
    A: { label: '进攻争一', short: '争一A', desc: '重奖一位' }
  };
  const MIAI_PREWARM_FILES = [
    './miai/table_worker.js', './miai/opfs_cache.js', './miai/safetensors.js',
    './miai/webgpu_backend.js', './miai/mikiri.mjs', './miai/mikiri.wasm',
    './miai/mikiri_v1.wgsl', './miai/mikiri.json'
  ];

  // 官方天凤四麻 21 级段级位、四级段位桌别与 R 值体系（对齐 tenhou.net/man/#DAN, #LOBBY, #RATING）
  const DAN_LIST = [
    '新人', '9级', '8级', '7级', '6级', '5级', '4级', '3级', '2级', '1级',
    '初段', '二段', '三段', '四段', '五段', '六段', '七段', '八段', '九段', '十段', '天凤'
  ];
  const DAN_NEED_PT = [
    20, 20, 20, 20, 40, 60, 80, 100, 100, 100,
    400, 800, 1200, 1600, 2000, 2400, 2800, 3200, 3600, 4000, 0
  ];
  const LOBBY_ORDER = ['ippan', 'joukyu', 'tokujou', 'houou'];
  const TENHOU_LOBBIES = {
    ippan: {
      id: 'ippan', name: '一般桌', short: '般',
      eastPt: [20, 10, 0], southPt: [30, 15, 0],
      reqText: '四段且R1800以下',
      canEnter: pf => !(pf.danIdx >= 13 && pf.rate >= 1800)
    },
    joukyu: {
      id: 'joukyu', name: '上级桌', short: '上',
      eastPt: [40, 10, 0], southPt: [60, 15, 0],
      reqText: '1级以上（七段R2000以下）',
      canEnter: pf => pf.danIdx >= 9 && !(pf.danIdx >= 16 && pf.rate >= 2000)
    },
    tokujou: {
      id: 'tokujou', name: '特上桌', short: '特',
      eastPt: [50, 20, 0], southPt: [75, 30, 0],
      reqText: '四段且R1800以上',
      canEnter: pf => pf.danIdx >= 13 && pf.rate >= 1800
    },
    houou: {
      id: 'houou', name: '凤凰桌', short: '凤',
      eastPt: [60, 30, 0], southPt: [90, 45, 0],
      reqText: '七段且R2000以上',
      canEnter: pf => pf.danIdx >= 16 && pf.rate >= 2000
    }
  };
  const AI_ROSTER_BY_LOBBY = {
    ippan: [
      { name: '东场新手', danIdx: 0, rate: 1482, matches: 6 },
      { name: '小顺子', danIdx: 1, rate: 1495, matches: 14 },
      { name: '断幺练习', danIdx: 2, rate: 1518, matches: 22 },
      { name: '南风小卒', danIdx: 3, rate: 1540, matches: 35 },
      { name: '摸听学徒', danIdx: 4, rate: 1562, matches: 48 },
      { name: '白发中', danIdx: 5, rate: 1585, matches: 64 },
      { name: 'Kaze', danIdx: 6, rate: 1612, matches: 86 },
      { name: '碰碰和', danIdx: 7, rate: 1638, matches: 110 },
      { name: 'Rin', danIdx: 8, rate: 1665, matches: 142 },
      { name: '平胡小子', danIdx: 11, rate: 1732, matches: 215 }
    ],
    joukyu: [
      { name: '一步之遥', danIdx: 9, rate: 1625, matches: 120 },
      { name: '东场速攻', danIdx: 10, rate: 1658, matches: 165 },
      { name: '门清默听派', danIdx: 11, rate: 1692, matches: 210 },
      { name: '七对子大师', danIdx: 12, rate: 1742, matches: 268 },
      { name: '断幺九仙人', danIdx: 12, rate: 1818, matches: 295 },
      { name: 'Mina', danIdx: 13, rate: 1768, matches: 320 },
      { name: '清一色研究', danIdx: 14, rate: 1785, matches: 380 },
      { name: 'Ren', danIdx: 11, rate: 1715, matches: 235 },
      { name: '西入常客', danIdx: 13, rate: 1756, matches: 310 },
      { name: '立直即安牌', danIdx: 15, rate: 1892, matches: 420 }
    ],
    tokujou: [
      { name: '牌河读书人', danIdx: 13, rate: 1836, matches: 410 },
      { name: '南风知我意', danIdx: 14, rate: 1884, matches: 460 },
      { name: '一发入魂', danIdx: 14, rate: 1922, matches: 520 },
      { name: 'Hana', danIdx: 15, rate: 1948, matches: 580 },
      { name: '守备至上', danIdx: 15, rate: 1986, matches: 640 },
      { name: '避四研习', danIdx: 16, rate: 1974, matches: 710 },
      { name: 'Sato', danIdx: 16, rate: 2012, matches: 780 },
      { name: '清一色研究', danIdx: 15, rate: 1915, matches: 505 },
      { name: 'Taki', danIdx: 17, rate: 1988, matches: 860 },
      { name: '岭上听牌', danIdx: 14, rate: 1862, matches: 440 }
    ],
    houou: [
      { name: '海底摸月', danIdx: 16, rate: 2038, matches: 920 },
      { name: 'Kaze', danIdx: 17, rate: 2112, matches: 1180 },
      { name: 'Akira', danIdx: 17, rate: 2158, matches: 1340 },
      { name: '岭上开花', danIdx: 18, rate: 2216, matches: 1650 },
      { name: 'Sora', danIdx: 18, rate: 2248, matches: 1820 },
      { name: '牌效鬼才', danIdx: 17, rate: 2096, matches: 1090 },
      { name: '铁壁兜牌', danIdx: 18, rate: 2184, matches: 1520 },
      { name: 'Kai', danIdx: 19, rate: 2296, matches: 2300 },
      { name: '静水深流', danIdx: 16, rate: 2065, matches: 980 },
      { name: '终盘读取', danIdx: 17, rate: 2134, matches: 1260 }
    ]
  };
  const danName = idx => DAN_LIST[Math.max(0, Math.min(DAN_LIST.length - 1, idx | 0))] || '新人';
  const danNeedPt = idx => DAN_NEED_PT[Math.max(0, Math.min(DAN_NEED_PT.length - 1, idx | 0))] || 0;
  const danInitPt = idx => (idx < 10 || idx >= 20) ? 0 : (idx - 9) * 200;
  const danLoss4th = (mode, danIdx) => {
    if (danIdx <= 7 || danIdx >= 20) return 0;
    return (mode === 'east' ? -10 : -15) * (danIdx - 7);
  };
  const fmtRate = r => {
    const v = Number(r ?? 1500);
    return Number.isInteger(v) ? `R${v}` : `R${v.toFixed(2).replace(/0$/, '')}`;
  };
  const fmtRateDelta = d => {
    const v = Number(d || 0);
    const s = Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '');
    return v > 0 ? '+' + s : s;
  };
  function defaultProfile() {
    return { ver: 2, name: 'Yuzu', danIdx: 0, pt: 0, rate: 1500, matches: 0, maxDanIdx: 0, maxRate: 1500 };
  }
  function bestLobbyForProfile(pf) {
    const p = pf || defaultProfile();
    for (let i = LOBBY_ORDER.length - 1; i >= 0; i--) {
      const id = LOBBY_ORDER[i];
      if (TENHOU_LOBBIES[id].canEnter(p)) return id;
    }
    return 'ippan';
  }
  function resolveLobby(pf, wanted) {
    if (wanted && TENHOU_LOBBIES[wanted]?.canEnter(pf)) return wanted;
    return bestLobbyForProfile(pf);
  }
  function nextLobbyHint(pf) {
    if (pf.danIdx >= 16 && pf.rate >= 2000) return '已解锁最高级凤凰桌';
    if (pf.danIdx >= 13 && pf.rate >= 1800) return '七段且R2000解锁凤凰桌';
    if (pf.danIdx >= 9) return '四段且R1800解锁特上桌';
    return '升至1级解锁上级桌';
  }
  function pickMatchPlayers(profile, lobby = 'ippan') {
    const pool = (AI_ROSTER_BY_LOBBY[lobby] || AI_ROSTER_BY_LOBBY.ippan).slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const pf = profile || defaultProfile();
    const me = { name: pf.name || 'Yuzu', danIdx: pf.danIdx ?? 0, rate: pf.rate ?? 1500, matches: pf.matches ?? 0 };
    return [me, ...pool.slice(0, 3).map(p => ({ ...p }))];
  }
  function fallbackPlayers(lobby = 'ippan', pfOverride = null) {
    const pf = pfOverride || stats?.profile || defaultProfile();
    const pool = AI_ROSTER_BY_LOBBY[lobby] || AI_ROSTER_BY_LOBBY.ippan;
    return [{ name: pf.name, danIdx: pf.danIdx, rate: pf.rate, matches: pf.matches || 0 }, { ...pool[0] }, { ...pool[1] }, { ...pool[2] }];
  }
  function getPlayerInfo(list, pid, lobby = 'ippan') {
    const src = (Array.isArray(list) && list.length === 4) ? list : fallbackPlayers(lobby);
    return src[pid] || fallbackPlayers(lobby)[pid] || { name: 'Yuzu', danIdx: 0, rate: 1500, matches: 0 };
  }
  function calcRateDelta(rank, myRate, myMatches, players) {
    const avgR = Math.max(1500, players.reduce((s, p) => s + (p.rate ?? 1500), 0) / 4);
    const n = Math.max(0, myMatches | 0);
    const gameFactor = n < 400 ? (1 - n * 0.002) : 0.2;
    const baseRes = [30, 10, -10, -30][Math.max(0, Math.min(3, (rank || 1) - 1))];
    const rawDelta = gameFactor * (baseRes + (avgR - myRate) / 40);
    const newRate = Math.max(1000, Math.ceil((myRate + rawDelta) * 100 - 1e-9) / 100);
    return Number((newRate - myRate).toFixed(2));
  }
  function calcDanDelta(mode, lobby, rank, danIdx) {
    if (danIdx >= 20) return 0;
    const r = Math.max(0, Math.min(3, (rank || 1) - 1));
    if (r === 3) return danLoss4th(mode, danIdx);
    const lob = TENHOU_LOBBIES[lobby] || TENHOU_LOBBIES.ippan;
    return (mode === 'east' ? lob.eastPt : lob.southPt)[r];
  }
  function applyProfileProgression(profile, mode, lobby, rank, players) {
    const oldDanIdx = profile.danIdx | 0;
    const oldPt = profile.pt | 0;
    const oldRate = Number(profile.rate ?? 1500);
    const useLobby = TENHOU_LOBBIES[lobby] ? lobby : 'ippan';
    const ptDelta = calcDanDelta(mode, useLobby, rank, oldDanIdx);
    const rateDelta = calcRateDelta(rank, oldRate, profile.matches || 0, players);
    let danIdx = oldDanIdx;
    let pt = oldPt + ptDelta;
    if (danIdx < 20) {
      const need = danNeedPt(danIdx);
      if (pt >= need) {
        danIdx++;
        pt = danInitPt(danIdx);
      } else if (pt < 0) {
        if (danIdx >= 10) {
          danIdx--;
          pt = danInitPt(danIdx);
        } else {
          pt = 0;
        }
      }
    } else {
      pt = 0;
    }
    const rate = Number(Math.max(1000, oldRate + rateDelta).toFixed(2));
    profile.ver = 2;
    profile.danIdx = danIdx;
    profile.pt = pt;
    profile.rate = rate;
    profile.matches = (profile.matches || 0) + 1;
    profile.maxDanIdx = Math.max(profile.maxDanIdx ?? oldDanIdx, danIdx);
    profile.maxRate = Math.max(profile.maxRate ?? oldRate, rate);
    return {
      lobby: useLobby,
      oldDanIdx, newDanIdx: danIdx, oldPt, newPt: pt, ptDelta,
      oldRate, newRate: rate, rateDelta,
      promoted: danIdx > oldDanIdx, demoted: danIdx < oldDanIdx
    };
  }

  const KEYS = {
    active: 'mj-tenhou-active-v1',
    stats: 'mj-tenhou-stats-v1',
    history: 'mj-tenhou-history-v1',
    prefs: 'mj-tenhou-prefs-v1'
  };
  const MAX_HISTORY = 40;
  const TWO_TAP = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

  // ---------- 基础工具 ----------
  const base = t => String(t || '').replace(/r$/, '');
  const kobaNorm = p => p[0] + (p[1] === '0' ? '5' : p[1]);
  const effSort = (a, b) => (EFF_IDX[base(a)] ?? 99) - (EFF_IDX[base(b)] ?? 99) || (b.length - a.length);
  const toKoba = t => KOBA_Z[t] || (t.endsWith('r') ? t[1] + '0' : t[1] + t[0]);
  const fromKoba = p => p[0] === 'z' ? KOBA_HON[p] : (p[1] === '0' ? '5' + p[0] + 'r' : p[1] + p[0]);
  const tname = t => {
    const b = base(t);
    if (NAME_HON[b]) return NAME_HON[b];
    return (t.endsWith('r') ? '赤' : '') + b[0] + (NAME_SUIT[b[1]] || '');
  };
  const h = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const fmtP = p => p == null ? '—' : p >= 0.995 ? (p >= 1 ? '100%' : '99%') : p < 0.005 ? (p > 0 ? '<1%' : '0%') : Math.round(p * 100) + '%';
  const fmtPt = v => v == null ? '—' : ((v > 0 ? '+' : '') + v.toFixed(2));
  const fmtPtLoss = v => v == null ? '—' : (v < 0.005 ? '0.00' : v.toFixed(2));
  const fmtPct = (num, den) => den ? (num * 100 / den).toFixed(1) + '%' : '—';
  const fmtRating = avgLoss => avgLoss == null ? null : Number(Math.max(0, Math.min(100, 100 * Math.exp(-avgLoss * 3.2))).toFixed(1));
  const fmtSigned = n => n > 0 ? '+' + n : String(n);
  const fmtDate = ts => {
    const d = new Date(ts || Date.now());
    const pad = x => String(x).padStart(2, '0');
    return `${d.getMonth() + 1}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const nextDora = ind => {
    const b = base(ind), W = 'ESWN', D = 'PFC';
    if (W.includes(b)) return W[(W.indexOf(b) + 1) % 4];
    if (D.includes(b)) return D[(D.indexOf(b) + 1) % 3];
    return (+b[0] % 9 + 1) + b[1];
  };
  const concealedKan = code => /^[mpsz]\d{4}$/.test(code);
  const tile37FromStr = t => {
    if (!t) return -1;
    if (t === '5mr') return 34;
    if (t === '5pr') return 35;
    if (t === '5sr') return 36;
    const i = EFF_IDX[base(t)];
    return i == null ? -1 : i;
  };
  const fmtYaku = x => {
    const nm = YAKU_ZH[x.name] || x.name;
    return (x.name === 'ドラ' || x.name === '赤ドラ' || x.name === '裏ドラ') ? `${nm}${x.fanshu}` : nm;
  };
  const limitTitle = hu => {
    if (hu.damanguan >= 2) return '双倍役满';
    if (hu.damanguan === 1) return '役满';
    const fan = hu.fanshu || 0, fu = hu.fu || 0;
    if (fan >= 13) return '累计役满';
    if (fan >= 11) return '三倍满';
    if (fan >= 8) return '倍满';
    if (fan >= 6) return '跳满';
    if (fan >= 5 || (fan === 4 && fu >= 40) || (fan === 3 && fu >= 70)) return '满贯';
    return `${fu ? fu + '符' : ''}${fan}番`;
  };
  const parseYakuEntry = x => {
    const nm = YAKU_ZH[x.name] || x.name;
    const isYk = typeof x.fanshu === 'string' && x.fanshu.includes('*');
    const fanTxt = isYk ? (x.fanshu.length >= 2 ? '双倍役满' : '役满') : `${x.fanshu}番`;
    return { name: nm, fanTxt };
  };
  const roundLabel = (zf, jushu, cb) => `${WIND_CHAR[zf] || '西'}${jushu + 1}局${cb ? cb + '本場' : ''}`;
  const clone = v => JSON.parse(JSON.stringify(v));
  const readJson = (k, fb) => {
    try { const raw = localStorage.getItem(k); return raw ? (JSON.parse(raw) || fb) : fb; }
    catch { return fb; }
  };
  const writeJson = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch { return false; }
  };

  function emptyBucket() {
    return {
      matches: 0, ranks: [0, 0, 0, 0], ptSum: 0,
      rounds: 0, wins: 0, dealIns: 0, riichis: 0, openRounds: 0,
      evalDecisions: 0, evalMatched: 0, evalClose: 0, evalBlunders: 0,
      ptLossSum: 0, ptLossCount: 0,
      discardTotal: 0, discardMatched: 0,
      callTotal: 0, callMatched: 0
    };
  }
  function loadStats() {
    const raw = readJson(KEYS.stats, null);
    if (!raw || !raw.all) return { all: emptyBucket(), east: emptyBucket(), south: emptyBucket(), profile: defaultProfile() };
    const all = { ...emptyBucket(), ...raw.all };
    const east = { ...emptyBucket(), ...raw.east };
    const south = { ...emptyBucket(), ...raw.south };
    if (raw.profile && raw.profile.ver === 2) {
      return { all, east, south, profile: { ...defaultProfile(), ...raw.profile, ver: 2, name: 'Yuzu' } };
    }
    // 旧版档案（无 ver:2）平滑迁移：从新人 0pt R1500 起步，按时间正序重放已完成历史对局
    const profile = defaultProfile();
    const hist = loadHistory().slice().sort((a, b) => (a.finishedAt || 0) - (b.finishedAt || 0));
    for (const m of hist) {
      const lob = TENHOU_LOBBIES[m.lobby] ? m.lobby : 'ippan';
      const pl = (Array.isArray(m.players) && m.players.length === 4) ? m.players : fallbackPlayers(lob, profile);
      applyProfileProgression(profile, m.mode === 'east' ? 'east' : 'south', lob, m.rank || 1, pl);
    }
    const nextStats = { all, east, south, profile };
    writeJson(KEYS.stats, nextStats);
    return nextStats;
  }
  function loadPrefs() {
    const raw = readJson(KEYS.prefs, {}) || {};
    return {
      mode: raw.mode === 'east' ? 'east' : 'south',
      bot: MIAI_BOTS[raw.bot] ? raw.bot : 'C',
      showTg: raw.showTg === true,
      fast: !!raw.fast,
      mat: raw.mat === 'green' ? 'green' : 'navy',
      landscape: !!raw.landscape
    };
  }

  // ---------- 牌面 / 副露 / 牌河解析 ----------
  function parseKobaMeld(mz) {
    const su = mz[0], sm = mz.match(/(\d)([\+\=\-])(\d)?/);
    if (!sm) {
      const ds = [...mz.slice(1)].sort((a, b) => (a === '0' ? -1 : 0) - (b === '0' ? -1 : 0)).map(d => fromKoba(su + d));
      if (ds.length === 4) return { t: ['back', ds[0], ds[1], 'back'], f: 0, ankan: true, kakan: false };
      return { t: ds, f: 0, ankan: false, kakan: false };
    }
    const f = { '+': 1, '=': 2, '-': 3 }[sm[2]];
    const called = fromKoba(su + sm[1]);
    const added = sm[3] ? fromKoba(su + sm[3]) : null;
    const rest = mz.replace(/\d[\+\=\-]\d?/, '').slice(1);
    return { t: [...[...rest].map(d => fromKoba(su + d)), called], f, ankan: false, kakan: !!added, added };
  }
  function parseKobaShoupai(sp) {
    const sp2 = sp.clone();
    let draw = null;
    if (sp2._zimo && sp2._zimo.length === 2) { draw = fromKoba(sp2._zimo); sp2.dapai(sp2._zimo); }
    const hand = [];
    for (const su of ['m', 'p', 's', 'z']) {
      const bp = sp2._bingpai[su];
      let red = su === 'z' ? 0 : bp[0];
      for (let n = 1; n < bp.length; n++) {
        for (let c = 0; c < bp[n]; c++) {
          if (n === 5 && red > 0) { red--; hand.push('5' + su + 'r'); }
          else hand.push(fromKoba(su + n));
        }
      }
    }
    hand.sort(effSort);
    return { hand, draw, melds: sp._fulou.map(parseKobaMeld) };
  }
  function parseKobaRiver(hePais) {
    const out = [];
    let rotPending = false;
    hePais.forEach(raw => {
      if (raw.includes('*')) rotPending = true;
      if (/[\+\=\-]$/.test(raw)) return;
      out.push({ t: fromKoba(raw.slice(0, 2)), tg: raw.includes('_'), r: rotPending });
      rotPending = false;
    });
    return out;
  }

  // ---------- MJAI 桥接与 Miai 解码 ----------
  function privatizeMjaiEvent(ev, viewerPid) {
    if (!ev) return ev;
    if (ev.type === 'start_kyoku') {
      return { ...ev, tehais: ev.tehais.map((hs, pid) => pid === viewerPid ? hs : hs.map(() => '?')) };
    }
    if (ev.type === 'tsumo' && ev.actor !== viewerPid) {
      return { type: 'tsumo', actor: ev.actor, pai: '?' };
    }
    return ev;
  }
  function kobaMeldToMjai(mc, actorPid, m) {
    const su = mc[0], actorWind = m.player_id.indexOf(actorPid);
    if (/^[mpsz]\d{4}$/.test(mc)) {
      return { type: 'ankan', actor: actorPid, consumed: [...mc.slice(1)].map(d => fromKoba(su + d)) };
    }
    if (/^[mpsz]\d{3}[\+\=\-]\d$/.test(mc)) {
      return { type: 'kakan', actor: actorPid, pai: fromKoba(su + mc.slice(-1)) };
    }
    const mm = mc.match(/^([mpsz])(\d*)(\d)([\+\=\-])(\d*)$/);
    if (!mm) return null;
    const pai = fromKoba(su + mm[3]);
    const consumed = [...(mm[2] + mm[5])].map(d => fromKoba(su + d));
    const targetPid = m.player_id[(actorWind + { '+': 1, '=': 2, '-': 3 }[mm[4]]) % 4];
    const type = consumed.length === 3 ? 'daiminkan' : (base(consumed[0]) !== base(pai) ? 'chi' : 'pon');
    return { type, actor: actorPid, target: targetPid, pai, consumed };
  }
  function matchKobaMeld(mjaiEv, list, actorPid, m) {
    if (!mjaiEv || !list?.length) return null;
    if (mjaiEv.type === 'kakan') {
      const want = mjaiEv.pai;
      return list.find(mc => /[\+\=\-]\d$/.test(mc) && fromKoba(mc[0] + mc.slice(-1)) === want)
        || list.find(mc => /[\+\=\-]\d$/.test(mc) && base(fromKoba(mc[0] + mc.slice(-1))) === base(want)) || null;
    }
    const wantSorted = (mjaiEv.consumed || []).slice().sort().join(',');
    for (const mc of list) {
      const cv = kobaMeldToMjai(mc, actorPid, m);
      if (cv && cv.type === mjaiEv.type && (cv.consumed || []).slice().sort().join(',') === wantSorted) return mc;
    }
    const wantBase = (mjaiEv.consumed || []).map(base).sort().join(',');
    for (const mc of list) {
      const cv = kobaMeldToMjai(mc, actorPid, m);
      if (cv && cv.type === mjaiEv.type && (cv.consumed || []).map(base).sort().join(',') === wantBase) return mc;
    }
    return null;
  }
  function mjaiActionKey(ev) {
    if (!ev) return 'none';
    if (ev.type === 'dahai') return 'd:' + ev.pai;
    if (ev.type === 'reach_dahai') return 'r:' + ev.pai;
    if (ev.type === 'none') return 'none';
    if (ev.type === 'hora') return 'hora';
    if (ev.type === 'ryukyoku') return 'kyushu';
    if (ev.type === 'chi' || ev.type === 'pon' || ev.type === 'daiminkan') {
      return ev.type + ':' + (ev.consumed || []).slice().sort().join(',');
    }
    if (ev.type === 'ankan') return 'ankan:' + base((ev.consumed || [])[0] || '');
    if (ev.type === 'kakan') return 'kakan:' + base(ev.pai || '');
    return ev.type;
  }
  function fmtMjaiAction(ev) {
    if (!ev || ev.type === 'none') return '跳过';
    if (ev.type === 'hora') return '和牌';
    if (ev.type === 'ryukyoku') return '九种流局';
    if (ev.type === 'reach_dahai') return `切${tname(ev.pai)}立直`;
    if (ev.type === 'dahai') return `切${tname(ev.pai)}`;
    if (ev.type === 'pon') return `碰${tname(ev.pai)}`;
    if (ev.type === 'daiminkan') return `杠${tname(ev.pai)}`;
    if (ev.type === 'ankan') return `暗杠${tname(base((ev.consumed || [])[0] || ''))}`;
    if (ev.type === 'kakan') return `加杠${tname(ev.pai)}`;
    if (ev.type === 'chi') return `吃${tname(ev.pai)}(${(ev.consumed || []).map(tname).join('')})`;
    return ev.type;
  }
  function aiTempConfig(danIdx = 16) {
    const d = Math.max(0, Math.min(20, Math.floor(Number(danIdx) || 0)));
    if (d >= 16) return { temp: 0, maxDrop: 0, minProb: 1, maxCands: 1 };
    if (d >= 13) return { temp: 0.85, maxDrop: 2.5, minProb: 0.03, maxCands: 3 };
    if (d >= 9) return { temp: 1.30, maxDrop: 3.5, minProb: 0.015, maxCands: 4 };
    return { temp: Number((1.85 - d * 0.03).toFixed(2)), maxDrop: 4.4, minProb: 0.008, maxCands: 5 };
  }
  function pickMiaiCandidate(res, danIdx = 16, rng = Math.random) {
    if (!res?.acted) return null;
    const rawBest = res.reply?.type === 'reach' && res.top_k?.[0]?.mjai
      ? res.top_k[0].mjai
      : (res.reply || res.top_k?.[0]?.mjai || null);
    const cfg = aiTempConfig(danIdx);
    const top = Array.isArray(res.top_k) ? res.top_k : [];
    if (cfg.temp <= 0 || !top.length) return rawBest;

    // 永远不错过明显和牌（避免低段 AI 离谱放过自摸/荣和）
    if (rawBest?.type === 'hora') return rawBest;
    const horaCand = top.find(c => c?.mjai?.type === 'hora' && (c.prob ?? 0) >= 0.45);
    if (horaCand) return horaCand.mjai;

    // 按动作语义去重，保留每种动作最高 logit 与合并概率
    const byKey = new Map();
    for (const c of top) {
      const ev = c?.mjai;
      if (!ev || ev.type === 'reach') continue;
      const key = mjaiActionKey(ev);
      const prev = byKey.get(key);
      const logit = Number.isFinite(c.logit) ? c.logit : -Infinity;
      const prob = Number.isFinite(c.prob) ? c.prob : 0;
      if (!prev) {
        byKey.set(key, { mjai: ev, logit, prob });
      } else {
        if (logit > prev.logit) { prev.logit = logit; prev.mjai = ev; }
        prev.prob += prob;
      }
    }
    const cands = [...byKey.values()].sort((a, b) => (b.logit - a.logit) || (b.prob - a.prob));
    if (!cands.length) return rawBest;
    const best = cands[0];
    if (cands.length === 1 || !Number.isFinite(best.logit)) return best.mjai;

    // 副露/跳过决策收紧阈值，防止低段 AI 乱碰乱吃成无役牌
    const isCallDecision = cands.some(c => c.mjai.type === 'none' || c.mjai.type === 'chi' || c.mjai.type === 'pon' || c.mjai.type === 'daiminkan');
    const allowDrop = isCallDecision ? cfg.maxDrop * 0.68 : cfg.maxDrop;
    const minP = isCallDecision ? Math.max(cfg.minProb, 0.025) : cfg.minProb;

    const pool = cands
      .filter((c, i) => i === 0 || (best.logit - c.logit <= allowDrop && c.prob >= minP))
      .slice(0, cfg.maxCands);
    if (pool.length <= 1) return best.mjai;

    const weights = pool.map(c => Math.exp((c.logit - best.logit) / cfg.temp));
    let sum = 0;
    for (const w of weights) sum += w;
    if (!(sum > 0) || !Number.isFinite(sum)) return best.mjai;
    let r = (typeof rng === 'function' ? rng() : Math.random()) * sum;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) return pool[i].mjai;
    }
    return pool[pool.length - 1].mjai;
  }
  function mjaiActionToKobaReply(res, g, l, danIdx = 16) {
    if (!res || !res.acted) return {};
    const m = g._model, actorPid = m.player_id[l];
    const st = g._status, isZimo = (st === 'zimo' || st === 'gangzimo');
    const mapEv = ev => {
      if (!ev || ev.type === 'none') return {};
      if (ev.type === 'hora') return (isZimo ? g.allow_hule() : g.allow_hule(l)) ? { hule: '-' } : {};
      if (ev.type === 'ryukyoku' && ev.reason === 'kyuushu') return (isZimo && g.allow_pingju()) ? { daopai: '-' } : {};
      if (ev.type === 'dahai' || ev.type === 'reach_dahai') {
        const legal = g.get_dapai() || [];
        if (!legal.length) return {};
        const kb = toKoba(ev.pai), wantTg = !!ev.tsumogiri;
        const code = (wantTg && legal.includes(kb + '_')) ? (kb + '_')
          : (!wantTg && legal.includes(kb)) ? kb
          : legal.includes(kb + '_') ? (kb + '_')
          : legal.includes(kb) ? kb
          : legal.find(x => kobaNorm(x.slice(0, 2)) === kobaNorm(kb))
          || legal[legal.length - 1];
        if (ev.type === 'reach_dahai') {
          const lz = g.allow_lizhi(), bare = code.replace(/_$/, '');
          if (Array.isArray(lz) && (lz.includes(code) || lz.includes(bare))) return { dapai: code + '*' };
        }
        return { dapai: code };
      }
      if (ev.type === 'chi') { const mc = matchKobaMeld(ev, g.get_chi_mianzi(l) || [], actorPid, m); return mc ? { fulou: mc } : {}; }
      if (ev.type === 'pon') { const mc = matchKobaMeld(ev, g.get_peng_mianzi(l) || [], actorPid, m); return mc ? { fulou: mc } : {}; }
      if (ev.type === 'daiminkan') { const mc = matchKobaMeld(ev, g.get_gang_mianzi(l) || [], actorPid, m); return mc ? { fulou: mc } : {}; }
      if (ev.type === 'ankan' || ev.type === 'kakan') { const mc = matchKobaMeld(ev, g.get_gang_mianzi() || [], actorPid, m); return mc ? { gang: mc } : {}; }
      return {};
    };
    let ev = pickMiaiCandidate(res, danIdx) || res.reply;
    if (ev?.type === 'reach' && res.top_k?.[0]?.mjai) ev = res.top_k[0].mjai;
    let rep = mapEv(ev);
    if (!Object.keys(rep).length && (isZimo || (st === 'fulou' && !g._gang))) {
      const legal = g.get_dapai() || [];
      for (const c of (res.top_k || [])) {
        if (c.mjai?.type === 'dahai' || c.mjai?.type === 'reach_dahai') {
          rep = mapEv(c.mjai);
          if (rep.dapai) break;
        }
      }
      if (!rep.dapai && legal.length) rep = { dapai: legal[legal.length - 1] };
    }
    return rep;
  }
  function decodeMiaiStep(res, ptPerUnit, valueSupport) {
    if (!res?.acted || !res.top_k?.length) return null;
    const top = res.top_k.slice();
    let vBase = null, entropy = 0, temp = null;
    const hasVal = Array.isArray(res.value_probs) && res.value_probs.length > 1 &&
      typeof res.temperature === 'number' && Number.isFinite(res.temperature);
    if (hasVal) {
      const bins = res.value_probs.length;
      const vMin = valueSupport?.length >= 2 ? valueSupport[0] : -6.0;
      const vMax = valueSupport?.length >= 2 ? valueSupport[1] : 9.0;
      const step = (vMax - vMin) / (bins - 1);
      let v = 0;
      for (let i = 0; i < bins; i++) v += res.value_probs[i] * (vMin + i * step);
      vBase = v; temp = res.temperature;
      let maxLogit = -Infinity;
      for (const c of top) if (c.logit > maxLogit) maxLogit = c.logit;
      let sumExp = 0;
      for (const c of top) sumExp += Math.exp(c.logit - maxLogit);
      const lse = maxLogit + Math.log(Math.max(sumExp, 1e-30));
      for (const c of top) { const lp = c.logit - lse; c._logp = lp; entropy -= Math.exp(lp) * lp; }
    }
    const scale = ptPerUnit || 40 / 3;
    for (const c of top) c._pt = hasVal ? (vBase + temp * (c._logp + entropy)) * scale : null;
    let pDealByTile37 = null;
    if (res.tile_danger?.probs) {
      const td = res.tile_danger, P = td.physical_tiles || 37, O = td.opponents || 3, C = td.classes || 7, pr = td.probs;
      if (pr.length >= P * O * C) {
        pDealByTile37 = new Float32Array(P);
        for (let t = 0; t < P; t++) {
          let surv = 1;
          for (let o = 0; o < O; o++) {
            const pRon = Math.max(0, Math.min(1, 1 - pr[(t * O + o) * C]));
            surv *= (1 - pRon);
          }
          pDealByTile37[t] = Math.max(0, Math.min(1, 1 - surv));
        }
      }
    }
    return { top, valuePt: vBase != null ? vBase * scale : null, pDealByTile37 };
  }
  function packMiaiDecision(decoded, chosenKey, chosenTile, bot) {
    if (!decoded?.top?.length) return null;
    const byKey = new Map();
    for (const c of decoded.top) {
      const ev = c.mjai; if (!ev) continue;
      const key = mjaiActionKey(ev);
      const cur = byKey.get(key) || { key, type: ev.type, pai: ev.pai || null, txt: fmtMjaiAction(ev), prob: 0, pt: null, deal: null };
      cur.prob += c.prob;
      if (c._pt != null && (cur.pt == null || c._pt > cur.pt)) cur.pt = c._pt;
      if (decoded.pDealByTile37 && ev.pai) {
        const t37 = tile37FromStr(ev.pai);
        if (t37 >= 0) cur.deal = decoded.pDealByTile37[t37];
      }
      byKey.set(key, cur);
    }
    const items = [...byKey.values()].sort((a, b) => (b.prob - a.prob) || ((b.pt ?? -1e9) - (a.pt ?? -1e9)));
    const best = items[0];
    let chosen = byKey.get(chosenKey);
    if (!chosen && (chosenKey.startsWith('d:') || chosenKey.startsWith('r:'))) {
      const pref = chosenKey.slice(0, 2), b = base(chosenKey.slice(2));
      chosen = byKey.get(pref + b);
    }
    const chosenProb = chosen ? chosen.prob : 0;
    const chosenPt = chosen ? chosen.pt : null;
    const ptLoss = (best?.pt != null && chosenPt != null) ? Math.max(0, best.pt - chosenPt) : null;
    const isMatch = !!best && (chosenKey === best.key || chosenProb >= best.prob - 1e-4);
    const isClose = isMatch || (ptLoss != null && ptLoss <= 0.05) || chosenProb >= 0.25;
    const isBlunder = !isMatch && chosenProb < 0.05 && (ptLoss == null || ptLoss >= 0.15);
    let dealProb = chosen?.deal ?? null;
    if (dealProb == null && decoded.pDealByTile37 && chosenTile) {
      const t37 = tile37FromStr(chosenTile);
      if (t37 >= 0) dealProb = decoded.pDealByTile37[t37];
    }
    const keep = items.filter((x, i) => i < 16 && (i < 5 || x.prob >= 0.005 || x.key === chosenKey));
    if (chosen && !keep.some(x => x.key === chosen.key)) keep.push(chosen);
    return {
      bot,
      bestKey: best?.key || '', bestTxt: best?.txt || '—', bestProb: best?.prob ?? 0, bestPt: best?.pt ?? null,
      chosenProb, chosenPt, ptLoss, isMatch, isClose, isBlunder, dealProb,
      top: keep.map(x => ({
        key: x.key, type: x.type, pai: x.pai, txt: x.txt,
        prob: Number(x.prob.toFixed(4)),
        pt: x.pt != null ? Number(x.pt.toFixed(3)) : null,
        deal: x.deal != null ? Number(x.deal.toFixed(4)) : null
      }))
    };
  }
  function computeMatchReviewStats(match) {
    let total = 0, evaluated = 0, matched = 0, close = 0, blunders = 0;
    let dTotal = 0, dMatch = 0, cTotal = 0, cMatch = 0;
    let ptLossSum = 0, ptLossCount = 0;
    for (const k of (match?.kyokus || [])) {
      for (const d of (k.decisions || [])) {
        total++;
        const ev = d.miai;
        if (!ev) continue;
        evaluated++;
        if (ev.isMatch) matched++;
        if (ev.isClose) close++;
        if (ev.isBlunder) blunders++;
        if (d.phase === 'call') { cTotal++; if (ev.isMatch) cMatch++; }
        else { dTotal++; if (ev.isMatch) dMatch++; }
        if (ev.ptLoss != null) { ptLossSum += ev.ptLoss; ptLossCount++; }
      }
    }
    const avgLoss = ptLossCount ? ptLossSum / ptLossCount : null;
    return {
      total, evaluated, matched, close, blunders,
      dTotal, dMatch, cTotal, cMatch, ptLossSum, ptLossCount,
      avgLoss,
      rating: fmtRating(avgLoss)
    };
  }

  // ---------- Miai WebGPU/WASM 单模型 4 座位共享运行时 ----------
  const miaiRuntime = {
    worker: null, status: 'idle', progress: 0, backend: null, error: null,
    nextId: 1, pending: new Map(),
    ptPerUnitMap: { A: 40 / 3, B: 95 / 6, C: 40 / 3, H: 40 / 3 },
    valueSupport: [-6.0, 9.0],
    configuredBot: null, configuredEast: null,
    get ready() { return this.status === 'ready' && !!this.worker; },
    ptPerUnit(bot = prefs.bot) { return this.ptPerUnitMap[bot] || 40 / 3; },
    ensureLoaded() {
      if (this.status === 'ready' || this.status === 'loading') return;
      if (typeof Worker === 'undefined') return;
      this.status = 'loading'; this.progress = 0; this.error = null;
      if (this.worker) { try { this.worker.terminate(); } catch {} this.worker = null; }
      try {
        const w = new Worker('./miai/table_worker.js', { type: 'module' });
        this.worker = w;
        w.addEventListener('message', ev => {
          const msg = ev.data; if (!msg) return;
          if (msg.kind === 'progress') {
            const pct = msg.total ? Math.min(100, Math.round(msg.loaded * 100 / msg.total)) : 0;
            if (pct !== this.progress) { this.progress = pct; updateAiPill(); }
            return;
          }
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          if (!msg.ok) entry.reject(new Error(msg.error || 'Miai worker error'));
          else entry.resolve(msg);
        });
        w.addEventListener('error', ev => {
          const err = new Error(ev.message || 'Miai Worker 加载失败');
          for (const p of this.pending.values()) p.reject(err);
          this.pending.clear();
          this.status = 'error'; this.error = err.message;
          updateAiPill();
        });
        this.send({
          kind: 'init',
          options: {
            modelUrl: new URL('./miai/riichi-4p-2613.safetensors', location.href).href,
            wasmUrl: new URL('./miai/mikiri.mjs', location.href).href,
            wgslUrl: new URL('./miai/mikiri_v1.wgsl', location.href).href,
            expectedSha256: MIAI_MODEL_SHA256,
            cacheKey: 'riichi-4p-2613.safetensors',
            backend: 'auto'
          }
        }).then(resp => {
          this.status = 'ready'; this.progress = 100; this.backend = resp.backend;
          if (resp.ptPerUnitMap) this.ptPerUnitMap = resp.ptPerUnitMap;
          if (resp.valueSupport) this.valueSupport = resp.valueSupport;
          updateAiPill();
          if (activeRun && !reviewState) {
            activeRun.miaiHandConfigured = false;
            if (activeRun.wait && !activeRun.ended) prefetchSeat0(activeRun);
          }
        }).catch(err => {
          this.status = 'error'; this.error = err?.message || String(err);
          updateAiPill();
        });
        updateAiPill();
      } catch (err) {
        this.status = 'error'; this.error = err?.message || String(err);
        updateAiPill();
      }
    },
    send(payload) {
      if (!this.worker) return Promise.reject(new Error('Miai worker not started'));
      const id = this.nextId++;
      return new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        this.worker.postMessage({ ...payload, id });
      });
    },
    async configureTable(bot, eastOnly, mjaiLog) {
      const seatEvents = [0, 1, 2, 3].map(pid => mjaiLog.map(ev => privatizeMjaiEvent(ev, pid)));
      const resp = await this.send({ kind: 'configure_table', bot, eastOnly, seatEvents });
      this.configuredBot = bot; this.configuredEast = eastOnly;
      return resp;
    },
    async stepSeat(seat, events, withOutcome) {
      const resp = await this.send({ kind: 'step_seat', seat, events, withOutcome });
      return resp.result;
    }
  };

  function prewarmOfflineAssets() {
    if (!navigator.onLine || !('serviceWorker' in navigator)) return;
    setTimeout(() => {
      for (const u of MIAI_PREWARM_FILES) {
        fetch(u, { cache: 'default' }).catch(() => {});
      }
    }, 1500);
  }

  // ---------- 全局状态 ----------
  let prefs = loadPrefs();
  let stats = loadStats();
  let activeRun = null;      // 当前正在进行的对局运行时对象
  let reviewState = null;    // { match, kIdx, dIdx, revealHands, analyzing, analyzeText }
  let hlKey = null;
  let selKey = null;
  let diffMode = false;
  let aiEpoch = 0;
  let stepTimer = null;
  let skipWaitResolve = null;
  let toastText = '';
  let toastTimer = null;
  let noCall = false;
  let autoWin = true;
  let autoTsumogiri = false;
  let analyzingPromise = null;
  let discardAnimSeq = 0;
  let roundRevealState = { key: '', step: 0, done: false, peek: false, timers: [] };
  function clearRoundRevealTimers() {
    for (const tid of roundRevealState.timers) clearTimeout(tid);
    roundRevealState.timers = [];
  }

  const $ = id => document.getElementById(id);
  const vpEl = $('th-viewport');
  const boardEl = $('th-board');
  const statusEl = $('th-status');
  const modalEl = $('th-modal');
  const modalBox = $('th-modal-box');

  function showToast(msg, ms = 2200) {
    toastText = msg;
    if (toastTimer) clearTimeout(toastTimer);
    renderToastOnly();
    if (ms > 0) toastTimer = setTimeout(() => { toastText = ''; renderToastOnly(); }, ms);
  }
  function renderToastOnly() {
    boardEl.querySelector('.th-toast')?.remove();
    if (toastText) boardEl.append(h('div', 'th-toast', toastText));
  }
  function setStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }
  function updateAiPill() {
    const el = $('th-ai-pill');
    if (!el) return;
    const bInfo = MIAI_BOTS[prefs.bot] || MIAI_BOTS.C;
    if (miaiRuntime.status === 'ready') {
      el.className = 'th-ai-pill ready';
      el.textContent = `Miai·${bInfo.short} (${miaiRuntime.backend === 'webgpu' ? 'GPU' : 'WASM'})`;
      el.title = `Miai v2613 就绪 · ${bInfo.label}（${bInfo.desc}）· 对手强度随段位自适应 · OPFS 已缓存`;
    } else if (miaiRuntime.status === 'loading') {
      el.className = 'th-ai-pill loading';
      el.textContent = `Miai ${miaiRuntime.progress}%`;
      el.title = '后台下载并缓存 Miai 权重至 OPFS，期间由内置 AI 兜底';
    } else if (miaiRuntime.status === 'error') {
      el.className = 'th-ai-pill err';
      el.textContent = '内置AI ↻';
      el.title = `Miai 不可用：${miaiRuntime.error || '离线/未缓存'}（点击重试）`;
    } else {
      el.className = 'th-ai-pill';
      el.textContent = '启动 Miai';
      el.title = '加载本地 Miai 模型';
    }
    const rEl = $('th-rule');
    if (rEl) {
      const mMode = activeRun?.mode || prefs.mode;
      rEl.textContent = `四麻${mMode === 'east' ? '东风' : '东南'}`;
      rEl.title = `四麻 ${mMode === 'east' ? '东风战' : '东南战'}（按段位自动匹配对手）`;
    }
  }

  // ---------- KobalabMajiang 游戏引擎 + MJAI 同步钩子 ----------
  function canRobKan(g, l) {
    const m = g._model;
    if (g._status !== 'gang' || m.lunban === l || !g.allow_hule(l)) return false;
    if (!concealedKan(g._gang)) return true;
    const sp = m.shoupai[l].clone().zimo(g._gang[0] + g._gang.slice(-1));
    return Majiang.Util.xiangting_guoshi(sp) === -1;
  }

  function createEngine(S, rule, seed) {
    class TenhouAI extends KobaAI {
      action_zimo(d, gz) { if (!S.replaying && miaiRuntime.ready) return this._callback({}); super.action_zimo(d, gz); }
      action_dapai(d) { if (!S.replaying && miaiRuntime.ready) return this._callback({}); super.action_dapai(d); }
      action_fulou(d) { if (!S.replaying && miaiRuntime.ready) return this._callback({}); super.action_fulou(d); }
      action_gang(d) { if (!S.replaying && miaiRuntime.ready) return this._callback({}); super.action_gang(d); }
    }
    class HumanProxy extends TenhouAI {
      action_kaiju() { this._callback(); }
      action_qipai() { this._callback(); }
      action_jieju() { this._callback(); }
      action_hule() { this._callback(); }
      action_pingju() { this._callback(); }
      action_zimo() { this._callback({}); }
      action_dapai() { this._callback({}); }
      action_fulou() { this._callback({}); }
      action_gang() { this._callback({}); }
    }

    const players = [new HumanProxy(), new TenhouAI(), new TenhouAI(), new TenhouAI()];
    const game = new Majiang.Game(players, () => {}, rule);
    game._sync = true;

    const replyGang = game.reply_gang.bind(game);
    game.reply_gang = function () {
      if (concealedKan(this._gang)) {
        for (let l = 0; l < 4; l++) {
          if (!canRobKan(this, l)) continue;
          if (this._model.player_id[l] !== 0 || this.get_reply(l).hule) {
            this.say('rong', l); this._hule.push(l);
            return this.delay(() => this.hule());
          }
          this._neng_rong[l] = false;
        }
      }
      return replyGang();
    };

    const origQipai = game.qipai.bind(game);
    game.qipai = function (customShan) {
      const m = this._model;
      const shan = customShan || new Majiang.Shan(this._rule);
      S.currentSeed = {
        zhuangfeng: m.zhuangfeng, jushu: m.jushu, changbang: m.changbang, lizhibang: m.lizhibang,
        defen: [...m.defen], qijia: m.qijia, maxJushu: this._max_jushu,
        shanPai: [...shan._pai]
      };
      S.preScores = [...m.defen];
      S.stepReplies = [];
      S.decisions = [];
      S.turnNo = 0;
      S.myRiichi = false;
      S.myOpened = false;
      S.roundEnded = false;
      S.roundKind = null;
      S.riichiArmed = false;
      S.comboPick = null;
      S.mjaiLog = [];
      S.miaiSyncedIdx = [0, 0, 0, 0];
      S.miaiHandConfigured = false;
      S.pendingReachAcceptedPid = null;
      S.deferredKanDora = null;
      S.inDapai = false;
      S.seat0PrefetchMap = new Map();
      const res = origQipai(shan);
      const tehais = [0, 1, 2, 3].map(pid => parseKobaShoupai(m.shoupai[m.player_id.indexOf(pid)]).hand);
      S.mjaiLog.push(
        { type: 'start_game' },
        {
          type: 'start_kyoku',
          bakaze: m.zhuangfeng === 1 ? 'S' : 'E',
          kyoku: m.jushu + 1,
          honba: m.changbang,
          kyotaku: m.lizhibang,
          oya: m.player_id[0],
          scores: [0, 1, 2, 3].map(pid => m.defen[pid]),
          dora_marker: fromKoba(m.shan.baopai[0]),
          tehais
        }
      );
      return res;
    };

    const flushReachAccepted = () => {
      if (S.pendingReachAcceptedPid != null) {
        S.mjaiLog.push({ type: 'reach_accepted', actor: S.pendingReachAcceptedPid });
        S.pendingReachAcceptedPid = null;
      }
    };
    const origZimo = game.zimo.bind(game);
    game.zimo = function () {
      flushReachAccepted();
      const res = origZimo();
      const m = this._model, pid = m.player_id[m.lunban], z = m.shoupai[m.lunban]._zimo;
      if (z) S.mjaiLog.push({ type: 'tsumo', actor: pid, pai: fromKoba(z) });
      return res;
    };
    const origKaigang = game.kaigang.bind(game);
    game.kaigang = function () {
      const before = this._model.shan.baopai.length;
      const res = origKaigang();
      const bp = this._model.shan.baopai;
      if (bp.length > before) {
        const marker = fromKoba(bp[bp.length - 1]);
        if (S.inDapai) S.deferredKanDora = marker;
        else S.mjaiLog.push({ type: 'dora', dora_marker: marker });
      }
      return res;
    };
    const origGangzimo = game.gangzimo.bind(game);
    game.gangzimo = function () {
      const res = origGangzimo();
      const m = this._model, pid = m.player_id[m.lunban], z = m.shoupai[m.lunban]._zimo;
      if (z) S.mjaiLog.push({ type: 'tsumo', actor: pid, pai: fromKoba(z) });
      return res;
    };
    const origFulou = game.fulou.bind(game);
    game.fulou = function (mc) {
      flushReachAccepted();
      const res = origFulou(mc);
      const m = this._model, pid = m.player_id[m.lunban];
      if (pid === 0) S.myOpened = true;
      const mj = kobaMeldToMjai(mc, pid, m);
      if (mj) S.mjaiLog.push(mj);
      return res;
    };
    const origGang = game.gang.bind(game);
    game.gang = function (mc) {
      const res = origGang(mc);
      const m = this._model, pid = m.player_id[m.lunban];
      const mj = kobaMeldToMjai(mc, pid, m);
      if (mj) S.mjaiLog.push(mj);
      return res;
    };
    const origHule = game.hule.bind(game);
    game.hule = function () { S.pendingReachAcceptedPid = null; return origHule(); };
    const origPingju = game.pingju.bind(game);
    game.pingju = function (n, sh) { flushReachAccepted(); return origPingju(n, sh); };
    const origDapai = game.dapai.bind(game);
    game.dapai = function (p) {
      const dl = this._model.lunban, pid = this._model.player_id[dl];
      let preSp = null;
      if (!S.replaying && !reviewState) {
        try { preSp = parseKobaShoupai(this._model.shoupai[dl]); } catch {}
      }
      S.inDapai = true; S.deferredKanDora = null;
      let res;
      try { res = origDapai(p); } finally { S.inDapai = false; }
      if (!S.replaying && !reviewState && preSp) {
        const isTg = p.includes('_');
        const r = (dl - S.myL() + 4) % 4;
        const cutTile = fromKoba(p.slice(0, 2));
        let cutIdx = -1;
        if (!isTg && preSp.hand.length) {
          if (r === 0 && S.lastHumanCutIdx >= 0 && S.lastHumanCutIdx < preSp.hand.length) {
            cutIdx = S.lastHumanCutIdx;
          } else if (r === 0) {
            cutIdx = preSp.hand.indexOf(cutTile);
            if (cutIdx < 0) cutIdx = preSp.hand.findIndex(x => base(x) === base(cutTile));
          } else {
            const span = Math.max(1, preSp.hand.length - 2);
            cutIdx = Math.min(preSp.hand.length - 1, Math.max(0, 1 + ((this._model.shan.paishu * 7 + dl * 3) % span)));
          }
          if (cutIdx < 0) cutIdx = Math.floor(preSp.hand.length / 2);
        }
        if (r === 0) S.lastHumanCutIdx = -1;
        S.lastDiscard = {
          id: ++discardAnimSeq, shownId: 0, r, isTsumogiri: isTg,
          cutIdx, hadDraw: !!preSp.draw, at: performance.now()
        };
      }
      if (S.deferredKanDora) {
        S.mjaiLog.push({ type: 'dora', dora_marker: S.deferredKanDora });
        S.deferredKanDora = null;
      }
      if (p.endsWith('*')) {
        if (pid === 0) S.myRiichi = true;
        if (!S.replaying && !reviewState) {
          S.lastCallSay = { id: ++discardAnimSeq, r: (dl - S.myL() + 4) % 4, txt: '立直', until: performance.now() + 1100 };
        }
        S.mjaiLog.push({ type: 'reach', actor: pid });
        S.pendingReachAcceptedPid = pid;
      }
      S.mjaiLog.push({ type: 'dahai', actor: pid, pai: fromKoba(p.slice(0, 2)), tsumogiri: p.includes('_') });
      return res;
    };

    S.game = game;
    S.myL = () => S.game._model.player_id.indexOf(0);
    game.kaiju(seed ? seed.qijia : S.qijia);
    game.reply_kaiju();
    if (seed) {
      const m = game._model;
      m.zhuangfeng = seed.zhuangfeng; m.jushu = seed.jushu;
      m.changbang = seed.changbang; m.lizhibang = seed.lizhibang;
      m.defen = [...seed.defen];
      game._max_jushu = seed.maxJushu ?? game._max_jushu;
      const shan = new Majiang.Shan(rule);
      shan._pai = [...seed.shanPai];
      shan._baopai = [shan._pai[4]];
      if (shan._fubaopai) shan._fubaopai = [shan._pai[9]];
      game.qipai(shan);
    }
  }

  function makeRunBase(mode, bot, qijia, players, lobby) {
    const useLobby = TENHOU_LOBBIES[lobby] ? lobby : bestLobbyForProfile(stats.profile);
    return {
      version: 1,
      id: 'th_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      startedAt: Date.now(),
      updatedAt: Date.now(),
      mode, bot, lobby: useLobby,
      qijia: qijia ?? Math.floor(Math.random() * 4),
      players: (Array.isArray(players) && players.length === 4) ? clone(players) : pickMatchPlayers(stats.profile, useLobby),
      completedKyokus: [],
      currentSeed: null,
      preScores: [25000, 25000, 25000, 25000],
      stepReplies: [],
      decisions: [],
      turnNo: 0,
      myRiichi: false,
      myOpened: false,
      roundEnded: false,
      roundKind: null,
      ended: false,
      riichiArmed: false,
      comboPick: null,
      wait: null,
      mjaiLog: [],
      miaiSyncedIdx: [0, 0, 0, 0],
      miaiHandConfigured: false,
      miaiSyncPromise: null,
      seat0PrefetchMap: new Map(),
      lastDiscard: null,
      lastHumanCutIdx: -1,
      replaying: false
    };
  }

  // ---------- 断点存档与历史战绩 ----------
  function saveActiveState() {
    const S = activeRun;
    if (!S || S.ended) {
      try { localStorage.removeItem(KEYS.active); } catch {}
      return;
    }
    S.updatedAt = Date.now();
    const payload = {
      version: 1, id: S.id, startedAt: S.startedAt, updatedAt: S.updatedAt,
      mode: S.mode, bot: S.bot, lobby: S.lobby || 'ippan', qijia: S.qijia, players: S.players,
      completedKyokus: S.completedKyokus,
      currentKyoku: {
        seed: S.currentSeed,
        stepReplies: S.stepReplies,
        decisions: S.decisions,
        roundEnded: !!S.roundEnded,
        roundKind: S.roundKind
      }
    };
    writeJson(KEYS.active, payload);
  }

  function restoreActiveState() {
    const saved = readJson(KEYS.active, null);
    if (!saved || !saved.currentKyoku?.seed) return null;
    try {
      const hasLobby = !!(saved.lobby && TENHOU_LOBBIES[saved.lobby]);
      const useLobby = hasLobby ? saved.lobby : bestLobbyForProfile(stats.profile);
      const usePlayers = hasLobby ? saved.players : pickMatchPlayers(stats.profile, useLobby);
      const S = makeRunBase(saved.mode === 'east' ? 'east' : 'south', MIAI_BOTS[saved.bot] ? saved.bot : 'C', saved.qijia ?? 0, usePlayers, useLobby);
      S._migratedPlayers = !hasLobby;
      S.id = saved.id || S.id;
      S.startedAt = saved.startedAt || Date.now();
      S.updatedAt = saved.updatedAt || Date.now();
      S.completedKyokus = Array.isArray(saved.completedKyokus) ? saved.completedKyokus : [];
      S.replaying = true;
      const rule = Majiang.rule({ '場数': S.mode === 'east' ? 1 : 2 });
      createEngine(S, rule, saved.currentKyoku.seed);
      for (const rep of (saved.currentKyoku.stepReplies || [])) {
        S.game._reply = rep.map(r => ({ ...r }));
        S.stepReplies.push(rep.map(r => ({ ...r })));
        S.game.next();
      }
      S.decisions = Array.isArray(saved.currentKyoku.decisions) ? saved.currentKyoku.decisions : [];
      S.turnNo = S.decisions.filter(d => d.phase === 'discard').length;
      S.replaying = false;
      return S;
    } catch (err) {
      console.warn('Failed restoring active tenhou match:', err);
      try { localStorage.removeItem(KEYS.active); } catch {}
      return null;
    }
  }

  function loadHistory() {
    const list = readJson(KEYS.history, []);
    return Array.isArray(list) ? list : [];
  }
  function saveHistory(list) {
    let trimmed = list.slice(0, MAX_HISTORY);
    if (writeJson(KEYS.history, trimmed)) return;
    // 若触发配额限制，从最旧的对局开始裁掉重放数据，保留战绩摘要
    for (let i = trimmed.length - 1; i >= 0; i--) {
      if (trimmed[i].kyokus?.length) {
        trimmed[i] = { ...trimmed[i], kyokus: [], replayDropped: true };
        if (writeJson(KEYS.history, trimmed)) return;
      }
    }
  }
  function applyEvalStatsDelta(bucket, oldEv, newEv) {
    const fields = ['evaluated', 'matched', 'close', 'blunders', 'ptLossSum', 'ptLossCount', 'dTotal', 'dMatch', 'cTotal', 'cMatch'];
    const map = {
      evaluated: 'evalDecisions', matched: 'evalMatched', close: 'evalClose', blunders: 'evalBlunders',
      ptLossSum: 'ptLossSum', ptLossCount: 'ptLossCount',
      dTotal: 'discardTotal', dMatch: 'discardMatched', cTotal: 'callTotal', cMatch: 'callMatched'
    };
    for (const f of fields) {
      const target = map[f];
      bucket[target] = Math.max(0, (bucket[target] || 0) + ((newEv?.[f] || 0) - (oldEv?.[f] || 0)));
    }
  }
  function recordFinishedMatch(match) {
    const ev = computeMatchReviewStats(match);
    match.reviewStats = ev;
    match.statsAppliedEval = clone(ev);
    const applyBucket = b => {
      b.matches++;
      b.ranks[(match.rank || 1) - 1]++;
      b.ptSum = Number((b.ptSum + (match.point || 0)).toFixed(2));
      for (const k of match.kyokus) {
        b.rounds++;
        if (k.myWin) b.wins++;
        if (k.myDealIn) b.dealIns++;
        if (k.myRiichi) b.riichis++;
        if (k.myOpened) b.openRounds++;
      }
      applyEvalStatsDelta(b, null, ev);
    };
    applyBucket(stats.all);
    applyBucket(stats[match.mode]);
    if (!stats.profile || stats.profile.ver !== 2) stats.profile = defaultProfile();
    const useLobby = TENHOU_LOBBIES[match.lobby] ? match.lobby : 'ippan';
    match.lobby = useLobby;
    const pl = (Array.isArray(match.players) && match.players.length === 4) ? match.players : fallbackPlayers(useLobby);
    match.players = clone(pl);
    match.finalRateDeltas = [0, 1, 2, 3].map(pid =>
      calcRateDelta(match.finalRank?.[pid] || 1, pl[pid].rate ?? 1500, pid === 0 ? (stats.profile.matches || 0) : (pl[pid].matches ?? 100), pl)
    );
    match.profileDelta = applyProfileProgression(stats.profile, match.mode, useLobby, match.rank || 1, pl);
    writeJson(KEYS.stats, stats);
    const hist = loadHistory();
    hist.unshift(match);
    saveHistory(hist);
    try { localStorage.removeItem(KEYS.active); } catch {}
  }
  function syncUpdatedMatchInHistory(match) {
    if (match._partial) {
      // 复盘进行中对局的已完小局：只写回内存与断点存档，绝不计入生涯战绩
      if (activeRun && activeRun.id + '_partial' === match.id) {
        activeRun.completedKyokus = clone(match.kyokus);
        saveActiveState();
      }
      return;
    }
    const newEv = computeMatchReviewStats(match);
    const oldEv = match.statsAppliedEval || null;
    match.reviewStats = newEv;
    match.statsAppliedEval = clone(newEv);
    applyEvalStatsDelta(stats.all, oldEv, newEv);
    applyEvalStatsDelta(stats[match.mode], oldEv, newEv);
    writeJson(KEYS.stats, stats);
    const hist = loadHistory();
    const idx = hist.findIndex(x => x.id === match.id);
    if (idx >= 0) { hist[idx] = match; saveHistory(hist); }
  }

  // ---------- Miai 同步与静默评估 ----------
  async function ensureTableSynced(S, reserveLast = true) {
    if (!miaiRuntime.ready) return false;
    const wantEast = S.mode === 'east';
    if (S.miaiHandConfigured && miaiRuntime.configuredBot === S.bot && miaiRuntime.configuredEast === wantEast) return true;
    if (S.miaiSyncPromise) return S.miaiSyncPromise;
    const endIdx = (reserveLast && S.mjaiLog.length > 2) ? S.mjaiLog.length - 1 : S.mjaiLog.length;
    const p = miaiRuntime.configureTable(S.bot, wantEast, S.mjaiLog.slice(0, endIdx)).then(() => {
      if (activeRun !== S) return false;
      S.miaiSyncedIdx = [endIdx, endIdx, endIdx, endIdx];
      S.miaiHandConfigured = true;
      return true;
    }).finally(() => { if (S.miaiSyncPromise === p) S.miaiSyncPromise = null; });
    S.miaiSyncPromise = p;
    return p;
  }
  async function stepMiaiSeat(S, pid, withOutcome) {
    const from = S.miaiSyncedIdx[pid] || 0;
    const delta = S.mjaiLog.slice(from).map(ev => privatizeMjaiEvent(ev, pid));
    S.miaiSyncedIdx[pid] = S.mjaiLog.length;
    if (!delta.length) return null;
    const res = await miaiRuntime.stepSeat(pid, delta, withOutcome);
    return { raw: res, decoded: decodeMiaiStep(res, miaiRuntime.ptPerUnit(S.bot), miaiRuntime.valueSupport) };
  }
  function prefetchSeat0(S) {
    if (!miaiRuntime.ready || !S.wait || S.ended) return;
    const mjaiIdx = S.mjaiLog.length;
    if (S.seat0PrefetchMap.has(mjaiIdx)) return;
    const p = (async () => {
      const ok = await ensureTableSynced(S, true);
      if (!ok || activeRun !== S) return null;
      if (S.miaiSyncedIdx[0] >= mjaiIdx) return null;
      const from = S.miaiSyncedIdx[0];
      const delta = S.mjaiLog.slice(from, mjaiIdx).map(ev => privatizeMjaiEvent(ev, 0));
      S.miaiSyncedIdx[0] = mjaiIdx;
      if (!delta.length) return null;
      const res = await miaiRuntime.stepSeat(0, delta, true);
      return decodeMiaiStep(res, miaiRuntime.ptPerUnit(S.bot), miaiRuntime.valueSupport);
    })().catch(() => null);
    S.seat0PrefetchMap.set(mjaiIdx, p);
  }
  function attachBackgroundEval(S, decObj) {
    const p = S.seat0PrefetchMap.get(decObj.mjaiIdx);
    if (!p) return;
    p.then(decoded => {
      if (!decoded) return;
      const packed = packMiaiDecision(decoded, decObj.chosenKey, decObj.chosenTile, S.bot);
      if (!packed) return;
      decObj.miai = packed;
      if (activeRun === S && !S.ended) {
        saveActiveState();
      } else {
        // 如果对局已结束并写入历史，更新对应记录（避免覆盖正在批量重评的状态）
        const hist = loadHistory();
        const found = hist.find(m => m.id === S.id);
        if (found) {
          for (const k of found.kyokus) {
            const target = k.decisions?.find(x => x.stepIdx === decObj.stepIdx);
            if (target && !target.miai) {
              target.miai = packed;
              syncUpdatedMatchInHistory(found);
              break;
            }
          }
        }
      }
    });
  }

  // ---------- 终局/复盘批量 Miai 补全分析 ----------
  async function analyzeMatchWithMiai(match, { force = false, bot = null, onProgress = null } = {}) {
    if (!match?.kyokus?.length) return false;
    if (!miaiRuntime.ready) {
      miaiRuntime.ensureLoaded();
      showToast('Miai 加载中，就绪后请重试');
      return false;
    }
    if (analyzingPromise) return analyzingPromise;
    const useBot = bot || match.bot || prefs.bot;
    const needAny = match.kyokus.some(k =>
      k.seed && (k.decisions || []).some(d => force || !d.miai || d.miai.bot !== useBot)
    );
    if (!needAny) return true;

    analyzingPromise = (async () => {
      try {
        let doneCnt = 0;
        const totalCnt = match.kyokus.reduce((a, k) => a + (k.decisions?.length || 0), 0);
        const rule = Majiang.rule({ '場数': match.mode === 'east' ? 1 : 2 });
        for (let ki = 0; ki < match.kyokus.length; ki++) {
          const k = match.kyokus[ki];
          if (!k.seed || !k.decisions?.length) continue;
          const needKyoku = k.decisions.some(d => force || !d.miai || d.miai.bot !== useBot);
          if (!needKyoku) { doneCnt += k.decisions.length; continue; }

          // 同步重建本局精确 mjaiLog
          const tmp = makeRunBase(match.mode, useBot, k.seed.qijia);
          tmp.replaying = true;
          createEngine(tmp, rule, k.seed);
          for (const rep of (k.stepReplies || [])) {
            tmp.game._reply = rep.map(r => ({ ...r }));
            tmp.game.next();
          }
          const log = tmp.mjaiLog;
          const sortedDecs = [...k.decisions].sort((a, b) => a.mjaiIdx - b.mjaiIdx);
          const firstEnd = Math.max(0, Math.min(log.length, sortedDecs[0].mjaiIdx - 1));
          await miaiRuntime.configureTable(useBot, match.mode === 'east', log.slice(0, firstEnd));
          let cursor = firstEnd;
          for (const d of sortedDecs) {
            const target = Math.min(log.length, d.mjaiIdx);
            if (target > cursor) {
              const needEval = force || !d.miai || d.miai.bot !== useBot;
              const delta = log.slice(cursor, target).map(ev => privatizeMjaiEvent(ev, 0));
              const res = await miaiRuntime.stepSeat(0, delta, needEval);
              cursor = target;
              if (needEval) {
                const dec = decodeMiaiStep(res, miaiRuntime.ptPerUnit(useBot), miaiRuntime.valueSupport);
                if (dec) d.miai = packMiaiDecision(dec, d.chosenKey, d.chosenTile, useBot);
              }
            }
            doneCnt++;
            onProgress?.(doneCnt, totalCnt, ki + 1, match.kyokus.length);
          }
        }
        match.bot = useBot;
        syncUpdatedMatchInHistory(match);
        return true;
      } catch (err) {
        console.warn('Miai batch analysis failed:', err);
        showToast('Miai 分析异常：' + (err?.message || err));
        return false;
      } finally {
        analyzingPromise = null;
      }
    })();
    return analyzingPromise;
  }

  // ---------- 对局推进 ----------
  function seatBalance(S, l) {
    const g = S.game, m = g._model, pid = m.player_id[l];
    const pending = S.roundEnded ? (g._fenpei?.[l] ?? 0) : 0;
    const score = m.defen[pid] + pending;
    return { score, delta: score - S.preScores[pid] };
  }
  function commitStep(S, humanReply) {
    if (humanReply !== undefined) S.game._reply[0] = humanReply;
    const snap = [0, 1, 2, 3].map(id => S.game._reply[id] ? { ...S.game._reply[id] } : {});
    S.stepReplies.push(snap);
    S.game.next();
    if (!S.replaying) saveActiveState();
  }
  function snapshotCurrentKyoku(S) {
    const g = S.game, m = g._model, myL = S.myL();
    const kLog = g._paipu.log[g._paipu.log.length - 1] || [];
    const hules = kLog.filter(e => e.hule).map(e => e.hule);
    const ping = kLog.find(e => e.pingju)?.pingju || null;
    const myWin = hules.some(hu => hu.l === myL);
    const myDealIn = hules.some(hu => hu.baojia === myL);
    const myDelta = seatBalance(S, myL).delta;
    return {
      label: roundLabel(m.zhuangfeng, m.jushu, m.changbang),
      seed: clone(S.currentSeed),
      stepReplies: clone(S.stepReplies),
      decisions: clone(S.decisions),
      myDelta,
      myWin,
      myDealIn,
      myRiichi: !!S.myRiichi,
      myOpened: !!S.myOpened,
      kind: hules.length ? 'hule' : 'pingju',
      hules: hules.map(hu => ({
        l: hu.l, baojia: hu.baojia, defen: hu.defen, fanshu: hu.fanshu, fu: hu.fu,
        damanguan: hu.damanguan, hupai: (hu.hupai || []).map(fmtYaku),
        fubaopai: (hu.fubaopai || []).map(fromKoba),
        winnerPid: m.player_id[hu.l],
        loserPid: hu.baojia != null ? m.player_id[hu.baojia] : null
      })),
      pingjuName: ping ? (PINGJU_ZH[ping.name] || ping.name || '流局') : null
    };
  }
  function clearStepTimer() {
    if (stepTimer != null) { clearTimeout(stepTimer); stepTimer = null; }
    if (skipWaitResolve) { const r = skipWaitResolve; skipWaitResolve = null; r(); }
  }
  function pauseMs(ms) {
    if (ms <= 0) return Promise.resolve();
    return new Promise(resolve => {
      skipWaitResolve = resolve;
      stepTimer = setTimeout(() => { stepTimer = null; skipWaitResolve = null; resolve(); }, ms);
    });
  }
  function aiStepDelay() { return prefs.fast ? 45 : 360; }
  function aiThinkDelay(rep, isRiichiLocked) {
    if (prefs.fast) return 45;
    if (isRiichiLocked) return 380;
    if (rep && (rep.hule || rep.gang || rep.fulou || (rep.dapai && rep.dapai.endsWith('*')))) {
      return 950 + Math.floor(Math.random() * 380);
    }
    if (rep && rep.dapai && rep.dapai.includes('_')) {
      return 480 + Math.floor(Math.random() * 240);
    }
    return 740 + Math.floor(Math.random() * 420);
  }

  async function pumpGame(S, tok) {
    const stale = () => tok !== aiEpoch || activeRun !== S || !!reviewState;
    const g = S.game;
    let guard = 0;
    try {
      while (guard++ < 700) {
        if (stale()) return;
        const st = g._status, m = g._model, myL = S.myL();

        if (st === 'jieju') {
          S.ended = true; S.roundEnded = true; S.wait = { type: 'match_end' };
          const rank = g._paipu.rank[0];
          const pt = Number(g._paipu.point[0]);
          const match = {
            id: S.id,
            finishedAt: Date.now(),
            mode: S.mode,
            bot: S.bot,
            lobby: S.lobby || 'ippan',
            players: clone(S.players || fallbackPlayers(S.lobby || 'ippan')),
            rank,
            defen: g._paipu.defen[0],
            point: pt,
            finalDefen: [...g._paipu.defen],
            finalRank: [...g._paipu.rank],
            finalPoint: g._paipu.point.map(Number),
            kyokus: S.completedKyokus
          };
          recordFinishedMatch(match);
          renderAll();
          openMatchEndModal(match);
          if (miaiRuntime.ready) {
            setStatus('对局结束 · 后台正在补全 Miai 复盘评分…');
            analyzeMatchWithMiai(match).then(ok => {
              if (ok && modalEl && !modalEl.hidden && modalBox.dataset.kind === 'match_end') {
                openMatchEndModal(match);
              }
              setStatus(ok ? '对局结束 · Miai 一致率分析完成' : '对局结束');
            });
          }
          return;
        }

        if (st === 'hule' || st === 'pingju') {
          if (st === 'hule' && g._hule?.length) { commitStep(S, {}); continue; }
          if (!S.roundEnded) {
            S.roundEnded = true;
            S.roundKind = st;
            autoTsumogiri = false;
            saveActiveState();
          }
          S.wait = { type: 'round_end', kind: st };
          renderBoard();
          return;
        }

        if (st === 'zimo' || st === 'gangzimo') {
          if (m.lunban === myL) {
            const canTsumo = !!g.allow_hule();
            const gangList = g.get_gang_mianzi() || [];
            const lizhiRaw = g.allow_lizhi();
            const lizhiList = Array.isArray(lizhiRaw) ? lizhiRaw : [];
            const canKyushu = !!g.allow_pingju();
            const legalDapai = g.get_dapai() || [];
            // 立直后无自摸无暗杠的强制摸切不计入决策分母
            if (m.shoupai[myL].lizhi && !canTsumo && !gangList.length) {
              renderBoard();
              await pauseMs(aiStepDelay());
              if (stale()) return;
              commitStep(S, { dapai: legalDapai[legalDapai.length - 1] });
              continue;
            }
            S.wait = { type: 'zimo', isGangZimo: st === 'gangzimo', canTsumo, gangList, lizhiList, canKyushu, legalDapai };
            prefetchSeat0(S);
            if (canTsumo && autoWin) {
              renderBoard();
              await pauseMs(prefs.fast ? 40 : 120);
              if (stale()) return;
              humanZimoAction('tsumo'); return;
            }
            if (autoTsumogiri && !canTsumo && !gangList.length) {
              const last = legalDapai[legalDapai.length - 1];
              renderBoard();
              await pauseMs(prefs.fast ? 40 : 140);
              if (stale()) return;
              humanDiscard(fromKoba(last.slice(0, 2)), last.endsWith('_') ? 'd' : 0);
              return;
            }
            if (canTsumo && autoTsumogiri) autoTsumogiri = false;
            setStatus(`${roundLabel(m.zhuangfeng, m.jushu, m.changbang)} · 轮到你出牌（余${Math.max(0, m.shan.paishu)}张）`);
            renderBoard();
            return;
          }
          // AI 摸牌回合
          const aiL = m.lunban, aiPid = m.player_id[aiL];
          const canTsumo = !!g.allow_hule();
          const gangList = g.get_gang_mianzi() || [];
          const legalDapai = g.get_dapai() || [];
          if (m.shoupai[aiL].lizhi && !canTsumo && !gangList.length) {
            renderBoard();
            await pauseMs(aiThinkDelay(null, true));
            if (stale()) return;
            g._reply[aiPid] = { dapai: legalDapai[legalDapai.length - 1] };
            commitStep(S, {});
            continue;
          }
          setStatus(`${roundLabel(m.zhuangfeng, m.jushu, m.changbang)} · ${getPlayerInfo(S.players, aiPid).name} 思考中…`);
          renderBoard();
          let rep = {};
          if (miaiRuntime.ready) {
            const ok = await ensureTableSynced(S, true);
            if (stale()) return;
            if (ok) {
              const out = await stepMiaiSeat(S, aiPid, false);
              if (stale()) return;
              rep = mjaiActionToKobaReply(out?.raw, g, aiL, getPlayerInfo(S.players, aiPid, S.lobby).danIdx);
              g._reply[aiPid] = rep;
            }
          }
          await pauseMs(aiThinkDelay(rep, false));
          if (stale()) return;
          commitStep(S, {});
          continue;
        }

        if (st === 'fulou') {
          if (m.lunban === myL && !g._gang) {
            S.wait = { type: 'fulou', legalDapai: g.get_dapai() || [] };
            prefetchSeat0(S);
            setStatus(`${roundLabel(m.zhuangfeng, m.jushu, m.changbang)} · 副露后请出牌`);
            renderBoard();
            return;
          }
          if (!g._gang && miaiRuntime.ready) {
            const aiL = m.lunban, aiPid = m.player_id[aiL];
            const ok = await ensureTableSynced(S, true);
            if (stale()) return;
            if (ok) {
              const out = await stepMiaiSeat(S, aiPid, false);
              if (stale()) return;
              g._reply[aiPid] = mjaiActionToKobaReply(out?.raw, g, aiL, getPlayerInfo(S.players, aiPid, S.lobby).danIdx);
            }
          }
          await pauseMs(aiStepDelay());
          if (stale()) return;
          commitStep(S, {});
          continue;
        }

        if (st === 'dapai') {
          const dL = m.lunban;
          if (miaiRuntime.ready) {
            for (let r = 1; r < 4; r++) {
              const l = (dL + r) % 4, pid = m.player_id[l];
              if (l === myL) continue;
              const hasAct = !!(g.allow_hule(l) || (g.get_gang_mianzi(l) || []).length ||
                (g.get_peng_mianzi(l) || []).length || (g.get_chi_mianzi(l) || []).length);
              if (!hasAct) { g._reply[pid] = {}; continue; }
              const ok = await ensureTableSynced(S, true);
              if (stale()) return;
              if (ok) {
                const out = await stepMiaiSeat(S, pid, false);
                if (stale()) return;
                g._reply[pid] = mjaiActionToKobaReply(out?.raw, g, l, getPlayerInfo(S.players, pid, S.lobby).danIdx);
              }
            }
          }
          if (dL !== myL) {
            const canRon = !!g.allow_hule(myL);
            const gangList = g.get_gang_mianzi(myL) || [];
            const pengList = g.get_peng_mianzi(myL) || [];
            const chiList = g.get_chi_mianzi(myL) || [];
            if (canRon || gangList.length || pengList.length || chiList.length) {
              S.wait = { type: 'call', fromL: dL, rawPai: g._dapai, canRon, gangList, pengList, chiList };
              prefetchSeat0(S);
              if (canRon && autoWin) {
                renderBoard();
                await pauseMs(prefs.fast ? 40 : 120);
                if (stale()) return;
                humanCallAction('ron'); return;
              }
              if (noCall && !canRon) {
                humanCallAction('skip'); continue;
              }
              setStatus(`${getPlayerInfo(S.players, m.player_id[dL]).name} 打出 ${tname(fromKoba(g._dapai.slice(0, 2)))}，是否鸣牌/荣和？`);
              renderBoard();
              return;
            }
          }
          if (!prefs.fast && S.lastDiscard && S.lastDiscard.shownId !== S.lastDiscard.id) {
            renderBoard();
            await pauseMs(250);
            if (stale()) return;
          }
          commitStep(S, {});
          continue;
        }

        if (st === 'gang') {
          if (miaiRuntime.ready) {
            for (let r = 1; r < 4; r++) {
              const l = (m.lunban + r) % 4, pid = m.player_id[l];
              if (l === myL) continue;
              if (!canRobKan(g, l)) { g._reply[pid] = {}; continue; }
              const ok = await ensureTableSynced(S, true);
              if (stale()) return;
              if (ok) {
                const out = await stepMiaiSeat(S, pid, false);
                if (stale()) return;
                g._reply[pid] = mjaiActionToKobaReply(out?.raw, g, l, getPlayerInfo(S.players, pid, S.lobby).danIdx);
              }
            }
          }
          if (canRobKan(g, myL)) {
            const robTile = g._gang[0] + g._gang.slice(-1);
            S.wait = { type: 'call', isChankan: true, isAnkan: concealedKan(g._gang), fromL: m.lunban, rawPai: robTile, canRon: true, gangList: [], pengList: [], chiList: [] };
            prefetchSeat0(S);
            if (autoWin) {
              renderBoard();
              await pauseMs(prefs.fast ? 40 : 120);
              if (stale()) return;
              humanCallAction('ron'); return;
            }
            setStatus(`${getPlayerInfo(S.players, m.player_id[m.lunban]).name} 开杠 ${tname(fromKoba(robTile))}，可抢杠和`);
            renderBoard();
            return;
          }
          commitStep(S, {});
          continue;
        }

        commitStep(S, {});
      }
    } catch (err) {
      console.warn('Miai step error, falling back to built-in AI:', err);
      if (!stale()) {
        miaiRuntime.status = 'error';
        miaiRuntime.error = err?.message || String(err);
        updateAiPill();
        showToast('Miai 异常，已切换内置 AI');
        void pumpGame(S, tok);
      }
    }
  }

  // ---------- 玩家动作 ----------
  function resolveDapaiCode(tileStr, key, legal) {
    const kb = toKoba(tileStr), wantTg = key === 'd';
    if (wantTg && legal.includes(kb + '_')) return kb + '_';
    if (!wantTg && legal.includes(kb)) return kb;
    if (legal.includes(kb + '_')) return kb + '_';
    if (legal.includes(kb)) return kb;
    return null;
  }
  function pushDecision(S, info) {
    const decObj = {
      stepIdx: S.stepReplies.length,
      mjaiIdx: S.mjaiLog.length,
      turnNo: info.phase === 'discard' ? (S.turnNo + 1) : S.turnNo,
      phase: info.phase,
      chosenKey: info.chosenKey,
      chosenTxt: info.chosenTxt,
      chosenTile: info.chosenTile || null,
      withRiichi: !!info.withRiichi,
      callRawPai: info.callRawPai || null,
      miai: null
    };
    if (info.phase === 'discard') S.turnNo++;
    S.decisions.push(decObj);
    attachBackgroundEval(S, decObj);
  }
  function kickPump(S) {
    clearStepTimer();
    const tok = ++aiEpoch;
    selKey = null;
    void pumpGame(S, tok);
  }
  function humanDiscard(tileStr, key) {
    const S = activeRun;
    if (!S || reviewState || !S.wait || (S.wait.type !== 'zimo' && S.wait.type !== 'fulou')) return;
    const dc = resolveDapaiCode(tileStr, key, S.wait.legalDapai || []);
    if (!dc) return;
    const withRiichi = !!(S.riichiArmed && S.wait.type === 'zimo' && (S.wait.lizhiList || []).includes(dc));
    S.lastHumanCutIdx = key === 'd' ? -1 : Number(key);
    pushDecision(S, {
      phase: 'discard',
      chosenKey: (withRiichi ? 'r:' : 'd:') + tileStr,
      chosenTxt: withRiichi ? `切${tname(tileStr)}立直` : `切${tname(tileStr)}`,
      chosenTile: tileStr,
      withRiichi
    });
    S.riichiArmed = false; S.comboPick = null; S.wait = null;
    commitStep(S, { dapai: dc + (withRiichi ? '*' : '') });
    kickPump(S);
  }
  function humanZimoAction(kind, arg) {
    const S = activeRun;
    if (!S || reviewState || !S.wait || S.wait.type !== 'zimo') return;
    if (kind === 'riichi_toggle') {
      S.riichiArmed = !S.riichiArmed; S.comboPick = null; selKey = null;
      const m = S.game._model;
      setStatus(S.riichiArmed
        ? '立直准备 · 请选择切出的宣言牌（点击「取消立直」返回）'
        : `${roundLabel(m.zhuangfeng, m.jushu, m.changbang)} · 轮到你出牌（余${Math.max(0, m.shan.paishu)}张）`);
      renderBoard(); return;
    }
    if (kind === 'tsumo') {
      if (!S.wait.canTsumo) return;
      pushDecision(S, { phase: 'discard', chosenKey: 'hora', chosenTxt: '自摸' });
      S.riichiArmed = false; S.comboPick = null; S.wait = null;
      commitStep(S, { hule: '-' });
      kickPump(S); return;
    }
    if (kind === 'kyushu') {
      if (!S.wait.canKyushu) return;
      pushDecision(S, { phase: 'discard', chosenKey: 'kyushu', chosenTxt: '九种流局' });
      S.riichiArmed = false; S.comboPick = null; S.wait = null;
      commitStep(S, { daopai: '-' });
      kickPump(S); return;
    }
    if (kind === 'gang') {
      const list = S.wait.gangList || [];
      if (!arg && list.length > 1) {
        S.comboPick = { kind: '杠', action: 'zimo_gang', list }; selKey = null; renderBoard(); return;
      }
      const mc = arg || list[0];
      if (!list.includes(mc)) return;
      const mj = kobaMeldToMjai(mc, 0, S.game._model);
      pushDecision(S, { phase: 'discard', chosenKey: mjaiActionKey(mj), chosenTxt: fmtMjaiAction(mj) });
      S.riichiArmed = false; S.comboPick = null; S.wait = null;
      commitStep(S, { gang: mc });
      kickPump(S);
    }
  }
  function humanCallAction(kind, meldArg) {
    const S = activeRun;
    if (!S || reviewState || !S.wait || S.wait.type !== 'call') return;
    const W = S.wait;
    if ((kind === 'chi' || kind === 'peng' || kind === 'gang') && !meldArg) {
      const list = kind === 'chi' ? W.chiList : kind === 'peng' ? W.pengList : W.gangList;
      if (list.length > 1) {
        S.comboPick = { kind: kind === 'chi' ? '吃' : kind === 'peng' ? '碰' : '杠', action: kind, list };
        selKey = null; renderBoard(); return;
      }
      meldArg = list[0];
    }
    if (kind === 'ron') {
      pushDecision(S, { phase: 'call', chosenKey: 'hora', chosenTxt: '荣和', callRawPai: W.rawPai });
      S.comboPick = null; S.wait = null;
      commitStep(S, { hule: '-' });
    } else if (kind === 'skip') {
      pushDecision(S, { phase: 'call', chosenKey: 'none', chosenTxt: '跳过', callRawPai: W.rawPai });
      S.comboPick = null; S.wait = null;
      commitStep(S, {});
    } else {
      const mj = kobaMeldToMjai(meldArg, 0, S.game._model);
      pushDecision(S, { phase: 'call', chosenKey: mjaiActionKey(mj), chosenTxt: fmtMjaiAction(mj), callRawPai: W.rawPai });
      S.comboPick = null; S.wait = null;
      commitStep(S, { fulou: meldArg });
    }
    if (noCall && kind === 'skip' && !W.canRon) return; // 由 pumpGame 循环继续
    kickPump(S);
  }
  function advanceNextKyoku() {
    const S = activeRun;
    if (!S || !S.roundEnded || S.ended) return;
    clearRoundRevealTimers();
    roundRevealState = { key: '', step: 0, done: false, peek: false, timers: [] };
    closeModal();
    S.completedKyokus.push(snapshotCurrentKyoku(S));
    S.roundEnded = false; S.roundKind = null; S.wait = null;
    commitStep(S, {});
    kickPump(S);
  }
  function startNewMatch(mode = prefs.mode, bot = prefs.bot, lobby = null) {
    clearStepTimer();
    clearRoundRevealTimers();
    roundRevealState = { key: '', step: 0, done: false, peek: false, timers: [] };
    aiEpoch++;
    reviewState = null;
    prefs.mode = mode; prefs.bot = bot;
    writeJson(KEYS.prefs, prefs);
    noCall = false; autoWin = true; autoTsumogiri = false;
    hlKey = null; selKey = null; diffMode = false;
    const useLobby = resolveLobby(stats.profile || defaultProfile(), lobby);
    const S = makeRunBase(mode, bot, Math.floor(Math.random() * 4), null, useLobby);
    const rule = Majiang.rule({ '場数': mode === 'east' ? 1 : 2 });
    createEngine(S, rule, null);
    S.game.qipai();
    activeRun = S;
    saveActiveState();
    closeModal();
    updateAiPill();
    renderAll();
    kickPump(S);
  }

  // ---------- 牌桌渲染 ----------
  function tileEl(t, cls = '', tag = 'span') {
    const el = document.createElement(tag);
    el.className = 'th-tile ' + cls;
    if (tag === 'button') el.type = 'button';
    if (t === 'back') { el.classList.add('back'); return el; }
    const b = base(t);
    const f = FILE[b] || (SUITF[b[1]] + b[0] + (t.endsWith('r') ? '-Dora' : ''));
    el.dataset.k = b;
    el.style.setProperty('--img', `url("${(window.TILE_SVG && TILE_SVG[f]) || ('tiles/' + f + '.svg')}")`);
    el.setAttribute('aria-label', tname(t));
    el.title = tname(t);
    if (!TWO_TAP) {
      el.addEventListener('mouseenter', () => highlightSame(b, true));
      el.addEventListener('mouseleave', () => highlightSame(b, false));
    } else if (tag !== 'button') {
      el.addEventListener('click', e => {
        if (el.closest('button')) return;
        e.stopPropagation();
        const next = hlKey === b ? null : b;
        clearHl();
        if (next) { hlKey = next; highlightSame(next, true); }
      });
    }
    return el;
  }
  function highlightSame(k, on) {
    boardEl.querySelectorAll('.th-tile[data-k="' + k + '"]').forEach(e => e.classList.toggle('same', on));
  }
  function clearHl() {
    if (hlKey != null) { highlightSame(hlKey, false); hlKey = null; }
  }
  function renderMeld(ml) {
    const g = h('div', 'th-meld');
    if (ml.ankan) {
      ml.t.forEach(t => g.append(tileEl(t, 'md')));
      return g;
    }
    const ts = ml.t.slice();
    const called = ml.f ? ts.pop() : null;
    const at = ml.f === 3 ? 0 : ml.f === 2 ? 1 : ts.length;
    if (called) ts.splice(at, 0, called);
    ts.forEach((t, i) => {
      if (called && i === at) {
        const wrap = h('div', 'th-meld-rot' + (ml.kakan ? ' kakan' : ''));
        wrap.append(tileEl(t, 'md'));
        if (ml.kakan && ml.added) wrap.append(tileEl(ml.added, 'md added'));
        g.append(wrap);
      } else {
        g.append(tileEl(t, 'md'));
      }
    });
    return g;
  }

  function getBoardContext() {
    if (reviewState) {
      const k = reviewState.match.kyokus[reviewState.kIdx];
      if (!k || !k.seed) return null;
      const d = k.decisions[reviewState.dIdx] || null;
      const tmp = makeRunBase(reviewState.match.mode, reviewState.match.bot, k.seed.qijia);
      tmp.replaying = true;
      createEngine(tmp, Majiang.rule({ '場数': reviewState.match.mode === 'east' ? 1 : 2 }), k.seed);
      const stopAt = d ? Math.min(d.stepIdx, k.stepReplies.length) : k.stepReplies.length;
      for (let i = 0; i < stopAt; i++) {
        tmp.game._reply = k.stepReplies[i].map(r => ({ ...r }));
        tmp.game.next();
      }
      return { game: tmp.game, myL: tmp.myL(), isReview: true, decision: d, kyoku: k, players: reviewState.match.players || fallbackPlayers(), revealAll: !!reviewState.revealHands, wait: null };
    }
    if (!activeRun?.game) return null;
    return {
      game: activeRun.game, myL: activeRun.myL(), isReview: false, players: activeRun.players || fallbackPlayers(),
      decision: null, kyoku: null, revealAll: !!activeRun.roundEnded || !!activeRun.ended,
      wait: activeRun.wait
    };
  }

  function renderBoard() {
    hlKey = null;
    boardEl.replaceChildren();
    boardEl.classList.toggle('show-tg', !!prefs.showTg);
    boardEl.classList.toggle('reviewing', !!reviewState);
    if (!Majiang) {
      boardEl.append(h('div', 'th-toast', '麻将引擎加载失败'));
      return;
    }
    const ctx = getBoardContext();
    if (!ctx) {
      boardEl.append(h('div', 'th-toast', '点击「新对局」开始'));
      return;
    }
    const { game: g, myL, isReview, decision, revealAll } = ctx;
    const W = ctx.wait || {};
    const m = g._model;
    const mySp = m.shoupai[myL];
    const doraInds = m.shan.baopai.map(fromKoba);
    const activeTurnL = m.lunban;

    // 计算四家分数（结算中加上待分配 _fenpei）
    const seats = [0, 1, 2, 3].map(r => {
      const l = (myL + r) % 4, pid = m.player_id[l];
      const pending = (!isReview && activeRun?.roundEnded) ? (g._fenpei?.[l] ?? 0) : 0;
      const pSp = parseKobaShoupai(m.shoupai[l]);
      return {
        r, l, pid, wind: WIND_CHAR[l], score: m.defen[pid] + pending,
        oya: l === 0, riichi: g._lizhi[l] > 0,
        hand: pSp.hand, draw: pSp.draw, melds: pSp.melds,
        river: parseKobaRiver(m.he[l]._pai)
      };
    });
    const rankOf = sc => 1 + seats.filter(x => x.score > sc).length;

    // 1) 中央黑盘（纯正天凤风格：局名/余牌 + 5槽宝牌指示牌 + 常驻点棒 + 四边风位分数）
    const center = h('div', 'th-center');
    center.title = '点击切换点差与顺位';
    const core = h('div', 'th-center-core');
    const rdLine = h('div', 'th-rd-line');
    rdLine.append(h('span', 'th-rd', `${WIND_CHAR[m.zhuangfeng] || '西'}${m.jushu + 1}局`), h('span', 'th-left', `余${Math.max(0, m.shan.paishu)}`));
    const doraWall = h('div', 'th-dora-wall');
    doraWall.setAttribute('aria-label', '宝牌指示牌');
    for (let i = 0; i < 5; i++) doraWall.append(i < doraInds.length ? tileEl(doraInds[i], 'in') : tileEl('back', 'in'));
    const st = h('div', 'th-sticks');
    const st100 = h('span', 'th-stick-item'); st100.append(h('i', 'th-sb s100'), h('span', null, String(m.changbang || 0)));
    const st1000 = h('span', 'th-stick-item'); st1000.append(h('i', 'th-sb s1000'), h('span', null, String(m.lizhibang || 0)));
    st.append(st100, st1000);
    core.append(rdLine, doraWall, st);
    center.append(core);

    const mySc = seats[0].score;
    seats.forEach(s => {
      const se = h('div', `th-seat s${s.r}` + (s.oya ? ' oya' : '') + (activeTurnL === s.l && !revealAll ? ' active' : ''));
      if (diffMode) {
        se.append(h('span', 'wd', rankOf(s.score) + '位'));
        if (s.r === 0) se.append(h('span', 'sc', String(s.score)));
        else {
          const d = s.score - mySc;
          se.append(h('span', 'sc ' + (d > 0 ? 'ahead' : d < 0 ? 'behind' : ''), fmtSigned(d)));
        }
      } else {
        se.append(h('span', 'wd', s.wind), h('span', 'sc', String(s.score)));
      }
      center.append(se);
      if (s.riichi) center.append(h('div', `th-rstick s${s.r}`));
    });
    center.addEventListener('click', e => { e.stopPropagation(); diffMode = !diffMode; renderBoard(); });
    boardEl.append(center);

    // 2) 四家正交牌河（6 张一行，第 19 张起延续第三行）
    const claimRel = (!isReview && W.type === 'call' && !W.isChankan)
      ? (W.fromL - myL + 4) % 4
      : (isReview && decision?.phase === 'call' && (g._status === 'dapai')) ? ((m.lunban - myL + 4) % 4) : -1;
    seats.forEach(s => {
      const anc = h('div', `th-rv-anchor s${s.r}`);
      const rv = h('div', 'th-river');
      let row = null;
      s.river.forEach((d, idx) => {
        if (!row || (idx % 6 === 0 && idx < 18)) { row = h('div', 'th-rv-row'); rv.append(row); }
        let cls = 'rv' + (d.tg ? ' tg' : '');
        const isTarget = s.r === claimRel && idx === s.river.length - 1;
        if (isTarget) cls += ' claim-target';
        if (d.r) {
          const wrap = h('span', 'rv-riichi-wrap');
          wrap.append(tileEl(d.t, cls));
          row.append(wrap);
        } else {
          row.append(tileEl(d.t, cls));
        }
      });
      anc.append(rv);
      boardEl.append(anc);
    });

    // 3) 三家暗手与副露（贴近上/左/右边缘；固定 14 张摸牌占位槽）
    seats.forEach(s => {
      if (s.r === 0) return;
      const opp = h('div', `th-opp s${s.r}`);
      const bks = h('div', 'bks');
      const showOpen = revealAll || (isReview && reviewState.revealHands);
      if (showOpen) {
        s.hand.forEach(t => bks.append(tileEl(t, 'om')));
        bks.append(h('span', 'draw-gap'));
        bks.append(s.draw ? tileEl(s.draw, 'om draw-tile') : tileEl('back', 'om draw-ph'));
      } else {
        const cnt = Math.max(0, 13 - 3 * s.melds.length);
        for (let i = 0; i < cnt; i++) bks.append(tileEl('back', 'om'));
        bks.append(h('span', 'draw-gap'));
        bks.append(s.draw ? tileEl('back', 'om draw-tile') : tileEl('back', 'om draw-ph'));
      }
      opp.append(bks);
      if (s.melds.length) {
        const mz = h('div', 'th-melds');
        s.melds.forEach(ml => mz.append(renderMeld(ml)));
        opp.append(mz);
      }
      boardEl.append(opp);
    });

    // 4) 四家牌河角位天凤式桌布方印（满 R1800 才显示 R 值；否则居中显示大楷体段位 + 昵称）
    seats.forEach(s => {
      const info = getPlayerInfo(ctx.players, s.pid, activeRun?.lobby || reviewState?.match?.lobby || 'ippan');
      const anc = h('div', `th-pbadge-anchor s${s.r}`);
      const badge = h('div', `th-pbadge p${s.r}`);
      if (Math.floor(info.rate ?? 1500) >= 1800) {
        badge.append(h('span', 'rt', `R${Math.floor(info.rate)}`));
      }
      badge.append(
        h('span', 'dan' + (info.danIdx >= 18 ? ' high' : ''), danName(info.danIdx)),
        h('span', 'nm', info.name)
      );
      anc.append(badge);
      boardEl.append(anc);
    });

    // 5) 自家手牌（含复盘概率柱）
    const me = seats[0];
    const selfRow = h('div', 'th-self');
    const handEl = h('div', 'th-hand');
    const allMy = [...me.hand.map((t, i) => ({ t, i })), ...(me.draw ? [{ t: me.draw, i: 'd' }] : [])];
    const canDiscard = !isReview && !activeRun?.roundEnded && (W.type === 'zimo' || W.type === 'fulou') && !activeRun?.comboPick;
    const legalDapai = W.legalDapai || [];
    const lizhiSet = new Set(W.lizhiList || []);
    const callMatchSet = new Set();
    if (!isReview && W.type === 'call') {
      [...(W.chiList || []), ...(W.pengList || []), ...(W.gangList || [])].forEach(mc => {
        parseKobaMeld(mc).t.slice(0, -1).forEach(x => callMatchSet.add(base(x)));
      });
    }

    // 复盘模式下按牌种汇总推荐率
    const rvEval = isReview && decision?.phase === 'discard' ? decision.miai : null;
    const rvByBase = new Map();
    const rvBestBase = rvEval?.bestKey && (rvEval.bestKey.startsWith('d:') || rvEval.bestKey.startsWith('r:'))
      ? base(rvEval.bestKey.slice(2)) : null;
    const rvPickBase = isReview && decision?.phase === 'discard' && decision.chosenTile ? base(decision.chosenTile) : null;
    if (rvEval?.top) {
      for (const c of rvEval.top) {
        if (c.type !== 'dahai' && c.type !== 'reach_dahai') continue;
        const b = base(c.pai);
        const cur = rvByBase.get(b) || { prob: 0, pt: null };
        cur.prob += c.prob;
        if (c.pt != null && (cur.pt == null || c.pt > cur.pt)) cur.pt = c.pt;
        rvByBase.set(b, cur);
      }
    }
    const lastIdxOfBase = {};
    allMy.forEach(({ t }, idx) => { lastIdxOfBase[base(t)] = idx; });

    allMy.forEach(({ t, i }, idx) => {
      if (i === 'd') handEl.append(h('span', 'gap'));
      const k = base(t);
      const isBtn = canDiscard;
      const el = tileEl(t, '', isBtn ? 'button' : 'span');
      if (callMatchSet.has(k)) el.classList.add('call-hint');
      if (isBtn) {
        const dc = resolveDapaiCode(t, i, legalDapai);
        const allowed = activeRun.riichiArmed ? lizhiSet.has(dc) : legalDapai.includes(dc);
        if (!allowed) {
          el.setAttribute('aria-disabled', 'true');
          el.classList.add('dim');
        } else {
          if (activeRun.riichiArmed) el.classList.add('riichi-hint');
          el.dataset.key = String(i);
          if (selKey === String(i)) el.classList.add('sel');
          el.addEventListener('click', e => {
            e.stopPropagation();
            if (!TWO_TAP || selKey === String(i)) { humanDiscard(t, i); return; }
            selKey = String(i);
            boardEl.querySelectorAll('.th-hand button.th-tile').forEach(b => b.classList.toggle('sel', b.dataset.key === selKey));
          });
        }
      }
      if (isReview && rvEval && lastIdxOfBase[k] === idx) {
        const isBest = rvBestBase === k;
        const isPick = rvPickBase === k;
        const slot = h('div', 'th-hslot' + (isPick ? (rvEval.isMatch || rvEval.isClose ? ' pick-ok' : ' pick-bad') : isBest ? ' best' : ''));
        const info = rvByBase.get(k);
        if (info || isBest || isPick) {
          const prob = info?.prob ?? 0;
          const pb = h('div', 'th-pbar' + (isBest ? ' top' : isPick ? (rvEval.isMatch || rvEval.isClose ? ' picked-ok' : ' picked-bad') : ''));
          pb.append(h('span', 'pct', fmtP(prob)));
          const tr = h('span', 'track');
          const fi = h('i', 'fill'); fi.style.width = Math.max(0, Math.min(100, prob * 100)).toFixed(1) + '%';
          tr.append(fi); pb.append(tr);
          slot.append(pb);
        }
        slot.append(el);
        if (isPick) slot.append(h('span', 'th-mark ' + (rvEval.isMatch || rvEval.isClose ? 'ok' : 'bad'), '实战'));
        else if (isBest) slot.append(h('span', 'th-mark top', '最优'));
        handEl.append(slot);
      } else {
        handEl.append(el);
      }
    });
    selfRow.append(handEl);
    if (!me.draw) {
      handEl.append(h('span', 'gap'));
      const ph = tileEl('back', 'draw-ph');
      ph.setAttribute('aria-hidden', 'true');
      handEl.append(ph);
    }
    if (me.melds.length) {
      const mz = h('div', 'th-mymelds');
      me.melds.forEach(ml => mz.append(renderMeld(ml)));
      selfRow.append(mz);
    }
    boardEl.append(selfRow);

    // 5) 扁平天凤动作钮（对局操作 or 复盘鸣牌概率展示）
    if (!isReview && !activeRun?.roundEnded && activeRun?.comboPick) {
      const cb = h('div', 'th-combo');
      activeRun.comboPick.list.forEach(mc => {
        const btn = h('button', 'th-combo-btn'); btn.type = 'button';
        const pm = parseKobaMeld(mc);
        const show = activeRun.comboPick.action === 'zimo_gang' ? [fromKoba(mc[0] + mc[1])] : pm.t.slice(0, -1);
        show.forEach(xt => btn.append(tileEl(xt, 'in')));
        btn.append(h('span', null, activeRun.comboPick.kind));
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (activeRun.comboPick.action === 'zimo_gang') humanZimoAction('gang', mc);
          else humanCallAction(activeRun.comboPick.action, mc);
        });
        cb.append(btn);
      });
      const cancel = h('button', 'th-combo-btn', '取消'); cancel.type = 'button';
      cancel.addEventListener('click', e => { e.stopPropagation(); activeRun.comboPick = null; renderBoard(); });
      cb.append(cancel);
      boardEl.append(cb);
    } else if (!isReview && !activeRun?.roundEnded) {
      const acts = [];
      if (W.type === 'zimo') {
        if (activeRun.riichiArmed) acts.push({ key: 'rcancel', label: '取消立直', cls: 'riichi', fn: () => humanZimoAction('riichi_toggle') });
        else {
          if (W.canTsumo) acts.push({ key: 'tsumo', label: '自摸', cls: 'win', fn: () => humanZimoAction('tsumo') });
          if (W.lizhiList?.length) acts.push({ key: 'riichi', label: '立直', cls: 'riichi', fn: () => humanZimoAction('riichi_toggle') });
          if (W.gangList?.length) acts.push({ key: 'zgang', label: '杠', cls: '', fn: () => humanZimoAction('gang') });
          if (W.canKyushu) acts.push({ key: 'kyushu', label: '流局', cls: 'skip', fn: () => humanZimoAction('kyushu') });
        }
      } else if (W.type === 'call') {
        if (W.canRon) acts.push({ key: 'ron', label: '荣和', cls: 'win', fn: () => humanCallAction('ron') });
        if (W.pengList?.length) acts.push({ key: 'peng', label: '碰', cls: '', fn: () => humanCallAction('peng') });
        if (W.chiList?.length) acts.push({ key: 'chi', label: '吃', cls: '', fn: () => humanCallAction('chi') });
        if (W.gangList?.length) acts.push({ key: 'cgang', label: '杠', cls: '', fn: () => humanCallAction('gang') });
        acts.push({ key: 'skip', label: '跳过', cls: 'skip', fn: () => humanCallAction('skip') });
      }
      if (acts.length) {
        const ac = h('div', 'th-actions');
        acts.forEach(sp => {
          const b = h('button', 'th-act ' + sp.cls, sp.label); b.type = 'button';
          b.dataset.key = sp.key;
          if (selKey === sp.key) b.classList.add('sel');
          b.addEventListener('click', e => {
            e.stopPropagation();
            const immediate = sp.key === 'riichi' || sp.key === 'rcancel' || !TWO_TAP || selKey === sp.key;
            if (immediate) return sp.fn();
            selKey = sp.key;
            ac.querySelectorAll('.th-act').forEach(x => x.classList.toggle('sel', x.dataset.key === selKey));
          });
          ac.append(b);
        });
        boardEl.append(ac);
      }
    } else if (isReview && decision?.phase === 'call' && decision.miai?.top?.length) {
      const ac = h('div', 'th-actions');
      decision.miai.top.slice(0, 4).forEach(c => {
        const isBest = c.key === decision.miai.bestKey;
        const isPick = c.key === decision.chosenKey;
        const cls = (isPick ? (decision.miai.isMatch || decision.miai.isClose ? 'rv-pick-ok' : 'rv-pick-bad') : isBest ? 'rv-best' : '');
        const b = h('div', 'th-act ' + cls);
        b.append(h('span', null, c.txt));
        b.append(h('span', 'sub', `${fmtP(c.prob)}${c.pt != null ? ' ' + fmtPt(c.pt) : ''}`));
        ac.append(b);
      });
      boardEl.append(ac);
    }

    // 6) 右下局中战术开关（摸切区分与出牌速度收纳至顶部「设置」）
    if (!isReview) {
      const sws = h('div', 'th-switches');
      const addSw = (id, label, on, fn) => {
        const b = h('button', 'th-sw', label); b.type = 'button'; b.id = id;
        b.setAttribute('aria-pressed', String(!!on));
        b.addEventListener('click', e => { e.stopPropagation(); fn(); });
        sws.append(b);
      };
      addSw('sw-nocall', '不吃碰', noCall, () => { noCall = !noCall; renderBoard(); });
      addSw('sw-autowin', '自动和', autoWin, () => { autoWin = !autoWin; renderBoard(); });
      addSw('sw-tsumogiri', '自动摸切', autoTsumogiri, () => { autoTsumogiri = !autoTsumogiri; renderBoard(); });
      boardEl.append(sws);
    }

    if (!isReview && !activeRun?.roundEnded && activeRun?.lastCallSay && performance.now() < activeRun.lastCallSay.until) {
      boardEl.append(h('div', `th-call-say s${activeRun.lastCallSay.r}`, activeRun.lastCallSay.txt));
    }

    renderToastOnly();

    // 7) 小局结算：中央半透明悬浮盘逐项「报菜名」（不遮挡四周摊牌）
    if (!isReview && activeRun?.roundEnded && !activeRun.ended) {
      boardEl.append(buildRoundOverlay(activeRun));
    }

    // 8) 原版天凤式手切/摸切飞牌与理牌动画
    playDiscardAnimation(isReview);
  }

  function playDiscardAnimation(isReview) {
    if (prefs.fast || isReview || !activeRun?.lastDiscard) return;
    const ld = activeRun.lastDiscard;
    if (ld.shownId === ld.id || performance.now() - ld.at > 500) return;
    ld.shownId = ld.id;
    const rvRows = boardEl.querySelectorAll(`.th-rv-anchor.s${ld.r} .th-rv-row .th-tile.rv`);
    const dstEl = rvRows[rvRows.length - 1];
    if (!dstEl || typeof dstEl.animate !== 'function') return;
    const handTiles = ld.r === 0
      ? [...boardEl.querySelectorAll('.th-hand .th-tile:not(.draw-ph)')]
      : [...boardEl.querySelectorAll(`.th-opp.s${ld.r} .bks .th-tile:not(.draw-ph)`)];
    const drawSlot = ld.r === 0
      ? boardEl.querySelector('.th-hand .draw-ph, .th-hand .gap + .th-tile, .th-hand .gap + .th-hslot .th-tile')
      : boardEl.querySelector(`.th-opp.s${ld.r} .bks .draw-tile, .th-opp.s${ld.r} .bks .draw-ph`);
    const srcEl = ld.isTsumogiri ? (drawSlot || handTiles[handTiles.length - 1])
      : (handTiles[Math.min(Math.max(0, ld.cutIdx), Math.max(0, handTiles.length - 1))] || drawSlot);
    if (srcEl) {
      const sr = srcEl.getBoundingClientRect(), dr = dstEl.getBoundingClientRect();
      const vx = (sr.left + sr.width / 2) - (dr.left + dr.width / 2);
      const vy = (sr.top + sr.height / 2) - (dr.top + dr.height / 2);
      const isRot = vpEl.classList.contains('table-view') && window.innerHeight > window.innerWidth;
      const isRiichiTile = !!dstEl.closest('.rv-riichi-wrap');
      const deg = -90 * ld.r + (isRiichiTile ? -90 : 0) + (isRot ? 90 : 0);
      const rad = -deg * Math.PI / 180;
      const lx = vx * Math.cos(rad) - vy * Math.sin(rad);
      const ly = vx * Math.sin(rad) + vy * Math.cos(rad);
      const baseTf = isRiichiTile ? 'translate(-50%, -50%) rotate(-90deg)' : '';
      dstEl.animate([
        { transform: `${baseTf ? baseTf + ' ' : ''}translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px) scale(0.92)`, opacity: 0.72 },
        { transform: baseTf || 'none', opacity: 1 }
      ], { duration: 155, easing: 'cubic-bezier(.22,.78,.28,1)' });
    }
    if (!ld.isTsumogiri && ld.hadDraw && handTiles.length) {
      const start = Math.max(0, Math.min(ld.cutIdx, handTiles.length - 1));
      for (let i = start; i < handTiles.length; i++) {
        handTiles[i].animate([
          { transform: 'translateX(calc(var(--w) * 1.05))' },
          { transform: 'translateX(0)' }
        ], { duration: 220, delay: 55, easing: 'ease-out' });
      }
    }
  }

  function applyRevealStep(ovEl, totalYakus) {
    const items = ovEl.querySelectorAll('.th-ro-yaku');
    items.forEach((el, i) => el.classList.toggle('on', roundRevealState.done || i < roundRevealState.step));
    const showEnd = roundRevealState.done;
    ovEl.querySelectorAll('.th-ro-total, .th-ro-compass').forEach(el => el.classList.toggle('on', showEnd));
    const uraRow = ovEl.querySelector('.th-ro-ura');
    if (uraRow) {
      uraRow.querySelectorAll('.th-tile').forEach(t => {
        if (showEnd && t.dataset.ura) {
          const real = tileEl(t.dataset.ura, 'in');
          t.replaceWith(real);
        }
      });
    }
  }
  function revealAllRoundOverlay(ovEl) {
    clearRoundRevealTimers();
    roundRevealState.done = true;
    roundRevealState.step = 999;
    const target = ovEl || boardEl.querySelector('.th-round-overlay');
    if (target) applyRevealStep(target, 999);
  }
  function buildRoundOverlay(S) {
    const g = S.game, m = g._model, myL = S.myL();
    const kLog = g._paipu.log[g._paipu.log.length - 1] || [];
    const hules = kLog.filter(e => e.hule).map(e => e.hule);
    const ping = kLog.find(e => e.pingju)?.pingju || null;
    const key = `${S.id}:${S.completedKyokus.length}:${hules.length}:${ping?.name || ''}`;
    if (roundRevealState.key !== key) {
      clearRoundRevealTimers();
      roundRevealState = { key, step: 0, done: !!prefs.fast || !hules.length, peek: false, timers: [] };
    }
    const ov = h('div', 'th-round-overlay' + (roundRevealState.peek ? ' peek' : ''));
    const head = h('div', 'th-ro-head');
    head.append(h('span', 'th-ro-title', roundLabel(m.zhuangfeng, m.jushu, m.changbang) + (hules.length ? ' 和牌' : ' 流局')));
    if (hules.length) {
      const desc = hules.map(hu => {
        const who = getPlayerInfo(S.players, m.player_id[hu.l]).name;
        const how = hu.baojia == null ? '自摸' : `荣和 ${getPlayerInfo(S.players, m.player_id[hu.baojia]).name}`;
        return `${who} ${how}`;
      }).join(' / ');
      head.append(h('span', 'th-ro-who', desc));
    }
    ov.append(head);

    let totalYakus = 0;
    if (hules.length) {
      const doraRow = h('div', 'th-ro-doras');
      const dGrp = h('div', 'th-ro-dora-grp');
      dGrp.append(h('span', null, '表宝:'));
      m.shan.baopai.map(fromKoba).forEach(t => dGrp.append(tileEl(t, 'in')));
      doraRow.append(dGrp);
      const uras = hules.find(hu => hu.fubaopai?.length)?.fubaopai || [];
      if (uras.length) {
        const uGrp = h('div', 'th-ro-dora-grp th-ro-ura');
        uGrp.append(h('span', null, '里宝:'));
        uras.forEach(k => {
          const code = fromKoba(k);
          if (roundRevealState.done) {
            uGrp.append(tileEl(code, 'in'));
          } else {
            const bk = tileEl('back', 'in');
            bk.dataset.ura = code;
            uGrp.append(bk);
          }
        });
        doraRow.append(uGrp);
      }
      ov.append(doraRow);

      hules.forEach((hu, hi) => {
        if (hi > 0) ov.append(h('div', 'th-ro-sep'));
        const entries = (hu.hupai || []).map(parseYakuEntry);
        totalYakus += entries.length;
        const grid = h('div', 'th-ro-yakus' + (entries.length < 4 ? ' single' : ''));
        entries.forEach(en => {
          const row = h('div', 'th-ro-yaku');
          row.append(h('span', null, en.name), h('span', 'fn', en.fanTxt));
          grid.append(row);
        });
        ov.append(grid);
        ov.append(h('div', 'th-ro-total', `${limitTitle(hu)}　${hu.defen}点`));
      });
    } else {
      ov.append(h('div', 'th-ro-total on', PINGJU_ZH[ping?.name] || ping?.name || '荒牌流局'));
    }

    const compass = h('div', 'th-ro-compass' + (roundRevealState.done ? ' on' : ''));
    [0, 1, 2, 3].forEach(r => {
      const l = (myL + r) % 4, pid = m.player_id[l], info = getPlayerInfo(S.players, pid), b = seatBalance(S, l);
      const cell = h('div', `th-ro-seat s${r}` + (r === 0 ? ' me' : ''));
      cell.append(h('div', 'sn', `${WIND_CHAR[l]} ${info.name}`));
      const scLine = h('div', null);
      scLine.append(h('span', 'sp', String(b.score)));
      if (b.delta) scLine.append(h('span', 'sd ' + (b.delta > 0 ? 'up' : 'dn'), fmtSigned(b.delta)));
      cell.append(scLine);
      compass.append(cell);
    });
    ov.append(compass);

    const foot = h('div', 'th-ro-foot');
    foot.append(h('span', 'th-ro-peek-lbl', `${roundLabel(m.zhuangfeng, m.jushu, m.changbang)} 结算已收起`));
    if (!roundRevealState.done) foot.append(h('span', 'th-ro-hint', '点击展开全部'));
    const btns = h('div', 'th-ro-btns');
    const peekBtn = h('button', 'th-btn' + (roundRevealState.peek ? ' warn' : ''), roundRevealState.peek ? '恢复结算' : '看牌河');
    peekBtn.type = 'button';
    peekBtn.addEventListener('click', e => {
      e.stopPropagation();
      roundRevealState.peek = !roundRevealState.peek;
      renderBoard();
    });
    const nextBtn = h('button', 'th-btn primary', '下一局');
    nextBtn.type = 'button';
    nextBtn.addEventListener('click', e => { e.stopPropagation(); advanceNextKyoku(); });
    btns.append(peekBtn, nextBtn);
    foot.append(btns);
    ov.append(foot);

    ov.addEventListener('click', e => {
      e.stopPropagation();
      if (roundRevealState.peek) {
        roundRevealState.peek = false;
        renderBoard();
        return;
      }
      if (!roundRevealState.done) revealAllRoundOverlay(ov);
    });

    applyRevealStep(ov, totalYakus);
    if (!roundRevealState.done && !roundRevealState.timers.length) {
      for (let i = 1; i <= totalYakus; i++) {
        const tid = setTimeout(() => {
          roundRevealState.step = i;
          const cur = boardEl.querySelector('.th-round-overlay');
          if (cur) applyRevealStep(cur, totalYakus);
        }, i * 340);
        roundRevealState.timers.push(tid);
      }
      const fin = setTimeout(() => {
        roundRevealState.done = true;
        roundRevealState.step = totalYakus;
        const cur = boardEl.querySelector('.th-round-overlay');
        if (cur) {
          applyRevealStep(cur, totalYakus);
          cur.querySelector('.th-ro-hint')?.remove();
        }
      }, totalYakus * 340 + 240);
      roundRevealState.timers.push(fin);
    }
    return ov;
  }

  // ---------- 复盘界面控制 ----------
  function enterReview(match, kIdx = 0, dIdx = 0) {
    if (!match?.kyokus?.length) {
      showToast('暂无可复盘的对局记录');
      return;
    }
    clearStepTimer();
    aiEpoch++;
    toastText = '';
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    closeModal();
    reviewState = { match, kIdx: Math.max(0, Math.min(kIdx, match.kyokus.length - 1)), dIdx, revealHands: false };
    $('th-review-bar').hidden = false;
    renderAll();
    if (miaiRuntime.ready && match.kyokus.some(k => k.decisions?.some(d => !d.miai))) {
      runReviewAnalysis(false);
    }
  }
  function exitReview() {
    reviewState = null;
    $('th-review-bar').hidden = true;
    renderAll();
    if (activeRun && !activeRun.ended && !activeRun.roundEnded && !activeRun.wait) {
      kickPump(activeRun);
    }
  }
  function renderReviewBar() {
    const bar = $('th-review-bar');
    if (!reviewState) { bar.hidden = true; return; }
    bar.hidden = false;
    const { match, kIdx, dIdx } = reviewState;
    const kyokusEl = $('rv-kyokus');
    kyokusEl.replaceChildren();
    match.kyokus.forEach((k, i) => {
      const b = h('button', 'th-rv-kbtn' + (i === kIdx ? ' active' : '')); b.type = 'button';
      b.textContent = `${k.label} (${fmtSigned(k.myDelta)})`;
      if ((k.decisions || []).some(d => d.miai?.isBlunder)) b.append(h('span', 'dot'));
      b.addEventListener('click', () => { reviewState.kIdx = i; reviewState.dIdx = 0; renderAll(); });
      kyokusEl.append(b);
    });
    const ev = computeMatchReviewStats(match);
    const metaEl = $('rv-meta');
    metaEl.innerHTML = ev.evaluated
      ? `一致率 <b>${fmtPct(ev.matched, ev.evaluated)}</b> · 打牌 ${fmtPct(ev.dMatch, ev.dTotal)} · 副露 ${fmtPct(ev.cMatch, ev.cTotal)} · 评分 <b>${ev.rating ?? '—'}</b> · 恶手 ${ev.blunders}`
      : `待分析 (${ev.total}手)`;

    const k = match.kyokus[kIdx];
    const decs = k?.decisions || [];
    const safeIdx = Math.max(0, Math.min(dIdx, Math.max(0, decs.length - 1)));
    reviewState.dIdx = safeIdx;
    $('rv-pos').textContent = decs.length ? `${safeIdx + 1} / ${decs.length}` : '0 / 0';
    $('rv-hands').setAttribute('aria-pressed', String(!!reviewState.revealHands));
    $('rv-hands').textContent = reviewState.revealHands ? '暗手: 明' : '暗手: 藏';

    const candsEl = $('rv-cands');
    candsEl.replaceChildren();
    const d = decs[safeIdx];
    if (d?.miai?.top?.length) {
      d.miai.top.slice(0, 5).forEach((c, ci) => {
        const isBest = ci === 0 || c.key === d.miai.bestKey;
        const isPick = c.key === d.chosenKey;
        const cls = isPick ? (d.miai.isMatch || d.miai.isClose ? 'pick-ok' : 'pick-bad') : (isBest ? 'best' : '');
        const chip = h('span', 'th-rv-cand ' + cls);
        const dealPart = c.deal != null && c.deal >= 0.01 ? ` 铳${Math.round(c.deal * 100)}%` : '';
        chip.textContent = `${isPick ? '▶' : ''}${c.txt} ${fmtP(c.prob)}${c.pt != null ? ' ' + fmtPt(c.pt) : ''}${dealPart}`;
        candsEl.append(chip);
      });
      if (d.miai.ptLoss != null && d.miai.ptLoss >= 0.01) {
        candsEl.append(h('span', 'th-rv-cand pick-bad', `亏 ${fmtPtLoss(d.miai.ptLoss)}pt`));
      }
    } else if (d) {
      candsEl.append(h('span', 'th-rv-cand', `实战: ${d.chosenTxt}（未评估 · 点「Miai 重评」分析）`));
    }
    setStatus(`复盘中：${match.mode === 'east' ? '东风战' : '东南战'} 第${match.rank}位 · ${k?.label || ''} ${d ? '· ' + d.chosenTxt : ''}`);
  }
  function stepReview(delta) {
    if (!reviewState) return;
    const { match } = reviewState;
    let { kIdx, dIdx } = reviewState;
    const decs = match.kyokus[kIdx]?.decisions || [];
    dIdx += delta;
    if (dIdx < 0) {
      if (kIdx > 0) { kIdx--; dIdx = Math.max(0, (match.kyokus[kIdx].decisions?.length || 1) - 1); }
      else dIdx = 0;
    } else if (dIdx >= decs.length) {
      if (kIdx + 1 < match.kyokus.length) { kIdx++; dIdx = 0; }
      else dIdx = Math.max(0, decs.length - 1);
    }
    reviewState.kIdx = kIdx; reviewState.dIdx = dIdx;
    renderAll();
  }
  function jumpNextBlunder() {
    if (!reviewState) return;
    const { match, kIdx, dIdx } = reviewState;
    const totalK = match.kyokus.length;
    for (let offset = 0; offset <= totalK; offset++) {
      const ki = (kIdx + offset) % totalK;
      const decs = match.kyokus[ki].decisions || [];
      const start = offset === 0 ? dIdx + 1 : 0;
      const end = offset === totalK ? dIdx : decs.length;
      for (let di = start; di < end; di++) {
        if (decs[di].miai?.isBlunder) {
          reviewState.kIdx = ki; reviewState.dIdx = di; renderAll(); return;
        }
      }
    }
    showToast('本场没有检出恶手');
  }
  async function runReviewAnalysis(force) {
    if (!reviewState) return;
    const match = reviewState.match;
    setStatus('Miai 分析中…');
    const ok = await analyzeMatchWithMiai(match, {
      force,
      bot: prefs.bot,
      onProgress: (cur, tot, ki, kt) => setStatus(`Miai 分析中… ${cur}/${tot} 手（${ki}/${kt}局）`)
    });
    if (ok) showToast('Miai 复盘分析完成');
    renderAll();
  }

  // ---------- 弹窗（新対局 / 局结算 / 终局 / 戦績） ----------
  function openModal(kind, buildFn) {
    modalBox.replaceChildren();
    modalBox.dataset.kind = kind;
    buildFn(modalBox);
    modalEl.hidden = false;
  }
  function closeModal() {
    modalEl.hidden = true;
    modalBox.replaceChildren();
    modalBox.dataset.kind = '';
  }

  function openSettingsModal() {
    openModal('settings', box => {
      const render = () => {
        box.replaceChildren();
        const head = h('div', 'th-m-head');
        head.append(h('span', 'th-m-title', '设置'));
        const cls = h('button', 'th-btn', '关闭'); cls.type = 'button'; cls.onclick = closeModal;
        head.append(cls); box.append(head);

        const tgRow = h('div', 'th-opt-row');
        tgRow.append(h('span', 'th-opt-label', '牌河区分摸切与手切'));
        const tgBtns = h('div', 'th-opt-btns');
        [[false, '关闭（全部同色 · 天凤原版）'], [true, '开启（摸切略暗 · 辅助读牌）']].forEach(([v, lbl]) => {
          const b = h('button', 'th-btn', lbl); b.type = 'button';
          b.setAttribute('aria-pressed', String(prefs.showTg === v));
          b.onclick = () => { prefs.showTg = v; writeJson(KEYS.prefs, prefs); renderBoard(); render(); };
          tgBtns.append(b);
        });
        tgRow.append(tgBtns);
        tgRow.append(h('p', 'th-note', '原版天凤牌河全部同色，靠手牌飞出与理牌动画区分手切/摸切；也可开启摸切略暗辅助读牌。'));
        box.append(tgRow);

        const spRow = h('div', 'th-opt-row');
        spRow.append(h('span', 'th-opt-label', 'AI 出牌速度'));
        const spBtns = h('div', 'th-opt-btns');
        [[false, '拟真（真人思考节奏）'], [true, '快速（减少等待）']].forEach(([v, lbl]) => {
          const b = h('button', 'th-btn', lbl); b.type = 'button';
          b.setAttribute('aria-pressed', String(!!prefs.fast === v));
          b.onclick = () => { prefs.fast = v; writeJson(KEYS.prefs, prefs); render(); };
          spBtns.append(b);
        });
        spRow.append(spBtns);
        spRow.append(h('p', 'th-note', '控制三家 AI 每次出牌与鸣牌的停顿节奏；对局中点击桌面空白处也可立即跳过等待。'));
        box.append(spRow);

        const bRow = h('div', 'th-opt-row');
        bRow.append(h('span', 'th-opt-label', '默认 Miai 风格'));
        const bBtns = h('div', 'th-opt-btns');
        Object.entries(MIAI_BOTS).forEach(([k, info]) => {
          const b = h('button', 'th-btn', `${info.label}（${info.desc}）`); b.type = 'button';
          b.setAttribute('aria-pressed', String(prefs.bot === k));
          b.onclick = () => {
            prefs.bot = k;
            writeJson(KEYS.prefs, prefs);
            if (activeRun) { activeRun.bot = k; activeRun.miaiHandConfigured = false; saveActiveState(); }
            updateAiPill();
            render();
          };
          bBtns.append(b);
        });
        bRow.append(bBtns);
        box.append(bRow);

        const matRow = h('div', 'th-opt-row');
        matRow.append(h('span', 'th-opt-label', '桌面配色'));
        const matBtns = h('div', 'th-opt-btns');
        [['navy', '天凤深蓝（默认）'], ['green', '经典墨绿']].forEach(([v, lbl]) => {
          const b = h('button', 'th-btn', lbl); b.type = 'button';
          b.setAttribute('aria-pressed', String(prefs.mat === v));
          b.onclick = () => { prefs.mat = v; writeJson(KEYS.prefs, prefs); applyMat(); render(); };
          matBtns.append(b);
        });
        matRow.append(matBtns);
        box.append(matRow);

        const verTxt = $('version')?.textContent || '';
        if (verTxt) box.append(h('div', 'th-m-foot', null));
        if (verTxt) box.lastChild.append(h('span', 'th-ver-inline', `版本 ${verTxt}`));
      };
      render();
    });
  }

  function openReplaysModal() {
    openModal('replays', box => {
      const head = h('div', 'th-m-head');
      head.append(h('span', 'th-m-title', '牌谱复盘'));
      const cls = h('button', 'th-btn', '关闭'); cls.type = 'button'; cls.onclick = closeModal;
      head.append(cls); box.append(head);

      const hasPartial = !!(activeRun && !activeRun.ended && activeRun.completedKyokus.length > 0);
      if (hasPartial) {
        const pb = h('div', 'th-partial-box');
        const names = activeRun.completedKyokus.map(k => k.label).join('、');
        pb.append(h('span', null, `当前对局已完成 ${activeRun.completedKyokus.length} 局（${names}）`));
        const btn = h('button', 'th-btn primary', '复盘已完小局'); btn.type = 'button';
        btn.onclick = () => enterReview({
          id: activeRun.id + '_partial', _partial: true,
          finishedAt: Date.now(), mode: activeRun.mode, bot: activeRun.bot,
          players: clone(activeRun.players || fallbackPlayers()),
          rank: '进行中', point: 0, kyokus: clone(activeRun.completedKyokus)
        }, activeRun.completedKyokus.length - 1, 0);
        pb.append(btn); box.append(pb);
      }

      const hist = loadHistory().filter(m => m.kyokus?.length);
      if (hist.length) {
        const tw = h('div', 'th-table-wrap');
        const tb = h('table', 'th-table');
        tb.innerHTML = '<tr><th>时间</th><th>场种</th><th>顺位</th><th>点数(PT)</th><th>一致率</th><th>评分</th><th></th></tr>';
        hist.forEach(m => {
          const ev = m.reviewStats || computeMatchReviewStats(m);
          const tr = h('tr');
          tr.innerHTML = `<td>${fmtDate(m.finishedAt)}</td><td>${m.mode === 'east' ? '东风' : '东南'}</td>` +
            `<td>${m.rank}位</td><td>${m.defen ?? '—'}(${fmtSigned(m.point)})</td>` +
            `<td>${ev.evaluated ? fmtPct(ev.matched, ev.evaluated) : '待评'}</td>` +
            `<td>${ev.rating ?? '—'}</td>`;
          const tdAct = h('td');
          const btn = h('button', 'th-btn', '复盘'); btn.type = 'button';
          btn.onclick = () => enterReview(m, 0, 0);
          tdAct.append(btn); tr.append(tdAct); tb.append(tr);
        });
        tw.append(tb); box.append(tw);
        const foot = h('div', 'th-m-foot');
        const r = h('div', 'th-m-foot-r');
        const quick = h('button', 'th-btn primary', '直接复盘上一场'); quick.type = 'button';
        quick.onclick = () => enterReview(hist[0], 0, 0);
        r.append(quick); foot.append(r); box.append(foot);
      } else if (!hasPartial) {
        box.append(h('div', 'th-empty', '当前还没有已结束的牌局。\n每打完一小局或整场结束，都可以在这里逐手回放牌谱、查看 Miai 推荐率与一致率评分。'));
      }
    });
  }

  function openNewMatchModal() {
    const pf = stats.profile || defaultProfile();
    let pickMode = prefs.mode;
    let pickBot = prefs.bot;
    const autoLobby = bestLobbyForProfile(pf);
    openModal('new', box => {
      const head = h('div', 'th-m-head');
      head.append(h('span', 'th-m-title', '新对局'));
      const cls = h('button', 'th-btn', '关闭'); cls.type = 'button'; cls.onclick = closeModal;
      head.append(cls); box.append(head);

      const mRow = h('div', 'th-opt-row');
      mRow.append(h('span', 'th-opt-label', '对局场数'));
      const mBtns = h('div', 'th-opt-btns');
      const bRow = h('div', 'th-opt-row');
      bRow.append(h('span', 'th-opt-label', 'Miai 顺位风格'));
      const bBtns = h('div', 'th-opt-btns');
      const infoNote = h('p', 'th-note', '');

      const renderOptBtns = () => {
        mBtns.replaceChildren();
        [['east', '四麻 东风战'], ['south', '四麻 东南战（半庄）']].forEach(([v, lbl]) => {
          const b = h('button', 'th-btn', lbl); b.type = 'button';
          b.setAttribute('aria-pressed', String(pickMode === v));
          b.onclick = () => { pickMode = v; renderOptBtns(); };
          mBtns.append(b);
        });
        bBtns.replaceChildren();
        Object.entries(MIAI_BOTS).forEach(([k, info]) => {
          const b = h('button', 'th-btn', `${info.label}（${info.desc}）`); b.type = 'button';
          b.setAttribute('aria-pressed', String(pickBot === k));
          b.onclick = () => { pickBot = k; renderOptBtns(); };
          bBtns.append(b);
        });
        const pts = [0, 1, 2, 3].map(r => calcDanDelta(pickMode, autoLobby, r + 1, pf.danIdx));
        const need = danNeedPt(pf.danIdx);
        const ptStr = need > 0 ? `${pf.pt}/${need}pt` : '满段';
        infoNote.textContent = `当前：${pf.name} ${danName(pf.danIdx)}（${ptStr} · ${fmtRate(pf.rate)}） · 当前段位 pt：1位${fmtSigned(pts[0])} / 2位${fmtSigned(pts[1])} / 3位${fmtSigned(pts[2])} / 4位${fmtSigned(pts[3])}`;
      };
      mRow.append(mBtns); bRow.append(bBtns);
      renderOptBtns();
      box.append(mRow, bRow, infoNote);
      box.append(h('p', 'th-note', '自动按当前段位与 R 值匹配同级对手并计分（新人 0pt / R1500 起步，R1800 起牌桌显示 R 值）。三家 AI 均由 Miai 驱动，随段位通过受控温度平滑调节棋力；复盘分析始终为满血 Miai。'));

      const foot = h('div', 'th-m-foot');
      if (activeRun && !activeRun.ended) {
        const cont = h('button', 'th-btn', '继续当前对局'); cont.type = 'button'; cont.onclick = closeModal;
        foot.append(cont);
      }
      const go = h('button', 'th-btn primary', activeRun && !activeRun.ended ? '放弃并新开一局' : '开始对局');
      go.type = 'button'; go.onclick = () => startNewMatch(pickMode, pickBot);
      foot.append(go); box.append(foot);
    });
  }

  function openRoundEndModal(S) {
    const g = S.game, m = g._model, myL = S.myL();
    const kLog = g._paipu.log[g._paipu.log.length - 1] || [];
    const hules = kLog.filter(e => e.hule).map(e => e.hule);
    const ping = kLog.find(e => e.pingju)?.pingju || null;
    openModal('round_end', box => {
      const head = h('div', 'th-m-head');
      head.append(h('span', 'th-m-title', roundLabel(m.zhuangfeng, m.jushu, m.changbang) + ' 结算'));
      box.append(head);

      if (hules.length) {
        hules.forEach(hu => {
          const wPid = m.player_id[hu.l];
          const who = getPlayerInfo(S.players, wPid).name;
          const how = hu.baojia == null ? '自摸' : `荣和(${getPlayerInfo(S.players, m.player_id[hu.baojia]).name})`;
          const fan = hu.damanguan ? '役满' : `${hu.fu ? hu.fu + '符' : ''}${hu.fanshu}番`;
          box.append(h('div', 'th-yaku-line', `${who} ${how} ${hu.defen}点 · ${fan}（${(hu.hupai || []).map(fmtYaku).join(' · ')}）`));
          if (hu.fubaopai?.length) {
            const ur = h('div', 'th-reveal-row');
            ur.append(h('span', 'th-opt-label', '里宝指示:'));
            hu.fubaopai.forEach(k => ur.append(tileEl(fromKoba(k), 'in')));
            box.append(ur);
          }
        });
      } else {
        box.append(h('div', 'th-yaku-line', PINGJU_ZH[ping?.name] || ping?.name || '荒牌流局'));
      }

      const tb = h('table', 'th-table');
      tb.innerHTML = '<tr><th>玩家</th><th>自风</th><th>点数</th><th>本局收支</th></tr>';
      [0, 1, 2, 3].forEach(r => {
        const l = (myL + r) % 4, pid = m.player_id[l], info = getPlayerInfo(S.players, pid), b = seatBalance(S, l);
        const tr = h('tr', r === 0 ? 'me' : '');
        const tdN = h('td', null, `${danName(info.danIdx)}　${info.name}`);
        tr.append(tdN, h('td', null, WIND_CHAR[l]), h('td', null, String(b.score)), h('td', null, fmtSigned(b.delta)));
        tb.append(tr);
      });
      box.append(tb);

      const foot = h('div', 'th-m-foot');
      const nx = h('button', 'th-btn primary', '下一局'); nx.type = 'button'; nx.onclick = advanceNextKyoku;
      foot.append(nx); box.append(foot);
      nx.focus({ preventScroll: true });
    });
  }

  function openMatchEndModal(match) {
    const ev = computeMatchReviewStats(match);
    const lob = TENHOU_LOBBIES[match.lobby] || TENHOU_LOBBIES.ippan;
    openModal('match_end', box => {
      const head = h('div', 'th-m-head');
      head.append(h('span', 'th-m-title', `对局结束 · ${match.mode === 'east' ? '东风战' : '东南战'} 第${match.rank}位`));
      const cls = h('button', 'th-btn', '关闭'); cls.type = 'button'; cls.onclick = closeModal;
      head.append(cls); box.append(head);

      const plList = match.players || fallbackPlayers(lob.id);
      const pd = match.profileDelta;
      if (pd) {
        const pf = stats.profile || defaultProfile();
        const bar = h('div', 'th-profile-bar');
        const main = h('div', 'th-profile-main');
        main.append(h('span', 'th-profile-name', pf.name));
        const dTxt = pd.promoted ? `${danName(pd.oldDanIdx)} → ${danName(pd.newDanIdx)} 升段`
          : pd.demoted ? `${danName(pd.oldDanIdx)} → ${danName(pd.newDanIdx)} 降段`
          : danName(pd.newDanIdx);
        main.append(h('span', 'th-profile-dan', dTxt));
        const ptSpan = h('span', pd.ptDelta >= 0 ? 'th-delta-up' : 'th-delta-dn', `${fmtSigned(pd.ptDelta)}pt`);
        const rSpan = h('span', 'th-profile-rate', `${fmtRate(pd.oldRate)} → ${fmtRate(pd.newRate)} (${fmtRateDelta(pd.rateDelta)})`);
        main.append(ptSpan, rSpan);
        bar.append(main);
        const need = danNeedPt(pd.newDanIdx);
        if (need > 0) {
          const prog = h('div', 'th-profile-prog');
          const track = h('div', 'th-profile-track');
          const fill = h('i', 'th-profile-fill');
          fill.style.width = Math.max(0, Math.min(100, (pd.newPt * 100 / need))).toFixed(1) + '%';
          track.append(fill);
          prog.append(track, h('span', 'th-profile-pt', `${pd.newPt}/${need}`));
          bar.append(prog);
        }
        box.append(bar);
      }

      const tb = h('table', 'th-table');
      tb.innerHTML = '<tr><th>顺位</th><th>玩家</th><th>终局点数</th><th>PT</th><th>R变动</th></tr>';
      [0, 1, 2, 3].map(pid => ({ pid, rk: match.finalRank[pid], sc: match.finalDefen[pid], pt: match.finalPoint[pid] }))
        .sort((a, b) => a.rk - b.rk)
        .forEach(x => {
          const info = getPlayerInfo(plList, x.pid, lob.id);
          const rd = match.finalRateDeltas?.[x.pid];
          const tr = h('tr', x.pid === 0 ? 'me' : '');
          tr.append(
            h('td', null, `${x.rk}位`),
            h('td', null, `${danName(info.danIdx)} R${Math.floor(info.rate ?? 1500)}　${info.name}`),
            h('td', null, String(x.sc)),
            h('td', null, fmtSigned(x.pt)),
            h('td', rd == null ? '' : (rd >= 0 ? 'th-delta-up' : 'th-delta-dn'), rd == null ? '—' : fmtRateDelta(rd))
          );
          tb.append(tr);
        });
      box.append(tb);

      const grid = h('div', 'th-m-grid');
      const addCard = (val, lbl) => {
        const c = h('div', 'th-stat-card');
        c.append(h('b', null, val), h('span', null, lbl));
        grid.append(c);
      };
      addCard(ev.evaluated ? fmtPct(ev.matched, ev.evaluated) : '等待分析', `总一致率 (${ev.matched}/${ev.evaluated})`);
      addCard(ev.evaluated ? String(ev.rating ?? '—') : '—', 'AI 评分');
      addCard(ev.dTotal ? fmtPct(ev.dMatch, ev.dTotal) : '—', '打牌一致率');
      addCard(ev.cTotal ? fmtPct(ev.cMatch, ev.cTotal) : '—', '副露一致率');
      addCard(ev.evaluated ? `${ev.blunders} (${fmtPct(ev.blunders, ev.evaluated)})` : '—', '恶手数 / 率');
      addCard(ev.avgLoss != null ? `${ev.avgLoss.toFixed(3)}pt` : '—', '平均PT损失');
      box.append(grid);

      const foot = h('div', 'th-m-foot');
      const rvBtn = h('button', 'th-btn warn', '复盘本场'); rvBtn.type = 'button';
      rvBtn.onclick = () => enterReview(match, 0, 0);
      const stBtn = h('button', 'th-btn', '查看战绩'); stBtn.type = 'button';
      stBtn.onclick = openStatsModal;
      const nwBtn = h('button', 'th-btn primary', '再来一局'); nwBtn.type = 'button';
      nwBtn.onclick = () => openNewMatchModal();
      foot.append(stBtn, rvBtn, nwBtn); box.append(foot);
    });
  }

  function openStatsModal() {
    let filter = 'all';
    openModal('stats', box => {
      const render = () => {
        box.replaceChildren();
        const head = h('div', 'th-m-head');
        head.append(h('span', 'th-m-title', '战绩统计'));
        const cls = h('button', 'th-btn', '关闭'); cls.type = 'button'; cls.onclick = closeModal;
        head.append(cls); box.append(head);

        const pf = stats.profile || defaultProfile();
        const pfBar = h('div', 'th-profile-bar');
        const pfMain = h('div', 'th-profile-main');
        pfMain.append(
          h('span', 'th-profile-name', pf.name),
          h('span', 'th-profile-dan', danName(pf.danIdx)),
          h('span', 'th-profile-rate', fmtRate(pf.rate)),
          h('span', 'th-note', `最高 ${danName(pf.maxDanIdx ?? pf.danIdx)} · ${fmtRate(pf.maxRate ?? pf.rate)}`)
        );
        pfBar.append(pfMain);
        const need = danNeedPt(pf.danIdx);
        if (need > 0) {
          const prog = h('div', 'th-profile-prog');
          const track = h('div', 'th-profile-track');
          const fill = h('i', 'th-profile-fill');
          fill.style.width = Math.max(0, Math.min(100, (pf.pt * 100 / need))).toFixed(1) + '%';
          track.append(fill);
          prog.append(track, h('span', 'th-profile-pt', `${pf.pt}/${need}`));
          pfBar.append(prog);
        }
        box.append(pfBar);

        const tabs = h('div', 'th-opt-btns');
        [['all', '全部'], ['east', '东风战'], ['south', '东南战']].forEach(([k, lbl]) => {
          const b = h('button', 'th-btn', lbl); b.type = 'button';
          b.setAttribute('aria-pressed', String(filter === k));
          b.onclick = () => { filter = k; render(); };
          tabs.append(b);
        });
        box.append(tabs);

        const bk = stats[filter] || emptyBucket();
        const avgRank = bk.matches ? ((bk.ranks[0] + bk.ranks[1] * 2 + bk.ranks[2] * 3 + bk.ranks[3] * 4) / bk.matches).toFixed(2) : '—';
        const avgLoss = bk.ptLossCount ? bk.ptLossSum / bk.ptLossCount : null;
        const bar = h('div', 'th-rank-bar');
        [0, 1, 2, 3].forEach(i => {
          const pct = bk.matches ? (bk.ranks[i] * 100 / bk.matches) : 25;
          if (!pct) return;
          const seg = h('div', `r${i + 1}`, pct >= 12 ? `${Math.round(pct)}%` : '');
          seg.style.width = pct + '%';
          bar.append(seg);
        });
        box.append(bar);
        box.append(h('div', 'th-rank-legend', `1位 ${bk.ranks[0]} · 2位 ${bk.ranks[1]} · 3位 ${bk.ranks[2]} · 4位 ${bk.ranks[3]}`));

        const grid = h('div', 'th-m-grid');
        const addCard = (val, lbl) => {
          const c = h('div', 'th-stat-card');
          c.append(h('b', null, val), h('span', null, lbl));
          grid.append(c);
        };
        addCard(String(bk.matches), '总场数');
        addCard(avgRank, '平均顺位');
        addCard(fmtSigned(Number(bk.ptSum.toFixed(1))), '累计PT');
        addCard(fmtPct(bk.wins, bk.rounds), '和牌率');
        addCard(fmtPct(bk.dealIns, bk.rounds), '放铳率');
        addCard(fmtPct(bk.riichis, bk.rounds), '立直率');
        addCard(fmtPct(bk.openRounds, bk.rounds), '副露率');
        addCard(fmtPct(bk.evalMatched, bk.evalDecisions), 'Miai一致率');
        addCard(avgLoss != null ? String(fmtRating(avgLoss)) : '—', '平均评分');
        addCard(fmtPct(bk.evalBlunders, bk.evalDecisions), '恶手率');
        box.append(grid);
        box.append(h('p', 'th-note', '生涯数据按全部已完赛对局永久累计（不含进行中的小局）。段位与 R 值自动按当前段位对应规则计算；三家 AI 均由 Miai 驱动并随段位通过受控温度调节棋力。'));

        const foot = h('div', 'th-m-foot');
        const exp = h('button', 'th-btn', '导出数据 JSON'); exp.type = 'button';
        exp.onclick = () => {
          const blob = new Blob([JSON.stringify({ stats, history: loadHistory() }, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `tenhou-miai-backup-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        };
        const clr = h('button', 'th-btn danger', '清空记录'); clr.type = 'button';
        clr.onclick = () => {
          if (!confirm('确定要清空所有战绩与对局记录吗？（段位与 R 值将重置为初始状态）')) return;
          stats = { all: emptyBucket(), east: emptyBucket(), south: emptyBucket(), profile: defaultProfile() };
          writeJson(KEYS.stats, stats);
          writeJson(KEYS.history, []);
          render();
        };
        const fr = h('div', 'th-m-foot-r');
        fr.append(exp, clr); foot.append(fr); box.append(foot);
      };
      render();
    });
  }

  function applyMat() {
    $('th-app')?.classList.toggle('mat-green', prefs.mat === 'green');
  }
  function renderAll() {
    applyMat();
    updateAiPill();
    renderBoard();
    renderReviewBar();
  }

  // ---------- 横屏切换与事件绑定 ----------
  function setLandscape(on) {
    prefs.landscape = !!on;
    vpEl.classList.toggle('table-view', !!on);
    const btn = $('btn-landscape');
    btn.setAttribute('aria-pressed', String(!!on));
    btn.textContent = on ? '退出横屏' : '横屏';
    writeJson(KEYS.prefs, prefs);
  }
  $('btn-landscape').onclick = () => setLandscape(!prefs.landscape);
  $('btn-new').onclick = openNewMatchModal;
  $('btn-stats').onclick = openStatsModal;
  $('btn-settings').onclick = openSettingsModal;
  $('btn-review').onclick = () => {
    if (reviewState) { exitReview(); return; }
    openReplaysModal();
  };
  $('th-ai-pill').onclick = () => {
    if (miaiRuntime.status === 'error' || miaiRuntime.status === 'idle') {
      miaiRuntime.status = 'idle'; miaiRuntime.ensureLoaded();
    } else if (miaiRuntime.ready) {
      const order = ['C', 'B', 'A'];
      prefs.bot = order[(order.indexOf(prefs.bot) + 1) % order.length];
      writeJson(KEYS.prefs, prefs);
      if (activeRun) { activeRun.bot = prefs.bot; activeRun.miaiHandConfigured = false; saveActiveState(); }
      updateAiPill();
      showToast(`已切换风格：${MIAI_BOTS[prefs.bot].label}`);
    }
  };
  $('rv-first').onclick = () => { if (reviewState) { reviewState.dIdx = 0; renderAll(); } };
  $('rv-prev').onclick = () => stepReview(-1);
  $('rv-next').onclick = () => stepReview(1);
  $('rv-blunder').onclick = jumpNextBlunder;
  $('rv-hands').onclick = () => { if (reviewState) { reviewState.revealHands = !reviewState.revealHands; renderAll(); } };
  $('rv-reanalyze').onclick = () => runReviewAnalysis(true);
  $('rv-exit').onclick = exitReview;

  boardEl.addEventListener('dblclick', e => e.preventDefault());
  boardEl.addEventListener('click', () => {
    if (activeRun?.roundEnded && !activeRun.ended && roundRevealState.peek) {
      roundRevealState.peek = false;
      renderBoard();
      return;
    }
    if (skipWaitResolve) { clearStepTimer(); return; }
    if (hlKey != null) { clearHl(); return; }
    if (selKey != null) {
      selKey = null;
      boardEl.querySelectorAll('.sel').forEach(e => e.classList.remove('sel'));
    }
  });
  modalEl.addEventListener('click', e => {
    if (e.target === modalEl && modalBox.dataset.kind !== 'round_end') closeModal();
  });
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (reviewState) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); stepReview(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stepReview(1); }
      else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); jumpNextBlunder(); }
      else if (e.key === 'Escape') { exitReview(); }
      return;
    }
    if (activeRun?.roundEnded && !activeRun.ended && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      if (!roundRevealState.done) revealAllRoundOverlay();
      else advanceNextKyoku();
      return;
    }
    if (e.key === 'Escape') {
      if (!modalEl.hidden && modalBox.dataset.kind !== 'round_end') closeModal();
      else if (activeRun?.roundEnded && !activeRun.ended && roundRevealState.peek) { roundRevealState.peek = false; renderBoard(); }
      else if (activeRun?.riichiArmed) { activeRun.riichiArmed = false; renderBoard(); }
      else if (activeRun?.comboPick) { activeRun.comboPick = null; renderBoard(); }
    } else if (e.key === ' ' && skipWaitResolve) {
      e.preventDefault();
      clearStepTimer();
    }
  });
  window.addEventListener('pagehide', saveActiveState);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveActiveState(); });

  // 暴露最小调试/测试接口
  window.TenhouApp = {
    get active() { return activeRun; },
    get review() { return reviewState; },
    get stats() { return stats; },
    get profile() { return stats.profile; },
    get history() { return loadHistory(); },
    startNewMatch, enterReview, exitReview, humanDiscard, humanZimoAction, humanCallAction,
    advanceNextKyoku, saveActiveState, computeMatchReviewStats, analyzeMatchWithMiai,
    openStatsModal, openNewMatchModal, openSettingsModal, openReplaysModal, jumpNextBlunder, renderAll,
    calcDanDelta, calcRateDelta, applyProfileProgression, bestLobbyForProfile,
    aiTempConfig, pickMiaiCandidate,
    setFast(on) { prefs.fast = !!on; writeJson(KEYS.prefs, prefs); }
  };

  // ---------- 启动 ----------
  if (prefs.landscape) setLandscape(true);
  miaiRuntime.ensureLoaded();
  prewarmOfflineAssets();

  const resumed = restoreActiveState();
  if (resumed) {
    activeRun = resumed;
    if (resumed._migratedPlayers) saveActiveState();
    renderAll();
    showToast('已恢复上次未完对局（点「新对局」可重开）', 3200);
    kickPump(resumed);
  } else {
    startNewMatch(prefs.mode, prefs.bot);
  }
})();
