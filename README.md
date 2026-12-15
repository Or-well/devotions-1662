# 常礼 · Devotions (`devotions-1662`)

1662《公祷书：国际版》（*The 1662 Book of Common Prayer: International Edition*）中英双语、彻底离线（Offline-First）Android 日课阅读器。

- **Android 桌面名**：中文系统显示 `常礼`，英文系统显示 `Devotions`（`res/values-zh` / `res/values`）
- **包名**：`io.github.orwell.devotions1662`
- **技术栈**：React + TypeScript + Tailwind CSS v4 + Tauri v2 Android + Rust `rusqlite`（只读单文件 SQLite）+ Python 3.11+ 通用离线数据编译校验工具链
- **版权隔离原则**：本仓库**不含任何受版权保护的 1662 IE 或圣经文本**；礼文与圣经数据包 `devotions1662_data.zip` 在 PC 本地按 `spec/` 开放标准编译校验后，私下传输到手机并通过 Android SAF 本地导入（已禁用 Android Auto Backup）。

---

## 目录结构

```text
devotions-1662/
├── .github/workflows/android-release.yml   # 推送 v* tag 自动签名构建 Release APK
├── spec/                                   # 开放数据包标准（JSON Schema Draft 2020-12 + OSIS + Golden Tests）
│   ├── DATAPACK_SPEC.md
│   ├── AI_CONVERSION_GUIDE.md
│   ├── osis_books.json
│   ├── schemas/
│   └── golden_tests/golden_dates.json
├── tools/                                  # 通用本地编译与三阶段校验工具（零第三方 pip 依赖）
│   ├── import_bibles.py                    # JSONL / OSIS XML / USFM -> 只读 WITHOUT ROWID bibles.sqlite
│   ├── parse_pointing.py                   # IVP Pointed Psalter (| || • * § 3) 解析与语法校验
│   ├── validate_data.py                    # Schema 校验 + Golden Tests + 70 年历干跑覆盖报告
│   ├── build_datapack.py                   # 校验通过后生成 manifest.json 并打包 devotions1662_data.zip
│   └── generate_sample_datapack.py         # 生成无版权示例数据用于垂直切片测试（输出至 gitignored 目录）
├── src/                                    # React + TypeScript 前端阅读器与 1662 排班引擎
│   ├── engine/                             # calendar1662.ts / lectionary.ts / assembler.ts
│   ├── adapters/                           # datapackLoader.ts / bibleRepo.ts / apkUpdater.ts
│   └── components/                         # FirstRunImport / TopBar / ParagraphScripture / BilingualBlock / PointedText / GlossaryPopover / OrdoOutlineView / drawers / SettingsPage
└── src-tauri/                              # Tauri v2 Android 原生层（rusqlite / 6步原子热替换 / Android overlays）
```

---

## 快速上手

### 1. 运行 1662 排班与数据适配器单元测试

```bash
node --experimental-strip-types --test src/engine/engine.test.ts src/adapters/bibleRepo.test.ts
```

### 2. 本地测试数据包编译与三阶段校验（Phase 1 示例切片）

```bash
python3 tools/generate_sample_datapack.py
python3 tools/import_bibles.py --input my-local-datapack/normalized/bibles --output my-local-datapack/normalized/bibles.sqlite
python3 tools/parse_pointing.py check my-local-datapack/normalized/liturgy/psalter.json
python3 tools/build_datapack.py \
  --data-dir my-local-datapack/normalized \
  --output my-local-datapack/dist/devotions1662_data.zip \
  --pack-version sample-phase1-2026 \
  --report my-local-datapack/dist/coverage_report.json
```

### 3. 构建 Android Release APK

1. 在本地或 GitHub Actions Secrets 配置同一套 Release Keystore（**请务必本地妥善备份 Keystore 与密码**）：
   - `ANDROID_KEYSTORE_BASE64`
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`
   - `ANDROID_KEY_PASSWORD`
2. 推送版本标签即可自动构建并发布 GitHub Release：
   ```bash
   git tag v0.1.0 && git push origin v0.1.0
   ```
