# STATE — DBDraw

更新时间：2026-12-14

## 进度

- 当前：**Step 8 部分完成（release 可构建、已在本机安装验证并可渲染；正式冷启动待重启复测；GitHub Release v0.1.0 已发布并附 DMG）**（2026-12-14）。代码事实基线见 `docs/BASELINE.md`，性能记录见 `docs/perf.md`。
- Step 0 证据与本机实测数值：
  - 工具链：`rustc 1.100.1 (20ddd0171 2026-11-25)`、`cargo 1.100.1 (3acc79c0c 2026-11-05)`；Node v26.13.0、pnpm 10.33.0。
  - `pnpm test`：1 个测试文件 / 1 个测试通过。
  - `pnpm tauri dev`：CGWindowList 读到 `owner=dbdraw title=DBDraw`，窗口为空白页；截图见会话。
  - `pnpm tauri build`：exit 0；`DBDraw.app` 3.95 MiB（`du -sh` 4.0M），`DBDraw_0.1.0_aarch64.dmg` 1.86 MiB（1.9M）。
  - 冷启动：862 ms。方法为 `open -a DBDraw.app` 到 CGWindowList 首次出现窗口；构建后首次启动，不是重启系统后的冷启动，Step 8 按正式定义重测。
  - `pnpm list --depth 0`：TypeScript 6.0.3、Vite 8.4.2、React 19.3.1、React Flow 13.0.3、dagre 3.1.4、zustand 5.1.0、Vitest 5.1.2、ESLint 10.16.0、Prettier 3.10.2、Tauri CLI 2.13.0、Tauri API 2.13.0。
  - `pnpm install --frozen-lockfile`、`pnpm lint`、`pnpm build` 均 exit 0。
  - `AGENTS.md`、`docs/PLAN.md`、`.planning/STATE.md` 复制脚手架后仍存在。
- Step 1 证据与本机实测：
  - `pnpm test`：5 个测试文件 / 27 个测试通过（round-trip、未知版本、重复 ID、断引用、损坏 JSON、字节上限、undo/redo 边界与合并、100 条截断、-store dirty、草稿新旧/base）。
  - `cargo test --manifest-path src-tauri/Cargo.toml`：7 passed（原子写 + `.bak`、非法 JSON 不触碰原文件、rename 前中断原文件仍可 parse、三表 fixture 存盘回读一致、外部修改 meta 检测、扩展名、草稿 JSON 字段）。
  - 手工 GUI（AppleScript + 截图）：打开 `fixtures/3tables.erd.json`（3 表/2 关系）→ `Cmd+S` 生成 `.bak` → 另存到 `/tmp`；外部改文件后保存弹冲突确认，选“覆盖”后磁盘内容为内存版本；草稿恢复横幅→恢复后 dirty 标记；`Cmd+Q` 与红色关闭按钮均弹“有未保存修改”确认，Escape 取消，确认退出；打开损坏 JSON 弹错误对话框且不崩溃。
  - 单实例：release 实例运行中再启动 dev 实例，新实例不出现窗口（聚焦旧实例）。
  - `pnpm lint`、`pnpm build`、`pnpm tauri build` 均 exit 0；release 体积 `.app` 4.30 MiB、`.dmg` 2.04 MiB（Step 0 为 3.95/1.86）。
- Step 2 证据与本机实测（2026-12-08 22:19）：
  - `pnpm test`：12 个测试文件 / 76 个测试通过。新增覆盖：TSV 引号内 `\t`/`\n`/CRLF/末尾换行、类型-长度矩阵、非法标识符、自增规则、ENUM 逗号/引号、索引前缀、Enter/Tab/Esc/IME、粘贴填充、索引编辑器。
  - `pnpm lint` exit 0；`pnpm build` exit 0（115 modules，gzip JS 118.93 kB）。
  - 新增依赖：`@testing-library/react 16.3.3`、`@testing-library/user-event 14.6.14`、`jsdom 31.0.1`（dev）。
  - 手动 GUI（`pnpm tauri dev` + 截图）已确认：键盘建表/加字段、Enter 新增行、类型下拉过滤（INT→BOOLEAN）、BOOLEAN 长度显示 “—”、切换 BOOLEAN 后默认值类型变“数字”、重复列名红框。
  - 手动未完成项：Esc 取消单元格、真实剪贴板粘贴、WKWebView 输入法组合、ENUM/SET 编辑器、索引前缀编辑器逐条操作；这些目前只有组件/纯函数测试证据。
  - GUI 自动化限制：`cliclick` 点击未送达 WKWebView；键盘可操作但深网格导航计数易受原生保存面板干扰，故未把手动清单写成通过。
- Step 2 首轮人工测试（2026-12-08）修复记录：
  - 类型下拉：Enter 在下拉打开时只确认选择，不再新增行；Tab 会跳过不存在/禁用的单元格（如 INT 的长度列）。
  - 校验：名称/长度/精度/默认值/注释/索引名/前缀改为边输入边红框；新增底部校验摘要，列出“第 N 行 · 列：原因”。
  - 粘贴：改为 section 捕获阶段处理，并兼容 `text/plain`/`text`/异步 clipboard item；已在真实 WKWebView 用 `pbcopy` 验证 3 行 TSV 正确拆成 3 个字段。
  - 删除：新增字段删除（×）与表删除，均走 HTML 确认框；级联清理索引列、空索引与相关关系，有单测。
  - 体验：最后一行的类型下拉不再被 `overflow-x` 裁切；勾选框支持 Enter，空格沿用原生切换；fsp 提示改为“小数秒 0-6”；ENUM 文本域加高并增加值 chip 预览。
  - 复合主键：仍允许（PLAN §3/§4），新增“复合主键：N 列”提示；Step 3 拖关系时按计划拦截。
  - B1 两行粘贴残留：粘贴后对表格 `key` 递增触发重挂载，丢弃各单元格局部草稿；新增“已有两行时粘贴后第二行名称立即刷新”回归测试。真实 WKWebView 单轮粘贴已通过，两行场景由 RTL 回归覆盖。
  - 用户第二轮复测通过：B1（终端 TSV 换行拆列）、A5/C1（类型 Tab/Enter）、C2/C4/C5（实时红框、末行下拉）、字段/表删除。
  - 未采纳：打开时恢复上次项目（PLAN 非目标，配置只记最近路径）。
- 下一步：Step 3（画布与关系）；本会话不开始。删除按钮视觉可在后续 UI 打磨时调整。
- Step 3 证据与本机实测（2026-12-09 00:20）：
  - `pnpm test`：19 个测试文件 / 115 个测试通过。新增覆盖：关系方向 A→B / B→A、命名 `<父表>_<主键>`、类型复制（含 unsigned/长度/小数位）、重复关系、重复列名、自引用、无主键/复合主键拦截、删除父表/父字段级联删子表 FK 列、删除关系删 FK 列、外键列仍被引用时保留、SET NULL 可空判定、节点/边构建、表名搜索、Cmd+F 过滤与 Enter 定位（RTL）、100 表 parse+build p50 <1s。
  - `pnpm lint` exit 0；`pnpm build` exit 0（JS 648 kB / gzip 208 kB，含 React Flow）。
  - 真机 GUI（`pnpm tauri dev` + `screencapture` + cliclick / AppleScript AX）：
    - 打开 `fixtures/3tables.erd.json`：3 节点 + 2 条关系线，PK/AI/FK 标记、节点检查器、关系卡（子表侧/父表侧）正常；打开后自动适配（`maxZoom=1`）。
    - 拖拽 order_items 右侧锚点 → users 节点主体：生成 order_items→users，列名 `users_id`、INT unsigned（复制父主键类型/unsigned）、FK 标记；`Cmd+Z` 撤销后列与关系消失（一次拖拽 = 一条 undo）。
    - 取消 users.id 主键后再拖：底部提示「父表「users」没有主键，无法建立关系」，未生成关系。
    - 删除父表 users 并另存 `/tmp/dbdraw-step3-deleted.erd.json`：orders 只剩 `id`（`user_id` 随关系删除）、order_items 保留 `order_id`，关系 1 条；脚本校验 relation 的 childField/parentField 均存在（`orphan check: pass`）。删除后 `Cmd+Z` 恢复 users 与 orders.user_id。
    - 折叠 orders 为标题条（显示「2 字段」），不产生 undo；`适配窗口`、Controls 正常；`Cmd+F` 输入 `order` 过滤出 orders/order_items，Enter 定位并选中 orders；关系卡「定位」把视口居中到另一侧表。
    - 打开 `fixtures/100tables.erd.json`：dev 状态栏 `解析 2ms · 到首帧 100ms`；拖动节点 dev 徽标 `61 FPS`。详见 `docs/perf.md`。
  - 手动未覆盖：复合主键父表的拖拽提示（有单测；UI 自动化在拖拽落点定位上失败）；缩放 +/- 按钮未逐个点（用 Controls 存在 + 适配/拖拽代替）。
- Step 4 证据与本机实测（2026-12-09 09:22）：
  - `pnpm test`：21 个测试文件 / 131 个测试通过（Step 3 为 19/115）。新增 `src/model/middleTable.test.ts` 12 条（默认命名/点击顺序、类型复制含 unsigned/DECIMAL 精度小数位、唯一索引 + 两条 CASCADE 关系、schema round-trip、同表重复、重复点击、同名表、无 PK/复合 PK、可改表名/列名、超长名截断）与 `src/canvas/MiddleTableDialog.test.tsx` 4 条（预览、创建、同表/同名/重名列禁用、Esc）。
  - `pnpm lint` exit 0；`pnpm build` exit 0（tsc + vite；无新增依赖）。
  - UI：Vite dev + Playwright（Chrome）实测——工具栏「中间表…」→ 点 users 再点 orders → 浮层预览 `users_orders`、`users_id` INT unsigned、`orders_id` BIGINT、`uk_users_orders_users_orders`、`fk_users_orders_users` / `fk_users_orders_orders`；同表第二次点击提示「同一张表不能重复选择」；中间表名改 `users` 时创建按钮禁用；创建后 3 表 2 关系，`Cmd+Z` 一次回到 2 表 0 关系（undo 1 条）。
  - 截图（临时，未入库）：`/tmp/dbdraw-step4-2-dialog.png`、`/tmp/dbdraw-step4-4-created.png`。
 - Step 5 证据与本机实测（2026-12-09 09:41）：
  - MySQL 9.7.4（客户端/服务端一致）；`dbdraw_test` 用户对 `dbdraw_test.*` 有 ALL，但无 DROP/CREATE DATABASE 权限，凭据放 `~/.my.cnf`（600，不入库）。
  - `pnpm test`：26 个测试文件 / 163 个测试通过。新增黄金文件 `fixtures/golden/{types,relations,middle-table,drop}.sql`（`toMatchFileSnapshot`）与三份 `fixtures/golden/facts/*.json`；实际执行过一次 `pnpm test -u`（MySQL 要求 DATE 默认值为 `(CURRENT_DATE)`），diff 已人工审阅。
  - `scripts/verify-ddl` exit 0：无 DROP 两轮各 9 表/56 列/21 索引/5 外键；DROP 两轮各 5 表/16 列/11 索引/3 外键；警告仅白名单 3674（SPATIAL 无 SRID）与 1051（DROP IF EXISTS 首轮 Note）；错误目标库被 `USE` 行拒绝。
  - `pnpm lint` exit 0；`pnpm build` exit 0；`cargo test --manifest-path src-tauri/Cargo.toml` 9 passed（新增 SQL 原子写、迁移 `.bak.vN`）。
  - 真库实测差异（已写进实现）：`DEFAULT CURRENT_DATE` 在 9.7.4 报 1064，必须 `DEFAULT (CURRENT_DATE)`；information_schema 归一为 `curdate()`/`curtime()`；SPATIAL 索引 `SUB_PART=32`；DECIMAL 默认 `0` 归一为 `0.00`。
  - 导出 UI（Vite + Playwright/Chrome）：全部表/当前表（含父表）范围、目标库、DROP 必填、缺父表提示均正常；`export_sql` 由 Rust 原子文本写入，前端不碰路径。
  - 模型冻结：`CURRENT_SCHEMA_VERSION=1`；v0→v1 仅版本号；schema 升为 `fixtures/schema/v1.json`；打开旧版本先写 `<file>.bak.v0`（已存在不覆盖），草稿恢复时备份失败不阻断。
- Step 6 证据与本机实测（2026-12-09 09:46）：
  - `pnpm test`：30 个测试文件 / 183 个测试通过（Step 5 为 26/163）。新增 Java 命名/类型/生成/导出浮层测试与 20 份黄金源码（`fixtures/golden/java/{plain,plain-lombok,jpa,mybatis-plus}`）。
  - `scripts/verify-java` exit 0：plain 5 源文件/5 class、plain-lombok 5/5、jpa 5/5、mybatis-plus 5/6；javac 17.0.20。JPA jar 3.1.0 下载到 `/tmp/dbdraw-java-deps`；MP annotation 3.5.18.1 + MyBatis 3.5.19 来自 `~/.m2`；Lombok 1.18.48。
  - `pnpm lint` exit 0；`pnpm build` exit 0；`cargo test` 12 passed（新增 Java 导出：包路径校验、冲突返回、覆盖、只读目录、partial failure 回滚/无残留）。
  - 导出 UI（Vite + Playwright/Chrome）：plain/JPA/MyBatis-Plus 切换、Lombok 仅 plain 可用、非法包名禁用并显示“包名段「2fa」不是合法 Java 标识符”；截图 `/tmp/dbdraw-step6-java-plain.png`、`/tmp/dbdraw-step6-java-jpa-error.png`（临时）。
  - 编译验证依赖：JPA 缺 jar 时由 `scripts/verify-java` 从 Maven Central 下载到 `/tmp`，不入库；离线环境需预置 `DBDRAW_JPA_JAR`。
- Step 7 证据与本机实测（2026-12-09 09:48）：
  - `pnpm test`：31 个测试文件 / 187 个测试通过。新增 `src/layout/layout.test.ts`：100 表零重叠、父表在子表上方、孤立表底部网格、节点尺寸随字段/折叠变化、`applyLayout` 只改坐标。
  - 100 表 dagre：测试 p50 **16.1 ms** / p95 **24.1 ms**（多次运行 9–24 ms），中心连线近似交叉数 **270**；浏览器内 p50 9.3 ms / p95 18 ms。已写入 `docs/perf.md`，单测不硬断言 <500ms。
  - UI（Vite + Playwright/Chrome）：4 表（3 连通 + 1 孤立）点「自动布局」后坐标重排、孤立表在底部；`Cmd+Z` 一次回到原坐标（history 1 条）。截图 `/tmp/dbdraw-step7-layout.png`（临时）。
  - `pnpm lint` exit 0；`pnpm build` exit 0。
 - Step 8 证据（部分，2026-12-09 09:52）：
  - `PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build` exit 0；`DBDraw.app` 4.44 MiB（`du -sh` 4.4M）、`DBDraw_0.1.0_aarch64.dmg` 2.17 MiB（2.2M）。
  - 空闲内存（启动 4s 后）：app RSS 105,616–111,440 KB，WebContent RSS 53,088 KB；合计约 **155–161 MiB**（`ps -o rss`）。method 说明见 README/STATE 风险。
  - 外联：`lsof -nP -i -a -p <app>` 与 `<WebContent>` 均 exit 1（无 socket）。
  - 热启动到窗口：**499 ms**（`open -a` 到 System Events 读到窗口；非计划定义的冷启动）。
  - README 已写：功能/非目标、粘贴 vs Excel 文件导入、真库验证步骤、未签名安装、无自动更新、配置路径、目录职责。
  - **未完成**：冷启动（定义“重启后到首帧”）未测；用户 2026-12-09 确认按热启动 499ms 记录、Step 8 不声明通过；无 git remote，GitHub release 未发布；干净 Mac 安装无法在本机复现。已提供 `scripts/measure-startup`，重启后可补测。
- Step 8 白屏事件（2026-12-09 10:37）：
  - 现象：release 应用打开白屏；DevTools Console 报 `EvalError: Refused to evaluate a string as JavaScript because 'unsafe-eval' ... is not an allowed source of script` 与 `Error compiling schema`。
  - 根因：`src/model/validation.ts` 在模块加载时用 Ajv 运行时编译 JSON Schema，Ajv 通过 `new Function` 生成校验函数；生产 CSP `script-src 'self'`（无 `unsafe-eval`）阻止，模块初始化抛错，React 未挂载。
  - 修复：`scripts/gen-schema-validator.ts` 用 Ajv standalone 预编译 `fixtures/schema/v1.json`，生成 `src/model/schemaV1Validator.generated.js`（内联 `ucs2length`，无 `eval`/`new Function`/`require`）；`validation.ts` 改为直接导入。CSP 保持严格，未加 `unsafe-eval`。
  - 回归：`src/model/validation.test.ts` 新增“生成校验器不含 eval/require”断言；`pnpm test` 31 文件 / 188 测试通过。
  - 修复后 release 复测：窗口正常渲染（截图 `/tmp/dbdraw-final.png`）；app 4.43 MiB / dmg 2.14 MiB；空闲内存 app RSS 111,696 KB + WebContent 56,896 KB ≈ **164.6 MiB**；`lsof -nP -i -a -p <app>` exit 1（无 socket）；热启动 **345 ms**。冷启动（重启后到首帧）仍需再次重启复测；用户此前 855 ms 对应白屏，不能算可用首帧。

## 2026-12-14 整理与事实基线

- 临时文件清理：删除根目录 `未命名项目.erd.json`、`INDEX.md`、`.dsh/`、`dist/`，删除根目录/`src/`/`src-tauri/` 的 `.DS_Store`；`.gitignore` 补充 `coverage/`、`.dsh/`、`INDEX.md`（`dist/`、`node_modules/`、`src-tauri/target/`、`.DS_Store`、`/*.erd.json` 原本已忽略）。`node_modules/` 与 `src-tauri/target/` 作为本地依赖/编译缓存保留，不入库。
- 新增 `docs/BASELINE.md`（当前代码事实基线）；同步更新 `AGENTS.md`、`docs/PLAN.md`、`docs/perf.md`、`README.md`，新增英文 `README.en.md`。
- 当前工作树包含一批此前未提交的 UI/UX 与壳层改动（macOS 文件/编辑/视图/窗口/帮助菜单、`Cmd+N/O/S/Shift+S/F`、对话框焦点陷阱与 danger 语气、关系检查器“+ 添加关系”、表名搜索 ↑↓/Enter/点击外部关闭、新建表聚焦表名、深色/减少动效适配、样式与图标更新），本次一并纳入基线文档与提交。
- 本轮验证（2026-12-14）：
  - `pnpm test`：**31 文件 / 189 测试通过**（布局测试本次 p50 11.7ms / p95 14.3ms / crossings 270）。
  - `pnpm lint` exit 0；`pnpm build` exit 0（JS 654.91 kB / gzip 206.25 kB；CSS 36.07 kB / gzip 6.80 kB；Vite 有 chunk >500 kB 与 react-compiler-runtime 指令警告）。
  - `cargo test --manifest-path src-tauri/Cargo.toml`：**12 passed**。
  - `PATH="$HOME/.cargo/bin:$PATH" pnpm tauri build` exit 0；`DBDraw.app` **4.49 MiB**、`DBDraw_0.1.0_aarch64.dmg` **2.23 MiB**。
  - `scripts/measure-startup`（未重启系统）：**1107 ms**；这是热启动，不等于计划定义的“重启后到首帧”冷启动。
  - 未重新执行需要本机 MySQL/JDK 的 `scripts/verify-ddl` / `scripts/verify-java`；其 2026-12-09 通过记录保留在上方。
- 下一步：已创建并推送 GitHub 公开仓库 <https://github.com/HosheaLi/DBDraw>（远端名 `github`，`origin` 仍为 Gitea NAS）；发布前重启机器后用 `scripts/measure-startup` 复测正式冷启动；在干净 Mac 上验证安装/Gatekeeper 步骤。

## 2026-12-14 安装验证与 Release

- DMG：`src-tauri/target/release/bundle/dmg/DBDraw_0.1.0_aarch64.dmg`（2.2M，SHA-256 `fb7e4ab754a0ca5c542b1b198fb94e3098f01151323fa53c7c29c005e6704232`）；`hdiutil verify` 校验通过。
- 挂载内容：`DBDraw.app`、`Applications -> /Applications` 符号链接、`.VolumeIcon.icns`；应用 `arm64`、`CFBundleIdentifier=dev.dbdraw.DBDraw`、版本 `0.1.0`；ad-hoc linker-signed，无 Developer ID 签名。
- 本机安装：用 `ditto` 从挂载 DMG 复制到 `/Applications/DBDraw.app`，`diff -qr` 确认与 DMG 内 bundle 完全一致；`/Applications/DBDraw.app` 已保留（实际安装）。
- Gatekeeper 验证边界：本机 `spctl --status` 为 `assessments disabled`，无法在本机复现下载后的系统拦截弹窗；已模拟写入 `com.apple.quarantine` 并验证 README 的 `xattr -dr com.apple.quarantine /Applications/DBDraw.app` 可清除。干净 Mac 上的首次启动拦截/右键打开流程仍未实测。
- 启动验证：`scripts/measure-startup /Applications/DBDraw.app` 输出 `cold_start_ms=484`（未重启系统，实际为热启动）；窗口标题“未命名项目”、尺寸 1280×800，截图确认界面正常渲染（非白屏），检测到旧草稿恢复横幅但应用可用。验证后已正常退出应用。
- GitHub Release：`v0.1.0` 已发布，附件 `DBDraw_0.1.0_aarch64.dmg`，地址 <https://github.com/HosheaLi/DBDraw/releases/tag/v0.1.0>。

## 决策

| 日期 | 决策 | 理由 |
|---|---|---|
| 2026-12-08 | macOS 单平台；Tauri 2 + WKWebView + React/TS | 轻、Retina 清晰；Windows 以后可复用前端 |
| 2026-12-08 | 只做 MySQL 9 方言 | 本机 9.x；NAS 版本仍待验证 |
| 2026-12-08 | 关系只做 1:N；N:M 用一键中间表 | 避免半吊子 N:M 与错误 DDL |
| 2026-12-08 | 中间表：`id` + 两侧同类型外键 + 唯一索引 + CASCADE | 关联行随父行消失；类型不写死 |
| 2026-12-08 | dagre 自动布局，不承诺零交叉 | 有环图零交叉无解 |
| 2026-12-08 | 单文件 `.erd.json`，无项目/工作区概念 | “轻”的核心 |
| 2026-12-08 | Java 三模板：plain（可 Lombok）/ JPA / MyBatis-Plus | 后端栈未定，覆盖三种用法 |
| 2026-12-08 | MIT；不抄 PDMaas（AGPL）；不做 Excel 导入、反拉、建库账号、diff、多层、分支、多 schema | 使用率为 0，保持范围锁；剪贴板粘贴保留 |
| 2026-12-08 | 画布用 `@xyflow/react`，不引入 UI 组件库与 X6 | 少依赖、可控外观 |
| 2026-12-08 | 修订：文件 IO 走 Rust 会话 token，不启用宽 scope 的 fs 插件；生产 CSP 非 null | 让“只能读写 dialog 选择路径”有可执行落点 |
| 2026-12-08 | 修订：保存原子写 + `.bak`；草稿带 `baseMtime/baseHash`；单实例 + 外部修改检测 | 单文件是唯一真相，先保证不丢数据 |
| 2026-12-08 | 修订：`schemaVersion` 开发期 0，Step 5 后冻结 1 | 避免模型缺口反复迁移 |
| 2026-12-08 | 修订：整数不输出 display width；`BOOLEAN` 逻辑类型输出 `TINYINT` | MySQL 9.7 已弃用整数 display width |
| 2026-12-08 | 修订：真库固定 `dbdraw_test` + `~/.my.cnf`；DROP 反向拓扑 | 避免 1045/1046/3730 与误写库 |
| 2026-12-08 | 修订：类型能力矩阵为 UI/DDL/Java 单一来源 | 防止 PDMaas 式 BINARY 长度错误重演 |
| 2026-12-08 | 修订：golden 用 `toMatchFileSnapshot`/`UPDATE_GOLDEN=1` + 真库第二 oracle | 普通 `-u` 不更新普通文件 |
| 2026-12-08 | 修订：实际版本以 Step 0 `pnpm list` 为准；React Flow 13 / dagre 3 / Vite 8 / Vitest 5 | 文档原版本已过期 |
| 2026-12-08 | 修订：Step 0 先 `git init`；脚手架只在 `/tmp` 生成后复制回仓库 | `create-tauri-app -f` 会删除非空目录内容 |
| 2026-12-08 | Step 0 脚手架在 `/tmp/dbdraw-scaffold` 生成后复制；根 `.gitignore` 不被覆盖 | 保护 AGENTS/docs/.planning 与自建忽略规则 |
| 2026-12-08 | 生产 CSP 非 null，另设 `devCsp` 放行 Vite HMR；删除 `opener` 依赖与权限，capabilities 仅 `core:default` | 满足安全红线且不破坏开发态 |
| 2026-12-08 | 额外安装 `typescript-eslint` / `@eslint/js` / `globals`（dev-only） | ESLint 10 无 TS 解析器；`pnpm lint` 需真实覆盖 `.ts/.tsx`。用户 2026-12-08 确认保留 |
| 2026-12-08 | CI 用 pnpm 10.33.0 + Node 24，步骤 `install --frozen-lockfile`/`test`/`build` | 与计划判据一致；用户 2026-12-08 接受本地等价命令为 Step 0 CI 证据，有远端后再补 PR 实跑 |
| 2026-12-08 | JSON Schema 运行时校验用 `ajv`（`fixtures/schema/v0.json`）+ 语义校验（重复 ID/断引用） | 计划要求 schema + 运行时校验；纯手写校验无法复用 schema |
| 2026-12-08 | 文件会话走 Rust `tauri-plugin-dialog` + `uuid` token；单实例用 `tauri-plugin-single-instance` | 前端不接触路径；第二次启动聚焦已有窗口 |
| 2026-12-08 | 自建 macOS 菜单并接管 `Cmd+Q`（id=`quit`），发 `quit-requested` 给前端 | 实测 Tauri `RunEvent::ExitRequested` 不拦截 macOS 原生退出，`Cmd+Q` 会直接终止 |
| 2026-12-08 | 破坏性确认用自绘 HTML 模态框，不用 `window.confirm` | 实测 WKWebView 的 `window.confirm` 不显示并直接返回 true，会静默覆盖/退出 |
| 2026-12-08 | 原子写/备份/中断测试放 `cargo test`（Rust），不加到 `pnpm test` | 文件 IO 按红线只在 Rust；计划判据写 `pnpm test` 与架构约束冲突，以 cargo test 覆盖并在 STATE 记录 |
| 2026-12-08 | 草稿恢复时用磁盘当前内容作 baseline，再覆盖为草稿内容 | 保证恢复后 dirty 为真、退出/保存不会误判为已保存 |
| 2026-12-08 | 类型能力矩阵放 `src/ddl/types.ts`，UI/DDL/Java 共用 | 计划要求单一来源；Step 5/6 直接复用 |
| 2026-12-08 | 行内单元格用本地草稿，提交时校验；非法长度不写入模型 | 满足“空值红框拦下、不静默补默认值”，Esc 可回滚 |
| 2026-12-08 | TSV 解析为纯函数，表级 `onPaste` 整块一次 update | 粘贴矩阵可单测，整次粘贴只产生一条 undo |
| 2026-12-08 | 类型下拉自绘过滤列表，不引入 UI 库 | 守住“不引入 UI 组件库”的红线，支持输入过滤 |
| 2026-12-08 | 组件测试用 jsdom + RTL，`vitest` 环境改为 jsdom | 计划要求 Enter/Tab/Esc、粘贴、校验的组件测试 |
| 2026-12-08 | 字段/表删除提前到 Step 2 实现，带级联与 HTML 确认 | 首轮人工测试指出无删除入口；删除级联属 PLAN Step 3，直接用户要求优先，逻辑已用单测固化 |
| 2026-12-08 | ENUM/SET 仍按“每行一个值”，增加 chip 预览而非逗号分隔 | 值本身允许逗号（PLAN §4），逗号分隔会破坏合法值；用预览提升宽度利用 |
| 2026-12-08 | 允许多个 pk（复合主键），不作错误拦截 | PLAN §3 未禁止，Step 3 只拦截“无主键/复合主键父表拖关系”；加提示避免误判 |
| 2026-12-09 | 关系创建：起点=子表、落点=父表；默认 `RESTRICT/RESTRICT`；拒绝重复关系/重名列/无主键/复合主键父表 | 遵循 PLAN §4 方向约定；RESTRICT 保守，用户可在关系卡改 CASCADE / SET NULL |
| 2026-12-09 | 关系线用“底部→顶部”锚点渲染，右侧蓝色锚点只用于拖拽建关系 | 3 表横向排布时右→左直连会从节点背后穿过、箭头被遮（截图确认）；改底→顶后走线可见 |
| 2026-12-09 | 删除父表/父字段时同时删除子表 FK 列；删除关系时该列无其他关系引用也删除 | 满足判据“删除父表后子表无孤儿 FK 列”；`removeField/removeTable` 复用同一清理逻辑，单测覆盖 |
| 2026-12-09 | 增加撤销/重做按钮 + `Cmd+Z` / `Cmd+Shift+Z`（输入框内不抢，交给原生撤销） | PLAN §4 要求删除可恢复，Step 2 之前没有入口 |
| 2026-12-09 | dev-only 性能读数：打开耗时写入状态栏、拖拽显示 FPS 徽标 | 计划要求记录打开 <1s 与拖动 FPS；生产构建由 `import.meta.env.DEV` 剔除 |
| 2026-12-09 | `fixtures/100tables.erd.json` 由 `scripts/gen-fixture.ts` + 固定种子生成，`pnpm gen:fixture` 可重建 | 产物入库便于审阅；Node 26 原生剥离类型，不新增依赖 |
| 2026-12-09 | 项目切换时自动 `fitView`（`maxZoom=1`），并清空 notice/FPS | 实测打开新项目仍沿用上个项目的缩放，导致只看到一角 |
| 2026-12-09 | “禁止拖拽非法父表”实现为“拖到非法父表时拒绝并提示” | 拖拽开始前无法预知落点，不能预先禁用起点锚点 |
| 2026-12-09 | 中间表入口：画布工具栏「中间表…」→ 点两张表（先左后右）→ 浮层预览可改表名/列名 | 满足 §4“点击顺序”；浮层不阻塞画布，不新增模态编辑流 |
| 2026-12-09 | 中间表两侧外键列 NOT NULL（而非可空），两条关系均 CASCADE；一次创建只产生一条 undo | 唯一索引下 NULL 允许重复关联行；整次创建走一次 updateProject |
| 2026-12-09 | 索引/FK 超长名：前 55 字符 + `_` + 8 位 FNV-1a hash；中间表名超 64 直接禁用 | 确定性命名且 ≤64；表名超长按 §4 禁用而不是自动截断 |
| 2026-12-09 | 中间表 FK 名不入模型，由纯函数 `middleTableNames()` 生成并在浮层展示 | §3 模型没有 FK 名字段；Step 5 DDL 复用同一规则 |
| 2026-12-09 | Step 5 真库验证清空 `dbdraw_test` 内所有表，而不是 DROP/CREATE DATABASE | 受限用户无库级权限；清空表已达到“无残留导致假通过”的目的 |
| 2026-12-09 | 表达式默认值按类型细分：DATE 仅 CURRENT_DATE、TIME 仅 CURRENT_TIME、DATETIME/TIMESTAMP 仅 CURRENT_TIMESTAMP(n)；DATE/TIME 渲染加括号 | MySQL 9.7.4 实测 `DEFAULT CURRENT_DATE` 1064，`DEFAULT (CURRENT_DATE)` 才成立 |
| 2026-12-09 | FK 名 `fk_<child>_<parent>`，同一对表多条关系追加 `_1/_2`；不再无条件带序号 | 同时满足 §4 中间表命名与 §5 冲突消歧 |
| 2026-12-09 | 自增/主键列在 facts 中按 MySQL 语义归一为非空；SPATIAL 索引前缀 32、DECIMAL 默认补零 | information_schema 的实际归一行为，避免比对假失败 |
| 2026-12-09 | `schemaVersion=1` 冻结；打开旧版本先写 `.bak.v<old>`，迁移只提升版本号 | PLAN Step 5 要求；当前模型形状不再变，后续只增不改 |
| 2026-12-09 | 导出范围：全部表 / 当前表（默认递归父表；关闭时提示缺表并省略外键） | 满足 §5 复制单表要求，且缺表脚本仍可独立执行 |
| 2026-12-09 | SQL 导出走 Rust `export_sql` 原子文本写，不经前端文件 IO | 守住“文件 IO 只走 Rust”的红线 |
| 2026-12-09 | Java 命名按 ASCII 白名单清洗；非 ASCII 表/列名退化为 `Table`/`field`，类名冲突 `_2`，字段清洗后重名直接报错 | 生成代码可编译、可预测；避免 Unicode 标识符带来的跨工具差异 |
| 2026-12-09 | Java 导出两步：选目录得 token → 查冲突 → 确认后写；暂存目录 + 逐文件原子 rename，失败按 `.dbdraw-java-backup-*` 回滚 | 满足覆盖确认与“部分失败无残留”，同时不删除用户目录中的其他文件 |
| 2026-12-09 | JPA `columnDefinition` 复用 `renderColumnType`（大写 ENUM/SET）；Javadoc 先截断 1000 字符再转义 | 与 DDL 类型单一来源；避免截断把 `&amp;` 实体切半 |
| 2026-12-09 | Java 导出包路径由前端按 `.` 拆段、Rust 再校验每段标识符并检查仍在前缀内 | 双层校验，防路径穿越 |
| 2026-12-09 | 自动布局父表在上、子表在下（边父→子）；孤立表在底部 `ceil(sqrt(n))` 列网格；顶部/左侧留 60/80px | 符合 ERD 阅读习惯，首排不被画布工具栏遮挡 |
| 2026-12-09 | 节点尺寸按模型字段数/折叠状态估算（240×表头31+行20，摘要26），不读 DOM | 布局纯函数可测、无首帧测量抖动；尺寸略大时由 dagre 间距吸收 |
| 2026-12-09 | 交叉数用节点中心直线近似，仅记基线 | 实际渲染为曲线，精确交叉数成本高且计划不要求零交叉 |
| 2026-12-09 | Step 8 冷启动按用户决定只记录热启动 499ms，不声明 Step 8 通过 | 计划定义冷启动为“重启后到首帧”，未重启就不能用热启动替代 |
| 2026-12-09 | JSON Schema 校验器改为构建期 Ajv standalone，生产 CSP 不放开 `unsafe-eval` | 白屏根因是 Ajv 运行时 `new Function` 被 CSP 拦截；预编译同时守住“不用 eval”红线 |
| 2026-12-09 | 修复后 855ms 冷启动作废，需再重启测一次 | 该次首帧是白屏，不能算“可用首帧”；热启动 345ms 不能替代冷启动 |
| 2026-12-14 | 以 `docs/BASELINE.md` 作为代码事实基线，PLAN 保留阶段判据并补实现现状 | 避免计划文档描述与当前代码脱节；事实、性能、进度各归其文档 |
| 2026-12-14 | 临时文件从工作树删除并加入 `.gitignore`；`node_modules` 与 `src-tauri/target` 仅本地保留 | 保持仓库卫生，同时不破坏本地依赖与增量编译缓存 |
| 2026-12-14 | README 以中文 `README.md` 为主，新增英文 `README.en.md` | 面向 GitHub 读者提供双语入口，中文文档仍为默认 |
| 2026-12-14 | 本次未提交的 UI/壳层改动与文档一起提交，未推送远端 | 当前改动已通过测试/构建；按全局规则只做本地提交 |
| 2026-12-14 | 确认后创建公开 GitHub 仓库 `HosheaLi/DBDraw` 并推送 `main` | 用户明确确认公开发布；推送走 SSH 443，保留 Gitea `origin` 不动 |
| 2026-12-14 | 本机验证 DMG 挂载/复制/清除隔离属性/启动后，发布 GitHub Release `v0.1.0` 并附 DMG | 用户明确要求先验证并实际安装，确认无误后发布 |

## 阻塞

- **Step 8 冷启动**：白屏修复后需要用户再次重启本机后运行 `scripts/measure-startup`；此前 855ms 是白屏首帧，作废；2026-12-14 的 1107ms 是未重启系统的热启动，不能替代正式冷启动。
- **Gatekeeper 干净环境**：本机 `spctl --status` 为 `assessments disabled`，无法复现下载后的 Gatekeeper 拦截弹窗；README 的右键打开/xattr 步骤仍需在启用 Gatekeeper 的干净 Mac 上验证。
- **干净 Mac 安装**：Gatekeeper/未签名安装流程只在本机按文档准备，未在另一台机器复现。
- MySQL/DDL/Java 无阻塞。MySQL 9.7.4 可用：账号 `dbdraw_test`（临时测试库，凭据在 `~/.my.cnf`，600）；该账号无 DROP/CREATE DATABASE 权限，verify 脚本按“清空库内表”处理。

## 风险

- 100 表拖动 FPS 实测 61（60Hz 上限），无法区分是否掉帧；Step 7 加 dagre 后重测。
- 折叠状态按表 id 存在 UI store，跨文件打开若表 id 相同会沿用（不进模型、不产生 undo）；是否按文件重置待确认。
- 复合主键父表拦截只有单测证据，用户复测时可手动补一次。
- 关系线走“底部→顶部”，Step 7 改为 dagre 纵向布局后需复核走线。
- 内存 150MB 需按 app + WebContent 汇总测；只看 app RSS 会假通过。
- MySQL 9.7.4 为 innovation release；NAS 版本未验证；DDL 以 `dbdraw_test` 真库为准。
- Java 17 为生成基线；JPA/MP 编译需 test 依赖，不能只人工看。
- 类型矩阵 / Java 映射 / DDL 三处需同源；新增类型必须同时改矩阵、快照、真库测试。
- 复合 PK、无 PK、unsigned、ENUM 带逗号等边界已有规则，但需测试固化。
- `fixtures/golden/` 更新依赖 `toMatchFileSnapshot`/`UPDATE_GOLDEN=1`；手工改 golden 必须走真库验证。
- Step 0 冷启动 862 ms 为构建后首次、非系统重启后测量；Step 8 需按“重启后到首帧”正式复测。
- Step 1 的 `kill -9` 用“临时文件未 rename”单元测试模拟，未在真机保存瞬间注入信号；Step 1 判据按模拟证据记录。
- release 体积当前为 `.app` 4.49 MiB / `.dmg` 2.23 MiB（2026-12-14 构建）；后续改动需重新记录并对照体积线。
- Step 2 允许“红框但模型暂时非法”（如自增未设主键/唯一键、ENUM 未填值）；保存前整体校验与 DDL 拦截在 Step 5 落地。
- 字段/表删除已提前实现；删除父字段会删除引用它的关系，Step 3 画布删除时需复用同一套 `removeField/removeTable` 级联逻辑。
- Step 2 删除按钮视觉被用户标注“功能正常但不美观”，留到 UI 打磨阶段调整。
- 中间表外键列 NOT NULL 与 CASCADE 是本次决策，PLAN §4 未写死；若用户要求可空，改 `foreignKeyField(..., false)` 并补 SET NULL 场景。
- `GEOMETRY` + SPATIAL 索引在 MySQL 9.7.4 产生 3674 提示（无 SRID），索引无法被优化器使用；v1 模型没有 SRID 字段，已白名单该警告，后续加 SRID 时需重评。
- DDL 与 facts 共用同一套类型渲染/命名；information_schema 比对能抓实现错误，但若渲染规则本身理解错，仍可能两边同时错，黄金 SQL 是第二 oracle。
- `dbdraw_test` 是用户提供的临时测试库；凭据仅在 `~/.my.cnf`，换机或清理后需重建。
- DROP 只覆盖导出范围里的表；若库中存在范围外且被引用的表，执行 DROP 仍可能被外部外键阻塞（产品不负责清理范围外表）。
- `schemaVersion=1` 后字段/索引/关系形状不应再改；新增字段需 v2 迁移与 `.bak.v1` 备份。
- JPA 复合主键会生成多个 `@Id` 但未生成 `@IdClass`/`@EmbeddedId`，能通过 javac 但 Hibernate 运行时会拒绝；PLAN §5.2 未规定，留待 Step 6 后评审或 v1.1。
- 非 ASCII 表名/列名会被折叠成 `Table`/`field`，多张中文表得到 `Table`、`Table_2`…；可编译但可读性差。
- `scripts/verify-java` 的 JPA 依赖首次需联网下载到 `/tmp`；离线环境要设置 `DBDRAW_JPA_JAR`。
- Java 导出是逐文件回滚，不是整目录原子替换；跨文件系统/进程崩溃仍可能留下已成功写入的部分文件（有暂存与备份清理）。
- 自动布局是全量重排，会覆盖用户手动拖出来的坐标；目前没有“保留手动坐标”选项（计划未要求）。
- dagre 布局耗时在测试环境多次运行波动 9–24 ms，受机器负载影响；仅记录数值，未做统计显著性。
- 节点尺寸为 CSS 估算值；若后续调整表头/行高，需同步 `tableNodeSize`，否则极端长表可能重叠。
- 2026-12-14 这批未提交的 UI/壳层改动通过了单测、lint、前端构建、Rust 测试与 release 构建；未重新做逐项 GUI 手动回归（菜单/快捷键/焦点陷阱/关系表单/深色模式）。
