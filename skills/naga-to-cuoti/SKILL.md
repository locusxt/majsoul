---
name: naga-to-cuoti
description: 将 NAGA 日麻牌谱解析（naga.dmv.nico）中的恶手与关键立直/副露分歧提取并加入 locusxt/majsoul 雀魂错题本，自动计算牌效、使用中文蛇名并推送部署 GitHub Pages。当用户提供 NAGA 解析链接并要求复盘或加入错题集时使用。
---

# NAGA 恶手导入雀魂错题本 Skill

## 适用场景
- 用户发来 `https://naga.dmv.nico/htmls/report_viewer.html?report_id=...` 链接，并指定自己的昵称（如 `Cody`），要求解读或把恶手加入错题本（`locusxt/majsoul`）。
- 仓库默认位置：`/Users/moonignis/ccode/majsoul`（在线静态页：`https://locusxt.github.io/majsoul/`）。

## 执行步骤

### 1. 抓取并解析 NAGA 报告（务必核对玩家视角！）
运行本 skill 自带的解析脚本：

```bash
python3 -IB skills/naga-to-cuoti/scripts/import_naga.py "<NAGA_URL>" --player Cody --date YYYY-MM-DD --dry-run
```

- **绝对不要假设目标玩家是座位 0（`tw=0`）**：脚本会按 `--player` 在 `player_info.name` 中自动定位真实座位号。
- 离线时加 `--file <原始报告.json.gz>` 并保留报告 ID；不能用已转换的记录代替。仅复盘保留 `--dry-run`，确认要入库、日期和同名文件后才去掉。
- 脚本会自动：
  1. 拉取 `https://naga.dmv.nico/reports/<report_id>.json.gz`；
  2. 兼容旧模型（`dahai_pred`，如锦/鹿子/伽马）与新模型（`dahai_detail`，如白蛇·阿南塔/黑蛇·乌洛波洛斯）；
  3. 将完整 MJAI 牌谱与基准模型推荐率保存至 `records/<date>_naga_<id8>.json`（`ai_name` 使用中文，如 `NAGA(锦)`）；
  4. 输出逐局结果、总体 NAGA 度/一致率/恶手率、所有恶手（`<5%`）、立直/副露分歧及精确向听与有效牌枚数。

### 2. 筛选高质量错题并写入 `practice/questions.json`
- **选材原则**：
  - **严格只收录双模型共同恶手**：两条蛇对实战选择（切牌、立直或副露）的推荐率**均 `< 5%`**（`★双模型恶手`）；单蛇分歧或其中一条蛇 `>= 5%` 的局面一律不收；
  - 同一局连续两巡犯完全相同防守失误时，保留最有代表性的 1 巡，避免题库重复。两蛇各自首选均写入 `answers`；分歧提示不是收录依据，核对 `details_all`，勿用显示百分比卡阈值。
  - 单日报告唯一时旧题可只写 `date`；同日多场须为当天**每题**在顶层写 `"game_id":"92e9940f"`（文件名 `_naga_` 后、`.json` 前的完整编号）。不改旧题 `id`，新题撞名时加对局编号区分；日期、编号、`src` 必须同时匹配。
  - 立直优先读各模型的 `reach`；缺失时用 `dahai_detail` 的不立直/立直分支总权重。无显式信号、无正权重立直分支且实战未立直时不生成立直决策。默听看“不立直”推荐率。
  - 吃牌按 `action.kind` 和 `actual.kind` 区分 1/2/3（低吃/中吃/高吃）；无编号时可据 `pai` 和 `consumed` 推断实战。多种吃法必须在 `choices`、`options[].cut`、`answers` 用细分名称，不能相加后比较；旧记录只有合计值时须重新导入。唯一吃法仍可写 `吃`，跳过写 `不碰`（也支持 `跳过`）。不区分同一吃法选用赤五还是普通五。
  - 新导入保存极小实切概率。旧数据可能省略，检查器只按近完整分布的剩余质量及舍入误差验证上界，不当作精确 0；缺模型、立直或副露实战概率缺失一律不收。切牌导入仍按牌种合计赤黑五；两者同手时不要据此判断二者取舍，须回查原始分支。
- **中文蛇名对照（题库与解析中禁止出现日文片假名）**：
  - `ニシキ` → `锦(平衡)`
  - `アナンタ` → `白蛇·阿南塔(超避四)`
  - `ウロボロス` → `黑蛇·乌洛波洛斯(争一)`
  - `ガンマ` → `伽马(守备)`
  - `オメガ` → `欧米茄(副露)`
  - `カガシ` → `鹿子(超副露)`
  - `ヒバカリ` → `日柄(超门前)`
- **解析编写硬性规范**：
  1. **每题第一段必须写 `牌效分析：...`**，基于脚本与 `tools/mj.py` 的真实向听数与有效牌数据对比正解与实战选择。
  2. **严格核对手牌役种**：绝不凭感觉猜一杯口/断幺/平和，必须逐张核对手牌（例如 `122334p` 是 `123p+234p`，**不是**一杯口）。
  3. **通过 `build_hands.py` 的枚数校验**：`N 枚` 只用于选项表里出现的总有效牌数；表示“差几张 / 剩几张 / 待牌几张”时统一用 **`N 张`**，保证构建 0 警告。
  4. `id` 格式：`YYYYMMDD-<局>-<打数或动作>`（如 `20261210-E1-0-4`、`20261210-S1-0-pon2`）。

### 3. 重建题库并校验
在仓库根目录传入**完整题库与全部报告**；构建会删除不在输入题库内的种子，试跑务必换独立输出路径。

```bash
python3 -IB tools/build_hands.py practice/questions.json practice/hands.json practice/seed records/*_naga_*.json
python3 -IB tools/check_hands.py
python3 -IB -m unittest discover -s tests -p 'test_*.py'
```

`check_hands.py` 可单独在 CI 中只读运行：内存重建、检查 ID、可选正解、两个不同模型首选和实战阈值，再比对 `hands.json` 与全部种子；不一致返回非零。检查临时题库可指定 `--practice <含 questions.json、hands.json 和 seed 的目录> [报告文件...]`。仍须人工核对牌理、役种和文字解析。

### 4. 提交并推送到 GitHub Pages
```bash
git add -A
git commit -m "导入 YYYY-MM-DD NAGA 复盘错题（新增 X 题，共 Y 题）"
git push origin main
```

推送后 `.github/workflows/pages.yml` 会自动运行 `build` + `deploy` 发布到 `https://locusxt.github.io/majsoul/`。最后向用户汇报：本局概况、新增错题清单（ID / 分类 / 实战 vs 正解 / 核心教训）以及线上链接。
