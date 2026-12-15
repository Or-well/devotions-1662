# AI 辅助转换指南 (`AI_CONVERSION_GUIDE.md`)

本指南帮助你将合法持有的圣经与礼文电子文件（EPUB / TXT / PDF / USFM / OSIS / SWORD），借助任意 AI 编程助手**编写本地 Python 转换脚本**，生成符合 `devotions-1662` 开放标准的离线数据包 `devotions1662_data.zip`。

> **核心原则**：让 AI **写转换脚本**，不要让 AI 直接逐节抄写或背诵经文！脚本运行在你的本机，确保经文 100% 忠实于你的底本且零幻觉。

---

## 1. 圣经转换标准 Prompt 模板

将以下内容一起发给 AI（附上你的源文件前 50 行样本、以及仓库内的 `spec/schemas/bible_jsonl.schema.json` 与 `spec/osis_books.json`）：

```text
请帮我编写一个本地 Python 3.11+ 转换脚本，将我本地的圣经电子书转换为 Devotions 1662 标准的 JSONL 格式。

【输入文件样本】
（此处粘贴你的源文件前 30–50 行，含书卷标题、章号、节号、段落换行特征）

【输出规范】
1. 严格符合附件 `spec/schemas/bible_jsonl.schema.json`：
   每行输出一个 JSON 对象：
   {"translation": "<短码>", "book": "<OSIS代码>", "chapter": 1, "verse": 1, "p": true, "text": "..."}
2. 书卷代码必须严格查表 `spec/osis_books.json`，遇到无法识别的书卷名直接报错退出，不要静默跳过。
3. 若源文件包含自然段标记，在每段首节设置 `"p": true`，其余 `"p": false`；同时在终端打印统计：总书卷数、总节数、次经卷数、`p: true` 占比。
4. 保留原文标点，去除脚注编号、页码、排版软连字符等噪声。
5. 若遇到次经章节差异（例如苏撒拿传编为 Dan 13、三童歌嵌入 Dan 3:24-90），请在脚本输出时自动生成一份 `versification_hints.json` 供我核对后合入 `versification.json`。
```

---

## 2. 礼文与诗篇转换提示

1. **英文 1662 IE 与 IVP Pointed Psalter PDF**：
   - 使用仓库自带的 `tools/parse_pointing.py` 解析 IVP 免费配套《诗篇与圣颂唱诵标点版》中的 `|`、`||`、`•`、`*`、`§`、`3` 记号，并自动校验标记语法。
   - 书末古词表（Glossary）整理为 `liturgy/glossary.json` 的词条数组。
2. **中文《黑皮公祷书》**：
   - 按 `liturgy/office_flow.json` 的槽位 ID 对齐录入 `liturgy/prayers.json` 与 `liturgy/collects.json`。
   - 若中英文存在个别传统差异（如《皆来颂》末尾附诗篇 96 篇两节），通过 `zh_variant` 声明；若仅单一语言包含某槽位，使用 `lang_only: "zh"` 或 `"en"`。
   - 在 `manifest.json` 的 `liturgy_editions` 中注明你手头黑皮公祷书的实际版次与夜祷页码，方便日后校对。

---

## 3. 常见排错清单

| 校验报错 | 常见原因 | 修复方式 |
| :--- | :--- | :--- |
| `Unknown OSIS book code` | 脚本输出了 `1 Sam` 或 `Psalms` 而非 `1Sam` / `Ps` | 对照 `spec/osis_books.json` 的 `id` 字段修正映射表 |
| `Missing verse in coverage report: Dan 3:24-30 (rsv2ce)` | 天主教底本将三童歌嵌入 `Dan 3:24-90` | 在 `versification.json` 中为 `rsv2ce` 配置 `Dan 3:24-30 -> Dan 3:91-97` 偏移 |
| `Missing book: Sus (rsv2ce)` | `rsv2ce` 将苏撒拿传存为 `Dan 13` | 在 `versification.json` 中添加 `book_chapter_remaps`: `Sus 1 -> Dan 13` |
| `Half-verse anchor not found: John 12:36` | 译本措辞与预设锚点子串略有差异 | 查看该译本 `John 12:36` 实际文本，更新 `versification.json` 中的 `anchor_substring` |
| `Invalid pointing token` | PDF 提取时把 `•` 转为乱码或遗漏空格 | 运行 `tools/parse_pointing.py --check` 定位具体诗篇节号并修正 |
| `Apocrypha fallback warning for cuv` | 正常现象（提示 CUV 命中次经已配置回退） | 确认 `manifest.json` 中 `apocrypha_fallback_id` 与 `apocrypha_fallback_label` 已填写 |
