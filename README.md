# TiddlyWiki for Dopame OS

## 原项目
- **地址**：<https://github.com/TiddlyWiki/TiddlyWiki5>（原 `Jermolene/TiddlyWiki5`）
- **版本**：`v5.4.1`（commit `d391595836e2aead565480763f9bf9eb52e29e75`，Node.js 服务器版）
- **许可证**：`BSD-3-Clause`（原文保留于根目录 [LICENSE](LICENSE)）
- **开发 SDK**：[.acde-sdk/](.acde-sdk/) 为 `acdev 1.2.3` 自带的类型声明，单独保留其 `AGPL-3.0-only` 许可证；TiddlyWiki 原许可证不变。

## 改了什么
相对上游 TiddlyWiki5 `v5.4.1`（Node.js 服务器版），迁移到 Dopame OS 做了以下改动（全部上游源码补丁独立存放在 [patches/](patches/) 并已应用至 `tiddlywiki/`）：

- **Dopame 平台接入与通道适配**（[server.js](server.js)、[acde.config.jsonc](acde.config.jsonc)、[01-server-acde-listen.patch](patches/01-server-acde-listen.patch)）：随包分发完整 `tiddlywiki/` 资源并在 `$ACDE_APP_DATA` 自动初始化服务器版维基；兼容 AF_UNIX 套接字监听及根路径 `HEAD`/`OPTIONS` 启动探测；启用多窗口（`multiple: true`）、系统文件保存能力与 5 项总管 `actions`。
- **`libacde` 渲染、交互与输入兼容**（[02-in-page-confirm-dialog.patch](patches/02-in-page-confirm-dialog.patch)、[04-page-text-editor.patch](patches/04-page-text-editor.patch)、[05-accessible-tags.patch](patches/05-accessible-tags.patch)、[06-tag-picker-dropdown.patch](patches/06-tag-picker-dropdown.patch)、[styles.tid](tiddlywiki/plugins/dopame/acde-compat/styles.tid)、[public/dopame-bridge.js](public/dopame-bridge.js)）：
  - 将全部原生 `confirm()` 替换为页内无障碍 `role="dialog"` 确认框（支持 `Escape` 取消、焦点循环与双语切换）；
  - 正文编辑器改为页内直接渲染 `<textarea>`，避免 `libacde` 同步写入新建 `iframe` 文档报错；
  - 标签胶囊语义化为原生 `<button>`，标签下拉补充 `User tags / System tags` 分组，侧栏主标签条与编辑区表单行统一使用 Flex 布局修正命中区域与基线偏移；
  - 针对 `libacde` 中 `<input>`/`<textarea>` 鼠标点击光标跳至末尾的问题，在桥接层补充指针坐标到字符索引的光标校准（支持单行/多行/中英文点击、拖选与双击选词）。
- **多窗口同步与中英文联动**（[03-fast-sync-and-refresh.patch](patches/03-fast-sync-and-refresh.patch)、[07-server-getting-started-zh.patch](patches/07-server-getting-started-zh.patch)、[disk-sync.js](tiddlywiki/plugins/dopame/acde-compat/disk-sync.js)、[server.js](server.js)、[public/dopame-bridge.js](public/dopame-bridge.js)）：
  - 多窗口同步轮询缩短至 3 秒，结合跨窗口 `storage` 通知、窗口激活刷新与云同步按钮一键拉取，并在服务端增加 `$ACDE_APP_DATA/tiddlers/` 磁盘增量对账以兼容完整 Dopame OS 多窗口独立沙箱后端进程架构；
  - 内置官方简体中文包（默认英文，沿用 `$:/language` 持久化），将中文开始页对齐服务器版结构，并使窗口标题、顶部站点标题/副标题（`My TiddlyWiki` ↔ `我的 TiddlyWiki`）及默认 `GettingStarted` 正文随语言实时联动。
- **桌面集成插件与扩展能力**（[tiddlywiki/plugins/dopame/acde-compat/](tiddlywiki/plugins/dopame/acde-compat/)、[public/dopame-bridge.js](public/dopame-bridge.js)）：
  - 注入侧栏 5 按钮快捷工具条（同步、新窗口、快速跳转、统计与备份、中英文切换）并接管外链至 `acde:open`；
  - 新增全局快速跳转与命令面板（`Ctrl+K`）、每张普通文本卡片右上角 Word 风格 `↩`/`↪` 会话后退/前进、WikiText → Markdown（`.md`）导出接口（`/api/dopame/export-markdown`）以及统计与 JSON 备份接口（`/api/dopame/stats|export|flush`）；
  - 为核心编辑与搜索控件补全双语无障碍名称，并通过 `acde:actions` 暴露 5 项条目读写接口。
- **验证与打包检查**（[scripts/](scripts/)）：配套上游补丁校验（`verify-patches.mjs`）、Markdown 转换单测（`test-desktop-features.mjs`）、打包清单校验（`verify-package.mjs`）及端到端验收脚本。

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

1. **打开应用即是服务器版维基**：使用全新应用数据目录启动 → 默认显示英文服务器版开始页；侧栏有云形 `Server status / sync now` 同步状态图标，以及 `Sync now`、`New window`、`Quick open`、`Stats & backup`、`中文` 五个快捷按钮，无需填写服务器地址；切换语言后 `GettingStarted` 开始页正文与顶部站点标题/副标题（`My TiddlyWiki` ↔ `我的 TiddlyWiki`）即时联动。

   ![英文冷启动服务器版开始页、云形同步状态与五按钮快捷栏](docs/screenshots/01-server-wiki.png)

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
- **全局快速跳转与命令面板（Quick open，Ctrl+K）**：用途：在标题、标签、正文中模糊查找条目，并集中执行新建、同步、切换语言、统计备份、Markdown 导出五项命令。→ 验证步骤：按 `Ctrl+K` 输入正文关键词，用 `↑`/`↓` 和 `Enter` 或点击结果打开条目；清空输入后执行快捷命令；在另一窗口切换语言，确认打开的面板即时翻译；按 `Escape` 关闭并恢复焦点。
- **Word 风格条目卡片级后退 / 前进（`↩` / `↪`）**：用途：直接在每张普通文本条目卡片的右上角工具栏提供 `↩`（后退到上一版）与 `↪`（前进到下一版）按钮，像文档撤销/重做一样就地回退或恢复该卡片的本次会话编辑，不弹出历史列表、不写磁盘历史文件，关闭应用后自动重置。→ 验证步骤：编辑某张条目卡片并连续保存两次有实质改动的内容，点击该卡片右上角的 `↩` 按钮 → 卡片即时回退上一版且 `.tid` 与其他窗口同步更新；继续点击 `↩` 到最早版本时按钮自动禁用；点击 `↪` 前进恢复；无改动直接保存（空保存）或点 `↩`/`↪` 本身不增加新版本；在旧版本上再次修改保存时自动截断旧前进分支（`↪` 置灰）；关闭并重启应用后箭头重置为禁用。
- **一键导出标准 Markdown（.md + YAML Frontmatter）**：用途：将 WikiText 常用静态语法完整转换为标准 Markdown（涵盖标题、粗斜体、删除线 `~~`、下划线 `<u>`、高亮 `<mark>`、上下标、图片 `![alt](src)`、站内图片及 `{{$:/core/images/...}}` 图标自动内联 `data:` URI、GFM 表格、多级嵌套列表、定义列表、代码块、外链、多行引用及署名 `<cite>` 与实体，可在 Obsidian、Typora、GitHub 正常渲染；条目双链保留 `[[...]]`，YAML Frontmatter 保留标题、标签与创建/修改时间）；支持单篇及带目录的全库合并导出。→ 验证步骤：在 `Stats & backup` 的 `Markdown export scope / Markdown 导出范围` 选择当前或指定条目，点击 `Export Markdown (.md) / 导出 Markdown` 并选保存位置，检查文件头 `title/tags/created/modified` 及表格、列表、图片/图标、样式与代码块；选择 `All text tiddlers / 全部文本条目` 或执行 Quick open 同名命令导出全库；取消保存时检查取消提示。
- **统计与一键 JSON 备份面板**：用途：汇总当前普通条目数、标签数、图片/媒体数与 `tiddlers/` 磁盘占用，并通过系统文件选择器导出包含图片完整数据的 JSON 备份（不含 `$:/` 系统配置与草稿）。→ 验证步骤：点击侧栏 `Stats & backup` 查看各项计数；点击 `Export JSON backup` 选择保存位置，状态提示 `Backup saved: ...` 且生成可解析的 JSON 备份文件。

![统计与备份面板](docs/screenshots/stats-backup.png)

## 总管
- **总管能操作**：
  - [public/dopame-bridge.js](public/dopame-bridge.js) 为原版核心输入框补充可读无障碍名称：`Search tiddlers`（搜索框）、`Tiddler title`（标题）、`Tiddler content`（正文）、`Add tag`（添加标签）。
  - 侧栏工具条提供 `role="toolbar"`（`Wiki desktop tools`）及语义按钮 `Sync now`、`New window`、`Quick open`；`Stats & backup` 的可见文字对应无障碍名称 `Stats and backup`；同步状态按钮命名为 `Server status / sync now`；标签胶囊为原生 `button`。
  - 每张普通文本条目卡片右上角工具栏提供原生按钮 `Undo last save for <title> / 后退到上一版：<title>`（`↩`）与 `Redo save for <title> / 前进到下一版：<title>`（`↪`），到达边界自动 `disabled`，操作结果通过 `role="status"` 宣告。
  - 快速跳转面板为 `dialog "Quick open / 快速跳转"`、`aria-modal="true"`，搜索框名 `Quick search tiddlers and commands / 快速搜索条目与命令`，结果为 `listbox "Quick results / 快速跳转结果"` 与按条目或命令名称命名的原生 `button[role="option"]`；有关闭按钮、实时状态、键盘选择与焦点恢复。
  - 页内确认弹窗与统计备份面板均采用 `role="dialog"`、`aria-modal="true"` 及明确按钮名（`Confirm delete`、`Cancel`、`Close`、`Export JSON backup`）。
  - Markdown 范围选择器为 `combobox "Markdown export scope / Markdown 导出范围"`，保存按钮和 Quick open 命令均为 `Export Markdown (.md) / 导出 Markdown`；成功、失败与取消均有双语状态提示。统计面板支持焦点循环、Escape 关闭和焦点恢复。
  - 语言按钮在英文模式下的名称为 `Switch to Simplified Chinese`（可见文字 `中文`），中文模式下为 `切换为英文`（可见文字 `English`）。英文模式沿用原有全部英文无障碍名称；中文模式提供 `搜索条目`、`条目标题`、`条目正文`、`添加标签` 及对应中文工具按钮名称。
- **总管能调用**（在 [acde.config.jsonc](acde.config.jsonc) 声明并由 [public/dopame-bridge.js](public/dopame-bridge.js) 通过 `acde:actions` 注册，仅操作非 `$:/` 普通条目，写操作等待服务端落盘完成后返回；每个动作对应的核心任务、测试数据与预期结果如下）：

| 动作名称 | 风险标注 | 对应核心任务 | 测试数据（JSON 参数） | 预期结果 |
| :--- | :--- | :--- | :--- | :--- |
| `save_tiddler` | `readOnly: false`, `destructive: false` | 核心 2（新建/编辑含标签条目并落盘）+ 核心 3（多窗口同步） | `{"title":"桌面笔记","text":"正文关键词 desk-sync-demo","tags":["Dopame"]}` | 返回 `ok: true`、`output: { title: "桌面笔记", created: true, synced: true }`；`$ACDE_APP_DATA/tiddlers/` 落盘对应 `.tid`，另一窗口同步可见且重启后保留；同标题再次调用更新正文并返回 `created: false` |
| `list_tiddlers` | `readOnly: true`, `toolRisk: "readOnly"` | 核心 1（服务器条目列表）+ 核心 5（按标签筛选） | `{"tag":"Dopame","limit":50}` | 返回 `ok: true`、`output.total >= 1` 及 `output.tiddlers` 数组（包含 `桌面笔记` 与 `tags: ["Dopame"]`，自动排除 `$:/` 系统条目） |
| `get_tiddler` | `readOnly: true`, `toolRisk: "readOnly"` | 核心 2 / 核心 5（精确读取条目正文与字段） | `{"title":"桌面笔记"}` | 返回 `ok: true` 及完整条目字段（`title: "桌面笔记"`、`text` 含 `desk-sync-demo`、`tags: ["Dopame"]`、`type`、`created`、`modified`） |
| `search_tiddlers` | `readOnly: true`, `toolRisk: "readOnly"` | 核心 5（按正文关键词与标签全文检索） | `{"query":"desk-sync-demo","tag":"Dopame"}` | 返回 `ok: true`、`output.total >= 1` 及命中的 `output.results`（标题不含 `desk-sync-demo` 时仍可按正文命中 `桌面笔记`） |
| `delete_tiddler` | `readOnly: false`, `destructive: true`, `toolRisk: "destructive"` | 核心 2（删除条目与磁盘文件，触发系统审批）+ 核心 3（多窗口同步删除） | `{"title":"桌面笔记"}` | 经系统确认框批准后返回 `ok: true`、`output: { title: "桌面笔记", deleted: true, synced: true }`；页面移除该条目，`$ACDE_APP_DATA/tiddlers/` 对应 `.tid` 删除且另一窗口同步移除 |

  - 调用示例：
    ```sh
    echo '{"title":"桌面笔记","text":"正文关键词 desk-sync-demo","tags":["Dopame"]}' | acdev action tiddlywiki save_tiddler -
    echo '{"tag":"Dopame","limit":50}' | acdev action tiddlywiki list_tiddlers -
    echo '{"title":"桌面笔记"}' | acdev action tiddlywiki get_tiddler -
    echo '{"query":"desk-sync-demo","tag":"Dopame"}' | acdev action tiddlywiki search_tiddlers -
    echo '{"title":"桌面笔记"}' | acdev action tiddlywiki delete_tiddler -
    ```

## AI 工具
- **OpenAI Codex**：上游源码分析、兼容补丁编写、Dopame 接入实现、双轮验收与 Linux CI 预演。
- **Antigravity**：任务拆解、交付核查与文档整理。
