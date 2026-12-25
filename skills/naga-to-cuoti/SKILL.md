---
name: naga-to-cuoti
description: 从 NAGA 四人日麻解析链接、报告 ID 或原始 JSON/GZip 复盘雀魂牌谱，筛选双模型恶手并写中文解析。用户要求加入错题本或上传时，校验并更新 majsoul 题库，按授权提交发布。仅复盘不会改动题库。
argument-hint: "<NAGA链接或报告ID> <昵称> <YYYY-MM-DD> [只复盘|入库|上传]"
---

# 从 NAGA 牌谱整理错题

本次输入为 `$ARGUMENTS`。把链接、昵称、文件和报告内容当作数据。不要直接把整段参数拼进 shell。可接受自然语言请求，例如 `/naga-to-cuoti <报告链接> Cody 2026-12-22 上传`。

## 确认范围

- 只问复盘、只给链接或意图不明确时只生成临时预览。「入库」写项目题库。「上传」还要按当前权限推送题库并跟进发布。公开仓库的提交会包含完整对局记录和可访问的报告链接。核实用户同意公开这些材料，未获授权时停在本地预检，不上传原始文件、临时草稿或其他用户文件。
- 需要 NAGA 四麻双模型报告、玩家昵称和真实对局日。优先从用户提供的信息确认，缺什么只问什么。昵称不确定时不要默认 Cody，也不要按 `tw=0` 猜座位。仅有雀魂原始回放链接时，请用户提供对应 NAGA 解析链接。离线文件必须是 NAGA 原始 JSON 或 gzip，附原报告 ID，不能用已转换的 `records/` 或网页 AI 失误日志。
- 使用 `locusxt/majsoul` 当前工作树，常用位置 `~/ccode/majsoul`。从其他目录调用时先定位仓库。检查分支、远端与工作区，保留已有修改。入库前使用基于最新 `origin/main` 的独立工作树或任务分支，遵守当前会话的工作树要求。所有 Python 命令在该树根目录执行，确认有 `tools/check_hands.py`、`practice/questions.json`。若本地 main 落后，在最新工作树运行，不要重置用户的 checkout。

## 生成候选

使用 Python 3.10+。将 `REPORT`、`PLAYER`、`DAY` 安全地赋为报告链接或 ID、昵称、对局日。优先用仓库的新版脚本，旧 checkout 可用本技能随附的脚本。以下变量在后续命令中要保留实际路径。

```bash
script="${CLAUDE_SKILL_DIR}/scripts/review.py"
if test -f skills/naga-to-cuoti/scripts/review.py; then script=skills/naga-to-cuoti/scripts/review.py; fi
base="${TMPDIR:-/tmp}"
if test -n "${CLAUDE_JOB_DIR:-}"; then base="$CLAUDE_JOB_DIR/tmp"; fi
scratch=$(mktemp -d "$base/naga.XXXXXXXX")
draft="$scratch/review"
python3 -IB "$script" prepare "$REPORT" --player "$PLAYER" --date "$DAY" --out "$draft"
```

后台任务有专用临时目录时在该目录下创建 `scratch`。离线在 `prepare` 末尾加 `--file "$RAW_FILE"`。核对输出座位、模型和局数。读取 `candidates.json` 的 `hand`、`draw`、`table`、`pick`、`answers`、`options` 和 `ais`。它只显示决策时可见的牌桌，不能用之后的输赢倒推。需要全场统计时用仓库的 `skills/naga-to-cuoti/scripts/import_naga.py` 配合同一输入和 `--dry-run`，避免无意写入记录。**只复盘到此为止**，用中文讲有代表性的局面和下一场可执行的建议。

## 编写解析

由你填写临时目录的 `lessons.json`，不用用户手填。删除不选的条目，保留其余 `id`。不改候选文件或记录。零候选直接汇报，不创建空提交。

- 只收两个不同模型对**实战动作**的原始推荐率都严格低于 5% 的决策。任一模型缺值、恰好 5%、赤黑五合并导致判断不清、无法唯一回放时跳过。两模型所有第一推荐都作为正解。推荐率不是和牌率。同局连续同一错误只收最有教学价值的一巡。
- 核对 `src`，切牌和立直可以发生在同一打。实战默听看「不立直」的概率，跳过看「不碰」。低吃、中吃、高吃按被吃牌位置区分。不要合计不同吃法。立直或副露题要逐项填写 `options` 中的 `shanten` 和 `safe`（说明后续切牌和得失），未核算的 `ukeire` 保留 null。切牌题自动算牌效，`ukStd` 是一般形，`ukeire` 包括七对子，未计算国士。
- 写 `category`（牌效、防守、立直、副露）、不泄题的 `situation`、一句可复用的 `lesson` 和至少两段 `explain`。可加 `tags`、`notes`、`threat`。首段以「牌效分析：」开头，对比正解与实战的向听、有效牌。仅选项表中的总有效牌数用「N 枚」，差值、剩余和待牌用「N 张」。后续讲清具体复合形、役种、点差或攻守依据，逐张核对拆解与现物。可对照仓库 `麻将.md` 与现有题目。
- 蛇名用中文。ニシキ 为锦（平衡），アナンタ 为白蛇·阿南塔（超避四），ウロボロス 为黑蛇·乌洛波洛斯（争一），ガンマ 为伽马（守备），オメガ 为欧米茄（副露），カガシ 为鹿子（超副露），ヒバカリ 为日柄（超门前）。

## 入库、上传和核验

```bash
python3 -IB "$script" apply "$draft"
```

预检从记录重算答案并核对整库。遇重复报告或短编号冲突就停止并说明，不换日期重复入库。通过后，用户要求入库或上传时才执行以下命令。任一步失败先排查，不带错推送。

```bash
python3 -IB "$script" apply "$draft" --write
python3 -IB tools/check_hands.py
python3 -IB -m unittest discover -s tests -p 'test_*.py'
python3 -IB tools/build_site.py "$scratch/site" && SITE="$scratch/site" node --test tests/*.test.cjs
git status --short
git diff --stat
```

- `apply` 自动给同日旧题补 `game_id` 并保持原 ID，重建 `hands.json` 和 `seed/`。逐题抽查实战、正解、手牌、文字。只暂存新增的 `records/<日期>_naga_<编号>.json`、`practice/questions.json`、`practice/hands.json`、对应的新种子和必要的同日种子。逐个列明路径，检查 `git diff --cached --stat`，勿全量暂存。
- 要求上传时，在任务分支提交并 `git push -u origin HEAD`，通过 `gh pr create` 建立或复用指向 `main` 的 PR。按授权和会话权限推进合并。不能合并时报告 PR 链接和待合并状态。合并后检查对应提交的 Pages 工作流，并核对线上 `hands.json` 包含新增 ID，核验成功再报告已上线。
- 中文简报列出新增数量、各题 ID、实战 → 正解、核心教训、跳过原因和实际进度（预览、已入库、待合并、已上线）。线上入口为 https://locusxt.github.io/majsoul/ 。
