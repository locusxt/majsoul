"""由人工题目 + NAGA / Mortal 报告生成错题本题库。
用法: python tools/build_hands.py practice/questions.json practice/hands.json practice/seed  records/<报告>.json [更多报告...]
报告文件名以对局日期开头；同日多场时每题须填 game_id（如 92e9940f）。

questions.json 每题只写人工判断的部分：
  id, date, category(牌效/防守/副露), type(discard/call/riichi), src, answers, lesson, explain, situation
  可选: added（加入题库的日期，默认等于 date）, tags [细分标签，答题后才显示], notes {牌: 备注}（选项表备注列）, threat [座位]（没有立直时也按这些人算现物/生张，如 ["上家"]）
  副露题另写: choices（如 ["吃","不碰"]，"不碰"显示为跳过）, options（各选择的向听、有效牌、备注，cut 填选择名）
  立直题（听牌时立不立）: choices ["立直","不立直"], options 同上；src 用 discard，实战按当时有没有宣言立直判定
src: {"kyoku":"E1-1","discard":5}（第 5 次切牌前）、{"kyoku":"E4-1","call":true,"n":1}（第 1 次副露前）
     或 {"kyoku":"E1-1","pass":{"tile":"8s","n":1}}（别家第 1 次打出 8s、你没鸣的时候）

自动生成：手牌、摸牌、实战、巡目、选项表（向听、有效牌含七对子 / 只算一般形、现物或生张）、
牌桌（四家牌河、副露、点数、余牌、宝牌）、Mortal 推荐率 ai。
同时检查：正解是否在手里、解析里写的「N 枚」能否在选项表里找到。"""
import json,sys,os,re
from collections import Counter
from datetime import date
from pathlib import Path
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from mj import norm,idx,shanten,_std
from naga_actions import CHI, chi_kind, chi_kinds

LABEL=['自己','下家','对家','上家']; WIND='东南西北'

def snapshot(rep,key):
    """回放到 src 指定的时刻（实战动作之前），返回当时的完整状态；找不到返回 None。"""
    me=rep.get('player_id',0); st=None; round_index=-1
    for ev in rep['mjai_log']:
        t=ev['type']
        if t=='start_kyoku':
            round_index+=1
            k=f"{ev['bakaze']}{ev['kyoku']}-{ev['honba']}"
            st=dict(k=k,round_index=round_index,me=me,oya=ev['oya'],bakaze=ev['bakaze'],kyoku=ev['kyoku'],honba=ev['honba'],kyotaku=ev['kyotaku'],
                    scores=list(ev['scores']),dora=[ev['dora_marker']],left=70,river=[[] for _ in range(4)],all_disc=[[] for _ in range(4)],
                    melds=[[] for _ in range(4)],reach=[False]*4,after=[None]*4,pend=[False]*4,nd=0,nc=0,np=0,hand=list(ev['tehais'][me]),draw=None)
            continue
        if st is None or st['k']!=key['kyoku']: continue
        if t=='dahai' and ev['actor']!=me and 'pass' in key and norm(ev['pai'])==norm(key['pass']['tile']):
            st['np']+=1
            if st['np']==key['pass'].get('n',1):   # 这张牌已经打到牌河里，等你决定鸣不鸣
                a=ev['actor']; st['river'][a].append({'t':ev['pai'],'tg':ev['tsumogiri'],'r':st['pend'][a]})
                st['act']=ev; return st
        if t=='dahai' and ev['actor']==me and 'discard' in key and st['nd']+1==key['discard']:
            st['act']=ev; return st
        if t in('chi','pon','daiminkan') and ev['actor']==me and key.get('call') and st['nc']+1==key.get('n',1):
            st['act']=ev; return st
        if t=='tsumo':
            st['left']-=1
            if ev['actor']==me: st['hand'].append(ev['pai']); st['draw']=ev['pai']
        elif t=='dora': st['dora'].append(ev['dora_marker'])
        elif t=='reach': st['pend'][ev['actor']]=True; st['after'][ev['actor']]=set()
        elif t=='reach_accepted':
            a=ev['actor']; st['reach'][a]=True; st['scores'][a]-=1000; st['kyotaku']+=1
        elif t=='dahai':
            a=ev['actor']; st['river'][a].append({'t':ev['pai'],'tg':ev['tsumogiri'],'r':st['pend'][a]}); st['pend'][a]=False
            st['all_disc'][a].append(norm(ev['pai']))
            for p in range(4):   # 立直后任何人打出、立直家没和的牌也是现物（见逃振听）
                if st['after'][p] is not None: st['after'][p].add(norm(ev['pai']))
            if a==me: st['nd']+=1; st['hand'].remove(ev['pai']); st['draw']=None
        elif t in('chi','pon','daiminkan','ankan','kakan'):
            a=ev['actor']
            if a==me:
                for x in ev['consumed'] if t!='kakan' else [ev['pai']]: st['hand'].remove(x)
                st['draw']=None
            if t in('chi','pon','daiminkan'):
                st['river'][ev['target']].pop()
                if a==me: st['nc']+=1
            if t=='kakan':
                for m in st['melds'][a]:
                    if len(m['t'])==3 and norm(m['t'][0])==norm(ev['pai']): m['t'].append(ev['pai'])
            elif t=='ankan':
                st['melds'][a].append({'t':list(ev['consumed']),'f':0})
            else:
                # f: 被鸣的牌来自谁（相对鸣牌者）1=下家 2=对家 3=上家；t 的最后一张是被鸣的牌
                st['melds'][a].append({'t':list(ev['consumed'])+[ev['pai']],'f':(ev['target']-a)%4})
    return None

def counts(tiles):
    c=[0]*34
    for t in tiles: c[idx(t)]+=1
    return c

def ukeire2(c,nf,vis):
    """有效牌：(向听, 含七对子的枚数, 一般形向听, 一般形枚数)。vis 为场上可见张数（含自己手牌）。"""
    def uk(f):
        s=f(c); tot=0
        for i in range(34):
            if c[i]>=4: continue
            c[i]+=1
            if f(c)<s: tot+=max(0,4-vis[i])
            c[i]-=1
        return s,tot
    s,u=uk(lambda c:shanten(c,nf)); ss,us=uk(lambda c:_std(tuple(c),4-nf))
    return s,u,ss,us

def call_label(q, action, hand, tile):
    choices = q['choices']
    if action['type'] == 'chi':
        kinds = chi_kinds(tile, hand)
        kind = chi_kind(action)
        if kind is not None and kind not in kinds:
            raise ValueError(f"{q['id']}: 吃牌 kind 与手牌不符")
        if '吃' in choices:
            if len(kinds) != 1:
                raise ValueError(f"{q['id']}: 吃法不唯一，请按低吃/中吃/高吃细分选项和概率")
            return '吃'
        if kind not in CHI:
            raise ValueError(f"{q['id']}: 缺少吃牌 kind，需从原报告重新导入")
        return CHI[kind]
    return {'pon':'碰', 'daiminkan':'杠', 'none':'跳过' if '跳过' in choices else '不碰'}[action['type']]


def review_entry(q, rep, st):
    """先限定小局，再逐一核实决策类型、手牌、摸牌/副露牌和实战动作。"""
    entries = rep['review']['kyokus'][st['round_index']]['entries']
    want = Counter(st['hand'])
    act = st['act']
    selected, discards = [], []
    for e in entries:
        if 'src' in e:
            src = e['src']
            if ('discard' in src and src['discard'] != st['nd'] + 1
                    or 'call' in src and src['n'] != st['nc'] + 1
                    or 'pass' in src and src['pass']['n'] != st['np']):
                continue
        actual = e['actual']
        if actual['type'] in ('dahai', 'reach'):
            reach = any(x['action']['type'] == 'reach' for x in e['details'])
            if not reach:
                discards.append(e)
            if q['type'] != ('riichi' if reach else 'discard') or e['tile'] != st['draw']:
                continue
            if (actual['type'] == 'reach') != (reach and st['pend'][st['me']]):
                continue
            if actual['type'] == 'dahai' and actual.get('pai') != act['pai']:
                continue
        else:
            if q['type'] != 'call' or e['tile'] != act['pai']:
                continue
            expected = 'none' if act['type'] == 'dahai' else act['type']
            if actual['type'] != expected:
                continue
            if expected == 'chi' and 'kind' in actual and chi_kind(actual) != chi_kind(act):
                continue
        if Counter(e['state']['tehai']) == want:
            selected.append(e)
    if len(selected) > 1 and q['type'] == 'discard':
        # 旧报告同一手牌重复摸切时，按本局第几打核对，不拿首条顶替。
        selected = [e for e in discards[st['nd']:st['nd']+1] if e in selected]
    if len(selected) != 1:
        raise ValueError(f"{q['id']}: AI 记录匹配到 {len(selected)} 条，无法唯一定位")
    return selected[0]


def pack(q, st, details):
    rows = []
    for x in details:
        action = x['action']
        if q['type'] == 'riichi':
            label = {'reach':'立直', 'dahai':'不立直'}[action['type']]
        elif q['type'] == 'discard':
            label = action['pai']
        else:
            label = call_label(q, action, st['hand'], st['act']['pai'])
        rows.append({'a': label, 'p': x['prob']})
    if len({row['a'] for row in rows}) != len(rows):
        raise ValueError(f"{q['id']}: 存在重复动作，不可合并推荐率")
    return sorted(rows, key=lambda row: -row['p'])


def build(q,rep,st):
    me=st['me']; nf=len(st['melds'][me])
    seats=[]
    for rel in range(4):
        p=(me+rel)%4
        seats.append({'label':LABEL[rel],'wind':WIND[(p-st['oya'])%4],'score':st['scores'][p],'river':st['river'][p],
                      'melds':st['melds'][p],'riichi':st['reach'][p],'oya':p==st['oya']})
    table={'round':f"{'东南西北'['ESWN'.index(st['bakaze'])]}{st['kyoku']}局",'honba':st['honba'],'kyotaku':st['kyotaku'],
           'left':st['left'],'dora':st['dora'],'seats':seats}
    act=st['act']; hand=sorted(st['hand'],key=lambda t:(idx(t),t))
    o=dict(q); o['table']=table
    if q['type']=='call':
        o['hand']=hand; o['draw']=None
        o['callTile']=act['pai']; o['callFrom']=LABEL[((act['actor'] if act['type']=='dahai' else act['target'])-me)%4]
        o['pick']=call_label(q, {'type':'none'} if act['type']=='dahai' else act, hand, act['pai'])
        o['turn']=f"第{st['nd']+1}巡"
    elif q['type']=='riichi':
        d=st['draw']
        if d: hand.remove(d)
        o['hand']=hand; o['draw']=d; o['pick']='立直' if st['pend'][me] else '不立直'; o['turn']=f"第{st['nd']+1}打"
        o['riichiTile']=act['pai']
    else:
        d=st['draw']
        if d: hand.remove(d)
        o['hand']=hand; o['draw']=d; o['pick']=act['pai']; o['turn']=f"第{st['nd']+1}打"
        # 选项表
        vis=[0]*34
        for t in st['dora']: vis[idx(t)]+=1
        for s in seats:
            for x in s['river']: vis[idx(x['t'])]+=1
            for m in s['melds']:
                for t in m['t']: vis[idx(t)]+=1
        full=st['hand']
        for t in full: vis[idx(t)]+=1
        threats=[(me+r)%4 for r in range(1,4) if st['reach'][(me+r)%4]]
        threats+=[(me+LABEL.index(l))%4 for l in q.get('threat',[]) if (me+LABEL.index(l))%4 not in threats]
        c=counts(full); rows=[]
        for b in sorted({norm(t) for t in full},key=idx):
            c[idx(b)]-=1; s,u,ss,us=ukeire2(c,nf,vis); c[idx(b)]+=1
            row={'cut':b,'shanten':s,'ukeire':u,'ukStd':us if ss==s else None}
            if threats: row['safe']='现物' if all(b in st['all_disc'][p] or (st['after'][p] and b in st['after'][p]) for p in threats) else '生张'
            note=q.get('notes',{}).get(b)
            if note: row['safe']=(row.get('safe','')+'，' if row.get('safe') else '')+note
            rows.append(row)
        # 牌效相同，判题与概率仍须保留赤黑两个选项。旧题未涉及赤五时不改选项表。
        actions=set(q['answers'])|{o['pick']}
        for tile in sorted(actions):
            if tile.endswith('r') and tile in full and norm(tile) in full:
                plain=next(r for r in rows if r['cut']==norm(tile))
                rows.append(dict(plain,cut=tile))
        ans={a if a in full and norm(a) in full else norm(a) for a in q['answers']}
        rows.sort(key=lambda r:(r['shanten'],-r['ukeire'],r['cut'] not in ans))
        miss=ans-{r['cut'] for r in rows}
        if miss: raise ValueError(f"{q['id']}: 正解 {miss} 不在手牌里")
        best=rows[0]
        show=[r for i,r in enumerate(rows) if i<3 or r['cut'] in ans or r['cut'] in (o['pick'],norm(o['pick']))]
        for r in show:   # 退向听的选项不列枚数，避免和同向听的比
            if r['shanten']>best['shanten']: r['ukeire']=None; r['ukStd']=None
        o['options']=show
    entry = review_entry(q, rep, st)
    o['ai'] = pack(q, st, entry['details'])
    if entry.get('details_all') and rep.get('ai_names'):
        if len(rep['ai_names']) != len(entry['details_all']):
            raise ValueError(f"{q['id']}: 模型名与推荐率列表长度不同")
        o['ais'] = [{'name': name, 'probs': pack(q, st, details or [])}
                    for name, details in zip(rep['ai_names'], entry['details_all'])]
    # 解析里的「N 枚」要能在选项表里找到
    nums={x for r in o.get('options',[]) for x in (r.get('ukeire'),r.get('ukStd')) if x is not None}
    for t in q.get('explain',[]):
        for n in re.findall(r'(\d+)\s*枚',t):
            if q['type']=='discard' and int(n) not in nums: raise ValueError(f"{q['id']}: 解析写了 {n} 枚，选项表里没有这个数（{sorted(nums)}）")
    return o


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def select_report(q, reports):
    day = q.get('date')
    if not isinstance(day, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day):
        raise ValueError(f"{q['id']}: 缺少或无效的 date")
    date.fromisoformat(day)
    candidates = []
    for name, rep in reports:
        match = re.fullmatch(r'(\d{4}-\d{2}-\d{2})_(?:naga|mortal)_([\w-]+)\.json', name)
        if match and day == match[1] and ('game_id' not in q or q['game_id'] == match[2]):
            candidates.append((match[2], rep))
    if len(candidates) != 1:
        raise ValueError(f"{q['id']}: {day} 匹配到 {len(candidates)} 份报告，请核对 date 和 game_id={q.get('game_id')!r}")
    return candidates[0]


def build_questions(questions, reports):
    if not questions:
        raise ValueError('空题库，拒绝生成')
    ids = set()
    out = []
    for i, q in enumerate(questions, 1):
        key = q.get('id')
        if not isinstance(key, str) or not re.fullmatch(r'[\w-]+', key) or key in ids:
            raise ValueError(f'无效或重复的题目 ID: {key!r}')
        ids.add(key)
        if {'ai', 'ais', 'aiName', 'pick', 'game', 'hand', 'draw', 'table'} & q.keys():
            raise ValueError(f'{key}: 题目源不得包含自动生成字段')
        src = q['src']
        kinds = set(src) & {'discard', 'call', 'pass'}
        if len(kinds) != 1 or (q['type'] == 'call') != ('discard' not in kinds) or q['type'] not in ('discard','call','riichi'):
            raise ValueError(f'{key}: type 与 src 不匹配')
        game, rep = select_report(q, reports)
        st = snapshot(rep, src)
        if not st:
            raise ValueError(f'{key}: 报告 {game} 中找不到 {src}')
        o = build(q, rep, st)
        o['order'] = i
        o.setdefault('added', q['date'])
        if rep.get('ai_name'):
            o['aiName'] = rep['ai_name']
        o['game'] = game
        out.append(o)
    return out


def seed(o):
    return {k:v for k,v in o.items() if k != 'id'}


def write_outputs(out, out_path, seed_dir):
    Path(out_path).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    seed_dir = Path(seed_dir)
    seed_dir.mkdir(parents=True, exist_ok=True)
    ids = {o['id'] for o in out}
    for f in seed_dir.glob('*.json'):
        if f.stem not in ids:
            f.unlink()
            print('  删除种子', f.name)
    for o in out:
        (seed_dir / (o['id'] + '.json')).write_text(json.dumps(seed(o), ensure_ascii=False), encoding='utf-8')


def load_reports(paths):
    return [(Path(p).name, read_json(p)) for p in paths]


def main():
    qs_path, out_path, seed_dir, *paths = sys.argv[1:]
    out = build_questions(read_json(qs_path), load_reports(paths))
    for o in out:
        print(o['id'],o['turn'],'实战',o['pick'],'|',' '.join(f"{r['cut']}:{r['shanten']}向{r['ukeire']}/{r.get('ukStd')}" for r in o.get('options',[])))
    write_outputs(out, out_path, seed_dir)
    print(f"共 {len(out)} 题 → {out_path}，种子 → {seed_dir}")


if __name__ == '__main__':
    try:
        main()
    except ValueError as exc:
        sys.exit(str(exc))
