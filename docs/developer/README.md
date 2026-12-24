# 开发者中心

帮助 → 开发者中心。设计预览和 Git 时间轴使用已有真实页面；架构和 Gitflow 使用 Archify 3.2.0 渲染，支持放大及独立打开。开发者中心不读取对话或 Profile 数据来生成插图。

## 版本画册

1. `node scripts/sync_release_gallery.mjs` 从公开 GitHub Releases 按页读取正式版与预发布版。草稿不会收录；同一版本始终关联其原始 tag 与 GitHub 链接。已写入的索引可离线浏览。
2. 桌面发行维护工作区（非公开网页源码）在创建标签前，将**已批准用于公开发布**的说明按 tag 准备，运行 `node scripts/prepare_release_cover.mjs --tag 0.1.79 --notes 发行说明.md --generate`。这是维护者的构建步骤，不是在页面里发起付费请求。已存在的模型绘图只核验，不重复生成；没有图时，显式开启生成且提供维护者的环境变量 `OPENAI_API_KEY` 才调用官方图像接口。也可将经人工抽检的模型输出保存为 `static/developer/covers/<原始tag>.webp`。不要提交密钥。
3. 普通网页构建只读静态资源，不因网络断开或没有图像额度而触发调用。Windows 发布在打包前校验本版封面；发布后再次同步归档供下次离线构建使用。RSS 与 GitHub 外链不是业务数据来源。

## Archify 图源

`system.architecture.json` / `gitflow.workflow.json` 分别以 `ARCHITECTURE.md`、`CONTRIBUTING.md` 和当前模块为依据。维护者使用 [Archify](https://github.com/tt-a1i/archify) 3.2.0 的 `archify render architecture` 与 `archify render workflow` 生成 `static/developer/system.html`、`static/developer/gitflow.html`。渲染后执行 `node scripts/integrate_archify_material.mjs` 接入应用材质。图在本地离线呈现；渲染产物所含界面组件声明见 `static/developer/licenses/`。
