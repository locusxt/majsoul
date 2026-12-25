"""牌谱 skill 的离线端到端测试，只写临时题库。"""
from contextlib import redirect_stdout
import gzip
from io import StringIO
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from test_naga import DAY, ME, REPORT, build, convert, draw, event, naga, riichi_sample, write_outputs
from import_naga import extract_report_id, player_seat
from review import apply, candidates, prepare, read_json


def mistake(rate=499):
    turn = draw(0, 0)
    turn['dahai_pred'] = [[499, 9501, 0] + [0]*31, [rate, 0, 10000-rate] + [0]*31]
    return naga('2m 3m 4m 5m 6m 7m 8m 1p 2p 3p 5s 5s E'.split(), turn,
                event('dahai', actor=ME, pai='1m', tsumogiri=True))


class ReviewTests(unittest.TestCase):
    def test_source_and_player(self):
        self.assertEqual(extract_report_id('https://naga.dmv.nico/reports/ABC-123.json.gz'), 'ABC-123')
        for bad in ('https://game.maj-soul.com/1/?paipu=abc', '../bad', 'a?b', ''):
            with self.assertRaises(ValueError):
                extract_report_id(bad)
        raw = mistake()
        self.assertEqual(player_seat(raw, 'c'), ME)
        raw['player_info']['name'][0] = 'c'
        for who in ('C', 'absent'):
            with self.assertRaises(ValueError):
                player_seat(raw, who)

    def test_exact_threshold_missing_and_multiple_answers(self):
        h, = candidates(DAY, 'fixture', convert(mistake())).values()
        self.assertEqual(h['answers'], ['2m', '3m'])
        self.assertEqual(h['pick'], '1m')
        self.assertFalse(candidates(DAY, 'fixture', convert(mistake(500))))
        raw = mistake()
        raw['pred'][0][1]['dahai_pred'][1] = None
        self.assertFalse(candidates(DAY, 'fixture', convert(raw)))

    def test_riichi_and_discard_are_independent(self):
        raw = mistake()
        raw['pred'][0][1]['reach'] = [9900, 9900]
        hands = list(candidates(DAY, 'fixture', convert(raw)).values())
        self.assertEqual([h['type'] for h in hands], ['riichi', 'discard'])
        self.assertEqual(hands[0]['pick'], '不立直')
        self.assertEqual(hands[0]['answers'], ['立直'])

    def test_skipped_red_five_and_actual_chi(self):
        discard = event('dahai', actor=1, pai='5mr', tsumogiri=False)
        discard['huro'] = {str(ME): [{'0':1, '1':99}]*2}
        raw = naga(['6m', '7m'], event('dahai', actor=3, pai='5m', tsumogiri=False),
                   discard, event('tsumo', actor=ME, pai='E'))
        h, = candidates(DAY, 'fixture', convert(raw)).values()
        self.assertEqual(h['src']['pass'], {'tile': '5m', 'n': 2})
        self.assertEqual(h['answers'], ['低吃'])
        self.assertEqual(h['pick'], '不碰')
        discard['huro'] = {str(ME): [{'0':99, '1':1}]*2}
        raw['pred'][0][-1] = event('chi', actor=ME, target=1, pai='5mr', consumed=['6m', '7m'])
        h, = candidates(DAY, 'fixture', convert(raw)).values()
        self.assertEqual(h['src']['n'], 1)
        self.assertEqual(h['pick'], '低吃')

    def test_prepare_preview_apply_and_repeat(self):
        with TemporaryDirectory() as tmp, redirect_stdout(StringIO()):
            root = Path(tmp)
            folder = root / 'draft'
            raw = root / 'raw.gz'
            raw.write_bytes(gzip.compress(json.dumps(mistake()).encode()))
            prepare('https://naga.dmv.nico/htmls/report_viewer.html?report_id=abcdef123&tw=0',
                    'C', DAY, raw, folder)
            self.assertFalse((root / 'records').exists())
            self.assertEqual(read_json(folder / (DAY + '_naga_abcdef12.json'))['player_id'], ME)
            practice = root / 'practice'
            practice.mkdir()
            (root / 'records').mkdir()
            q, old = riichi_sample()
            record = convert(old)
            (root / 'records' / REPORT).write_text(json.dumps(record))
            questions = practice / 'questions.json'
            questions.write_text(json.dumps([q]))
            write_outputs([build(q, record)], practice / 'hands.json', practice / 'seed')
            with self.assertRaisesRegex(ValueError, '解析不完整'):
                apply(folder, True, root)
            lessons = folder / 'lessons.json'
            row, = read_json(lessons)
            row.update(situation='东一局', lesson='测试', explain=['牌效分析：测试', '便于核对'])
            lessons.write_text(json.dumps([dict(row, answers=['4m'])]))
            with self.assertRaisesRegex(ValueError, '禁止覆盖'):
                apply(folder, True, root)
            lessons.write_text(json.dumps([row]))
            (folder / 'candidates.json').write_text('[]')
            apply(folder, False, root)
            self.assertEqual(read_json(questions), [q])
            self.assertEqual(len(list((root / 'records').iterdir())), 1)
            apply(folder, True, root)
            first, second = read_json(questions)
            self.assertEqual((first['id'], first['game_id']), ('sample', 'fixture'))
            self.assertEqual(second['game_id'], 'abcdef12')
            self.assertEqual(second['answers'], ['2m', '3m'])
            self.assertTrue((practice / 'seed' / (row['id'] + '.json')).exists())
            with self.assertRaisesRegex(ValueError, '已存在'):
                apply(folder, True, root)
            self.assertEqual(read_json(questions), [first, second])
