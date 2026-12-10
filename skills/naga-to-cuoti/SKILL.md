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
python3 skills/naga-to-cuoti/scripts/import_naga.py "<NAGA_URL>" --player Cody --date YYYY-MM-DD
```

- **绝对不要假设目标玩家是座位 0（`tw=0`）**：脚本会按 `--player` 在 `player_info.name` 中自动定位真实座位号。
- 脚本会自动：
  1. 拉取 `https://naga.dmv.nico/reports/<report_id>.json.gz`；
  2. 兼容旧模型（`dahai_pred`，如锦/鹿子/伽马）与新模型（`dahai_detail`，如白蛇·阿南塔/黑蛇·乌洛波洛斯）；
  3. 将完整 MJAI 牌谱与基准模型推荐率保存至 `records/<date>_naga_<id8>.json`（`ai_name` 使用中文，如 `NAGA(锦)`）；
  4. 输出逐局结果、总体 NAGA 度/一致率/恶手率、所有恶手（`<5%`）、立直/副露分歧及精确向听与有效牌枚数。

### 2. 筛选高质量错题并写入 `practice/questions.json`
- **选材原则**：
  - **严格只收录双模型共同恶手**：两条蛇对实战选择（切牌、立直或副露）的推荐率**均 `< 5%`**（`★双模型恶手`）；单蛇分歧或其中一条蛇 `>= 5%` 的局面一律不收；
  - 同一局连续两巡犯完全相同防守失误时，保留最有代表性的 1 巡，避免题库重复。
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
将 `records/` 中所有被 `questions.json` 引用的报告传入 `tools/build_hands.py`：

```bash
cd /Users/moonignis/ccode/majsoul
python3 tools/build_hands.py practice/questions.json practice/hands.json practice/seed records/*_naga_*.json
```

确认：
- 输出 **0 条 `!` 警告**（无枚数不匹配、无 AI 记录缺失）；
- 所有新增题目均成功生成 `practice/seed/<id>.json` 且 `hands.json` 中 `ai` 非空。

### 4. 提交并推送到 GitHub Pages
```bash
git add -A
git commit -m "导入 YYYY-MM-DD NAGA 复盘错题（新增 X 题，共 Y 题）"
git push origin main
```

推送后 `.github/workflows/pages.yml` 会自动运行 `build` + `deploy` 发布到 `https://locusxt.github.io/majsoul/`。最后向用户汇报：本局概况、新增错题清单（ID / 分类 / 实战 vs 正解 / 核心教训）以及线上链接。
