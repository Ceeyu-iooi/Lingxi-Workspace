<div align="center">
  <img src="static/assets/lingxi-logo.svg" width="88" height="88" alt="灵犀工作坊标识">
  <h1>灵犀工作坊</h1>
  <p>安排待办、整理提示词和技能，查看本机 AI 用量。</p>
  <p><a href="https://github.com/Ceeyu-iooi/Lingxi-Workspace/releases"><b>下载 Windows 版</b></a>　<a href="#开始使用">开始使用</a>　<a href="#界面一览">界面一览</a>　<a href="#架构与资料">架构与资料</a></p>
  <a href="https://github.com/Ceeyu-iooi/Lingxi-Workspace/releases"><img src="https://img.shields.io/github/v/release/Ceeyu-iooi/Lingxi-Workspace?include_prereleases&style=flat-square&label=release" alt="当前发布版本"></a>
  <img src="https://img.shields.io/badge/desktop-Windows_x64-172337?style=flat-square" alt="桌面版支持 Windows x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-CC_BY--NC_4.0-536278?style=flat-square" alt="CC BY-NC 4.0"></a>
</div>

<p align="center">
  <picture>
    <img src="docs/images/workbench/overview.webp" width="1040" alt="灵犀工作坊总览，展示近期待办、AI 用量、月度收支和资料库">
  </picture>
</p>

## 界面一览

总览的「工作台」汇集近期待办、用量与收支，「数据洞察」查看活动热力和项目进度。点击下方模块标题展开配图；截图均为演示数据。

<details>
<summary><b>00｜总览的数据洞察</b></summary>

[![包含活跃时段热力、项目进度、近期任务变化与任务状态的总览](docs/images/workbench/overview-insight.webp)](docs/images/workbench/overview-insight.webp)

</details>

<details>
<summary><b>01｜项目与待办</b></summary>

用副导航在甘特图和待办列表之间切换：前者看排期，后者核对状态和截止日。两种视图使用同一份待办。

[![项目与待办的甘特图，含项目目录和跨日安排](docs/images/workbench/planning.webp)](docs/images/workbench/planning.webp)

[![待办列表，展示项目、截止日期和完成状态](docs/images/workbench/task-list.webp)](docs/images/workbench/task-list.webp)

</details>

<details>
<summary><b>02｜AI 用量</b></summary>

按 Agent、模型或工作区查看 Token 汇总、趋势和请求记录；展开工作区和会话可核对各模型用量。

[![按 Agent 汇总的请求与 Token 指标](docs/images/workbench/usage.webp)](docs/images/workbench/usage.webp)

[![每日 Token 趋势](docs/images/workbench/usage-trend.webp)](docs/images/workbench/usage-trend.webp)

[![展开的工作区、会话与模型用量](docs/images/workbench/usage-sessions.webp)](docs/images/workbench/usage-sessions.webp)

</details>

<details>
<summary><b>03｜记账</b></summary>

在收支分析里看趋势与资金去向，在交易明细里按分类、时间和金额核对。

[![当月收支、净结余及收支曲线](docs/images/workbench/finance.webp)](docs/images/workbench/finance.webp)

[![支出分类、重点交易及账单明细](docs/images/workbench/finance-details.webp)](docs/images/workbench/finance-details.webp)

</details>

<details>
<summary><b>04｜提示词与技能</b></summary>

按分类管理提示词，预览、复制和编辑都在提示词工作区完成。技能库只读索引本机已登记的技能目录。启用对应的本机日志采集后，可在「调用统计」查看 Codex 明确记录的技能加载、其中来自共享技能目录的子集，以及 Claude Code 的结构化 Skill 请求。聊天提及、普通文件读取和未记录行为均不计入；加载或请求不等于执行成功。

[![带分类和标签的 Markdown 提示词库](docs/images/workbench/prompts.webp)](docs/images/workbench/prompts.webp)

[![提示词的 Markdown 预览](docs/images/workbench/prompt-preview.webp)](docs/images/workbench/prompt-preview.webp)

[![展示不同 Agent 来源和中文说明的技能卡片](docs/images/workbench/skills.webp)](docs/images/workbench/skills.webp)

[![本机 Codex 共享技能加载日历与排行](docs/images/workbench/skill-calls.webp)](docs/images/workbench/skill-calls.webp)

</details>

<details>
<summary><b>05｜操作窗口</b></summary>

新建项目可填写名称和简介，底部保留「取消」与保存操作。

[![填好名称与简介的项目创建窗口](docs/images/workbench/dialog.webp)](docs/images/workbench/dialog.webp)

</details>

## 开始使用

<details>
<summary><b>Windows x64 安装</b></summary>

从 [Releases](https://github.com/Ceeyu-iooi/Lingxi-Workspace/releases) 下载 `Lingxi-Workbench-*-x64-Setup.exe`。首次打开时选用已有 Profile，或新建一个。可在「设置 → 关于」检查更新。

</details>

<details>
<summary><b>从公开源码运行网页版</b></summary>

安装 Node.js 24 或更新版本。在终端运行：

```sh
git clone https://github.com/Ceeyu-iooi/Lingxi-Workspace.git
cd Lingxi-Workspace
npm ci
npm run build:web
npm start
```

打开 [127.0.0.1:8765](http://127.0.0.1:8765/)。Windows 构建完成后也可以双击 `start.bat`。网页默认仅本机访问；如需开放到局域网，在「数据与备份」配置地址与连接凭证，保存后重启后端。

</details>

## 架构与资料

[![React 网页与 Electron 桌面外壳共享 Node.js 后端，SQLite 保存在各自的本机 Profile。](docs/images/architecture.svg)](ARCHITECTURE.md)

网页与桌面使用独立的本机 Profile。备份、恢复或迁移从「数据与备份」进入。完整备份可加密；凭据保存在服务端 Profile。AI 评估、优化和识别只在你触发时向已配置服务发送所需内容。

[架构与资料流](ARCHITECTURE.md) · [用量统计口径](TOKEN_ACCOUNTING.md) · [设计规范](DESIGN.md)

## 反馈与许可

[提交反馈](https://github.com/Ceeyu-iooi/Lingxi-Workspace/issues) · [第三方组件与致谢](THIRD_PARTY_NOTICES.md) · [许可](LICENSE)
