# 测试编写与执行规范 (Testing Guidelines)

本文档旨在统一 WorkbookLM 项目的前后端自动化测试标准与质量门禁，所有开发及测试人员均须严格遵守。

---

## 一、 测试分层架构与目录规范

项目遵循测试金字塔模型，分为**单元测试 (Unit Test)**、**组件交互测试 (Component Test)** 与 **后端接口/服务测试 (Integration Test)**。

### 1. 前端测试规范 (React + TypeScript + Vitest)

* **文件就近原则 (Colocation)**：测试文件必须与被测源文件放在同一目录下。
  - 纯函数/工具库：`<name>.test.ts`（例如：`src/lib/knowledgeTree.test.ts`）
  - React 组件：`<ComponentName>.test.tsx`（例如：`src/pages/knowledge/KnowledgeFullCardView.test.tsx`）
* **测试框架与断言**：
  - 测试运行器：`vitest`
  - 组件测试库：`@testing-library/react` + `@testing-library/user-event`
  - 断言库：`vitest` 原生 `expect`
* **覆盖率底线**：
  - 核心业务算法（如树状构建、SM-2 记忆算法、文本解析）：**分支覆盖率 (Branch Coverage) $\ge 90\%$**。
  - 页面级/组件级测试：必须覆盖核心主流程与至少 2 个异常边界状态（如空数据、加载中、错误捕获）。

### 2. 后端测试规范 (Spring Boot + JUnit 5 + Mockito)

* **目录结构**：遵循 Maven 标准测试目录结构 `backend/src/test/java/...`。
* **命名规范**：被测类名 + `Test.java`（例如：`KnowledgePointImportServiceTest.java`）。
* **测试原则**：
  - 单元测试：隔离数据库与外部服务，使用 Mockito 模拟 Repository / AI 外部依赖。
  - 边界测试：空文本、超长文本、特殊转义字符、非法 ID 等异常分支必须显式校验。
  - 解析器回归测试使用仓库内的模拟材料，确保全新检出后也能运行。例如 `SmartQuestionParserTest` 用 `backend/src/test/resources/fixtures/pdf/cet-layout.txt` 检查题号和选项边界。若本地另有完整试卷，可用同一组断言再验证一次。

---

## 二、 提交前强制质量门禁 (Quality Gates)

在提交任何代码前，本地必须依次执行并全部通过以下三道门禁：

从仓库根目录使用 PowerShell 7 执行：

```powershell
# 前端自动化测试
npm run test:frontend

# 前端 TypeScript 类型检查与生产构建
npm run build:frontend

# 后端单元与集成测试
npm run test:backend
```

另外执行 `git diff --check` 检查差异格式。最新版本的已执行范围、测试数量和未验收项记录在 [QA_CHECKLIST.md](QA_CHECKLIST.md)，不能把“前端通过”写成“全端门禁通过”。

Electron 主进程有改动时，执行 `npm run build:electron` 和 `npm run test:electron`。测试在内存中执行真实的 `electron/main.ts` 和 `electron/startup-layer.ts`，隔离 Electron、Win32 和后端，覆盖单实例、首屏交接、离屏透明帧、DPI 变化、启动失败时释放资源、半屏窗口与更新宿主。另可用 `npm run test:electron:native` 在隔离的 Windows 桌面会话中验证原生单实例锁和窗口恢复。该测试使用后端桩并清理自己在 `temp/` 创建的材料。

涉及品牌或启动行为时，按 [v0.8.5 桌面清单](QA_CHECKLIST.md#workbooklm-brand)区分三种证据。

- 前端组件测试检查图标与名称的出现顺序、悬停、开关、折叠、首次显示与减少动态效果。
- 隐藏窗口可确认真实离屏帧的透明度、Win32 位图、窗口样式和资源释放。主窗口显示不能等待当前翻页结束。
- 实际桌面再确认无白底、整窗阴影、白闪或焦点抢占，缩放与主题切换正常。单独记录人工结果。

跨平台说明：Windows 本地门禁通过 PowerShell 7 执行上述命令（后端使用 `mvnw.cmd`）；在 Linux / 无 `mvnw.cmd` 环境下可直接运行 `npm test --prefix frontend`、`npm run build --prefix frontend`、`npm run build:electron && npm run test:electron`，后端使用已安装的 `mvn -f backend/pom.xml test`。

软件内更新涉及程序 / 数据替换时，除以上门禁还需 `npm run test:updater:native`（重建 Rust helper、运行 Rust 单元与 Win32 原生专项）以及 `npm run test:updater:desktop`（实际 Electron、renderer、JAR、内嵌 JRE 的隔离更新 / 回滚闭环）。完整应用专项需要已构建的后端 JAR 与根目录 `jre/`，仅在 Windows 桌面会话运行；程序包、feed 和业务数据全部在工作区 `temp/`，测试结束清理自身进程和材料，不发布 Release、不修改用户 APP_ROOT。

更新真实程序路径不能用普通 Electron `node:fs` 验证 `.asar` 的原始字节，必须覆盖生产使用的 `original-fs`；失败恢复需验证停机 SQLite、完整备份、健康提交后的编辑和防自动循环，不能只以文件复制或检查状态作为通过。QA 控制入口仅注入测试 ASAR，生产包必须无该入口。测试指令绑定具体进程，恢复后的同版本不能重放上次安装指令。

发布配置有改动时，先执行 `npm run build:electron`，再运行 `node --test scripts/test-release-config.mjs` 和 `node scripts/test-trim-locales.mjs`。配置测试检查预发行渠道、默认版本、应用 ID、兼容原名的 EXE、WorkbookLM 便携包名、说明选择、启动资源和构建顺序。还会根据工作流生成默认版和候选版的模拟发行记录，交给更新器验证仓库、标题、版本、ZIP 与校验文件。Windows 专项还用打包夹具验证标签、候选版、缺失或空白说明、产物校验及失败路径。夹具复用编译后的发布元数据模块。

变更仓库或包名时，运行 `npm run test:electron`，检查同版新旧 ZIP 并存、校验文件错配和重启缓存。另用已发布标签的更新器解析实际 API 返回的 `browser_download_url`，区分能读取更新说明和能安装的版本。v0.8.4 到 v0.8.5 需比对主仓库修订包和旧仓库兼容包的 SHA-256，并核对各自校验文件中的 ZIP 名。应用内更新、失败后重试、同版本手动换包及回退步骤见[品牌与升级验收](QA_CHECKLIST.md#workbooklm-brand)。

当更新 helper、程序清单或 ZIP 发布结构改变时，本地也应运行完整发布配置专项，所有模拟包只写工作区 `temp/`。这类隔离工程验证不属于发布。写盘功能还需运行便携审计；`scripts/portable-audit.ps1 -RunScript scripts/test-app-update-desktop.mjs` 可监控完整应用更新专项，外部目录只采集名字 / 大小 / 时间等元数据，不读取用户内容或凭证。测试结果、既有告警与跳过项、工程验证和未人工验收的边界分别记录。

[WorkbookLM CI](../../.github/workflows/ci.yml) 在分支推送和拉取请求上测试前端、Electron、后端与 Rust 更新助手。[Windows 预发行工作流](../../.github/workflows/release-portable.yml) 在 `npm ci` 后编译 Electron 并运行发布配置回归，随后构建前端、Rust 更新助手、JRE 和后端。后端使用 runner 预装的 Maven 及 Java 17 执行 `-DskipTests package`。打包时共用 `afterPack` 检查 Windows 原生翻页组件和图标，再生成程序清单、压缩包及校验文件。

发布者应在本地对待发布提交运行前后端全量测试，记录实测范围与未解决问题。公开发行包由 GitHub Actions 构建。本地验证使用隔离目录，报告中区分本地打包结果、云端工作流结果和实际发布状态。

---

## 三、 测试编写准则

1. **测试隔离性 (Isolation)**：每个测试用例必须独立运行，禁止依赖其他用例的执行顺序或残留状态。涉及界面状态记忆或练习进度持久化（`ui.viewState.v1`、`ui.startupAnimation`、练习索引、每轮快照与独立草稿等键）的前端单测须在 `beforeEach` / `afterEach` 清理存储。拖动类组件测试依赖 `frontend/src/test-setup.ts` 注入的 `PointerEvent` 最小实现。
2. **拒绝假通过 (No False Positives)**：禁止写只调用函数但不做任何断言（Assertion）的无效测试。
3. **修复 Bug 先写测试 (Test-First Bug Fixing)**：
   - 收到 Bug 报告后，先编写一个能够稳定复现该问题的失败测试（Red Test）。
   - 修复问题使测试通过（Green Test）后，方可完成修复。
4. **Mock 使用节制**：优先测试真实的纯函数输入输出；仅对网络请求、文件 IO、定时器及外部 AI 服务使用 Mock。
5. **编辑器闭环**：涉及节点视图、插入、转换、对齐或焦点的修复，必须覆盖 `onChange → 父组件 state → content` 回传。选区 / JSON / DOM / 撤销应保持一致，不能只验证命令返回 true。为节点或扩展新增带默认值的属性（如 `textAlign`、`FileBlock.align`）时，须覆盖不含该字段的旧文档 JSON 兼容及外部快照结构判等（防止误触发 `setContent` 循环，见 `NotebookEditor.contentLoop.test.tsx`）。
6. **焦点与初始光标**：断言真实 `document.activeElement`、`selectionStart/selectionEnd` 及下一次输入落点，覆盖 Enter / Esc / blur、重新编辑、空节点、末尾节点；失焦和用户手选位置不得被延迟聚焦覆盖。
7. **复制与异步边界**：公式复制走实际 `clipboardTextSerializer`，同时测软换行、富文本和统计口径；异步上传覆盖落点映射、光标移动、多文件顺序与编辑器销毁。保存重开的单测应经 JSON 重建，并明确不等于真实持久化验收。
8. **运行结果**：退出码、失败 / 跳过数和 unhandled error 一并记录；React/Arco 开发告警单独说明，不以屏蔽全局错误换取通过。浏览器键盘 / 剪贴板和 Electron 实机结果分别记录。
