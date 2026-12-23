"""只读 CI 检查：从题目源和报告重建，校验双蛇规则，再比对 hands.json 及所有种子。"""
import argparse
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from build_hands import build_questions, load_reports, read_json, seed
from naga_actions import CHI, chi_kinds
from mj import norm


def quiz_action(hand, action):
    # 对齐前端 quizTile：仅有赤五时兼容普通五牌码；赤黑并存时不能合并。
    tiles = hand['hand'] + [hand['draw']]
    if hand['type'] == 'discard' and action in ('5m', '5p', '5s'):
        if action not in tiles and action + 'r' in tiles:
            return action + 'r'
    return action


def validate_hand(h):
    """返回仅能给出实切概率上界的旧模型数。任何无法证实的阈值均不通过。"""
    def require(ok, reason):
        if not ok:
            raise ValueError(f"{h['id']}: {reason}")

    def actions(values, field):
        require(isinstance(values, list) and values and all(isinstance(a, str) and a for a in values),
                f'{field} 为空或无效')
        result = {quiz_action(h, a) for a in values}
        require(len(result) == len(values), f'{field} 动作重复')
        return result

    answers = actions(h.get('answers'), 'answers')
    cuts = actions([o['cut'] for o in h['options']], 'options')
    pick = quiz_action(h, h['pick'])
    if h['type'] == 'discard':
        choices = set(h['hand'])
        if h['draw']:
            choices.add(h['draw'])
        require(cuts <= choices, '选项不在手中')
    else:
        choices = actions(h.get('choices'), 'choices')
        require(choices == cuts and len(choices) >= 2, 'choices 与 options 不一致或选项不足')
        if h['type'] == 'riichi':
            require(choices == {'立直', '不立直'}, '立直选项无效')
        else:
            tile = norm(h['callTile'])
            n = sum(norm(t) == tile for t in h['hand'])
            legal = {'不碰', '跳过'}
            if n >= 2:
                legal.add('碰')
            if n >= 3:
                legal.add('杠')
            if h['callFrom'] == '上家':
                kinds = chi_kinds(tile, h['hand'])
                legal.update(CHI[k] for k in kinds)
                if len(kinds) == 1:
                    legal.add('吃')
            require(choices <= legal and len(choices & {'不碰', '跳过'}) == 1, '副露选项无效或缺少跳过')
            require('吃' not in choices or not choices.intersection(CHI.values()), '不可混用吃和细分吃法')
    require(answers <= cuts and pick in cuts, '正解或实战动作不可选择')
    require(pick not in answers, '实战动作不能同时为正解')

    models = h.get('ais') or []
    names = [m.get('name') for m in models]
    require(len(models) == 2 and all(isinstance(n, str) and n.strip() for n in names)
            and len({n.strip() for n in names}) == 2, '需要两个不同模型')
    require(h.get('ai') and any(m['name'] == h.get('aiName') and m['probs'] == h['ai'] for m in models),
            '基准模型与双模型记录不一致')
    omitted = 0
    for model in models:
        name = model['name']
        rows = model.get('probs') or []
        labels = actions([r['a'] for r in rows], f'{name} 推荐率')
        probs = {quiz_action(h, r['a']): r['p'] for r in rows}
        require(all(type(p) in (int, float) and math.isfinite(p) and 0 <= p <= 1 for p in probs.values()),
                f'{name} 推荐率无效')
        require(labels <= choices, f'{name} 含不可选择动作 {labels - choices}')
        total = math.fsum(probs.values())
        # 旧记录省略极小切牌且只保留四位小数，不能把明显残缺的分布当作完整输入。
        require(abs(1 - total) <= 0.0035, f'{name} 推荐率总和异常: {total}')
        best = max(probs.values())
        tops = {a for a in labels if probs[a] == best}
        require(tops <= answers, f'{name} 首选 {tops - answers} 不在正解中')
        if pick not in probs:
            require(h['type'] == 'discard', f'{name} 缺少实战动作 {pick} 概率')
            require(not (pick.endswith('r') and norm(pick) in choices), f'{name} 赤黑五并存，实切概率不明')
            # 分布未列出的总质量 + 各项可能的四舍五入误差是保守上界，不是精确 0。
            upper = max(0.0, 1 - total) + len(rows) * 0.00005
            require(upper < 0.05, f'{name} 实切概率上界不能证明低于 5%')
            omitted += 1
        else:
            require(probs[pick] < 0.05, f'{name} 实战 {pick} 推荐率 {probs[pick]} 不低于 5%')
    return omitted


def check(practice, reports):
    expected = build_questions(read_json(practice / 'questions.json'), load_reports(reports))
    omitted = sum(validate_hand(h) for h in expected)
    hands = read_json(practice / 'hands.json')
    ids = [h['id'] for h in expected]
    if ids != [h['id'] for h in hands]:
        raise ValueError('hands.json 的 ID 或顺序与源题库不一致')
    seeds = practice / 'seed'
    diff = set(ids) ^ {f.stem for f in seeds.glob('*.json')}
    if diff:
        raise ValueError(f'种子缺失或多余: {sorted(diff)}')
    for want, got in zip(expected, hands):
        key = want['id']
        for path, source, generated in [('hands.json', want, got),
                                        (f'seed/{key}.json', seed(want), read_json(seeds / (key + '.json')))]:
            if json.dumps(source, sort_keys=True) != json.dumps(generated, sort_keys=True):
                raise ValueError(f'{key}: {path} 已过期，请重新运行 build_hands.py')
    print(f'{len(ids)} 题检查通过，源数据、双模型、hands.json 和种子一致；'
          f'{omitted} 处旧实切概率省略，仅验证上界 < 5%，不视为 0。')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--practice', type=Path, default=ROOT / 'practice')
    parser.add_argument('reports', nargs='*', type=Path, help='默认检查 records/ 全部 NAGA 报告')
    args = parser.parse_args()
    try:
        check(args.practice, args.reports or sorted((ROOT / 'records').glob('*_naga_*.json')))
    except (ValueError, KeyError, TypeError, IndexError, OSError) as exc:
        sys.exit(f'题库检查失败: {exc}')
