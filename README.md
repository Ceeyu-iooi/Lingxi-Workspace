<div align="center">
  <img src="static/assets/lingxi-logo.svg" width="80" height="80" alt="灵犀工作坊标识">
  <h1>灵犀工作坊</h1>
  <p>把项目排期、AI 用量、提示词和技能放在同一个本机工作台。</p>
  <p><a href="https://github.com/Ceeyu-iooi/Lingxi-Workspace/releases"><b>下载 Windows x64 安装包</b></a>　·　<a href="#开始使用">运行网页版</a>　·　<a href="#工作台图册">浏览界面</a></p>
</div>

<p align="center"><a href="docs/images/workbench/overview.webp"><img src="docs/images/workbench/overview.webp" width="820" alt="总览同屏展示项目待办、用量曲线、月度收支与资料库。"></a></p>

## 工作台图册

界面使用演示数据。点图可查看原尺寸。

### 技能与提示词

技能库按来源索引本机已登记的目录；提示词按分类收纳，可以预览、复制和编辑。在「调用统计」查看哪天加载了哪些技能。

[![调用统计页：左侧日历按天显示活动，右侧横条按技能汇总。](docs/images/workbench/skill-calls.webp)](docs/images/workbench/skill-calls.webp)

<details>
<summary><b>打开图册：技能库、提示词库与预览</b></summary>

[![技能卡片按来源列出名称与说明](docs/images/workbench/skills.webp)](docs/images/workbench/skills.webp)
[![提示词库按分类与标签整理条目](docs/images/workbench/prompts.webp)](docs/images/workbench/prompts.webp)
[![提示词的 Markdown 预览](docs/images/workbench/prompt-preview.webp)](docs/images/workbench/prompt-preview.webp)

</details>

**统计口径**：启用相应的本机日志采集后，才统计 Codex 明确记录的技能加载和 Claude Code 的技能请求。共享技能是 Codex 加载记录的子集，不再累加。聊天提及和普通文件读取不计入；有记录不代表执行成功。

**开发者中心**　帮助 → 开发者中心，可查设计规范、系统架构、Git 时间轴、版本流程与按标签归档的更新画册。

### 用量、排期与收支

[![AI 用量趋势：同一时间范围内逐日对比 Token 消耗](docs/images/workbench/usage-trend.webp)](docs/images/workbench/usage-trend.webp)

<details>
<summary><b>AI 用量</b>　按 Agent、模型或工作区核对请求与 Token</summary>

[![AI 用量总览和活动日历](docs/images/workbench/usage.webp)](docs/images/workbench/usage.webp)
[![展开工作区与会话后查看各模型用量](docs/images/workbench/usage-sessions.webp)](docs/images/workbench/usage-sessions.webp)

</details>
<details>
<summary><b>项目与待办</b>　同一批事项，按甘特图或列表查看</summary>

[![项目目录与跨日排期](docs/images/workbench/planning.webp)](docs/images/workbench/planning.webp)
[![按项目查看截止日期和完成状态](docs/images/workbench/task-list.webp)](docs/images/workbench/task-list.webp)
[![填写项目名称与简介后保存](docs/images/workbench/dialog.webp)](docs/images/workbench/dialog.webp)

</details>
<details>
<summary><b>收支与洞察</b>　对照月度收支、交易明细和工作台洞察</summary>

[![月度收支与净结余](docs/images/workbench/finance.webp)](docs/images/workbench/finance.webp)
[![支出分类、重点交易与账单明细](docs/images/workbench/finance-details.webp)](docs/images/workbench/finance-details.webp)
[![总览的数据洞察页展示活跃时段、项目进度和待办变化](docs/images/workbench/overview-insight.webp)](docs/images/workbench/overview-insight.webp)

</details>

## 开始使用

**Windows x64** · 从 [Releases](https://github.com/Ceeyu-iooi/Lingxi-Workspace/releases) 下载 `Lingxi-Workbench-*-x64-Setup.exe`。首次打开时选择或新建本机资料（Profile）；之后可在「设置 → 关于」检查更新。

<details>
<summary><b>网页版</b>　用 Node.js 24 或更新版本从源码启动</summary>

```sh
git clone https://github.com/Ceeyu-iooi/Lingxi-Workspace.git
cd Lingxi-Workspace
npm ci
npm run build:web
npm start
```

在浏览器打开 [127.0.0.1:8765](http://127.0.0.1:8765/)。Windows 构建后也可双击 [start.bat](start.bat)。默认仅本机可访问；要在局域网使用，在「数据与备份」配置地址和连接凭证，保存并重启后端。

</details>

## 数据与设置

在「设置 → 外观」选择经典、新粗野主义、玻璃拟态或便当网格。界面风格与浅色、深色及跟随系统可独立切换。

桌面版和网页版各用独立的本机 Profile，不自动合并。备份、恢复或迁移请从「数据与备份」进入；完整备份可加密。凭据保存在服务端 Profile。只有主动使用 AI 评估、优化或识别时，才会把相应内容发给配置的服务。

[![应用架构：React 网页与 Electron 桌面外壳共享 Node.js 后端实现，SQLite 数据分别保存在各自的本机 Profile。](docs/images/architecture.svg)](ARCHITECTURE.md)

[架构说明](ARCHITECTURE.md) · [用量统计口径](TOKEN_ACCOUNTING.md) · [界面设计](DESIGN.md)

## 参与与许可

遇到问题或想提改进，请在[公开仓库提交反馈](https://github.com/Ceeyu-iooi/Lingxi-Workspace/issues)。原创内容采用 [CC BY-NC 4.0](LICENSE)；第三方组件及素材的来源和许可见[第三方声明与致谢](THIRD_PARTY_NOTICES.md)。
