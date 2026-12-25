"""离线回归：用小型 NAGA 事件串走导入、回放、双模型检查和种子比对。"""
from contextlib import redirect_stdout
from copy import deepcopy
from io import StringIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'tools'), str(ROOT / 'skills/naga-to-cuoti/scripts')]
from build_hands import build_questions, select_report, write_outputs
from check_hands import check, validate_hand
from import_naga import analyze_player, convert_to_record

DAY = '2026-12-22'
REPORT = DAY + '_naga_fixture.json'
ME = 2


def event(kind, **msg):
    return {'info': {'msg': {'type': kind, **msg}}}


def naga(hand, *events):
    start = event('start_kyoku', bakaze='E', kyoku=1, honba=0, kyotaku=0,
                  oya=0, scores=[25000]*4, dora_marker='E', tehais=[[], [], hand, []])
    return {'naga_types': {'0': 'ニシキ', '1': 'アナンタ'},
            'player_info': {'name': list('ABCD')}, 'pred': [[start, *events]]}


def question(kind, choices, answer, **src):
    return {'id': 'sample', 'type': kind, 'date': DAY, 'choices': choices,
            'answers': [answer], 'options': [{'cut': c, 'shanten': 0, 'ukeire': 3} for c in choices],
            'src': {'kyoku': 'E1-0', **src}}


def convert(raw):
    return convert_to_record(raw, ME, 0, 'fixture')


def build(q, record):
    return build_questions([q], [(REPORT, record)])[0]


def draw(s0, s1):
    turn = event('tsumo', actor=ME, pai='1m', real_dahai='1m')
    turn['dahai_detail'] = [[[s0] + [0]*33, [s1] + [0]*33] for _ in range(2)]
    return turn


def riichi_sample():
    raw = naga(['2m']*2, draw(499, 9501), event('dahai', actor=ME, pai='1m', tsumogiri=True))
    q = question('riichi', ['立直', '不立直'], '立直', discard=1)
    return q, raw


class RedFiveTests(unittest.TestCase):
    def test_both_fives_have_independent_probabilities_and_options(self):
        for suit, plain_idx, red_idx in [('m', 4, 34), ('p', 13, 35), ('s', 22, 36)]:
            plain, red = '5'+suit, '5'+suit+'r'
            for actual, best in [(red, plain), (plain, red)]:
                turn = event('tsumo', actor=ME, pai=red, real_dahai=actual)
                values = [0]*37
                values[plain_idx], values[red_idx] = (9900, 100) if actual == red else (100, 9900)
                turn['dahai_pred'] = [values, None]
                turn['dahai_detail'] = [None, [values]]
                raw = naga([plain]+['1m','2m','3m']*3+['1p','2p','3p'], turn,
                           event('dahai', actor=ME, pai=actual, tsumogiri=actual == red))
                q = question('discard', [], best, discard=1)
                h = build(q, convert(raw))
                self.assertEqual(validate_hand(h), 0)
                for model in h['ais']:
                    self.assertEqual(model['probs'], [{'a':best, 'p':.99}, {'a':actual, 'p':.01}])
                with redirect_stdout(StringIO()) as output:
                    analyze_player(raw, ME)
                self.assertIn('双模型恶手', output.getvalue())

    def test_merged_five_requires_unique_color(self):
        turn = event('tsumo', actor=ME, pai='5mr', real_dahai='5mr')
        turn['dahai_pred'] = [[9900,0,0,0,100]+[0]*29]*2
        def entries(hand):
            return convert(naga(hand, turn))['review']['kyokus'][0]['entries']
        self.assertFalse(entries(['1m','5m']))
        self.assertEqual(entries(['1m'])[0]['details'][1]['action']['pai'], '5mr')


class SelectionTests(unittest.TestCase):
    def test_report_must_be_unique_even_if_only_one_contains_src(self):
        q, raw = riichi_sample()
        reports = [(REPORT, convert(raw)), (DAY + '_naga_other.json', {'mjai_log': []})]
        for order in (reports, reports[::-1]):
            with self.assertRaisesRegex(ValueError, 'game_id'):
                build_questions([q], order)
            h = build_questions([dict(q, game_id='fixture')], order)[0]
            self.assertEqual(h['game'], 'fixture')
        self.assertEqual(build_questions([q], reports[:1])[0]['game'], 'fixture')
        with self.assertRaisesRegex(ValueError, '找不到'):
            build_questions([dict(q, game_id='other')], reports)

    def test_bad_game_or_date_never_falls_back(self):
        for meta in ({}, {'date': ''}, {'date': '2026-12'}, {'date': '2026-12-21'},
                     {'date': DAY, 'game_id': 'wrong'}, {'date': DAY, 'game_id': None}):
            with self.subTest(meta=meta), self.assertRaises(ValueError):
                select_report({'id': 'q', **meta}, [(REPORT, {})])

    def test_duplicate_id_rejected(self):
        q, raw = riichi_sample()
        with self.assertRaisesRegex(ValueError, '重复'):
            build_questions([q, q], [(REPORT, convert(raw))])

    def test_repeated_draw_uses_discard_index(self):
        first, second = draw(0, 0), draw(0, 0)
        first['dahai_pred'] = [[1, 9999]+[0]*32]*2
        second['dahai_pred'] = [[0, 10000]+[0]*32]*2
        discard = event('dahai', actor=ME, pai='1m', tsumogiri=True)
        record = convert(naga(['2m']*2, first, discard, second, discard))
        for n, expected in [(1, 0.0001), (2, 0)]:
            q = question('discard', [], '2m', discard=n)
            h = build(q, record)
            self.assertEqual(h['ai'][-1], {'a': '1m', 'p': expected})
            self.assertEqual(validate_hand(h), 0)


class ReachTests(unittest.TestCase):
    def test_branch_without_reach_matches_analysis_and_record(self):
        q, raw = riichi_sample()
        output = StringIO()
        with redirect_stdout(output):
            analyze_player(raw, ME)
        self.assertIn('立直分歧', output.getvalue())
        record = convert(raw)
        self.assertEqual(len(record['review']['kyokus'][0]['entries']), 2)
        h = build(q, record)
        self.assertEqual(h['pick'], '不立直')
        self.assertEqual(h['ai'][-1]['p'], 0.0499)
        self.assertEqual(validate_hand(h), 0)

    def test_no_phantom_reach_and_legacy_priority(self):
        q, raw = riichi_sample()
        turn = raw['pred'][0][1] = draw(10000, 0)
        self.assertEqual(len(convert(raw)['review']['kyokus'][0]['entries']), 1)
        turn['reach'] = [9700, None]
        h = build(q, convert(raw))
        self.assertEqual(h['ais'][0]['probs'][0], {'a':'立直', 'p':0.97})
        self.assertEqual(h['ais'][1]['probs'][0], {'a':'不立直', 'p':1})

    def test_declared_and_unrounded_threshold(self):
        q, raw = riichi_sample()
        q['answers'] = ['不立直']
        raw['pred'][0].insert(2, event('reach', actor=ME))
        raw['pred'][0][1] = draw(9501, 500)
        h = build(q, convert(raw))
        self.assertEqual(h['pick'], '立直')
        self.assertLess(h['ai'][-1]['p'], 0.05)
        validate_hand(h)
        raw['pred'][0][1] = draw(9500, 500)
        with self.assertRaisesRegex(ValueError, '5%'):
            validate_hand(build(q, convert(raw)))


class CallTests(unittest.TestCase):
    def test_distinct_chi_actions_and_actual(self):
        discard = event('dahai', actor=1, pai='5mr', tsumogiri=False)
        discard['huro'] = {str(ME): [{'0':4000, '1':3000, '2':100, '3':2900}]*2}
        chi = event('chi', actor=ME, target=1, pai='5mr', consumed=['6m', '4m'])
        raw = naga(['3m', '4m', '6m', '7m'], discard, event('reach_accepted', actor=1), chi)
        record = convert(raw)
        entry = record['review']['kyokus'][0]['entries'][0]
        self.assertEqual(entry['actual'], {'type':'chi', 'kind':2})
        self.assertEqual(record['mjai_log'][-1]['kind'], 2)
        q = question('call', ['低吃', '中吃', '高吃', '不碰'], '不碰', call=True, n=1)
        h = build(q, record)
        self.assertEqual(h['pick'], '中吃')
        self.assertEqual(h['ai'][0], {'a':'不碰', 'p':0.4})  # 不能把三种吃加到 0.6 当首选
        self.assertEqual(h['ai'][-1], {'a':'中吃', 'p':0.01})
        validate_hand(h)
        with self.assertRaisesRegex(ValueError, '吃法不唯一'):
            build(dict(q, choices=['吃', '不碰']), record)
        entry['actual']['kind'] = 1
        with self.assertRaisesRegex(ValueError, '匹配'):
            build(q, record)

    def test_single_chi_and_skip_aliases_and_missing_rate(self):
        discard = event('dahai', actor=1, pai='5m', tsumogiri=False)
        discard['huro'] = {str(ME): [{'0':1, '1':99}]*2}
        record = convert(naga(['6m', '7m'], discard, event('tsumo', actor=ME, pai='S')))
        for skip in ('不碰', '跳过'):
            q = question('call', ['吃', skip], '吃', **{'pass': {'tile':'5m', 'n':1}})
            h = build(q, record)
            self.assertEqual(h['pick'], skip)
            validate_hand(h)
            h['ais'][1]['probs'] = [{'a':'吃', 'p':1}]
            with self.assertRaisesRegex(ValueError, '缺少实战'):
                validate_hand(h)


class CheckerTests(unittest.TestCase):
    def setUp(self):
        q, raw = riichi_sample()
        self.h = build(q, convert(raw))

    def test_missing_or_duplicate_model_unselectable_answer_and_bad_prob(self):
        for edit in (lambda h: h['ais'].pop(),
                     lambda h: h['ais'][1].update(name=h['ais'][0]['name']),
                     lambda h: h['ais'][1].update(probs=[]),
                     lambda h: h['choices'].pop(),
                     lambda h: h['answers'].append('吃'),
                     lambda h: h['options'].pop(),
                     lambda h: h['ais'][1]['probs'][1].update(p=None),
                     lambda h: h['ais'][1]['probs'][1].update(p=float('nan')),
                     lambda h: h['ais'][1].update(probs=[{'a':'立直','p':1}])):
            h = deepcopy(self.h)
            edit(h)
            with self.assertRaises(ValueError):
                validate_hand(h)

    def test_legacy_omission_and_distinct_tops(self):
        h = dict(self.h, type='discard', hand=['2s','5sr'], draw='1s', pick='1s',
                 options=[{'cut': c} for c in ('1s','2s','5s')], answers=['2s'])
        h['ai'] = h['ais'][0]['probs'] = [{'a':'2s','p':0.9993}]
        h['ais'][1]['probs'] = [{'a':'5sr','p':0.9998}]
        with self.assertRaisesRegex(ValueError, '首选'):
            validate_hand(h)
        h['answers'].append('5s')
        self.assertEqual(validate_hand(h), 2)
        h['hand'].append('5s')
        with self.assertRaisesRegex(ValueError, '首选'):
            validate_hand(h)
        h['hand'].pop()
        h['ai'][0]['p'] = 0.91
        with self.assertRaisesRegex(ValueError, '总和'):
            validate_hand(h)

    def test_freshness_is_read_only(self):
        q, raw = riichi_sample()
        with TemporaryDirectory() as tmp, redirect_stdout(StringIO()):
            p = Path(tmp)
            report = p / REPORT
            report.write_text(json.dumps(convert(raw)))
            source, hands, seeds = p/'questions.json', p/'hands.json', p/'seed'
            source.write_text(json.dumps([q]))
            write_outputs([self.h], hands, seeds)
            check(p, [report])
            for file, bad in [(source, [dict(q, lesson='modified')]),
                              (hands, [dict(self.h, pick='立直')]),
                              (seeds / 'sample.json', {})]:
                old = file.read_text()
                file.write_text(json.dumps(bad))
                with self.assertRaisesRegex(ValueError, '过期'):
                    check(p, [report])
                self.assertEqual(file.read_text(), json.dumps(bad))
                file.write_text(old)
            (seeds/'extra.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, '多余'):
                check(p, [report])


if __name__ == '__main__':
    unittest.main()
