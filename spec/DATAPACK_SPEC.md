# Devotions 1662 — 开放数据包标准规范 (`spec_version: 1.0.0`)

本规范定义了 **常礼 · Devotions**（`devotions-1662`）离线数据包 `devotions1662_data.zip` 的标准交换格式与编译产物结构。

程序代码仓库**严禁包含任何受版权保护的礼文或圣经文本**。任何人只需将合法持有的电子书，按本规范转换为标准中间格式，运行 `tools/` 下的通用编译与校验脚本，即可生成 App 可直接通过 Android SAF 本地导入的离线数据包。

---

## 1. 数据流分层

1. **开放交换中间格式（`normalized/`）**：面向人类与 AI 脚本生成
   - 圣经：`*.bible.jsonl`（每行一节 JSON）、或原生 **OSIS XML** / **USFM**
   - 礼文与日历：`liturgy/*.json`
   - 经课表：`lectionary/civil_1662.json`、`lectionary/liturgical_1961.json`
   - 底本映射与半节切分：`versification.json`
2. **运行时编译产物（`devotions1662_data.zip`）**：面向 Android 端离线读取
   ```text
   devotions1662_data.zip
   ├── manifest.json                 # 元数据、译本能力声明与所有文件 SHA-256 校验和
   ├── bibles.sqlite                 # 只读聚簇表 (WITHOUT ROWID, journal_mode=DELETE, VACUUM)
   ├── versification.json            # 底本映射、节号偏移、半节切分点
   ├── liturgy/
   │   ├── office_flow.json          # 早/晚/夜/家庭祷声明式槽位骨架
   │   ├── prayers.json              # 礼文祷文、圣颂、启应文、大祈祷文、附录祷文
   │   ├── collects.json             # 全年祝文库（含将临/大斋附加祝文）
   │   ├── psalter.json              # 1662 Coverdale + 黑皮公祷书诗篇（含唱诵标点）
   │   ├── glossary.json             # 1662 古词词汇表
   │   └── 1662_calendar.json        # 红/黑字圣日、撞期规则、13 节日亚他那修信经表
   └── lectionary/
       ├── civil_1662.json           # 1662 原版公历经课表（按单课覆盖）
       └── liturgical_1961.json      # 1961 教会年两年制经课表（含半节与括号选读）
   ```

---

## 2. 圣经交换标准

### 2.1 `*.bible.jsonl`（首选 AI 转换格式）

UTF-8 编码，每行一个 JSON 对象（符合 `spec/schemas/bible_jsonl.schema.json`）：

```json
{"translation": "kjv", "book": "Gen", "chapter": 1, "verse": 1, "p": true, "text": "In the beginning God created the heaven and the earth."}
{"translation": "kjv", "book": "Gen", "chapter": 1, "verse": 2, "p": false, "text": "And the earth was without form, and void; and darkness was upon the face of the deep."}
```

- `translation`：小写短码（如 `kjv`、`nrsvue`、`rsv2ce`、`rcuv`、`cuv`）。
- `book`：严格使用 `spec/osis_books.json` 定义的 OSIS 书卷代码（66 卷正典 + 18 卷次经）。
- `chapter` / `verse`：正整数。SQLite 始终保持整数节号，不引入字符串节号。
- `p`（可选，默认 `false`）：该节是否为自然段段首。

### 2.2 译本元数据（`manifest.json`）

- `has_paragraphs`：明确声明该译本源数据是否包含自然段边界。前端阅读器严格据此决定自然段合并排版或逐节换行。
- `includes_apocrypha`：是否包含次经。
- `apocrypha_fallback_id` & `apocrypha_fallback_label`：当当前译本（如 `cuv`）不含次经而经课命中次经时，自动降级查询 `apocrypha_fallback_id`（如 `rcuv`），并在段首渲染淡色角标 `apocrypha_fallback_label`（如 `[次经：和合本修订版]`）。

### 2.3 `bibles.sqlite` 表结构

```sql
CREATE TABLE verses (
    translation        TEXT    NOT NULL,
    book_id            TEXT    NOT NULL,
    chapter            INTEGER NOT NULL,
    verse              INTEGER NOT NULL,
    is_paragraph_start INTEGER NOT NULL DEFAULT 0,
    text               TEXT    NOT NULL,
    PRIMARY KEY (translation, book_id, chapter, verse)
) WITHOUT ROWID;
```

打包末尾强制执行 `PRAGMA journal_mode = DELETE; VACUUM;` 以保证只读单文件无 WAL 残留。

---

## 3. 底本绑定映射与半节切分（`versification.json`）

经课表统一使用标准 OSIS 引用格式（如 `Sus 1:1-64`、`Dan 3:24-30`、`John 12:20-36a`）。当实际导入的译本存在书卷归属或节号偏移时，在 `versification.json` 中逐译本显式绑定：

1. **`book_chapter_remaps`**：如 `rsv2ce` 中 `Sus 1` → `Dan 13`，`Bel 1` → `Dan 14`，`EpJer 1` → `Bar 6`。
2. **`verse_ranges`**：如 `rsv2ce` 中《三童歌》插入 `Dan 3:24-90`，故标准 `Dan 3:24-30` 映射至 `Dan 3:91-97`。
3. **`half_verses`**：仅对经课表实际用到的半节（如 `John 12:36`）逐译本声明切分锚点（优先 `anchor_substring`，其次 `char_offset`）。

---

## 4. 诗篇双轨与 IVP 唱诵标点规范

- 日常日课诗篇（`dynamic_psalter`）默认读取 `liturgy/psalter.json`（Coverdale 1662 IE 与《黑皮公祷书》），不查询 `bibles.sqlite`。
- 英文唱诵标点字段 `en_pointed` 支持 IVP *The Psalms and Canticles*（Philip Huff）的 6 种记号：
  - `|`：单竖线（小节分界）
  - `||`：双竖线（中顿/节中分界）
  - `•`：实心圆点（单音节停顿/半步）
  - `*`：星号（圣咏分节中顿）
  - `§`：节段标记（大段落切换）
  - `3`：三音节起拍提示（渲染时与**后一词**绑定防孤立换行；其余 5 种记号与**前一词**绑定）

---

## 5. 校验与打包流程

```bash
# 1. 编译圣经（支持 JSONL / OSIS XML / USFM 混合输入）
python3 tools/import_bibles.py --input normalized/bibles/ --output normalized/bibles.sqlite

# 2. 运行三阶段校验（Schema 校验 + Golden Tests + 70 年历干跑覆盖报告）
python3 tools/validate_data.py --data-dir normalized/ --report dist/coverage_report.json

# 3. 校验通过后生成 manifest.json 并打包 devotions1662_data.zip
python3 tools/build_datapack.py --data-dir normalized/ --output dist/devotions1662_data.zip --pack-version 2026.12.15
```
