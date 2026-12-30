#!/usr/bin/env python3
"""抓取 NAGA 牌谱解析报告，转换为 majsoul 错题本记录格式，并输出指定视角的恶手与牌效分析。

用法:
  python3 skills/naga-to-cuoti/scripts/import_naga.py <NAGA_URL_OR_REPORT_ID> --player Cody [--date 2026-12-10] [--file local.json.gz]
"""
import argparse
import datetime
import gzip
import json
import os
import re
import sys
import urllib.request
from collections import Counter
from urllib.parse import parse_qs, urlsplit

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools"))
from mj import norm, idx, shanten, _std
from naga_actions import CHI, chi_kind

TILES = [
    "1m","2m","3m","4m","5m","6m","7m","8m","9m",
    "1p","2p","3p","4p","5p","6p","7p","8p","9p",
    "1s","2s","3s","4s","5s","6s","7s","8s","9s",
    "E","S","W","N","P","F","C"
]
DISCARDS = TILES + ["5mr", "5pr", "5sr"]
TILE2IDX = {t: i for i, t in enumerate(DISCARDS)}

SNAKE_ZH = {
    "ニシキ": ("锦", "锦(平衡)"),
    "ガンマ": ("伽马", "伽马(守备)"),
    "オメガ": ("欧米茄", "欧米茄(副露)"),
    "ヒバカリ": ("日柄", "日柄(超门前)"),
    "カガシ": ("鹿子", "鹿子(超副露)"),
    "アナンタ": ("白蛇·阿南塔", "白蛇·阿南塔(超避四)"),
    "ウロボロス": ("黑蛇·乌洛波洛斯", "黑蛇·乌洛波洛斯(争一)"),
}

HURO_KIND = {0: "跳过", **CHI, 4: "碰", 5: "大明杠"}
HURO_TYPE = {0: "none", 1: "chi", 2: "chi", 3: "chi", 4: "pon", 5: "daiminkan"}


def extract_report_id(arg: str) -> str:
    value = arg.strip()
    if '://' in value:
        url = urlsplit(value)
        if url.hostname != 'naga.dmv.nico' or url.scheme not in ('http', 'https'):
            raise ValueError('需要 NAGA 解析链接或报告 ID，不能直接读取雀魂回放')
        ids = parse_qs(url.query).get('report_id', [])
        value = ids[0] if len(ids) == 1 else url.path.removeprefix('/reports/')
    value = value.removesuffix('.json.gz')
    if not re.fullmatch(r'[A-Za-z0-9_-]+', value):
        raise ValueError('无效的 NAGA 报告 ID')
    return value


def player_seat(naga, player):
    names = naga['player_info']['name']
    matches = [i for i, name in enumerate(names) if name.casefold() == player.casefold()]
    if len(matches) != 1:
        raise ValueError(f'玩家 {player!r} 匹配到 {len(matches)} 个座位，请核对昵称')
    return matches[0]


def load_naga(url_or_id: str, local_file: str | None) -> tuple[str, dict]:
    report_id = extract_report_id(url_or_id) if url_or_id else "local"
    if local_file:
        with open(local_file, 'rb') as stream:
            raw = stream.read()
    else:
        url = f"https://naga.dmv.nico/reports/{report_id}.json.gz"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
    data = json.loads(gzip.decompress(raw)) if raw[:2] == b"\x1f\x8b" else json.loads(raw)
    return report_id, data


def get_dahai_probs(turn: dict, m: int, hand=()) -> list[float] | None:
    """37 项以末三项区分赤五，34 项只在手牌可唯一确定颜色时映射。"""
    dp = turn.get("dahai_pred") or []
    dd = turn.get("dahai_detail") or []
    pred = dp[m] if m < len(dp) else None
    branches = [row for row in (dd[m] or []) if row] if m < len(dd) else []
    choices = [pred] if pred and sum(pred) else []
    if branches and len({len(row) for row in branches}) == 1:
        choices.append([sum(values) for values in zip(*branches)])
    for values in sorted(choices, key=len, reverse=True):
        if len(values) not in (34, 37) or not sum(values):
            continue
        probs = [x / 10000.0 for x in values]
        if len(values) == 37:
            return probs
        probs.extend([0.0]*3)
        actual = turn.get("info", {}).get("msg", {}).get("real_dahai")
        for red in DISCARDS[34:]:
            plain = norm(red)
            if red not in hand:
                continue
            i = TILE2IDX[plain]
            if plain in hand:
                if probs[i] or actual in (plain, red):
                    return None  # 无法把合计推荐率归给任一动作
            else:
                probs[TILE2IDX[red]], probs[i] = probs[i], 0.0
        return probs
    return None


def reach_decision(kyoku, index, me, num_models):
    """返回实战及各模型 (立直, 默听)；无立直证据的普通切牌不造立直题。"""
    turn = kyoku[index]
    msg = turn["info"]["msg"]
    if msg.get("actor") != me or msg["type"] != "tsumo" or index + 1 >= len(kyoku):
        return None
    nxt = kyoku[index + 1]["info"]["msg"]
    if nxt.get("actor") != me or nxt["type"] not in ("reach", "dahai"):
        return None
    reach = turn.get("reach") or []
    dd = turn.get("dahai_detail") or []
    probs = []
    for m in range(num_models):
        raw = reach[m] if m < len(reach) else None
        branches = (dd[m] or []) if m < len(dd) else []
        if raw is not None:
            p = raw / 10000.0 if raw > 1 else raw
            probs.append((p, 1 - p))
        elif len(branches) >= 2 and branches[0] and branches[1]:
            s0, s1 = sum(branches[0]), sum(branches[1])
            total = s0 + s1
            probs.append((s1 / total, s0 / total) if total > 0 else None)
        else:
            probs.append(None)
    if not (any(x is not None for x in reach) or nxt["type"] == "reach"
            or any(pair and pair[0] > 0 for pair in probs)):
        return None
    tile = msg.get("real_dahai") or nxt.get("pai")
    actual = {"type": "reach"} if nxt["type"] == "reach" else {"type": "dahai", "pai": tile}
    return actual, tile, probs


def huro_actual(kyoku, index, me):
    nxt = kyoku[index + 1]["info"]["msg"]
    if nxt["type"] == "reach_accepted" and index + 2 < len(kyoku):
        nxt = kyoku[index + 2]["info"]["msg"]
    if nxt.get("actor") != me or nxt["type"] not in ("chi", "pon", "daiminkan"):
        return {"type": "none"}
    if nxt["type"] == "chi":
        return {"type": "chi", "kind": chi_kind(nxt)}
    return {"type": nxt["type"]}


def huro_details(turn, me, m):
    models = turn["huro"][str(me)] or []
    weights = models[m] if m < len(models) else None
    if not weights or any(v < 0 for v in weights.values()) or sum(weights.values()) <= 0:
        return None
    total = sum(weights.values())
    details = []
    for key, value in weights.items():
        kind = int(key)
        if kind not in HURO_TYPE:
            return None
        act = {"type": HURO_TYPE[kind]}
        if kind in CHI:
            act["kind"] = kind
        details.append({"action": act, "prob": value / total})
    return sorted(details, key=lambda x: -x["prob"])


def convert_to_record(naga: dict, me: int, primary_model: int, report_id: str) -> dict:
    naga_types = naga["naga_types"]
    num_models = len(naga_types)
    raw_snake = naga_types.get(str(primary_model), "ニシキ")
    short_zh = SNAKE_ZH.get(raw_snake, (raw_snake, raw_snake))[0]
    ai_names = [
        f"NAGA({SNAKE_ZH.get(naga_types.get(str(m), ''), (naga_types.get(str(m), str(m)), ''))[0]})"
        for m in range(num_models)
    ]

    def _dahai_details(turn, m, hand, actual):
        probs = get_dahai_probs(turn, m, hand)
        if not probs:
            return None
        details = [{"action": {"type": "dahai", "pai": tile}, "prob": p}
                   for tile, p in zip(DISCARDS, probs) if p > 0.0001 or tile == actual]
        details.sort(key=lambda x: -x["prob"])
        return details

    mjai_log = []
    review_kyokus = []
    for kyoku in naga["pred"]:
        sm = kyoku[0]["info"]["msg"]
        hand = list(sm["tehais"][me])
        key = f"{sm['bakaze']}{sm['kyoku']}-{sm['honba']}"
        discards = calls = 0
        seen = Counter()
        entries = []
        for t_idx, turn in enumerate(kyoku):
            msg = turn["info"]["msg"]
            tp = msg["type"]
            ev = {
                k: v for k, v in msg.items()
                if k in (
                    "type", "actor", "target", "pai", "consumed", "tsumogiri",
                    "bakaze", "kyoku", "honba", "kyotaku", "oya", "scores",
                    "dora_marker", "tehais", "deltas"
                )
            }
            if tp == "chi":
                ev["kind"] = chi_kind(msg)
            mjai_log.append(ev)

            a = msg.get("actor")
            # 按实际事件计数，模型缺少一巡的数据时后续题号仍与 snapshot 对齐。
            if tp == 'dahai':
                if a == me:
                    discards += 1
                else:
                    seen[norm(msg['pai'])] += 1
            if tp in ('chi', 'pon', 'daiminkan') and a == me:
                calls += 1
            if tp == "tsumo" and a == me:
                hand.append(msg["pai"])
            elif tp in ("chi", "pon", "daiminkan", "ankan") and a == me:
                for c in msg.get("consumed", []):
                    if c in hand:
                        hand.remove(c)
            elif tp == "kakan" and a == me:
                if msg["pai"] in hand:
                    hand.remove(msg["pai"])

            decision = reach_decision(kyoku, t_idx, me, num_models)
            if decision:
                actual, tile, probs = decision
                d_all = [[{"action": {"type": "reach"}, "prob": pair[0]},
                          {"action": {"type": "dahai", "pai": tile}, "prob": pair[1]}]
                         if pair else None for pair in probs]
                if any(d_all):
                    entries.append({
                        "src": {"kyoku": key, "discard": discards + 1},
                        "state": {"tehai": list(hand)},
                        "tile": msg.get("pai"),
                        "actual": actual,
                        "details": d_all[primary_model] or [],
                        "details_all": d_all,
                    })

            if a == me and msg.get("real_dahai") is not None:
                d_all = [_dahai_details(turn, m, hand, msg["real_dahai"]) for m in range(num_models)]
                if d_all[primary_model]:
                    entries.append({
                        "src": {"kyoku": key, "discard": discards + 1},
                        "state": {"tehai": list(hand)},
                        "tile": msg.get("pai") if tp == "tsumo" else None,
                        "actual": {"type": "dahai", "pai": msg["real_dahai"]},
                        "details": d_all[primary_model],
                        "details_all": d_all,
                    })

            if "huro" in turn and str(me) in turn["huro"] and t_idx + 1 < len(kyoku):
                d_all = [huro_details(turn, me, m) for m in range(num_models)]
                if d_all[primary_model]:
                    actual = huro_actual(kyoku, t_idx, me)
                    tile = norm(msg['pai'])
                    src = ({'pass': {'tile': tile, 'n': seen[tile]}} if actual['type'] == 'none'
                           else {'call': True, 'n': calls + 1})
                    entries.append({
                        "src": {"kyoku": key, **src},
                        "state": {"tehai": list(hand)},
                        "tile": msg["pai"],
                        "actual": actual,
                        "details": d_all[primary_model],
                        "details_all": d_all,
                    })

            if tp == "dahai" and a == me and msg["pai"] in hand:
                hand.remove(msg["pai"])

        review_kyokus.append({"entries": entries})

    return {
        "player_id": me,
        "ai_name": f"NAGA({short_zh})",
        "ai_names": ai_names,
        "source_url": f"https://naga.dmv.nico/htmls/report_viewer.html?report_id={report_id}&tw={me}",
        "mjai_log": mjai_log,
        "review": {"kyokus": review_kyokus},
    }


def analyze_player(naga: dict, me: int) -> None:
    names = naga["player_info"]["name"]
    naga_types = naga["naga_types"]
    num_models = len(naga_types)
    snake_labels = [SNAKE_ZH.get(naga_types[str(m)], (naga_types[str(m)], naga_types[str(m)]))[1] for m in range(num_models)]

    print(f"视角: {names[me]} (seat={me}) | Umaoka={naga['player_info'].get('umaoka')} | 模型={snake_labels}\n")

    n_dec = [0] * num_models
    n_bad = [0] * num_models
    n_nm = [0] * num_models
    n_diff = [0.0] * num_models

    for kyoku in naga["pred"]:
        sm = kyoku[0]["info"]["msg"]
        k_str = f"{sm['bakaze']}{sm['kyoku']}-{sm['honba']}"
        oya = sm["oya"]
        doras = [sm["dora_marker"]]
        hands = [list(h) for h in sm["tehais"]]
        rivers = [[] for _ in range(4)]
        all_disc = [[] for _ in range(4)]
        melds = [[] for _ in range(4)]
        reached = [False] * 4
        after = [None] * 4
        nd = 0
        pass_cnt = {}

        ems = []
        for em in sm.get("end_msgs", []):
            if em["type"] == "hora":
                a, t = em["actor"], em["target"]
                ems.append(f"{names[a]}" + (f"荣和{names[t]}({em['deltas'][t]:+d})" if a != t else "自摸") + f" {em['deltas'][a]:+d}")
            else:
                ems.append(em["type"])
        print(f"=== {k_str} | 亲:{names[oya]} | 自风:{'东南西北'[(me-oya)%4]} | 指示:{doras[0]} | 点:{sm['scores']} -> {' / '.join(ems)} ===")

        for t_idx, turn in enumerate(kyoku):
            msg = turn["info"]["msg"]
            tp = msg["type"]
            a = msg.get("actor")

            if tp == "tsumo":
                hands[a].append(msg["pai"])
            elif tp == "dora":
                doras.append(msg["dora_marker"])
            elif tp == "reach":
                reached[a] = True
                after[a] = set()
            elif tp == "dahai":
                if msg["pai"] in hands[a]:
                    hands[a].remove(msg["pai"])
                rivers[a].append(msg["pai"] + ("*" if msg.get("tsumogiri") else ""))
                nb = norm(msg["pai"])
                all_disc[a].append(nb)
                for p in range(4):
                    if after[p] is not None:
                        after[p].add(nb)
                if a == me:
                    nd += 1
                else:
                    pass_cnt[nb] = pass_cnt.get(nb, 0) + 1
            elif tp in ("chi", "pon", "daiminkan", "ankan"):
                for c in msg.get("consumed", []):
                    if c in hands[a]:
                        hands[a].remove(c)
                melds[a].append(list(msg.get("consumed", [])) + ([msg["pai"]] if tp != "ankan" else []))
            elif tp == "kakan":
                if msg["pai"] in hands[a]:
                    hands[a].remove(msg["pai"])

            # 1. Dahai evaluation
            if a == me and msg.get("real_dahai") in TILE2IDX:
                rt = msg["real_dahai"]
                ri = TILE2IDX[rt]
                bads, tops, rprobs = [], [], []
                candidates = {norm(rt)}
                for m in range(num_models):
                    probs = get_dahai_probs(turn, m, hands[me])
                    if probs is None:
                        bads.append(False); tops.append("N/A"); rprobs.append(None)
                        continue
                    n_dec[m] += 1
                    bi = max(range(len(probs)), key=probs.__getitem__)
                    candidates.add(norm(DISCARDS[bi]))
                    l, h = probs[ri], probs[bi]
                    rprobs.append(round(l * 100, 1))
                    if ri != bi:
                        n_nm[m] += 1
                        n_diff[m] += abs(l - h)
                        is_b = l < 0.05
                        bads.append(is_b)
                        if is_b:
                            n_bad[m] += 1
                    else:
                        bads.append(False)
                    top3 = sorted([(p, t) for t, p in zip(DISCARDS, probs) if p > 0.002], reverse=True)[:3]
                    tops.append(", ".join(f"{t}:{p*100:.1f}%" for p, t in top3))
                if any(bads):
                    full = list(hands[me])
                    nf = len(melds[me])
                    vis = [0] * 34
                    for x in doras: vis[idx(x)] += 1
                    for p in range(4):
                        for x in rivers[p]: vis[idx(x.rstrip("*"))] += 1
                        for md in melds[p]:
                            for x in md: vis[idx(x)] += 1
                    for x in full: vis[idx(x)] += 1
                    c = [0] * 34
                    for x in full: c[idx(x)] += 1
                    effs = []
                    for cand in sorted(candidates, key=idx):
                        if c[idx(cand)] <= 0:
                            continue
                        c[idx(cand)] -= 1
                        s = shanten(c, nf); ss = _std(tuple(c), 4 - nf)
                        u = 0; us = 0
                        for i in range(34):
                            if c[i] >= 4: continue
                            c[i] += 1
                            if shanten(c, nf) < s: u += max(0, 4 - vis[i])
                            if _std(tuple(c), 4 - nf) < ss: us += max(0, 4 - vis[i])
                            c[i] -= 1
                        c[idx(cand)] += 1
                        th = [p for p in range(4) if p != me and reached[p]]
                        sf = ("现物" if all(cand in all_disc[p] or (after[p] and cand in after[p]) for p in th) else "生张") if th else ""
                        effs.append(f"切{cand}:{s}向{u}枚" + (f"(一般{us})" if ss == s and us != u else "") + (f"[{sf}]" if sf else ""))
                    tag = "★双模型恶手" if all(bads) and num_models > 1 else "单模型恶手"
                    print(f"  [{tag}] {k_str} 第{nd+1}打 摸={msg.get('pai') if tp=='tsumo' else '副露后'} 实切={rt} | 手牌={' '.join(sorted(full, key=idx))}")
                    for m in range(num_models):
                        print(f"      {snake_labels[m]}: 实切{rprobs[m]}% | Top: {tops[m]}")
                    print(f"      牌效: {' | '.join(effs)} | 立直家:{[names[p] for p in range(4) if reached[p]]}")

            # 2. Reach evaluation
            decision = reach_decision(kyoku, t_idx, me, num_models)
            if decision:
                actual, _, probs = decision
                declared = actual["type"] == "reach"
                if any(pair and pair[int(declared)] > 0.5 for pair in probs):
                    rates = [round(pair[0]*100, 1) if pair else None for pair in probs]
                    print(f"  [立直分歧] {k_str} 第{nd+1}打 实战={'立直' if declared else '不立直'} | 手牌={' '.join(sorted(hands[me], key=idx))} | 立直推荐率={rates}")

            # 3. Huro evaluation
            if "huro" in turn and str(me) in turn["huro"] and t_idx + 1 < len(kyoku):
                actual = huro_actual(kyoku, t_idx, me)
                disagree = False
                recs = []
                for m in range(num_models):
                    details = huro_details(turn, me, m)
                    if not details:
                        recs.append("N/A")
                        continue
                    top = details[0]["action"]
                    label = CHI.get(top.get("kind"), {"none":"跳过", "pon":"碰", "daiminkan":"大明杠"}.get(top["type"]))
                    prob = next((x["prob"] for x in details if x["action"] == actual), None)
                    rate = f"{prob*100:.3f}%" if prob is not None else "N/A"
                    recs.append(f"{label}:{details[0]['prob']*100:.1f}% (实战:{rate})")
                    if top != actual:
                        disagree = True
                if disagree:
                    label = CHI.get(actual.get("kind"), {"none":"跳过", "pon":"碰", "daiminkan":"大明杠", "chi":"吃法未知"}[actual["type"]])
                    print(f"  [副露分歧] {k_str} {names[msg['actor']]}打{msg['pai']}(第{pass_cnt.get(norm(msg['pai']),1)}次) 实战={label} | 推荐={dict(zip(snake_labels, recs))} | 手牌={' '.join(sorted(hands[me], key=idx))}")

    print("\n=== 总体统计 ===")
    for m in range(num_models):
        n = n_dec[m]
        if not n:
            print(f"  {snake_labels[m]}: 无可核实的切牌推荐率")
            continue
        print(f"  {snake_labels[m]}: NAGA度={(n-n_diff[m])/n*100:.1f}%, 一致率={(n-n_nm[m])/n*100:.1f}%, 恶手率={n_bad[m]/n*100:.1f}% ({n_bad[m]}/{n})")


def main():
    ap = argparse.ArgumentParser(description="导入 NAGA 牌谱解析到雀魂错题本")
    ap.add_argument("source", nargs="?", default="", help="NAGA 报告链接或 report_id")
    ap.add_argument("--player", required=True, help="目标玩家昵称（不区分大小写，如 Cody）")
    ap.add_argument("--date", default=datetime.date.today().isoformat(), help="对局日期 YYYY-MM-DD（默认今天）")
    ap.add_argument("--file", default=None, help="可选：本地已下载的 .json.gz / .json 文件路径")
    ap.add_argument("--model", type=int, default=0, help="写入错题本推荐率的基准模型索引（默认 0，通常为锦）")
    ap.add_argument("--dry-run", action="store_true", help="只输出分析结果，不写入 records/")
    args = ap.parse_args()

    if not args.source and not args.file:
        ap.error("请提供 NAGA 报告 URL/report_id 或 --file 本地文件")

    report_id, naga = load_naga(args.source, args.file)
    try:
        me = player_seat(naga, args.player)
    except ValueError as exc:
        ap.error(str(exc))

    analyze_player(naga, me)

    if not args.dry_run:
        rec = convert_to_record(naga, me, args.model, report_id)
        short_id = report_id[:8] if report_id != "local" else "local"
        out_path = os.path.join(REPO_ROOT, "records", f"{args.date}_naga_{short_id}.json")
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(rec, f, ensure_ascii=False)
        print(f"\n已保存标准记录 → {out_path}")


if __name__ == "__main__":
    main()
