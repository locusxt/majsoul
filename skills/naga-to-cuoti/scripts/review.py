#!/usr/bin/env python3
"""从仓库根目录运行。prepare 只生成临时材料，apply 默认只验证。"""
import argparse
from datetime import date
import json
from pathlib import Path
import sys

# 个人安装的 skill 也使用当前工作树的构建器，不能写回 skill 所在目录。
ROOT = Path.cwd()
sys.path[:0] = [str(Path(__file__).resolve().parent), str(ROOT / 'tools')]
from build_hands import build_questions, load_reports, pack, read_json, select_report, snapshot, write_outputs
from check_hands import check, validate_hand
from import_naga import convert_to_record, extract_report_id, load_naga, player_seat, SNAKE_ZH
from mj import norm


def decision(entry):
    src = entry['src']
    if 'discard' in src:
        reach = any(row['action']['type'] == 'reach' for row in entry['details'])
        return ('riichi' if reach else 'discard'), str(src['discard']) + ('-reach' if reach else '')
    if 'pass' in src:
        return 'call', 'pass-' + src['pass']['tile'] + str(src['pass']['n'])
    return 'call', 'call' + str(src['n'])


def draft(day, game, record, entry):
    kind, action = decision(entry)
    src = entry['src']
    key = f"{day.replace('-', '')}-{src['kyoku']}-{action}-{game}"
    q = dict(id=key, date=day, game_id=game, type=kind, src=src)
    st = snapshot(record, src)
    if not st:
        raise ValueError(f'{key} 无法回放')
    if kind != 'discard':
        q['choices'] = ['立直', '不立直'] if kind == 'riichi' else ['不碰']
    models = [pack(q, st, rows) for rows in entry['details_all']]
    q['answers'] = list(dict.fromkeys(row['a'] for rows in models for row in rows
                                      if row['p'] == rows[0]['p']))
    if kind == 'call':
        q['choices'] = list(dict.fromkeys(row['a'] for rows in models for row in rows))
    if kind != 'discard':
        q['options'] = [dict(cut=c, shanten=None, ukeire=None, safe='') for c in q['choices']]
    elif any(t.endswith('r') and norm(t) in st['hand'] and norm(t) in q['answers'] + [st['act']['pai']]
             for t in st['hand']):
        raise ValueError(f'{key} 赤黑五并存，无法区分推荐率')
    hand = build_questions([q], [(f'{day}_naga_{game}.json', record)])[0]
    if validate_hand(hand):
        raise ValueError(f'{key} 缺少实切概率')
    return hand


def candidates(day, game, record):
    result = {}
    for kyoku in record['review']['kyokus']:
        for entry in kyoku['entries']:
            # 先排除常规动作，避免为整场每一打重复计算牌效。缺失值不可视为 0。
            models = entry['details_all']
            if len(models) != 2 or not all(models):
                continue
            actual = entry['actual']
            def matches(action):
                if actual['type'] == action['type'] == 'dahai':
                    return norm(actual['pai']) == norm(action['pai'])
                return actual == action
            if not all(any(matches(r['action']) and r['prob'] < 0.05 for r in rows) for rows in models):
                continue
            try:
                hand = draft(day, game, record, entry)
            except ValueError as exc:
                print('跳过待核实的决策', entry['src'], exc, file=sys.stderr)
                continue
            if hand['id'] in result:
                raise ValueError(f"重复决策 {hand['id']}")
            result[hand['id']] = hand
    return result


def prepare(source, player, day, local_file, folder):
    if date.fromisoformat(day).isoformat() != day:
        raise ValueError('对局日请用 YYYY-MM-DD')
    report_id, raw = load_naga(source, local_file)
    if 'player_info' not in raw or 'pred' not in raw:
        raise ValueError('需要 NAGA 原始报告，不能用已转换的记录')
    me = player_seat(raw, player)
    types = raw['naga_types']
    if len(raw['player_info']['name']) != 4 or len(types) != 2 or len(set(types.values())) != 2:
        raise ValueError('错题本需要四人麻将和两个不同的 NAGA 模型')
    if not all(t in SNAKE_ZH for t in types.values()):
        raise ValueError('未知模型，请先核对中文蛇名')
    record = convert_to_record(raw, me, 0, report_id)
    game = report_id[:8]
    hands = candidates(day, game, record)
    lessons = []
    for key, h in hands.items():
        category = {'discard': '牌效', 'riichi': '立直', 'call': '副露'}[h['type']]
        lesson = dict(id=key, category=category, situation='', lesson='', explain=['牌效分析：', ''])
        if h['type'] != 'discard':
            lesson['options'] = h['options']
        lessons.append(lesson)
    folder.mkdir(mode=0o700, exist_ok=False)
    for name, data in [(f'{day}_naga_{game}.json', record), ('candidates.json', list(hands.values())),
                       ('lessons.json', lessons)]:
        (folder / name).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"座位 {me}，{len(raw['pred'])} 局，{record['ai_names']}，双模型候选 {len(hands)} 题 → {folder}")
    for h in hands.values():
        print(h['id'], h['pick'], '→', ' / '.join(h['answers']))


def complete(hand, lesson):
    allowed = {'id', 'category', 'situation', 'lesson', 'explain', 'notes', 'tags', 'threat'}
    if hand['type'] != 'discard':
        allowed.add('options')
        rows = lesson['options']
        if (sorted(r['cut'] for r in rows) != sorted(hand['choices']) or
                any(type(r['shanten']) is not int or not r['safe'].strip() for r in rows)):
            raise ValueError('请补全立直或副露各选项的向听与说明')
    text = lesson['explain']
    if (lesson.keys() - allowed or lesson['category'] not in ('牌效', '防守', '立直', '副露')
            or not lesson['situation'].strip() or not lesson['lesson'].strip()
            or not isinstance(text, list) or len(text) < 2 or not all(t.strip() for t in text)
            or not text[0].startswith('牌效分析：') or not text[0].removeprefix('牌效分析：').strip()):
        raise ValueError(f"{hand['id']} 解析不完整或含禁止覆盖的字段")
    q = {k: hand[k] for k in ('date', 'game_id', 'type', 'src', 'answers', 'choices') if k in hand}
    return dict(q, **lesson, added=date.today().isoformat())


def apply(folder, write=False, root=ROOT):
    paths = list(folder.glob('*_naga_*.json'))
    if len(paths) != 1:
        raise ValueError('临时目录应只有一份待入库记录')
    path = paths[0]
    day, game = path.stem.split('_naga_')
    record = read_json(path)
    rid = extract_report_id(record['source_url'])
    if day != date.fromisoformat(day).isoformat() or game != rid[:8]:
        raise ValueError('记录文件名与报告不符')
    practice = root / 'practice'
    reports = sorted((root / 'records').glob('*_naga_*.json'))
    existing = load_reports(reports)
    for name, old in existing:
        if name == path.name or extract_report_id(old['source_url']) == rid:
            raise ValueError(f'报告已存在或编号冲突：{name}，未覆盖')
    lessons = read_json(folder / 'lessons.json')
    if not lessons:
        print('没有选题，未写入')
        return
    # 不信任临时预览中的答案、手牌或概率，按报告重新生成，再用整库检查器复核。
    hands = candidates(day, game, record)
    new = [complete(hands[row['id']], row) for row in lessons]
    questions = read_json(practice / 'questions.json')
    check(practice, reports)
    for q in questions:
        if q['date'] == day and 'game_id' not in q:
            q['game_id'] = select_report(q, existing)[0]
    out = build_questions(questions + new, existing + [(path.name, record)])
    for h in out:
        validate_hand(h)
    print(f'新增 {len(new)} 题，共 {len(out)} 题', [q['id'] for q in new])
    if not write:
        print('预检通过，未写入仓库')
        return
    target = root / 'records' / path.name
    with target.open('x', encoding='utf-8') as stream:
        json.dump(record, stream, ensure_ascii=False, allow_nan=False)
    (practice / 'questions.json').write_text(json.dumps(questions + new, ensure_ascii=False, indent=1), encoding='utf-8')
    write_outputs(out, practice / 'hands.json', practice / 'seed')
    check(practice, reports + [target])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    prep = commands.add_parser('prepare', help='仅在新目录中生成报告、候选和解析模板')
    prep.add_argument('source', help='NAGA URL 或报告 ID')
    prep.add_argument('--player', required=True)
    prep.add_argument('--date', required=True)
    prep.add_argument('--file', type=Path, help='离线原始 JSON 或 gzip')
    prep.add_argument('--out', type=Path, required=True)
    commit = commands.add_parser('apply', help='按 lessons.json 筛选并校验完整题库')
    commit.add_argument('folder', type=Path)
    commit.add_argument('--write', action='store_true', help='校验通过后写入当前仓库')
    args = parser.parse_args()
    if args.command == 'prepare':
        prepare(args.source, args.player, args.date, args.file, args.out)
    else:
        apply(args.folder, args.write)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, TypeError, IndexError, OSError) as exc:
        sys.exit(f'牌谱导入失败：{exc}')
