# WorkbookLM 架构说明

当前版本为 [WorkbookLM v0.8.5](v0.8.5-features.md)。产品从 Drill Notebook 更名并更换图标。GitHub 仓库和便携包改用 WorkbookLM，应用 ID、Windows 启动文件名和便携数据目录保持不变。

## 1. 进程与通信

| 进程 | 技术 | 职责 |
|---|---|---|
| Electron Main | Node.js、Koffi 与 Win32 | 窗口、启动翻页的原生合成、菜单、便携路径、单实例、启动 Java、更新与退出协调 |
| Renderer | React 18 + TS + Vite + Arco | 主界面、独立助手与品牌开场。通过 `window.api` 调用主进程，通过 HTTP 访问后端 |
| Backend | Spring Boot + SQLite | 领域 API：题库、练习会话、导入导出辅助、计划、SRS、AI 代理与会话 |
| Portable Updater | Rust + Win32 | 仅更新事务期间运行，等待应用退出、备份 / 替换程序和停机数据库、重启与恢复 |

- 后端绑定 **`127.0.0.1`**，端口由启动参数/协商文件决定（见 `electron/java-bridge.ts`）。  
- 渲染进程 **不直连** 用户 AI 厂商密钥所在的业务逻辑：由后端代发。  
- 单实例锁在 `setupPortablePaths()` 重定向 `userData` 后、`app.whenReady()` / Java 启动前申请，范围为同一便携数据目录。未获锁的进程直接退出，不注册共享临时目录的退出清理。
- 主实例收到 `second-instance` 时恢复最小化或隐藏的窗口并聚焦。首屏就绪前只记录唤起请求，避免重复启动后端。锁随主进程退出释放。
- 等待页 `resources/icon/startup.html` 只使用本地 SVG 和 CSS，每 900 ms 翻一页，无 preload，不参与更新握手。Windows 的 192 × 192 DIP Electron 窗口只在离屏绘制。其他平台使用支持鼠标穿透的 `showInactive()`。
- 在 Windows 上，`electron/startup-layer.ts` 通过 Koffi 调用 Win32 `UpdateLayeredWindow`，将离屏帧的预乘 BGRA 像素按实际尺寸写入位图。首帧需满足中央有内容、四角透明，之后的空帧和不透明矩形也会跳过。原生窗口不激活、允许鼠标穿透，不使用系统边框或整窗投影。
- 关闭启动页时释放窗口、位图和设备上下文。原生模块不可用、加载失败或绘制失败时跳过翻页，继续启动主窗口。
- 主进程收到 `ready-to-show` 和来自主窗口的可信 `app:first-screen` 后显示主窗口，销毁启动页，再应答首次显示成功。启动更新的检查和进度也可作为首屏。若通知缺失，主窗口创建 10 秒后自动显示。重新加载页面时跳过开场。
- `useBrandIntro` 在主窗口显示、启动更新结束后播放图标动画。`SidebarBrand` 测量左上角图标的实际位置。图标到达后，展开的侧栏用 660 ms 从左到右显出名称。点击、按键或滚动可直接跳过，悬停只重播图标。
- 偏好 `ui.startupAnimation` 默认开启，只控制主界面开场。系统要求减少动态效果时显示静态书页和图标。
- 在后端健康检查完成前退出，主进程会中止轮询并停止刚启动的 JVM。健康检查完成后，正常退出与更新退出仍沿用各自的停止流程。
- 主窗口最小尺寸为 `600×480`（PR #82 从 `1100×720` 下调），配合 `app.css` 移除 `body` 的 `min-width: 1100px` 限制与 `<= 820px` 半屏响应式规则，支持 1280–1920 常见分辨率的半屏分屏。

## 2. 前端分层

```
pages/          路由页面（题库、刷题、背题、知识点、错题、日历、笔记、设置）
pages/knowledge/  知识点 v0.5 重构子目录：KnowledgeLibraryView（库总览）/ KnowledgeItemCard（卡片）/ KnowledgeFullCardView（单卡全屏）
components/     复用 UI（侧栏品牌、独立 AI 助手、导出、高级选题、编辑器、计划弹窗、AiSummaryModal、TodayQueuePanel、DayQueueSessionBar…）
components/editor/  TipTap 编辑器扩展：MathBlock / MermaidBlock / MarkdownBlock / QuestionBlock / **FileBlock（附件预览与图片对齐）/ VideoBlock（视频嵌入三视图）/ textAlign（段落与标题对齐）** + `preview/`（ImagePreview / DocxPreview / PdfPreview / DownloadOnlyPreview）
stores/         Zustand（主题、AI 开关、页面上下文、复习会话、笔记本专注/全屏模式等）
lib/            API 客户端、导入导出、复习/计划算法、dayQueueSession、knowledgeApi、mermaidTheme、planProgress、sessionPrefs、**viewState（界面状态记忆）**、**practiceProgress（常规练习进度持久化与恢复）**、**attachments（上传/列表/删除）、videoEmbed（YouTube/Bilibili URL 解析）**、工具
hooks/          如 useRegisterPageContext（避免 setState 死循环）、useReviewSession、**useViewState（切片读取 / 去重写入 / 切库不清空）**
styles/app.css  设计令牌（明暗同源）+ Arco 变量桥接 + 壳层 / 页面 / 编辑器 / 助手样式 + 工作台几何契约（DESIGN.md）
components/BrandMark.tsx  内联 resources/icon/icon.svg，按实例隔离渐变与书写蒙版
components/SidebarBrand.tsx  处理首屏交接、开场落位、品牌名展开与悬停重播
```

`npm run build:icons` 用 Electron 渲染 `icon.png` 和多尺寸 `icon.ico`。16、20、24 像素使用 `frontend/public/favicon.svg` 的单行批注版，其他尺寸使用 `resources/icon/icon.svg`。

### 2.1 主题

1. `uiStore.theme`: `'light' | 'dark'`  
2. `html[data-theme]`：CSS 变量（`--text`、`--panel-bg`…）  
3. `body[arco-theme=dark]`：Arco 组件库暗色  
4. `localStorage['drill-notebook-theme']`：首屏兜底  
5. Electron `config`：跨会话持久化  
6. Arco 变量桥接：`app.css` 晚于 `arco.css` 加载，在 `body` / `body[arco-theme=dark]` 上覆盖 `--arcoblue-*`、圆角、文本 / 边框 / 填充变量，Arco 组件与自有令牌同源（v0.6）

Drawer/Modal 等 Portal 挂到 `#root` 或依赖 `html` 级变量 + `arco-theme`，避免「侧栏不跟主题」。

### 2.2 AI 页面上下文

学习页通过 `useRegisterPageContext` 注册业务内容、目标 ID、选区与草稿状态，仅内容变化时写入 store。离开页面清理旧内容，隐藏的练习标签停止注册；答题 / 背诵快照只含已显示内容。发送前由 `capturePageSnapshot` 克隆并限长，直接发送、队列与插话分别绑定提交时的页面，不因后续切页更换目标。

设置与日历自 v0.8.1 接入同一登记机制：`PageContextProvider` 按页面定位组合当前面板的 `usePageContextSection`，只接受各组件挑选的展示字段，不扫描 DOM 或读取输入框。切换分区或日期后按范围隔离面板，旧面板的清理不能覆盖新登记内容。设置提供当前分区的选项和状态，密钥 / 密码只提供配置状态，连接地址和请求头不进入快照；记忆管理仅登记状态、筛选和数量。日历登记月份、日期、计划和月历统计，`TodayQueuePanel` 补入当前筛选的队列。两页分别使用 `settings` / `calendar` 类型，仍只向模型提供定位，正文经已有读取工具按需取得。

v0.7.3 前端已移除顶部上下文卡片与右下角悬浮入口，保留右上角、快捷键和业务定向入口。不再发送自动注入用的 `pageContext` / `retrievalOptions` 或读取旧检索偏好。快照提交到本地后端后只向模型提供定位，正文由 `read_current_page` 按需读取；无工具能力时不恢复整页注入。后端保留旧客户端协议兼容。

AI 助手自 v0.8 起是独立系统窗口：主进程维护唯一的助手窗口（同一前端入口加 `#/assistant`），关闭只收起，随主窗口退出；窗口位置、尺寸与「固定」保存在 `APP_ROOT/config/assistant-window.json`。主窗口入口是切换：助手在前台时收起，否则切到前台。两个渲染进程各有查询缓存，只经主进程中转约定的消息（当前页面、资料定位、已确认的资料写入、查询失效、运行计数），`lib/windowBus` 与 `hooks/useAssistantBridge` 封装两侧逻辑；「当前页面」始终来自主窗口。

会话导航由 `components/ai-session/SessionNavigation` 维护停靠在助手窗口会话栏的列表（另保留浮动列表形态）、固定目标 ID 的菜单、重命名草稿和确认；`AiAssistant` 负责缓存与聊天切换。复制/导出子菜单独立 portal，窄视口点击进入返回式布局，避免悬停替换导致误触。标题生成由后端 `AiSessionTitleService` 有界后台执行；会话列表每 1.5 秒刷新以发现后台新会话和标题变化，自动标题不进入聊天正文或工具活动，也不使用聊天运行圆环。

跨会话查阅由 `SessionListTool/SessionReadTool` → `SessionLookupService` → `SessionLookupRepository` 完成，直接查询现有 SQLite 并按目标会话材料解密，不依赖记忆索引。列表按标题筛选/ID 分页；正文以版本绑定游标分段，复核删除/换代。`AiService.ChatTool` 统一运行五个记忆工具、五个会话工具、六个资料读取工具、资料新增 / 修改 / 删除 / 错题移出四个工具，以及 v0.8.2 的两个联网工具；`MemoryTool` 子接口仍受记忆开关控制。全部 22 个工具受独立全局开关管理，18 个非删除默认开启，4 个删除默认关闭且不提供给派发任务。每轮提供工具前读取配置，执行前复核；存储异常暂时关闭工具，不能重启被用户关闭的能力。设置页按联网 / 学习资料 / 记忆 / 会话 / 删除分组，即点即存并可恢复默认。回复中的本地链接由 Markdown 渲染器严格识别，`SessionReferencePreview` 复用历史分页做只读预览，保持主聊天与草稿；资料链接导航至普通业务页面。

`useAiChatTurn` 按 sessionId 跟踪请求，每 900ms 查询运行快照；SSE 负责当前本地发送的增量，快照恢复切换、外部工具启动和断线后的正文。每个会话独立保存本次前端生命周期内的草稿、附件与阅读位置。忙碌时普通发送进入队列，`useChatQueue` 与 `ChatQueue` 管理贴边待发区、编辑、移除撤销、暂停继续和插话；输入草稿与待发项隔离。运行圆环、暂停、待发送数量和停止均按目标会话展示，临时失联显示重连状态。

新会话页作为无 ID 的前端草稿存在，点击新建或删除当前会话只切换到该页。首次发送才显式创建会话，随后发送同一份输入；同步防重复与渲染后发送保证快速流式事件不会丢失。列表允许为空，初始化和只读查询不补建默认会话；迁移仅为已有未归属的旧消息建立会话。

### 2.3 界面状态记忆（v0.5.2）

`lib/viewState.ts` 用**单个** localStorage key `ui.viewState.v1` 保存「上次页面 + 各页视图状态」：

- **读**：`readViewState()` / `readPageSlice(page)` / `readLastRoute()`，先与存储原文比对再解析（模块内缓存，7 个页面共用一次 `JSON.parse`），并把未落盘的待写入补丁叠加上去，因此同一渲染内读到的永远是最新值。  
- **写**：`persistViewState(page, partial)` 按页浅合并 + JSON 去重 + 300ms 尾部防抖；`recordRoute(pathname)` 只接受侧栏白名单路径，并把 `/quiz`、`/memorize` 折叠为 `/practice`；`pagehide` / `beforeunload` 调 `flushViewState()` 兜底。  
- **容错**：`normalizeViewState` 永不抛错——损坏 JSON、未知页名、非正整数 id、越界枚举一律丢弃；勾选列表按 `IdSet`/`KeySet` 编码（整库勾选 → `all` 哨兵），上限 500 id / 200 key / 4 个作用域。作用域图另存 `recent`（旧→新，封顶 4 条）：数字型 key 在对象里只会按升序枚举，光靠键序表达不了「最近用过」，所以淘汰时按 `recent` 从旧到新出局、且永不淘汰正在写入的那个库。超预算先截断后放弃写入。  
- **视图与练习进度分开保存**。`ui.viewState.v1` 不保存密码、笔记编辑缓冲或练习会话。今日队列仍用 sessionStorage 的 `drill.dayQueueSession`。常规进度由 `lib/practiceProgress.ts` 独立管理。
- **背诵按练习保存**。背题和背知识点分别用 `drill.study.progress.v1`、`drill.knowledge.progress.v1` 作为前缀，索引后缀为 `.sessions`。每份快照保留各次评分、揭示状态和选择，兼容旧版单份快照。三类练习按保存时间一起列在「后台任务」。
- **刷题按轮保存**。localStorage 的 `drill.quiz.sessions.v1` 记录活动会话和各轮摘要。「后台任务」从摘要列出暂停的练习。每轮的题目、队列、题号和已判结果写入 `drill.quiz.progress.v1.<sessionId>`，未提交的选项和文字按队列条目 `entryId` 写入 `drill.quiz.drafts.v1.<sessionId>`，主密码只留在页面内存。旧版单轮快照沿用 `drill.quiz.progress.v1` 原键直到该轮结束。
- **切换与恢复**。常规刷题和题库手选入口可续答，手选按最终题序保存。错题再练、日历计划、今日队列和自动开始的练习与常规进度隔离。切换题库会保留原练习。后端重启后，首次续答通过 [`submit`](api-contracts.md#22-刷题与错题) 校验原题目清单并重建内存会话，继续使用 SQLite 中同一 `session_id` 的作答记录。
- **返回与重新开始**。「返回」按队列条目的 `entryId` 统计尚未提交的题目。若有未答题，选择保留时先保存草稿和进度，再清空索引中的活动会话指针，刷新后停在选题页。选择不保留、全部答完后返回、在后台结束或完成后关闭推荐弹窗只清对应一轮。「重新开始」按原题序创建新会话，新进度保存成功后才移除旧快照和草稿。
- **写入时序**：勾选类面板（题库、刷题、背题、背知识点）在本库记忆**尚未套用前不得写回**，否则切库瞬间的空值会把用户记下的选择静默覆盖；而这个「已套用」标记**必须是 state 而不是渲染期读的 ref**——套用结果与当前值相同时 React 会跳过重渲染，ref 门闩会让写入器再也不运行（背知识点切库记不下来就是这么来的）。日历跨零点跟随「今天」时也要判断当前视图年月是否就是旧的今天所在月——停在记忆里翻到的上月等同「用户在看别处」，只刷数据不跳视图。  
- **开关**：`sessionPrefs` 的 `ui.rememberViewState`（默认开）；关闭时读写全部 no-op，且设置页会立即 `clearViewState()`。  
- **落点**：`App.tsx` 的 `/` 与 `*` 重定向到 `readLastRoute() ?? '/notebooks'`；各页遵循「URL/深链 > 记忆 > 默认首项」的优先级，删除实体后由各页既有的剪枝 effect 回落。

### 2.4 笔记编辑器稳定性（v0.6.3）

仍使用 TipTap 2.27，交互契约见 [DESIGN.md](../DESIGN.md) §5，回归映射见 [QA 清单](../test/QA_CHECKLIST.md)模块十二。

- `blockCommands.ts` 统一工具栏、块菜单与快捷键转换，事务内摊平公式并映射选区；`CodeBlockView.tsx` 的 `mathSpans` 只进入 JSON。单块来源完全匹配才恢复，多块只保留源码，手打 `$…$` 不猜测转换。
- `extensions.ts` 的公式 `renderText` 同时供 TipTap 默认剪贴板与 `getText()` 使用；状态栏复用 schema 序列化器，去空白并按 Unicode 码点计数。无需额外 `MathLeafText` 插件，软换行保持换行。
- `MathNode.tsx` 管理编辑 / 预览、草稿与退出防重入；`EditorChrome.focusFieldSoon` 仅在主动交接时定位源码末尾。块公式浮窗通过事务元数据请求编辑，不修改文档；提交恢复正文焦点，取消恢复预览或行内公式后的光标，blur 不抢焦点。
- `fileDropTarget.ts` 捕获上传前落点并跟随文档事务映射，`literalSearchQuery.ts` 保证替换文字的美元符号不被解释。
- 文件拖放先区分内部拖动与外部上传：`NotebookEditor` 的 `moved` / `view.dragging` 优先于文件载荷，内部移动与 Ctrl 复制都交回 ProseMirror、不重复上传。`NodeViewDragGuard` 在编辑器 DOM 的捕获阶段阻止不可编辑预览本体拖动，避免被 TipTap `stopEvent` 截断；销毁时移除监听，不影响外侧手柄或正文选区拖动。
- `NotebookEditor` 忽略自己发出的草稿回声，外部快照比对优先使用 `editor.schema.nodeFromJSON(content).eq(editor.state.doc)`（fallback 到 `JSON.stringify`）以无损兼容缺少新增属性的旧文档 JSON；`NotebookPage` 先填充新页列表 / 详情缓存再切选中页，`NoteAutosave` 按 pageId 管理保存，避免旧列表回跳与跨页串写。
- 块对齐（PR #82）：`textAlign.ts`（`TextAlignExtension`）为段落与标题提供 `left | center | right` 对齐（HTML `style="text-align: ..."` 与 `data-text-align` 双向序列化，`Ctrl+Shift+L`/`E`/`R`，多块选区一步撤销）；预览态图片块 `FileBlock` 新增 `align` 属性与悬停对齐按钮，并统一接入 `EditorToolbar`「对齐」分组与 `EditorBubbleMenu`。

## 3. 后端领域（概念）

| 域 | 内容 |
|---|---|
| 题库 | bank / question / FTS / 导入哈希 |
| 练习 | quiz session、answer_record、错题查询 |
| 笔记 | notebook / note_page / 题目快照块 |
| 附件 | `note_attachment`：上传/列表/内容/删除 API，SHA-256 去重，存储于 `data/attachments/` |
| 计划 | 日历计划组与条目（题目/知识点/笔记） |
| 复习 | spaced repetition 配置、enrollment、schedule、log |
| AI | 多供应商与模型、各会话独立选模与新会话继承、导入绑定、全局运行限制、多会话与加密历史、统一窗口管理 / 上下文压缩、长期记忆与工具活动 |
| 知识点总结 | `knowledge_point_original` 双角色快照（original/summary）；`KnowledgePointSummaryService` + `AiService.summarizeKnowledgePoint` / `summarizeMarkdown`（v0.5） |

当前 schema 23，完整 DDL 以 `backend/src/main/resources/schema.sql` 为准。表与迁移边界见 [data-model.md](data-model.md)。

### 3.1 AI 连接、轮次与工具（v0.7.1）

- `AiConnectionsService` 管理供应商/模型集合与使用绑定，密钥加密存储；模型内部 ID 稳定，编辑上游模型 ID 不改变绑定。全局预算独立存储；一轮开始时解析配置并冻结快照，后续保存只影响下一轮。
- 模型上下文窗口和最大输出为必填正整数；`AiModelLimits` 统一约束保存、应用、探测与实际请求。旧缺值配置提示补全，不再使用缺省窗口；最大输入字段已取消。输入与输出共享窗口，正常安全余量和全局运行限制仍生效。
- 模型发现与验证使用后端代理；最多三个模型并发验证，各模型的文本、图片与工具请求分别记录。文本决定是否加入，工具验证成功才自动开启对应能力。配置版本用于避免旧验证覆盖后续编辑。
- 对话工具循环按阶段、执行次数、输出额度、单请求/整轮期限和重复无进展共同约束；达限停止新工具并尽量总结。上游请求可取消，SSE 有心跳；正文与活动独立传递，「继续」建立新一轮。
- 活动按 `requestId` 与轮内 `sequence` 关联，服务端只发白名单摘要，不暴露上游调用 ID；原始参数与工具结果不入 SSE、日志或数值审计。安全活动随助手消息加密持久化；v0.8.3 的模型证据另存加密步骤，不用活动概述替代结果。检查点不推进 `history_revision`，避免使本轮冻结计划失效。
- `AiToolSettingsRepository` 持久化全部工具的独立全局开关；`AiService` 在轮次开始过滤，在执行前重新读取防止已关闭项继续运行。工具派发通过 `SessionExecution.delegated` 禁用删除能力。`AiToolSettingsPanel` 提供即存开关、失败回退与恢复默认；`WebSearchSettingsPanel` 的服务 / 密钥草稿独立保存，原生优先即点即存。助手 `WebSearchButton` 一次原子修改 search / fetch 权限，沿用窗口失效消息同步，旧 GET 不覆盖新确认的 revision。
- `SearchWebTool/FetchWebTool` → `WebSearchService` → `WebProviders/LocalWebFetcher` 接入默认 Exa → Tavily 搜索与本地正文优先读取，只为缺失 URL 尝试远程服务。固定官方接口经 OkHttp / jsoup 处理；公开 IP、连接时 DNS 与重定向逐次验证，响应 / 解压 / 结果与 10 秒尝试、20 秒工具总时限有界。限流冷却只在内存中，配置密钥加密进入 `ai_web_settings`，不新增外部运行时或系统落点。
- `NativeWebCapabilities` 按官方端点、协议与明确型号提供安全能力元数据；原生优先默认关闭。Anthropic 使用 Messages search / fetch，OpenAI 使用同一受理模型的隔离 Responses search；只发送必要查询 / URL，额外请求复用阶段 / 输出 / 时间 / 停止、并发许可与 `ai_usage_attempt` 账本。实际服务与白名单失败路径进入现有工具活动，未知能力使用所选服务，已支持的原生调用失败不重复向另一家服务发出。矩阵与测试边界见[联网规格](../archive/v0.8.2/web-search/spec.md)及 [QA](../archive/v0.8.2/web-search/qa.md)。
- 前端连接页使用供应商/模型列表与二级编辑页；`ToolActivityGroup` 展示、折叠活动，保留用户手动选择和滚动位置。失败轮次提示归属助手回复；正文流式更新不强制打断向上阅读。
- 记忆词法索引以 vault、epoch、revision 判定是否可复用，同版本构建合并、解锁时异步预热；聊天模型不参与索引身份。实际记忆变更或重启后的预热仍可能需要时间，不承诺零延迟。
- 删除来源会话/历史只清理来源证据，长期记忆及原 origin 保留；删除笔记本仍清理所属 NOTEBOOK scope。接口与安全边界见 [api-contracts.md](api-contracts.md)。

### 3.2 后台会话派发（v0.7.2）

- v2 聊天由 `SessionDispatchService` 持有执行任务，浏览器 SSE 只订阅；切页、收起助手窗口、刷新和断开订阅不取消任务。停止必须显式调用，并核对当前 requestId，避免迟到请求误伤新轮。
- `SessionCreateTool` / `SessionSendTool` 先受理后异步运行，正常会话无创建者标签。同会话 FIFO、跨会话并行；当前配置在受理时冻结，开始执行时获取最新目标历史，复用现有加密、用量、标题与轮次结算。
- 进程最多持有 64 项任务，执行线程与 8 个上游请求许可分开；`read_session` 的有界等待不持有上游许可。同一派发链共享时间、输出与工具预算，输出预留和阶段/执行计数原子更新，禁止向自身或祖先会话派发。
- 工具派发在 SQLite 保存幂等收据，待发正文及配置只在内存；人工队列另以 `ChatPendingRepository` 加密保存请求体、配置引用及暂停状态。失败/停止取消工具待发，保留人工待发并暂停，其他会话独立继续。重启只恢复未执行人工内容为暂停状态，不重放已开始或交付未知的内容。
- 插话经 `SessionExecution` 在下一次模型请求边界领取，不中止当前输出或工具，沿用本轮预算。最终响应结束时也检查已经受理的补充；送达未知不自动重试。接收后的独立用户补充由 `ChatSupplement` 参与历史、上下文、跨会话查阅和导出，按正文偏移保留原回复顺序。
- v0.8.5 的插话在确认接收时一并保存正文偏移与 `processPosition`，记录当时的工具、过程段、压缩和思考位置。渲染和恢复时据此将后续步骤排在插话下方。旧记录只按正文偏移分段。详见[会话契约](api-contracts.md#34-会话与历史)。

### 3.3 学习资料读取、新增与修改（v0.7.3，v0.8.2 笔记检索增强）

- `MaterialReadTools` 注册六个独立 `ChatTool`，由 `MaterialReadService` 处理严格参数、资料归属、分页与正文版本；`MaterialReadRepository` 对现有业务表作有界只读查询。`search_materials` 默认 hybrid：非空的笔记查询经 `MaterialSearchService` → `HybridRetrievalService.retrieveCandidates` → 既有 BM25 / 可选向量 / RRF，字面匹配优先，再按页面合并有界候选。keyword、空目录、其它类型 / 题库范围和明确 ID 读取沿用原有路径，不调用 embedding。
- 混合搜索复用现有分块、FTS5、embedding provider 与空间，返回前通过 `noteSearchTargets` 核对当前页面归属和分块哈希；不新增表或模型下载。向量不可用时退回 BM25，既有 provider 授权约束继续生效，日志只记录异常类型。工具候选最多 80 项、每页最多 20 项、每段最多 240 Unicode 码点；重复笔记片段保留来源定位。共享 64 KiB 硬上限前以 60 KiB 软预算减少返回项，按实际数量续页。原 retrieve 的 RRF 融合上限仍为 10 块，BM25 单独分支行为保持兼容。
- `MaterialCreateTool` 由 `MaterialCreateService` 处理六种新增类型。复用普通仓储与 `NoteIndexingService`；预占回执取得 SQLite 写锁后校验来源轮次，业务写入、索引和回执同事务提交。重试复用结果，参数改变拒绝，取消或错误回滚；保存结果未知不假称失败。
- `MaterialUpdateTool` → `MaterialUpdateService` 在写事务中核对 `MaterialVersion` 完整业务摘要，复用仓储更新及独立修改回执。部分字段更新不清空其余字段，题目只写提供的列；重复调用和显式重试不覆盖后续编辑。`MaterialNoteEdits` 原位精确替换文本或追加 Markdown，保留富文本和附件节点，不做整页转换；知识点保留原文 / 总结，错题修改原题但不动统计。
- `MaterialDeleteService` 承接资料删除与错题移出，复用普通级联和同事务回执；非空容器需显式 cascade，当前会话绑定的笔记本不可删。`MemoryDeleteTool` 复用遗忘抑制与纪元推进，自己的已确认变更可更新计划，额外并发变更仍会阻止旧计划继续。`SessionDeleteTool` 在同一写事务内核对真实来源轮次与目标状态，保留长期记忆并清理来源证据。
- `toolMutationEffects` 从本次运行的安全活动刷新目录，笔记删除先通过 `materialEvents` 同步通知 `NotebookPage` 丢弃草稿，再清除缓存。`NoteAutosave` 忽略已删页面的迟到结果和回声。历史活动不重放删除；已删对象不显示打开入口，错题移出仍可查看原题。
- 人工错题仅记录真实作答基线，普通错题页与读取工具共享成员 SQL，不生成虚假答题。前端成功活动刷新相关资料、提供「查看资料」。笔记正文刷新由 `NoteAutosave` 的待保存、在途和失败状态保护，普通自动保存与后台 keepalive 都跟踪到结果，并及时刷新提交快照的 isDraft，避免已保存内容一直被误判为草稿。
- `MaterialText` 将指定笔记页的 TipTap 数据转为可读正文，保留公式及嵌入题目 / 文件引用，不改变既有 `NoteNormalizer` 的索引规则。知识点当前、原文、总结分别读取；错题成员 SQL 与人工页面共用，统计来自真实答题记录。
- `PageSnapshot` 校验消息级快照、生成指纹与无正文定位提示。`AiService` 在本轮内存中按 requestId 保存主消息与插话快照，只在调用工具时提供正文。队列复用既有加密载荷，元数据只记录指纹；实际返回给模型的有界资料结果在 v0.8.3 进入加密上下文步骤，SSE 仍只提供安全活动摘要。
- 目录最多 20 条，正文最多 8000 Unicode 码点，续读校验版本；删除、缺失和不可读明确返回。搜索片段足够时直接引用，需要上下文再按 ID 读取，不重复自动注入整页。来源链接只支持六种本地资料类型与正整数 ID；点击题目时通过单题 GET 取得所属题库，不注册系统协议。契约见 [api-contracts.md §3.2.4](api-contracts.md)，本次检索验证见[v0.8.2 清单](../archive/v0.8.2/features.md)。

### 3.3 失败恢复、会话内定位与模型选择（v0.8.1，含 v0.8.2 修正）

- `AiConnectionsStore.State` 在便携数据库 JSON 中保存新会话继承的最近模型与档位；各已有会话使用 `ai_chat_session.model_config_id/reasoning_effort`。`AiConnectionsService.selectChatModel` 按 sessionId 在同一事务中保存该会话、新会话默认与原记忆授权，不改其它会话。旧空选择只初始化一次；助手按独立 modelChoiceRevision / titleRevision 合并迟到响应，草稿 choice 不覆盖数据库。直接请求、排队受理、手动标题与上下文占用使用目标会话模型，运行和队列快照不随后续改选变化。
- `AiRetrySettings` 嵌入全局 `AiRuntimeSettings`，沿用 `ai_runtime_settings` 的 JSON 与 revision；旧文档缺项补默认，旧客户端保存保留已有重试偏好。配置随受理时快照冻结，不新增 schema 或模型专属预算。
- `AiUpstreamException` 统一 HTTP / SSE / 传输错误及脱敏正文、服务端等待截止时刻；`AiRetryPolicy` 分别管理请求、流式和纯连接失败计数；普通请求和流式恢复从 400ms 起翻倍并抖动，断网保留独立的 5 秒起步策略。`AiService` 在原轮次内等待 / 重发，保持原模型、整轮预算、部分回答与已确认工具上下文；未完整终止的工具调用不执行，交付未知插话不重放。两类协议的断流恢复通过同模型请求续答完成，没有原流续传协议。
- `AiRecovery` 作为安全状态在 metadata、终态、轮次 / runtime 查询和加密历史之间传递。`RecoveryFeedback` 只在原助手回答处显示真实次数、一次报错和倒计时；停止 / 失败保留事实，成功清除。零正文的恢复失败也保存加密空助手消息，刷新不丢原因。
- 手动重试经 `ChatTurnService` 核对完整原输入，`ChatTurnRepository.restart` 以一个事务复用原 turn / user / assistant ID，按净增量预留、重加密附件并更新原回答。schema 20 的 `ai_chat_retry_receipt` 保存旧请求与回执链，旧 ID 被拦截并指向最新尝试；覆盖该轮的派生状态失效。`ChatContextAssembler` 以原轮为截止点，前端按稳定消息身份原位合并并只刷新驻留窗口；导航轮次数量和提问时间不变。
- `ChatHistoryRepository` 对已有用户消息计数并查询轮次对应 ID；`ChatHistoryService` 提供有界预览及 history 的 totalRounds / firstRound / hasOlder。`useChatHistoryPages` 按目标加载阅读窗口，50 条一页、最多 500 条驻留，回到最新恢复最新窗口；请求身份和阅读锚点保护会话切换、定稿与迟到响应。
- `ConversationNavigation` 使用正文右侧单一键盘定位控件，最多 64 个连续刻度，矮窗按高度减少；非 passive 滚轮翻阅窗口并阻止正文滚动。静止短线、悬停邻近刻度渐长；整卡显示轮次 / 时间、两行粗体提问、三行浅色回答及 `...`。预览只读取已有消息，文字复制 / 引用或覆盖详情期间隐藏导航。

本片的工程验证与尚未执行的实机 / 供应商验收见[实施计划](../archive/v0.8.2/ai-conversation/plan.md)和[测试清单](../test/QA_CHECKLIST.md)，接口见[api-contracts.md](api-contracts.md)。

### 3.4 上下文管理与窗口压缩（v0.8.3）

`ConversationProjection → ChatContextAssembler / ChatContextPlan → ContextCoordinator → AiUpstreamClient / PreparedRequest` 形成统一准备链路。先完成真实协议转换和输出分配，再计数预检；冻结后发送与 HTTP 重试复用同一正文。普通请求、SSE、工具往返和断流续答均接入此链路，原地重试仍受原轮截止点约束。

原始加密历史、模型发送视图、最后实际主请求占用和累计计费分别维护。管理投影取消固定 32 轮和 2,400 / 8,000 / 2,000 Token 的历史裁剪；按分页读取合格历史并复核来源、版本、授权与工具配对。扫描保护触发时显式拒绝，不把未读历史当作不存在。

`ChatContextEntryService` 保存工具闭合步骤、已确认助手片段和必要协议状态，复用聊天加密、轮次身份与容量事务。成功业务写入的活动先保留，再保存模型证据；后者失败不把业务成功改成失败，也不因此重执行已确认工具。

`ContextWindowBudget` 按模型窗口、实际输出和安全余量分配输入。自动压缩默认开启、阈值 80%（65–95% 可设），目标约 60%。`ContextCoordinator` 分组生成不做结构校验的 Markdown 续接摘要正文（continuation-v3，兼容读取旧 v2 结构化摘要并在下次压缩升级为 v3），在内存中合并覆盖，由程序独立提取并保管来源覆盖、完整写回执与规则命中的关键用户原话，复核后由 `ChatContextCheckpointRepository` 租约 / CAS 发布一次。当前输入、最新活动工具组与已确认续答片段受保护，近期两轮仅在预算可容纳时保留。

schema 22 的步骤、检查点和租约位于便携数据库。编辑、清理、原地重试、换代和记忆授权撤回同步使相关派生状态失效；摘要网络调用在事务外，失败保留原历史。摘要请求共用本轮停止、并发、时间和输出预算，以 CONTEXT_COMPACT 记账；其输入不替换主占用圆环。

同版 F03 / F04 取消了工具模式的整段缓冲：每次模型响应的思考与正文增量实时推送，以工具调用结束的响应记为过程步骤 `processSegments` 随 `result_meta` 加密保存并由前端 `ToolActivityGroup` 按发生顺序渲染为回答过程时间线（含锚定原位的压缩标识与实时状态行）；`ChatUsageRepository` 在读取时按同目标历史是否回报过缓存命中字段推断零命中，并补读 `prompt_cache_miss_tokens`，不改写已落库用量记录。

续接服务不依赖长期记忆启用或提取。管理路径从原历史重建，不自动迁移旧 vault 摘要；`MemoryMaintenanceWorker` 取消旧 SUMMARY 作业，只维护记忆提取。涉及记忆的步骤仍受授权与 vault 边界约束，撤回后不能继续通过摘要或旧结果外发。

接口与错误见[API 契约](api-contracts.md)，存储见[数据模型](data-model.md#44-上下文步骤与续接检查点v22)，具体分工与参考源码见[实现说明](../work/ai-context-management/implementation.md)。真实供应商摘要质量、协议缓存和 Electron 实机体验的验收不由本地夹具代替。

## 4. 导入 / 导出

- 导入题目和知识点前可预览、勾选并确认，详见[题目导入说明](../reference/import-formats.md)与[知识点导入说明](../reference/knowledge-point-import.md)。
- 前端 `lib/export.ts` 与 `ExportActions` 负责导出。题库、错题本的题目 JSON 可再次导入，笔记支持导出结构化页面，助手会话使用 JSON 文件类型。笔记和会话与题目使用不同的数据结构。
- `ExportMarkdownParser` 识别题库导出的叙述式 Markdown，支持将题目标题与完整题干分别导回。
- **AI 总结知识点**（v0.5）：双角色快照 + 三条总结路径，见 `docs/reference/ai-summary.md`。

## 5. 便携与打包

- `electron/paths.ts` 优先使用明确指定的 `APP_ROOT`。开发默认使用工作区下的 `runtime-portable/`，便携包默认使用可执行文件所在目录。用户数据、缓存和临时文件位于该目录内。
- [预发行工作流](../../.github/workflows/release-portable.yml)和[本地便携打包](../../scripts/package-portable.ps1)默认版本为 v0.8.5。发布前在本地完成业务全量测试。工作流检查版本、说明和发布配置，编译前端、Electron、Java 17 后端与 Rust 更新助手，生成内嵌 JRE、程序清单、ZIP 与 SHA-256。后端使用 `-DskipTests package`。
- `resources/icon/startup.html` 与主进程一起进入 `app.asar`。Windows x64 的 `koffi.node` 解包至 `resources/app.asar.unpacked/node_modules/@koromix/koffi-win32-x64/win32_x64/`。打包后检查该组件和 `resources/icon/` 下的 ICO、PNG，任一缺失或为空则停止。
- Release 标题使用 WorkbookLM，附件为 `WorkbookLM-<版本>-win-x64-portable.zip` 及同名 `.zip.sha256`。保留 `com.drillnotebook.app` 和 `Drill Notebook.exe`，以兼容已有快捷方式、程序清单和 Rust 更新助手。详见 [README §4.3](../../README.md#43-云端便携发布)和 [JRE 打包说明](../jlink.md)。

### 5.1 软件内更新（v0.8.0，已实现）

主进程 `AppUpdater` 唯一管理偏好、公开 Releases、检查 / 提醒时间、跳过版和更新事务；renderer 通过受信 `window.api.update` 观察状态与发起操作，不直接下载或执行程序。关于提供实际版本、GitHub 主页、只读更新内容和 Star；新版说明与安装进度有各自的展示身份，关闭不取消事务。产品规则见[需求](../archive/v0.8.0/app-update/requirements.md)，实际协议见[规格](../archive/v0.8.0/app-update/spec.md)。

更新器读取 `qilin-software/WorkbookLM` 的公开 GitHub Releases，按语义版本排序，兼容 v0.x 预发行。Windows x64 目录 ZIP 优先匹配 `WorkbookLM-`，也识别迁入该仓库的 `Drill-Notebook-` 历史包。线上和缓存均要求下载地址与仓库、标签及文件名完全一致。优先使用 GitHub 提供的 ZIP 摘要，缺失时只取所选 ZIP 的同名校验文件。下载后校验大小、SHA-256、程序清单与逐文件摘要。更新文件使用 Electron `original-fs`，避免 `.asar` 虚拟目录语义。用户数据和配置不在程序清单内。

v0.8.4 只接受 `qilin-software/drill-notebook` 下的旧名附件。旧地址现为独立的公开 Fork，通过一次 v0.8.5 预发行提供 `Drill-Notebook-0.8.5-win-x64-portable.zip`。兼容包与主仓库的 WorkbookLM 修订包逐字节一致，两份校验文件分别使用对应文件名。重启后客户端只查 WorkbookLM，原检查间隔和开关保留。曾失败或跳过此版本时，需主动检查并发起安装。首发 v0.8.5 仍查旧地址，相同版本不会自动覆盖，需[手动换包](../release/v0.8.5-release-notes.md#手动更新)。

偏好及失败目标在 `config/`，Release / ZIP 在 `cache/updates/`，暂存、helper 和事务在 `runtime/updater/`，程序 / 停机数据库备份在 `backups/updates/`，全部从 PortablePaths.root 派生。助手未发送草稿用目录内密钥加密持久化，可随便携目录迁移；读取失败不覆盖现有草稿。缓存与完成事务按所有权标记清理，保留最近两份备份。

替换前两窗口分别排空笔记保存、助手草稿和界面状态，并检查业务编辑 / AI 任务。后端 `PortableUpdateRequestGate` 将 HTTP 与后台写任务共同计数；最后退出检查关闭新写入及派发，正常关闭 Spring context。更新路径不强杀业务任务，忙碌 / 保存失败时等待并继续处理。

Rust helper 验证事务和 Win32 进程身份，等待 Electron 与 JVM 都退出后备份，完整恢复基线持久化后才替换并重启。新主进程确认实际版本、后端健康和受信主界面就绪，再恢复业务页面；提前请求后端地址会等待启动完成。健康确认是提交点；失败或中断只在相关进程已退出、备份完整时恢复旧程序与停机数据库，保留失败数据副本，阻止同目标自动循环。确认健康后的用户编辑不能被恢复流程覆盖。

真实应用的手动更新、启动自动更新、真实 JAR 启动失败恢复及便携审计已通过；完整范围见[验证记录](../archive/v0.8.0/app-update/plan.md)。QA driver 仅注入隔离测试 ASAR，生产包不包含它；该轮验证没有发布 Release。

## 6. 测试

- 前端：Vitest（`frontend` 内 `*.test.ts` / `*.test.tsx`，如 `AiSummaryModal.test.tsx`、`TodayQueuePanel.urgency.test.ts`、`dayQueueSession.test.ts`、`studyPlan.test.ts`、`sessionCurve.test.ts`、`viewState.test.ts`、`practiceProgress.test.ts`、`QuizPage.test.tsx`、`ShortcutRecorder.test.tsx`、`textAlign.test.tsx`、`FileBlock.test.tsx` 等）。
- 后端：JUnit（`backend/src/test`，含 `KnowledgePointSummaryServiceTest`、`AiServiceSummarizeTest`、`KnowledgePointOriginalRepositoryTest`、`KnowledgePointControllerSummaryTest`、`ReviewRepositorySyncTest`、`ReviewServiceWireTest`、`CompletionSyncServiceTest`、`TodayQueueServiceTest`、`StudyPlanServiceTest`、`ContextManagementTest`、`ContextCompactionChatPathTest` 等）。
- 脚本与 Electron：`npm run test:electron`（`scripts/test-electron-main.mjs` 含单实例、启动翻页、首屏交接、窗口协作与主窗口最小尺寸校验 + `scripts/test-app-updater.mjs`）、`scripts/smoke-mvp.ps1`、`scripts/portable-audit.ps1`、`scripts/mvp-test.ps1`（v0.5+ 后端核心接口冒烟）、`scripts/seed-test-bank.py`（Python 造题种子）。
- 更新：`test-app-updater.mjs`、`updater/` 单元、`test-portable-updater.mjs` 原生专项、`test-app-update-desktop.mjs` 完整应用专项；最后一项使用实际 Electron / renderer / JAR / JRE 和独立 `temp/` 包，验证更新与恢复，不修改用户安装目录。运行入口见[测试规范](../test/TESTING_GUIDELINES.md)。

## 7. 版本演进（git 摘要）

| 阶段 | 主题 |
|---|---|
| MVP / v0.1–0.2 | 壳 + 题库刷题笔记 AI 基础 + 便携 |
| v0.3 | PDF/导出/高级挑题/知识点导入增强 |
| v0.4 | SM-2 复习、日历计划、今日队列、AI 多会话 |
| v0.5 | 背知识点 UI 重构（库/卡片/全屏视图、标题 Tooltip 气泡提示、大纲视口自适应双向滚动与统一缩进）、AI 总结知识点（双角色快照 + 三条总结路径）、健康端点加固、冒烟与种子脚本 |
| v0.5.1 | 会话内短周期记忆曲线（多轮循环出场、错题重复策略、背诵设置弹窗与预设）、背知识点独立选材（只背叶子）、题库选题继承、会话→日历联动（终值评分 + 顽固项加练，后端零改动）、日历实时「今天」 |
| v0.5.2 | 界面状态记忆：启动回到上次停留页面 + 各页选择/切换/筛选持久化（单一 localStorage key、容错归一、防抖写入、开关与清除） |
| v0.6.2 | TipTap 编辑器现代化、斜杠 / 块手柄 / 浮层；草稿回传与按页自动保存加固 |
| v0.6.3 | 编辑器稳定性：公式转换 / 复制 / 焦点 / 浮窗、统一统计、字面替换、文件落点、新建页面回跳与斜体修复 |
| v0.7.0 | AI 跨会话记忆、用量/缓存适配、删除与恢复安全；预发行，完整 120 §7 评测仍待补齐 |
| v0.7.1 | 多供应商/模型与预设、并发验证、四种记忆工具与活动历史、全局运行限制；schema 11；修复滚动、索引复用与来源删除 |
| v0.7.2 | 会话标题与导航、四个会话工具、多会话并行、人工排队与插话；schema 14；版本材料在开始 v0.7.3 前统一归档 |
| v0.7.3 | 学习资料读取 / 新增 / 修改 / 删除工具、全部内置工具全局启停、模型容量必填与入口精简；schema 17 |
| v0.8.0 | 独立 AI 助手窗口（固定、置顶、双击改名、引用/重新生成）与软件内便携更新（Rust helper + 清单校验 + 停机备份恢复）；schema 18 |
| v0.8.1 | 失败自动重连、会话内逐轮跳转刻度、助手模型选择持久化、设置与日历页面上下文适配 |
| v0.8.2 | 笔记混合检索接入资料工具、联网搜索与网页读取工具、原地重试与会话独立选模、实际主请求上下文统计与逐请求详情；schema 19–21 |
| v0.8.3 | 统一上下文管理与窗口阈值自动压缩（continuation-v3 摘要正文契约）、实时流式与回答过程时间线、缓存用量缺失推断口径（schema 22）；并纳入 PR #82 的 5 项急迫修复：主窗口 `600×480` 半屏适配、刷题题号/按 `entryId` 持久标红/下一题按钮与快捷键、Esc 快捷键按作用域可录制、常规练习进行中进度持久化与恢复、编辑器段落/标题/图片左中右对齐（「优化 AI 兜底」有意延后） |
| v0.8.4 | 网格导航、自定义快捷键、智能导入、预览与后台任务。沿用 schema 22 |
| v0.8.5 | WorkbookLM 更名换标、透明翻页和品牌开场、单题编辑与可选标题、多份练习续答、统一背诵导航、结构化 JSON 导出与按插话位置接续回答。升级至 schema 23 |

更细提交说明用：`git log --oneline`。
