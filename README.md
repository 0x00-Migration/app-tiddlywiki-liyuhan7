# TiddlyWiki for Dopame OS

## 原项目
- **地址**：<https://github.com/TiddlyWiki/TiddlyWiki5>（原 `Jermolene/TiddlyWiki5`）
- **版本**：`v5.4.1`（commit `d391595836e2aead565480763f9bf9eb52e29e75`，Node.js 服务器版）
- **许可证**：`BSD-3-Clause`（原文保留于根目录 [LICENSE](LICENSE)）
- **开发 SDK**：[.acde-sdk/](.acde-sdk/) 为 `acdev 1.2.3` 自带的类型声明，单独保留其 `AGPL-3.0-only` 许可证；TiddlyWiki 原许可证不变。

## 改了什么
所有相对干净上游 `v5.4.1` 的源码改动均存放在 [patches/](patches/) 并已应用至 `tiddlywiki/`：

- **适配 Dopame 通道监听与启动探测**（[01-server-acde-listen.patch](patches/01-server-acde-listen.patch)）：将监听端口转为数值并兼容 `server.address()` 返回 AF_UNIX 路径字符串或空值；让根路径 `/` 响应 `HEAD`/`OPTIONS` 探测，避免启动阶段产生 404。
- **替换全部原生 `confirm()` 为页内无障碍确认弹窗**（[02-in-page-confirm-dialog.patch](patches/02-in-page-confirm-dialog.patch)）：Dopame `libacde` 中 `window.confirm()` 恒返回 `false`，导致删除条目等操作失效；将删除、覆盖保存、编辑影子条目、放弃编辑、`action-confirm` 与清除密码统一改为页内 `role="dialog"` 弹窗（支持 `Escape` 取消、`Tab` 焦点循环与焦点恢复）。标题与确认、取消按钮跟随当前语言切换，例如 `Confirm delete / 确认删除`、`Confirm overwrite / 确认覆盖`、`Discard changes / 放弃更改`。
- **加快多窗口同步并支持一键拉取**（[03-fast-sync-and-refresh.patch](patches/03-fast-sync-and-refresh.patch)）：将 `Syncer.pollTimerInterval` 从 60 秒缩短至 3 秒，点击侧栏云同步按钮（`Server status / sync now`）时立即发送 `tm-server-refresh` 从服务端拉取更新。
- **改用页面内 `<textarea>` 正文编辑器**（[04-page-text-editor.patch](patches/04-page-text-editor.patch)）：`libacde` 不支持同步写入新建 `iframe` 文档，会导致新建条目报错；改为在主文档内直接渲染 `<textarea>`，保留原版工具栏与编辑事件。
- **标签胶囊语义化**（[05-accessible-tags.patch](patches/05-accessible-tags.patch)）：将 `TagTemplate.tid` 中的标签元素由 `span` 改为原生 `button`，使总管和键盘用户可直接按语义角色点击筛选。
- **标签下拉分组与编辑区排版修正**（[06-tag-picker-dropdown.patch](patches/06-tag-picker-dropdown.patch) 与 [tiddlywiki/plugins/dopame/acde-compat/styles.tid](tiddlywiki/plugins/dopame/acde-compat/styles.tid)）：为标签下拉列表补充 `User tags / System tags` 分组标题与统一空状态样式，柔和化下拉分隔线，并针对 `libacde` 表单控件基线偏移与默认宽度过宽问题，用 Flex 布局对齐标签区、Type 选择器、字段表、新增字段行与侧栏搜索栏。
- **中文开始页与服务器版一致**（[07-server-getting-started-zh.patch](patches/07-server-getting-started-zh.patch)，仅改 `languages/zh-Hans/GettingStarted.tid`）：官方中文包的通用开始页包含设置表单，会覆盖服务器插件的同步入门页；将其替换为 [tiddlywiki/plugins/tiddlywiki/tiddlyweb/GettingStarted.tid](tiddlywiki/plugins/tiddlywiki/tiddlyweb/GettingStarted.tid) 的同结构译文，保留欢迎段落、简介链接、同步标题、两个图标与四步操作说明。
- **侧栏主标签与文案刷新对齐**（[styles.tid](tiddlywiki/plugins/dopame/acde-compat/styles.tid) 与 [public/dopame-bridge.js](public/dopame-bridge.js)）：侧栏主标签条改用局部 Flex 布局，使 `libacde` 中按钮可见区域与命中区域一致；双语刷新改为仅在属性值变化时写入，减少重复布局更新。
- **平台接入与打包补全**：
  - [server.js](server.js)：通过 `import.meta.url` 相对定位随包分发的完整 `tiddlywiki/` 目录（含 `core`、`core-server`、`plugins`、`themes`、`boot`、`languages`、`editions/server`），在 `$ACDE_APP_DATA` 根目录初始化并运行服务器版。
  - [acde.config.jsonc](acde.config.jsonc)：配置 `entry: "/"`、`multiple: true`、`capabilities: { openFiles: true, open: ["tiddlywiki"] }`、`backend.files: ["tiddlywiki"]` 及 5 项 `actions`。
  - [tiddlywiki/plugins/dopame/acde-compat/](tiddlywiki/plugins/dopame/acde-compat/) 与 [public/dopame-bridge.js](public/dopame-bridge.js)：注入侧栏快捷工具条、跨窗口同步通知、外链 `acde:open` 接管、统计/备份/历史/Markdown 导出接口（`/api/dopame/stats|export|flush|history|history/restore|export-markdown`）、编辑器无障碍名称及 `acde:actions` 处理器。
  - [.github/workflows/check.yml](.github/workflows/check.yml)：锁定 `acdev 1.2.3`，从 `https://dl.0x00.community/agentcomputer/acdev` 安装，使用项目内 `file:./.acde-sdk` 类型声明；原生构建复制 `backend.files` 并保留五项 `actions`。[scripts/verify-package.mjs](scripts/verify-package.mjs) 只检查产物，不修改生成文件。
- **官方中英文语言切换与跨用户开发路径**：`server.js` 自动加载随包的 `languages/zh-Hans`，并保留 `+languages/zh-Hans` 启动参数；由于上游 `v5.4.1` 不解析两段式语言参数，同时通过 `import.meta.url` 相对目录生成语言包路径供启动器加载。集成插件提供英文默认值，用户已有的 `$:/language` 条目优先；切换只更新该配置条目，沿用服务器同步与持久化。[scripts/acdev-local.mjs](scripts/acdev-local.mjs) 使用 `os.homedir()` 查找 `.acdev/current/lib/acdev/dist/cli.js`，也可由 `ACDEV_CLI` 指定入口。
- **自动历史快照与回滚**：[集成插件](tiddlywiki/plugins/dopame/acde-compat/) 在服务器处理普通文本条目的覆盖保存、删除请求前保留完整旧字段，按标题哈希存入 `$ACDE_APP_DATA/history/`，每条最近 20 版；`GET /api/dopame/history` 查询快照，`POST /api/dopame/history/restore` 恢复已删除或被覆盖的条目，恢复前保护当前文本版本并等待 `.tid` 落盘。系统条目、草稿和二进制媒体不进入历史。
- **WikiText 转标准 Markdown**：`GET /api/dopame/export-markdown` 导出全部普通文本条目，`?title=...` 导出单篇；复用上游解析树转换标题、强调、代码、列表、链接和引用，补充 YAML Frontmatter；合并导出带目录与二级条目章节。宏、动态部件及嵌入 HTML 保留原文，不执行。统计面板可选当前或指定条目，Quick open 可直接导出全库，均通过系统保存对话框写入 `.md`。原有语言切换、立即同步与新开窗口快捷栏继续保留。
- **可重复验收**：
  - [scripts/verify-patches.mjs](scripts/verify-patches.mjs)：从固定上游提交下载所需原文件，逐一检查 `01` 至 `07` 补丁；`node scripts/verify-patches.mjs` 可在 Node.js 下运行。
  - `npm run test:acceptance`：从空白验收数据执行英文、中文双轮交互、Quick open、历史回滚与误删恢复、单篇/全库 Markdown 导出、双窗口同步、图片与语言完整重启持久化及五项 actions；仅重置独立的 `node_modules/.tiddlywiki-acceptance/` 验收数据，证据输出到被忽略的 `local/acceptance-final/`。
  - 验收同时检查前端控制台、失败请求和后端运行日志，并在页面就绪后立即调用 action。
  - Windows 验收使用 Node.js 和 npm，运行期间临时切换包管理器，退出后恢复 `package.json` 与 `bun.lock`，无需安装 Bun。
  - [scripts/ci-rehearsal.sh](scripts/ci-rehearsal.sh)：一次性 Ubuntu 24.04 容器使用 Bun `1.4.5`、acdev `1.2.3`，执行锁文件安装、七份补丁检查、原生打包检查与 Unix socket 冷启动、语言重启持久化及后端日志检查。
  - `node scripts/test-desktop-features.mjs` 检查历史保留上限、安全路径、完整字段与 Markdown 转换；容器内另运行 `scripts/linux-features-smoke.mjs` 验证真实 HTTP 保存、删除、恢复、Markdown 导出及重启后的历史持久化。

## 服务
- **随包带的**：
  - **TiddlyWiki5** `v5.4.1` Node.js 服务器及全部运行资源（`tiddlywiki/`），由 [server.js](server.js) 拉起，各窗口共用同一应用数据目录；后端实例由运行时管理。
  - **通信方式**：后端按 `process.env.PORT || 8080` 监听（`acde.config.jsonc` 配置 `port: 8080`），在 Linux / Dopame OS 下由 `acde-listen.js` 接管映射为 **`$ACDE_APP_SOCKETS/8080.sock`**（AF_UNIX 套接字；Windows Node.js 开发环境走 acdev 私有 fd 通道），前端通过同源请求通信，不开放宿主机 TCP 端口。
  - **数据持久化**：首次启动从 `editions/server/tiddlywiki.info` 复制配置到 `$ACDE_APP_DATA/tiddlywiki.info`（启用 `tiddlywiki/tiddlyweb`、`tiddlywiki/filesystem`、`tiddlywiki/highlight`），条目与二进制图片直接存于 `$ACDE_APP_DATA/tiddlers/`（`.tid`、独立图片文件及 `.meta`），已有数据不会被覆盖。
- **现场安装的**：无外部数据库或第三方服务依赖。
- **构建命令**：
  ```sh
  bun install --frozen-lockfile
  acdev check --platform linux
  acdev build
  bun scripts/verify-package.mjs
  ```

## 核心功能怎么验

1. **打开应用即是服务器版维基**：使用全新应用数据目录启动 → 默认显示英文服务器版开始页；侧栏有云形 `Server status / sync now` 同步状态图标，以及 `Sync now`、`New window`、`Quick open`、`Stats & backup`、`History`、`中文` 六个快捷按钮，无需填写服务器地址。

   ![英文冷启动服务器版开始页、云形同步状态与六按钮快捷栏](docs/screenshots/01-server-wiki.png)

2. **新建、编辑、删除条目（含标签）并同步磁盘**：点击 `new tiddler`，填写标题、正文与标签后确认保存 → 同步状态显示已保存，`$ACDE_APP_DATA/tiddlers/` 新建对应 `.tid`；再次编辑并保存 → `.tid` 内容更新。点击编辑区的删除按钮 → 出现页内确认框；点 `Cancel` 保留条目与文件，点 `Confirm delete` → 条目从界面消失，对应 `.tid` 同步删除。下图依次展示带 `Dopame` 标签的已保存条目和删除确认框。

   ![带 Dopame 标签的条目编辑后已保存，侧栏同步状态正常](docs/screenshots/02-tiddler-saved.png)

   ![最新页内删除确认框，明确显示条目名称、取消与确认删除按钮](docs/screenshots/02-delete-confirmation.png)

3. **两个窗口从服务器同步条目**：先点击 `New window` 打开窗口 B，再在窗口 A 新建并保存 `Shared desktop notebook` → 窗口 B 自动获取服务器更新，也可点击云同步图标立即拉取。下图为窗口 B 收到并打开条目后的实景，正文包含在窗口 A 写入的创建与编辑内容。

   ![窗口 B 从服务器同步后打开窗口 A 创建并编辑的 Shared desktop notebook](docs/screenshots/03-dual-window-sync.png)

4. **拖入图片并在完全重启后正常显示**：拖入一张图片并点击 `Import` → `$ACDE_APP_DATA/tiddlers/` 中生成独立图片文件及 `.meta`；关闭全部窗口并执行 `acdev stop`，重新启动后搜索、打开该图片条目 → 图片仍正常渲染。下图为完全重启后打开已导入 PNG 的实景。

   ![关闭全部窗口并停止、重启应用后，独立保存的 PNG 图片仍正常显示](docs/screenshots/04-image-restart-persistence.png)

5. **按标签查看，搜索能找到条目内容**：在侧栏 `More → Tags` 展开 `Dopame` 标签 → 可查看并打开对应条目；在 `Search tiddlers` 输入正文关键词 `desk-sync-demo`（标题中不含该词）→ `All matches` 列出 `Shared desktop notebook`，点击可打开正文。下图同时展示条目标签、正文关键词和可点击的全文搜索结果。

   ![Dopame 标签条目及正文关键词 desk-sync-demo 的可点击全文搜索结果](docs/screenshots/05-tags-and-search.png)

## 新功能
- **全局快速跳转与命令面板（Quick open，Ctrl+K）**：用途：在标题、标签、正文中模糊查找条目，并集中执行新建、同步、切换语言、统计备份、历史版本、Markdown 导出六项命令。→ 验证步骤：按 `Ctrl+K` 输入正文关键词，用 `↑`/`↓` 和 `Enter` 或点击结果打开条目；清空输入后执行快捷命令；在另一窗口切换语言，确认打开的面板即时翻译；按 `Escape` 关闭并恢复焦点。
- **条目自动历史版本快照与一键回滚（History）**：用途：自动保留覆盖或删除前的最近 20 个文本版本，用于纠正误改、恢复误删，并在回滚前再保存当前版本。→ 验证步骤：保存条目后编辑覆盖，点击 `History / 历史版本` 选择条目和快照，检查旧正文与标签，点击 `Restore this version / 恢复此版本`；再删除该条目，从历史面板恢复，核查界面、`tiddlers/` 的 `.tid` 与 `history/` 的 JSON；关闭所有窗口并停止、重启应用，确认条目和历史仍存在。
- **一键导出标准 Markdown（.md + YAML Frontmatter）**：用途：将 WikiText 常用静态语法转换为标准 Markdown（标题、强调、列表、引用、代码块与外链可在 Obsidian、Typora、GitHub 正常渲染；条目双链保留 `[[...]]` 供 Obsidian 点击，YAML Frontmatter 保留标题、标签与创建/修改时间供 Obsidian、Typora 等读取）；支持单篇及带目录的全库合并导出。→ 验证步骤：在 `Stats & backup` 的 `Markdown export scope / Markdown 导出范围` 选择当前或指定条目，点击 `Export Markdown (.md) / 导出 Markdown` 并选保存位置，检查文件头 `title/tags/created/modified`、`##` 标题、粗体、列表、链接和代码块；选择 `All text tiddlers / 全部文本条目` 或执行 Quick open 同名命令导出全库；取消保存时检查取消提示。
- **统计与一键 JSON 备份面板**：用途：汇总当前普通条目数、标签数、图片/媒体数与 `tiddlers/` 磁盘占用，并通过系统文件选择器导出包含图片完整数据的 JSON 备份（不含 `$:/` 系统配置、草稿及 `history/` 快照）。→ 验证步骤：点击侧栏 `Stats & backup` 查看各项计数；点击 `Export JSON backup` 选择保存位置，状态提示 `Backup saved: ...` 且生成可解析的 JSON 备份文件。

![统计与备份面板](docs/screenshots/stats-backup.png)

## 总管
- **总管能操作**：
  - [public/dopame-bridge.js](public/dopame-bridge.js) 为原版核心输入框补充可读无障碍名称：`Search tiddlers`（搜索框）、`Tiddler title`（标题）、`Tiddler content`（正文）、`Add tag`（添加标签）。
  - 侧栏工具条提供 `role="toolbar"`（`Wiki desktop tools`）及语义按钮 `Sync now`、`New window`、`Quick open`、`History`；`Stats & backup` 的可见文字对应无障碍名称 `Stats and backup`；同步状态按钮命名为 `Server status / sync now`；标签胶囊为原生 `button`。
  - 快速跳转面板为 `dialog "Quick open / 快速跳转"`、`aria-modal="true"`，搜索框名 `Quick search tiddlers and commands / 快速搜索条目与命令`，结果为 `listbox "Quick results / 快速跳转结果"` 与按条目或命令名称命名的原生 `button[role="option"]`；有关闭按钮、实时状态、键盘选择与焦点恢复。
  - 页内确认弹窗与统计备份面板均采用 `role="dialog"`、`aria-modal="true"` 及明确按钮名（`Confirm delete`、`Cancel`、`Close`、`Export JSON backup`）。
  - 历史入口为原生 `button "History / 历史版本"`，面板为同名 `dialog`；条目、版本选择器分别命名 `History tiddler / 历史条目`、`History version / 历史快照`，正文预览为 `Historical content / 历史正文`，回滚按钮为 `Restore this version / 恢复此版本`，恢复结果通过 `role="status"` 宣告。
  - Markdown 范围选择器为 `combobox "Markdown export scope / Markdown 导出范围"`，保存按钮和 Quick open 命令均为 `Export Markdown (.md) / 导出 Markdown`；成功、失败与取消均有双语状态提示。历史面板和统计面板均支持焦点循环、Escape 关闭和焦点恢复。
  - 语言按钮在英文模式下的名称为 `Switch to Simplified Chinese`（可见文字 `中文`），中文模式下为 `切换为英文`（可见文字 `English`）。英文模式沿用原有全部英文无障碍名称；中文模式提供 `搜索条目`、`条目标题`、`条目正文`、`添加标签` 及对应中文工具按钮名称。
- **总管能调用**（在 [acde.config.jsonc](acde.config.jsonc) 声明并由 [public/dopame-bridge.js](public/dopame-bridge.js) 通过 `acde:actions` 注册，需支持 `acde:actions` 的运行时如 `acdev 1.2.3`；仅操作非 `$:/` 普通条目，写操作等待服务端落盘完成后返回）：
  - `list_tiddlers`：列出普通条目（可选 `tag`、`limit`）。
  - `get_tiddler`：按精确 `title` 读取条目正文、标签与字段。
  - `save_tiddler`：新建或更新条目并持久化（`title`，可选 `text`、`tags`、`type`、`openInStory`）。
  - `delete_tiddler`：按精确 `title` 删除条目与磁盘文件并更新页面。
  - `search_tiddlers`：按 `query` 搜索标题、正文与标签（可选 `tag`、`limit`）。
  - 调用示例：
    ```sh
    echo '{"title":"桌面笔记","text":"正文关键词","tags":["Dopame"]}' | acdev action tiddlywiki save_tiddler -
    echo '{"tag":"Dopame"}' | acdev action tiddlywiki list_tiddlers -
    echo '{"title":"桌面笔记"}' | acdev action tiddlywiki get_tiddler -
    echo '{"query":"正文关键词"}' | acdev action tiddlywiki search_tiddlers -
    echo '{"title":"桌面笔记"}' | acdev action tiddlywiki delete_tiddler -
    ```

## AI 工具
- **OpenAI Codex**：上游源码分析、兼容补丁编写、Dopame 接入实现、双轮验收与 Linux CI 预演。
- **Antigravity**：任务拆解、交付核查与文档整理。
