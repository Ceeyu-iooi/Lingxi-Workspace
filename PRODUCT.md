# 灵犀工作坊

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

本机个人工作台的使用者，在同一工作环境中安排项目与待办、管理提示词和技能、核对 AI 用量及账单。产品范围依据 README、AGENTS.md 与现有实现；不推断额外用户画像。

## Product Purpose

让使用者从当前事项进入工作，并能追溯真实的用量、金额和资料来源。桌面版与网页版共享业务界面。

## Operating Context

React / TypeScript / Vite 前端，Node.js / TypeScript 本机后台与离线 SQLite；Linux 云服务使用 MySQL 8.4；Electron 提供桌面原生能力。Profile 是本机资料与配置边界，邮箱账号是云端身份边界，网页版和桌面版独立运行。

## Capabilities and Constraints

- 总览、项目与待办、记账、用量监测、提示词管理、技能管理、设置及任务栏插件以实际实现为准。
- 本次用户明确授权全站布局重构，包含用量监测与任务栏插件。
- 保留数据口径、精确金额、未知状态、未保存草稿、权限与资料边界。模拟数据仅用于隔离验证和明确标注的设计预览。
- 本次完成后按 Gitflow 提交 PR、合并与发布；用户取消本次人工验收，取消项不得记为通过。

## Brand Commitments

保留灵犀名称、原创双弧连接 Logo、中文工作界面、浅深主题及现有主题预设。视觉设计以任务清晰、控件一致和可读性为先。

## Evidence on Hand

README.md、AGENTS.md、DESIGN.md、UI_DESIGN.md、前端实际模块、static/assets 中现有品牌与许可资源。真实 Profile 不作为测试数据，不公开真实消费截图。

## Product Principles

- 工作事项优先，辅助分析随后。
- 相同行为使用同一组件和同一状态语义。
- 不用零或演示数据掩盖未知、失败和未授权。
- 数据和输入不因页面切换、请求乱序或视觉重构丢失。

## Cloud accounts

可选邮箱账号与设备码绑定；软件内选择用量同步与业务资料范围，云端以 MySQL 保存已提交资料。管理员通过 React-admin 查看用户、设备、数据库容量与实际运行采样。邮件服务、HTTPS 域名和首次管理员由部署者配置，缺失时不显示虚假成功。
