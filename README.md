# TiddlyWiki for Dopame OS

> **开箱即用的非线性个人知识库（服务器版）** — 随包内置 TiddlyWiki5 `v5.4.1` 服务端、零外置依赖、多窗口实时双向同步、二进制图片持久化、双语联动、4 项桌面扩展新功能，以及 **5 项总管条目读写动作**与完整无障碍语义树。


| 运行形态                         | 通信与持久化                                          | 功能覆盖               | 总管能力                     |
| :---------------------------- | :----------------------------------------------- | :------------------ | :------------------------ |
| 随包 TiddlyWiki5 `v5.4.1` 服务器版 | `AF_UNIX`（`8080.sock`）<br>`$ACDE_APP_DATA/` 持久化 | 5 项核心功能 + 4 项桌面新功能 | 页面语义树全覆盖 + 5 个 `actions` |


## 原项目

- **地址**：[https://github.com/TiddlyWiki/TiddlyWiki5](https://github.com/TiddlyWiki/TiddlyWiki5)（原 `Jermolene/TiddlyWiki5`）
- **版本**：`v5.4.1`（commit `d391595836e2aead565480763f9bf9eb52e29e75`，Node.js 服务器版）
- **许可证**：`BSD-3-Clause`（原文保留于根目录 [LICENSE](LICENSE)）
- **开发 SDK**：[.acde-sdk/](.acde-sdk/) 为 `acdev` 随包提供的本地类型声明，单独保留其 `AGPL-3.0-only` 许可证；TiddlyWiki 原许可证不变。

## 改了什么

相对上游 TiddlyWiki5 `v5.4.1`（Node.js 服务器版），全部上游源码补丁独立存放在 [patches/](patches/) 并已应用至 `tiddlywiki/`：


| 补丁 / 模块                                                                                                                                                                                                                            | 改了什么                                                                                                                                  | 为什么                                                      |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| [01-server-acde-listen.patch](patches/01-server-acde-listen.patch)<br>[server.js](server.js) · [acde.config.jsonc](acde.config.jsonc)                                                                                              | 随包分发完整 `tiddlywiki/` 并在 `$ACDE_APP_DATA` 自动初始化维基；兼容 `AF_UNIX` 套接字监听与根路径 `HEAD`/`OPTIONS` 探测；启用 `multiple: true`、系统保存与 5 项总管 `actions` | 在干净 Dopame OS 上冷启动即进入服务器版维基，不占宿主机 TCP 端口并支持原生多窗口         |
| [02-in-page-confirm-dialog.patch](patches/02-in-page-confirm-dialog.patch)<br>[04-page-text-editor.patch](patches/04-page-text-editor.patch)                                                                                       | 全部原生 `confirm()` 替换为页内无障碍 `role="dialog"` 确认框；正文编辑器改为页内直接渲染 `<textarea>`                                                              | 解决 `libacde` 无原生 `confirm()` 弹窗及同步写入新建 `iframe` 文档报错的问题  |
| [05-accessible-tags.patch](patches/05-accessible-tags.patch)<br>[06-tag-picker-dropdown.patch](patches/06-tag-picker-dropdown.patch)<br>[styles.tid](tiddlywiki/plugins/dopame/acde-compat/styles.tid)                             | 标签胶囊语义化为原生 `<button>`；标签下拉补充 `User tags / System tags` 分组；侧栏标签条与编辑表单行改用 Flex 布局；桥接层补充点击光标坐标校准与大文本保护                                   | 消除标签控件点击偏移与不可访问问题，修正 `libacde` 输入框点击光标跳尾及大 base64 文本点击卡顿 |
| [03-fast-sync-and-refresh.patch](patches/03-fast-sync-and-refresh.patch)<br>[07-server-getting-started-zh.patch](patches/07-server-getting-started-zh.patch)<br>[disk-sync.js](tiddlywiki/plugins/dopame/acde-compat/disk-sync.js) | 同步轮询缩短至 3 秒，叠加跨窗口 `storage` 通知、激活刷新与服务端 `$ACDE_APP_DATA/tiddlers/` 磁盘增量对账；内置官方简体中文包并联动站点标题与中文开始页                                      | 兼容完整 Dopame OS 多窗口独立沙箱进程架构下的实时增/改/删/图片同步，并实现中英文实时联动      |
| [acde-compat](tiddlywiki/plugins/dopame/acde-compat/) · [dopame-bridge.js](public/dopame-bridge.js)<br>[scripts/](scripts/)                                                                                                        | 注入侧栏 5 按钮工具条、外链 `acde:open` 接管、`Ctrl+K` 快速跳转、卡片级 `↩`/`↪` 后退前进、Markdown 导出、统计与 JSON 备份、双语无障碍名称、5 项总管动作及自动化校验脚本                         | 提供桌面级知识库体验、打通总管操作与调用双闭环，并通过脚本验证补丁与打包产物一致性                |


<details class="orca-details">
<summary>展开文件级改动明细</summary>

- **平台接入与服务启动**：`server.js` 首次启动从 `editions/server/tiddlywiki.info` 初始化 `$ACDE_APP_DATA/tiddlywiki.info`（启用 `tiddlyweb`、`filesystem`、`highlight`）并加载 `acde-compat` 插件；`01-server-acde-listen.patch` 令服务器识别 `acde-listen.js` 套接字通道并响应根路径 `HEAD`/`OPTIONS` 健康检查。
- **`libacde` 渲染与交互修复**：`02-in-page-confirm-dialog.patch` 提供支持 `Escape` 取消、焦点循环与双语切换的页内删除确认框；`04-page-text-editor.patch` 去除 `iframe` 编辑器包装；`public/dopame-bridge.js` 实现单行/多行中英文指针坐标到字符索引的光标校准（超 20,000 字符大文本跳过镜像测算避免卡顿）。
- **多窗口跨进程同步与语言联动**：`disk-sync.js` 周期性对账 `$ACDE_APP_DATA/tiddlers/` 中的 `.tid` 与二进制+`.meta` 文件（按 `$tw.node` 隔离浏览器加载、通过 `$tw.syncer.storeTiddler()` 写入防回环、跳过脏编辑状态并延迟 `<250ms` 未落盘 `.meta` 的二进制文件）；`07-server-getting-started-zh.patch` 将中文开始页对齐服务器版结构并联动 `My TiddlyWiki` ↔ `我的 TiddlyWiki`。
- **桌面扩展接口与校验脚本**：后端路由新增 `/api/dopame/export-markdown`、`/api/dopame/stats`、`/api/dopame/export`、`/api/dopame/flush`；`scripts/` 配套 `verify-patches.mjs`（上游补丁核对）、`test-desktop-features.mjs`（Markdown 转换单测）与 `verify-package.mjs`（打包产物核验）。

</details>

## 服务

- **随包带的**：
  - **进程与版本**：TiddlyWiki5 `v5.4.1` Node.js 服务器及全部运行资源（`tiddlywiki/`），由 [server.js](server.js) 拉起并由运行时托管。
  - **通信方式**：监听 `process.env.PORT || 8080`（`acde.config.jsonc` 配置 `port: 8080`）；Linux / Dopame OS 经 `acde-listen.js` 映射为 **`$ACDE_APP_SOCKETS/8080.sock`**（`AF_UNIX` 套接字；Windows 开发环境经 `acdev` 私有 fd 通道），同源通信，不开放宿主机 TCP 端口。
  - **数据持久化**：首次启动复制配置至 `$ACDE_APP_DATA/tiddlers/` 与 `$ACDE_APP_DATA/tiddlywiki.info`，条目存为 `.tid`，图片存为独立二进制文件加 `.meta`，已有数据重启后保留、不会被覆盖。
- **现场安装的**：无（零外部数据库或第三方服务依赖）。
- **构建与自检命令**：
  ```sh
  bun install --frozen-lockfile
  bun scripts/verify-patches.mjs
  acdev check --platform linux
  acdev build
  bun scripts/verify-package.mjs
  ```

## 核心功能怎么验

1. **打开应用即是服务器版维基**
   - **操作**：使用全新应用数据目录启动应用，观察开始页与侧栏，并点击 `中文` 切换语言。
   - **预期**：默认进入英文服务器版开始页，无需填写服务器地址；侧栏显示云形 `Server status / sync now` 图标及 `Sync now`、`New window`、`Quick open`、`Stats & backup`、`中文` 五个快捷按钮；切换语言后 `GettingStarted` 正文与顶部站点标题/副标题（`My TiddlyWiki` ↔ `我的 TiddlyWiki`）即时联动。

    ![英文冷启动服务器版开始页、云形同步状态与五按钮快捷栏](docs/screenshots/01-server-wiki.png)
2. **新建、编辑、删除条目（含标签）并同步磁盘**
   - **操作**：点击 `new tiddler` 填写标题、正文与 `Dopame` 标签保存，再编辑保存；随后点击编辑区删除按钮，先点 `Cancel` 再重新触发并点 `Confirm delete`。
   - **预期**：保存后云图标显示已同步且 `$ACDE_APP_DATA/tiddlers/` 生成并更新对应 `.tid`；删除时弹出页内确认框，点 `Cancel` 保留文件，点 `Confirm delete` 后条目消失且 `.tid` 同步删除。

    ![带 Dopame 标签的条目编辑后已保存，侧栏同步状态正常](docs/screenshots/02-tiddler-saved.png)

    ![最新页内删除确认框，明确显示条目名称、取消与确认删除按钮](docs/screenshots/02-delete-confirmation.png)
3. **两个窗口从服务器同步条目**
   - **操作**：点击 `New window` 打开窗口 B，在窗口 A 新建并编辑保存 `Shared desktop notebook`。
   - **预期**：窗口 B 自动从服务器/磁盘同步最新条目（也可点云同步图标立即拉取），打开后正文与窗口 A 一致。

    ![窗口 B 从服务器同步后打开窗口 A 创建并编辑的 Shared desktop notebook](docs/screenshots/03-dual-window-sync.png)
4. **拖入图片并在完全重启后正常显示**
   - **操作**：拖入图片并点击 `Import`，关闭全部窗口并执行 `acdev stop`，重新启动后搜索并打开该图片条目。
   - **预期**：`$ACDE_APP_DATA/tiddlers/` 生成独立图片文件与 `.meta`，完全重启后图片依然清晰渲染。

    ![关闭全部窗口并停止、重启应用后，独立保存的 PNG 图片仍正常显示](docs/screenshots/04-image-restart-persistence.png)
5. **按标签查看，搜索能找到条目内容**
   - **操作**：在侧栏 `More → Tags` 展开 `Dopame` 标签；在 `Search tiddlers` 输入正文关键词 `desk-sync-demo`（标题不含该词）。
   - **预期**：标签下拉列出并可打开对应条目；搜索结果 `All matches` 命中 `Shared desktop notebook`，点击可直达正文。

    ![Dopame 标签条目及正文关键词 desk-sync-demo 的可点击全文搜索结果](docs/screenshots/05-tags-and-search.png)

## 新功能

### 1. 全局快速跳转与命令面板（`Quick open`，`Ctrl+K`）

- **用途**：原版缺少统一键盘启动器；支持跨标题、标签、正文模糊检索条目，并集中触发新建、同步、切语言、统计备份与 Markdown 导出五项常用命令。
- **验证步骤**：按 `Ctrl+K` 输入正文关键词，用 `↑`/`↓` 和 `Enter` 打开条目 → 清空输入执行快捷命令 → 在另一窗口切换语言确认面板即时翻译 → 按 `Escape` 关闭并恢复原焦点。

### 2. Word 风格条目卡片级后退 / 前进（`↩` / `↪`）

- **用途**：原版保存后缺少单卡就地撤销/重做；每张普通文本卡片右上角提供 `↩`（后退上一版）与 `↪`（前进下一版）按钮，基于本次会话状态就地回退/恢复，不污染磁盘历史文件，关闭应用自动重置。
- **验证步骤**：对某条目连续保存两次实质改动 → 点 `↩` 即时回退且 `.tid` 与其他窗口同步更新 → 退至最早版本后 `↩` 自动禁用 → 点 `↪` 恢复；空保存不新增版本，旧版再改自动截断前进分支；重启应用后箭头重置为禁用。

### 3. 一键导出标准 Markdown（`.md` + YAML Frontmatter）

- **用途**：原版无法直接导出兼容 Obsidian / Typora / GitHub 的标准 Markdown；完整转换标题、粗斜体、删除线、下划线、高亮、上下标、GFM 表格、多级列表、定义列表、代码块、引用及署名、外链与图片（自动将站内图片及 `{{$:/core/images/...}}` 图标内联为 `data:` URI），保留 `[[双链]]` 与 `title`/`tags`/`created`/`modified` Frontmatter，支持单篇及带目录的全库合并导出。
- **验证步骤**：在 `Stats & backup` 选择 `Markdown export scope` → 点击 `Export Markdown (.md)` 保存并检查 Frontmatter 与排版/内联图标 → 切至 `All text tiddlers`（或经 Quick open）导出全库 → 取消保存对话框确认取消提示正常。

### 4. 统计与一键 JSON 备份面板（`Stats & backup`）

- **用途**：原版缺少可视化的知识库统计与纯净数据导出入口；汇总普通条目数、标签数、媒体数与 `tiddlers/` 磁盘占用，经系统文件选择器导出含完整图片数据的 JSON 备份（自动排除 `$:/` 系统配置与草稿）。
- **验证步骤**：点击侧栏 `Stats & backup` 查看各项计数 → 点击 `Export JSON backup` 选择路径保存 → 确认提示 `Backup saved: ...` 且生成可解析的 JSON 文件。

![统计与备份面板](docs/screenshots/stats-backup.png)

## 总管

### 总管能操作

由 [public/dopame-bridge.js](public/dopame-bridge.js) 与补丁补齐原生角色与中英双语无障碍名称，经 `acdev inspect` 与 Dopame 总管均可按名称直接操作：


| 页面区域      | 控件角色与无障碍名称（EN / 中文）                                                                                                                                                                           | 交互与状态反馈                                       |
| :--------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| 核心输入与搜索   | `Search tiddlers` / `搜索条目`、`Tiddler title` / `条目标题`、`Tiddler content` / `条目正文`、`Add tag` / `添加标签`                                                                                             | 覆盖新建、编辑、加标签与全文检索                              |
| 侧栏快捷工具条   | `role="toolbar"`（`Wiki desktop tools`）、按钮 `Sync now`、`New window`、`Quick open`、`Stats and backup`、`Server status / sync now`；语言按钮 `Switch to Simplified Chinese` / `切换为英文`                    | 原生 `<button>`，英文/中文模式自动同步名称；标签胶囊均为原生 `button` |
| 条目卡片工具栏   | `Undo last save for <title>` / `后退到上一版：<title>`（`↩`）、`Redo save for <title>` / `前进到下一版：<title>`（`↪`）                                                                                          | 到达边界自动 `disabled`，结果经 `role="status"` 播报      |
| 快速跳转面板    | `dialog "Quick open / 快速跳转"`（`aria-modal="true"`）、搜索框 `Quick search tiddlers and commands`、`listbox "Quick results"` 与原生 `button[role="option"]`                                              | 支持键盘选择、关闭按钮与焦点恢复                              |
| 删除确认与统计备份 | `role="dialog"`（`aria-modal="true"`）、按钮 `Confirm delete` / `Cancel` / `Close` / `Export JSON backup`、`combobox "Markdown export scope / Markdown 导出范围"`、`Export Markdown (.md) / 导出 Markdown` | 成功、失败与取消均输出双语状态提示，支持焦点循环与 `Escape` 关闭         |


### 总管能调用

在 [acde.config.jsonc](acde.config.jsonc) 声明 5 个条目动作并由 [public/dopame-bridge.js](public/dopame-bridge.js) 经 `acde:actions` 注册，仅操作非 `$:/` 普通条目，写操作等待服务端落盘完成后返回：


| 动作（权限）                  | 对应核心任务             | 测试参数                                          | 预期结果                                                                        |
| :----------------------- | :------------------ | :--------------------------------------------- | :--------------------------------------------------------------------------- |
| `save_tiddler`<br>写入    | 核心 2 / 3：增改条目与双窗同步 | `title: "桌面笔记"`, `text`<br>`tags: ["Dopame"]` | 返回 `ok: true, synced: true`，落盘 `.tid` 且双窗同步、重启保留；同标题再次保存返回 `created: false` |
| `list_tiddlers`<br>只读   | 核心 1 / 5：条目列表与标签筛选 | `tag: "Dopame"`, `limit: 50`                  | 返回 `ok: true` 及普通条目数组（含 `桌面笔记`，自动排除 `$:/` 系统条目）                             |
| `get_tiddler`<br>只读     | 核心 2 / 5：读取条目正文    | `title: "桌面笔记"`                               | 返回 `ok: true` 及完整 `title`/`text`/`tags`/`type`/`created`/`modified` 字段      |
| `search_tiddlers`<br>只读 | 核心 5：正文与标签全文搜索     | `query: "desk-sync-demo"`<br>`tag: "Dopame"`  | 返回 `ok: true` 及命中列表（标题不含关键词时仍按正文命中 `桌面笔记`）                                  |
| `delete_tiddler`<br>需审批 | 核心 2 / 3：删除条目与双窗同步 | `title: "桌面笔记"`                               | 经系统审批后返回 `ok: true, deleted: true`，删除 `.tid` 且另一窗口同步移除                      |

**自然语言控制示例**（可直接向 Dopame 总管发送以下指令验收）：

| 对总管说（自然语言指令） | 预期调用动作 | 预期结果 |
| :--- | :--- | :--- |
| “在 TiddlyWiki 里新建一条叫‘桌面笔记’的条目，打上 Dopame 标签，正文写‘正文关键词 desk-sync-demo’” | `save_tiddler` | 落盘对应 `.tid` 文件，另一窗口同步可见且重启保留 |
| “列出 TiddlyWiki 里带 Dopame 标签的所有条目” | `list_tiddlers` | 返回包含 `桌面笔记` 的普通条目列表（自动排除 `$:/` 系统条目） |
| “在 TiddlyWiki 里搜一下正文包含 desk-sync-demo 的条目，并读出完整内容” | `search_tiddlers` → `get_tiddler` | 按正文命中 `桌面笔记` 并返回完整字段与正文 |
| “把 TiddlyWiki 里叫‘桌面笔记’的条目删掉” | `delete_tiddler`（需审批） | 触发系统审批确认框，允许后删除 `.tid` 并同步从另一窗口移除 |

**CLI 本地联调命令**：

```sh
echo '{"title":"桌面笔记","text":"正文关键词 desk-sync-demo","tags":["Dopame"]}' | acdev action tiddlywiki save_tiddler -
echo '{"tag":"Dopame","limit":50}' | acdev action tiddlywiki list_tiddlers -
echo '{"title":"桌面笔记"}' | acdev action tiddlywiki get_tiddler -
echo '{"query":"desk-sync-demo","tag":"Dopame"}' | acdev action tiddlywiki search_tiddlers -
echo '{"title":"桌面笔记"}' | acdev action tiddlywiki delete_tiddler -
```

## AI 工具

- **OpenAI Codex**：上游源码分析、兼容补丁编写、Dopame 接入实现、双轮验收与 Linux CI 预演。
- **Antigravity**：任务拆解、真机验证、交付核查与文档整理。