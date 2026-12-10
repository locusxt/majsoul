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

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(REPO_ROOT, "tools"))
from mj import ORDER, norm, idx, shanten, _std

TILES = [
    "1m","2m","3m","4m","5m","6m","7m","8m","9m",
    "1p","2p","3p","4p","5p","6p","7p","8p","9p",
    "1s","2s","3s","4s","5s","6s","7s","8s","9s",
    "E","S","W","N","P","F","C"
]
TILE2IDX = {t: i for i, t in enumerate(TILES)}
for r in ("5mr", "5pr", "5sr"):
    TILE2IDX[r] = TILE2IDX[r[:2]]

SNAKE_ZH = {
    "ニシキ": ("锦", "锦(平衡)"),
    "ガンマ": ("伽马", "伽马(守备)"),
    "オメガ": ("欧米茄", "欧米茄(副露)"),
    "ヒバカリ": ("日柄", "日柄(超门前)"),
    "カガシ": ("鹿子", "鹿子(超副露)"),
    "アナンタ": ("白蛇·阿南塔", "白蛇·阿南塔(超避四)"),
    "ウロボロス": ("黑蛇·乌洛波洛斯", "黑蛇·乌洛波洛斯(争一)"),
}

HURO_KIND = {0: "跳过", 1: "低吃", 2: "中吃", 3: "高吃", 4: "碰", 5: "大明杠"}


def extract_report_id(arg: str) -> str:
    m = re.search(r"report_id=([A-Za-z0-9_\-]+)", arg)
    if m:
        return m.group(1)
    return arg.strip().removesuffix(".json.gz")


def load_naga(url_or_id: str, local_file: str | None) -> tuple[str, dict]:
    report_id = extract_report_id(url_or_id) if url_or_id else "local"
    if local_file:
        raw = open(local_file, "rb").read()
    else:
        url = f"https://naga.dmv.nico/reports/{report_id}.json.gz"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
    data = json.loads(gzip.decompress(raw)) if raw[:2] == b"\x1f\x8b" else json.loads(raw)
    return report_id, data


def get_dahai_probs(turn: dict, m: int) -> list[float] | None:
    """兼容 NAGA 旧模型 (dahai_pred) 与新模型如阿南塔/乌洛波洛斯 (dahai_detail)。"""
    dp = turn.get("dahai_pred")
    if dp and m < len(dp) and dp[m] is not None:
        if sum(dp[m]) > 0:
            return [x / 10000.0 for x in dp[m]]
        return None
    dd = turn.get("dahai_detail")
    if dd and m < len(dd) and dd[m] is not None:
        arr = [0.0] * 34
        for sub in dd[m]:
            for i in range(34):
                arr[i] += sub[i] / 10000.0
            if len(sub) >= 37:
                arr[4] += sub[34] / 10000.0
                arr[13] += sub[35] / 10000.0
                arr[22] += sub[36] / 10000.0
        return arr if sum(arr) > 0 else None
    return None


def convert_to_record(naga: dict, me: int, primary_model: int, report_id: str) -> dict:
    naga_types = naga["naga_types"]
    num_models = len(naga_types)
    raw_snake = naga_types.get(str(primary_model), "ニシキ")
    short_zh = SNAKE_ZH.get(raw_snake, (raw_snake, raw_snake))[0]
    ai_names = [
        f"NAGA({SNAKE_ZH.get(naga_types.get(str(m), ''), (naga_types.get(str(m), str(m)), ''))[0]})"
        for m in range(num_models)
    ]

    def _reach_details(turn, m, real_dahai):
        arr = turn.get("reach") or []
        r_prob = None
        if m < len(arr) and arr[m] is not None:
            r_raw = arr[m]
            r_prob = r_raw / 10000.0 if r_raw > 1.0 else r_raw
        else:
            dd = turn.get("dahai_detail")
            if dd and m < len(dd) and dd[m] is not None and len(dd[m]) >= 2:
                s0, s1 = sum(dd[m][0]), sum(dd[m][1])
                if s0 + s1 > 0:
                    r_prob = s1 / (s0 + s1)
        if r_prob is None:
            return None
        return [
            {"action": {"type": "reach"}, "prob": round(r_prob, 4)},
            {"action": {"type": "dahai", "pai": real_dahai}, "prob": round(1.0 - r_prob, 4)},
        ]

    def _dahai_details(turn, m, hand):
        probs = get_dahai_probs(turn, m)
        if not probs:
            return None
        details = []
        for i, p in enumerate(probs):
            if p > 0.0001:
                t_name = TILES[i]
                if t_name in ("5m", "5p", "5s") and (t_name + "r") in hand and t_name not in hand:
                    t_name = t_name + "r"
                details.append({"action": {"type": "dahai", "pai": t_name}, "prob": round(p, 4)})
        details.sort(key=lambda x: -x["prob"])
        return details

    def _huro_details(turn, m):
        h_list = (turn.get("huro") or {}).get(str(me)) or []
        if m >= len(h_list) or not h_list[m]:
            return None
        h_probs = h_list[m]
        tot = sum(h_probs.values()) or 1.0
        kind_map = {0: "none", 1: "chi", 2: "chi", 3: "chi", 4: "pon", 5: "daiminkan"}
        agg = {}
        for k_str, v in h_probs.items():
            act_t = kind_map.get(int(k_str), "none")
            agg[act_t] = agg.get(act_t, 0.0) + v / tot
        return [{"action": {"type": k}, "prob": round(v, 4)} for k, v in sorted(agg.items(), key=lambda x: -x[1])]

    mjai_log = []
    review_kyokus = []
    for kyoku in naga["pred"]:
        sm = kyoku[0]["info"]["msg"]
        hand = list(sm["tehais"][me])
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
            mjai_log.append(ev)

            a = msg.get("actor")
            if tp == "tsumo" and a == me:
                hand.append(msg["pai"])
            elif tp in ("chi", "pon", "daiminkan", "ankan") and a == me:
                for c in msg.get("consumed", []):
                    if c in hand:
                        hand.remove(c)
            elif tp == "kakan" and a == me:
                if msg["pai"] in hand:
                    hand.remove(msg["pai"])

            if "reach" in turn and a == me and t_idx + 1 < len(kyoku):
                d_all = [_reach_details(turn, m, msg.get("real_dahai")) for m in range(num_models)]
                if d_all[primary_model]:
                    nxt = kyoku[t_idx + 1]["info"]["msg"]
                    entries.append({
                        "state": {"tehai": list(hand)},
                        "tile": msg.get("pai"),
                        "actual": {"type": "reach"} if nxt["type"] == "reach" else {"type": "dahai", "pai": msg.get("real_dahai")},
                        "details": d_all[primary_model],
                        "details_all": d_all,
                    })

            if a == me and msg.get("real_dahai") is not None:
                d_all = [_dahai_details(turn, m, hand) for m in range(num_models)]
                if d_all[primary_model]:
                    entries.append({
                        "state": {"tehai": list(hand)},
                        "tile": msg.get("pai") if tp == "tsumo" else None,
                        "actual": {"type": "dahai", "pai": msg["real_dahai"]},
                        "details": d_all[primary_model],
                        "details_all": d_all,
                    })

            if "huro" in turn and str(me) in turn["huro"] and t_idx + 1 < len(kyoku):
                d_all = [_huro_details(turn, m) for m in range(num_models)]
                if d_all[primary_model]:
                    nxt = kyoku[t_idx + 1]["info"]["msg"]
                    if nxt["type"] == "reach_accepted" and t_idx + 2 < len(kyoku):
                        nxt = kyoku[t_idx + 2]["info"]["msg"]
                    actual_t = nxt["type"] if nxt.get("actor") == me and nxt["type"] in ("chi", "pon", "daiminkan") else "none"
                    entries.append({
                        "state": {"tehai": list(hand)},
                        "tile": msg["pai"],
                        "actual": {"type": actual_t},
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
                for m in range(num_models):
                    probs = get_dahai_probs(turn, m)
                    if probs is None:
                        bads.append(False); tops.append("N/A"); rprobs.append(None)
                        continue
                    n_dec[m] += 1
                    bi = max(range(34), key=lambda i: probs[i])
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
                    top3 = sorted([(probs[i], TILES[i]) for i in range(34) if probs[i] > 0.002], reverse=True)[:3]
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
                    for cand in sorted({norm(rt)} | {norm(TILES[max(range(34), key=lambda i: get_dahai_probs(turn, m)[i])]) for m in range(num_models) if get_dahai_probs(turn, m)}, key=idx):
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
            if a == me and "reach" in turn and t_idx + 1 < len(kyoku):
                nxt = kyoku[t_idx + 1]["info"]["msg"]
                r_vals = []
                dd_all = turn.get("dahai_detail") or []
                for m in range(num_models):
                    x = turn["reach"][m] if m < len(turn["reach"]) else None
                    if x is not None:
                        r_vals.append(x / 10000.0 if x > 1.0 else x)
                    elif m < len(dd_all) and dd_all[m] is not None and len(dd_all[m]) >= 2 and (sum(dd_all[m][0]) + sum(dd_all[m][1])) > 0:
                        r_vals.append(sum(dd_all[m][1]) / (sum(dd_all[m][0]) + sum(dd_all[m][1])))
                    else:
                        r_vals.append(None)
                if any(p is not None and ((p > 0.5 and nxt["type"] not in ("reach", "ankan")) or (p < 0.5 and nxt["type"] == "reach")) for p in r_vals):
                    print(f"  [立直分歧] {k_str} 第{nd+1}打 实战={'立直' if nxt['type']=='reach' else '不立直'} | 手牌={' '.join(sorted(hands[me], key=idx))} | 推荐率={[round(x*100,1) if x is not None else None for x in r_vals]}")

            # 3. Huro evaluation
            if "huro" in turn and str(me) in turn["huro"] and t_idx + 1 < len(kyoku):
                nxt = kyoku[t_idx + 1]["info"]["msg"]
                if nxt["type"] == "reach_accepted" and t_idx + 2 < len(kyoku):
                    nxt = kyoku[t_idx + 2]["info"]["msg"]
                h_dict = turn["huro"][str(me)]
                disagree = False
                recs = []
                for m in range(num_models):
                    probs = h_dict[m]
                    if not probs:
                        recs.append("N/A"); continue
                    bk = int(max(probs.keys(), key=lambda k: probs[k]))
                    tot = sum(probs.values()) or 1.0
                    recs.append(f"{HURO_KIND.get(bk, bk)}:{probs[str(bk)]/tot*100:.1f}%")
                    is_me = nxt.get("actor") == me
                    if (bk == 0 and is_me and nxt["type"] != "tsumo") or (bk != 0 and not (is_me and nxt.get("kind") == bk)):
                        disagree = True
                if disagree:
                    actual = nxt["type"] if nxt.get("actor") == me and nxt["type"] in ("chi", "pon", "daiminkan") else "跳过"
                    print(f"  [副露分歧] {k_str} {names[msg['actor']]}打{msg['pai']}(第{pass_cnt.get(norm(msg['pai']),1)}次) 实战={actual} | 推荐={dict(zip(snake_labels, recs))} | 手牌={' '.join(sorted(hands[me], key=idx))}")

    print("\n=== 总体统计 ===")
    for m in range(num_models):
        n = n_dec[m] or 1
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
    names = naga["player_info"]["name"]
    matches = [i for i, n in enumerate(names) if n.lower() == args.player.lower()]
    if not matches:
        sys.exit(f"在牌谱玩家 {names} 中找不到 {args.player!r}")
    me = matches[0]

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
