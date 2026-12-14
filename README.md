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
    <source media="(max-width: 600px)" srcset="docs/images/workbench/overview-compact.webp">
    <img src="docs/images/workbench/overview.webp" width="960" alt="灵犀工作坊总览，显示近期待办和各模块摘要">
  </picture>
</p>

## 界面一览

以下界面使用示例数据。用量与金额以本机实际采集或导入的记录为准。

<details>
<summary><b>总览与待办</b></summary>

![待办列表与项目安排](docs/images/workbench/planning.webp)

从总览打开近期待办，在列表与甘特图之间切换。未排期的事项保留为空，不自动补日期。

</details>

<details>
<summary><b>用量与记账</b></summary>

![本机 AI 用量、趋势和请求明细](docs/images/workbench/usage.webp)

查看 Codex、ZCode、DeepSeek Harness 等已登记来源，按时间、Agent 和项目核对用量。账单导入前先预览，确认后可查收支走势和明细。

![账单趋势及明细](docs/images/workbench/finance.webp)

</details>

<details>
<summary><b>提示词与技能</b></summary>

<picture>
  <img src="docs/images/workbench/skills.webp" alt="技能索引及 Agent 分类">
</picture>

管理 Markdown 提示词；按 Agent 和类别查看已登记目录的技能。扫描不会执行技能说明或脚本。

</details>

<details>
<summary><b>外观与设置</b></summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/workbench/settings-dark.webp">
  <img src="docs/images/workbench/settings.webp" alt="灵犀外观和本机设置">
</picture>

切换浅色或深色外观、调整字号，并按需设置采集来源、本地资料与备份。

![共享弹窗的表单和底部操作](docs/images/workbench/dialog.webp)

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
