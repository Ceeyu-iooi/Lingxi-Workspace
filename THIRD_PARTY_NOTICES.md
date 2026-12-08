# Third-Party Notices

Lingxi Workbench is distributed under CC BY-NC 4.0. Third-party dependencies retain their own licenses. The tables below preserve the provenance of the original workbench skills; the ZCode theme sources have a separate notice below.

## Design Generation

| Project | Pinned source | License | Use in this Skill |
|---|---|---|---|
| UI UX Pro Max | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/tree/b0ebb1797ebc6467fcf3a35f96d768d15faf5120 | MIT | Workbench-focused BM25 search, design datasets, stack guidance, design dials, structured visual briefs, and generated design-system contracts |

## Quality Audits

| Project | Pinned source | License | Use in this Skill |
|---|---|---|---|
| Taste Skill | https://github.com/Leonxlnx/taste-skill/tree/e988add20dab0fa97d7a76781c48961c8184288e | MIT | Anti-generic visual review and expression, motion, and density checks only |
| HIG Doctor | https://github.com/raintree-technology/hig-doctor/tree/0fe0684f3d080c8572a8f9bc590b3e32ea378afb | MIT for tooling, structure, and Skill files | Optional accessibility and interaction audit; Apple HIG reference text is not redistributed |

User-provided screenshots, brands, repositories, and assets are evaluated only for the current generated project. Review their license terms before copying source or assets and carry applicable notices into that project.
# ZCode design and architecture reference

ZCode, Copyright its respective contributors, Apache License 2.0.
Source: https://github.com/zai-org/ZCode, commit 29628c9acdb81b703bbd4080c207a0e7ce5e276e.
The Zai Light and Zai Dark variable blocks are copied into `static/zcode-tokens.css`.
The workstation adapters, commands and TypeScript document store are new project code.
The upstream license and notice are retained in `static/vendor/zcode/`.

Tailwind CSS v4.1.13, MIT License: four palette dependencies used by the ZCode
variables are copied from the official theme. License: `static/vendor/tailwind/LICENSE`.

## Token accounting reference and optional decoder

The collector boundary research references [token-monitor](https://github.com/Javis603/token-monitor) (MIT) and [tokscale fork commit ab1067f3](https://github.com/Javis603/tokscale/tree/ab1067f38edda3faa822c67b6df016c5c38ded9b) (MIT). The TypeScript implementation is maintained here; no tokscale executable is bundled. Harness decoding uses the Node.js Zstandard implementation. Reference pricing is transcribed from official vendor pricing pages only (DeepSeek, Zhipu, OpenAI, and the other vendors' official pricing pages listed in `src/server/official-pricing.ts`); each rate records the page URL, fetch time and page digest. Community price catalogs from [Portkey models](https://github.com/Portkey-AI/models) and [CloudPrice](https://cloudprice.net/models/api) are still fetched as hidden cross-check evidence only and never enter displayed prices or amounts; disagreements raise a review note. Official pages may lag; original evidence and coverage gaps are retained. Legacy ModelRadar evidence remains historical only.

## Desktop preview and React preparation (0.0.21)

Electron 42.11.12 and electron-builder 26.15.3 use their upstream licenses. The portable application includes Electron/Chromium notices and the project's CC BY-NC 4.0 license. The desktop backend uses Electron's embedded Node.js 24 and node:sqlite; no extra Node executable or Codex CLI is bundled. Python/PyInstaller are no longer part of the current runtime. React 19.3.0 and the Vite/TypeScript/shadcn preparation dependencies are build-time tools; their original licenses remain in the installed packages.

React Bits Pro is a separate paid license, not CC BY-NC or MIT. The three requested blocks have not been obtained or integrated in this preview. The repository contains only public registry configuration and independently written host adapters. Any later licensed original files belong under ignored frontend/private; do not commit them to a public repository or expose them via workspace APIs. Refer to https://pro.reactbits.dev/license.

## DeepSeek Harness settings reference (0.0.22)

DeepSeek Harness, Copyright (c) 2026 DeepSeek, MIT License. Reference commit: [5badb15009ae1756c3afe0ae0cef1faafc290ccc](https://github.com/deepseek-ai/deepseek-harness/tree/5badb15009ae1756c3afe0ae0cef1faafc290ccc). SettingsRoot, AppearanceRow, FontSizeRow and ModelsSection layout/style rules inform the scoped adaptation in static/dsh-settings.css and its native workbench markup. The upstream license is retained at static/vendor/dsh/LICENSE. No DSH runtime, credential store, provider protocol or account implementation is imported. This adaptation replaces the previous paid-block design target for settings and API Key management; it does not install or claim React Bits Pro components.

## Shared application UI and local libraries (0.0.23)

- [Prompt-Tools](https://github.com/jwangkun/Prompt-Tools/tree/7f691789184bf3a6026b26bc3da66a46c24b03b3), MIT. Folder/list/editor/preview presentation informs the native HTTP adapters; no Tauri application or unsafe HTML insertion is imported. License: `static/vendor/prompt-tools/LICENSE`.
- [Skills-Manager](https://github.com/jiweiyeah/Skills-Manager/tree/bc3c8bd68cfe9a58a80b7c3631a8ed531d950823), MIT. Skill identity/list/detail presentation is adapted for read-only, account-owned HTTP data; no installation, enablement or Tauri calls. License: `static/vendor/skills-manager/LICENSE`.
- [React Bits](https://github.com/DavidHDev/react-bits/tree/ca44b3f9), MIT with Commons Clause. Public registry originals JellyRadio-JS-CSS and LatticeLoader-JS-CSS are integrated through `frontend/workbench-ui.jsx`. License: `static/vendor/reactbits/LICENSE`. Originals remain in ignored `frontend/private`; production application bundles include them for application use. `ui-kit.html` is an internal application page, not a standalone component library for redistribution. These are not React Bits Pro blocks. Registry receipts/hashes: `tools/reactbits-sources.json`.
- [prompts.chat](https://github.com/f/prompts.chat), CC0-1.0 prompt data. Bundled starter templates retain repository/file/commit/license/digest; account copies are separate. License: `static/vendor/prompt-market/CC0.txt`.
- [LangGPT](https://github.com/langgptai/LangGPT), Apache-2.0. The Chinese-poet example retains attribution and exact commit. License: `static/vendor/prompt-market/APACHE-2.0.txt`.
- PyYAML 6.0.3, MIT; Pillow 12.3.0, HPND/Pillow license. Frozen-backend copies retain distribution licenses under `licenses/PyYAML` and `licenses/Pillow`; parsing uses safe YAML and normalized raster avatars.
- Marked 18.1.0 and DOMPurify 3.4.16, their upstream licenses; used for sanitized previews. Motion 12.43.0, MIT, supports the public React Bits adapter. Dependency license texts remain in the installed distributions.

The 0.0.21 paid-registry preparation above is historical. The current registry configuration selects public React Bits; it does not require or expose a Pro license key.

## Shared controls (0.0.24)

0.0.25 adds a reproducible application-only SlideCommit adaptation for persistent right/green enabled state, reverse pointer travel and corresponding Home/End keyboard controls. tools/adapt_reactbits.cjs checks the untouched upstream receipt before generating an ignored private derivative. The same React Bits license applies; this derivative is bundled only as part of the application. WakeSlider is also used as a disabled, controlled preparation progress indicator.

SlideCommit-JS-CSS, SquishSwitch-JS-CSS and WakeSlider-JS-CSS were obtained with shadcn from the public React Bits registry on 2026-10-06. They are actual upstream components, adapted through frontend/workbench-ui.jsx, not React Bits Pro blocks. The retained React Bits license at static/vendor/reactbits/LICENSE applies; application-internal examples are not a separately distributed component package. Exact installed source hashes are recorded in tools/reactbits-sources.json; originals remain in ignored frontend/private. Hugeicons React and Core Free Icons dependencies retain their upstream license texts in node_modules. Existing Electron/Chromium notices must accompany any later NSIS installer. No installer was built or published in this iteration.

## DeepSeek Harness installer and onboarding reference (0.0.31)

DeepSeek Harness, Copyright (c) 2026 DeepSeek, MIT License. Native GDI+ rounded-control macros and button drawing from apps/desktop/installer/drawing.nsh and pages.nsh are adapted in desktop/installer-drawing.nsh. Installer layout and first-run spacing/transitions reference the upstream native installer and DesktopOnboarding. Source: https://github.com/deepseek-ai/deepseek-harness . License: static/vendor/dsh/LICENSE. Lingxi branding is original; no DSH credential, telemetry, update or account implementation is imported. See UI_DESIGN.md.

## TypeScript runtime (0.0.32)

Fastify 5.12.7, decimal.js 10.6.0, yaml 2.9.1, yauzl 3.4.0 and yazl 3.3.1 retain their package licenses. Sharp 0.35.5 and libvips are private installer artwork build tools, excluded from the runtime. electron-updater 6.8.9 supports manual full-package updates. DOMPurify 3.4.17 retains its Apache-2.0/MPL-2.0 licensing. React 19.3.0, Vite 8.3.5 and TypeScript 7.0.2 build the application shell and page entries; original interaction controllers remain compatibility adapters. README layout and Chinese release-note sections reference Token Monitor; the architecture SVG is original and follows C4 container-diagram principles. Node.js 24.16.0 and its bundled dependency notices are retained verbatim in static/vendor/node/LICENSE.rtf, extracted from the locally cached matching Windows installer license record without a network download. Desktop packages include the identical LICENSE.node.rtf.

## 本次集成与设计参考

- OpenAI Codex CLI 0.161.0：Apache-2.0；官方包 @openai/codex 与对应平台可执行文件，仅用于用户授权及只读账户查询。许可证见 static/vendor/codex/LICENSE，版本与完整性记录在 package-lock.json。源码 https://github.com/openai/codex 。不执行推理任务。
- VoltAgent awesome-design-md：MIT；仅参考设计文档及在线浅深预览展示结构，使用灵犀自身资源构建实例。许可证见 static/vendor/design-reference/LICENSE，完整来源与摘要见 docs/design-reference-audit.json。
- marked 与 DOMPurify：原有锁定依赖，用于安全渲染更新 Markdown；脚本、远程图片和任意协议不进入更新内容。

- SloshGauge-JS-CSS 与 ScrubField-JS-CSS：通过配置的 React Bits 公共 registry 安装原始 JSX/CSS，摘要纳入来源回执；使用同一 MIT + Commons Clause 应用集成许可，原源码不进入公开导出。

## Current runtime additions (0.0.35)

- Electron 42.11.12 (MIT) and its embedded Node / Chromium runtime. Complete Chromium notices are retained losslessly compressed and available from the desktop about page; compression does not remove license content.
- node:sqlite / SQLite: runtime builtin, with SQLite public-domain source; no better-sqlite3 addon is shipped.
- pngjs 7.0.0 (MIT), jpeg-js 0.4.4 (BSD-3-Clause), @jsquash/webp 1.5.0 (Apache-2.0), and the bundled WebP codec notices: static avatar decoding / re-encoding in a bounded worker. Sharp / libvips and Codex CLI are no longer bundled runtime dependencies.
- React Bits SwipeToast-JS-CSS: source from https://reactbits.dev/r/SwipeToast-JS-CSS.json, MIT + Commons Clause; application-integrated output only. Source digests are maintained with the existing component receipt.

## 供应商品牌标识

static/assets/providers保存OpenRouter、硅基流动、Moonshot、MiniMax、LMU、New API和Sub2API官方网站或官方仓库的原样标识，仅用于识别对应连接，商标归各自所有者，不表示背书。sources.json保留来源URL与SHA-256。New API和Sub2API的上游许可随标识保留于同目录；未集成其程序实现。DeepSeek、GLM及OpenAI沿用既有来源标识。自定义连接采用项目通用图标，不冒充品牌。

## 桌面全屏检测辅助程序（0.1.11）

全屏检测程序为本项目实现，仅链接Windows系统接口；使用MinGW-w64构建，不携带额外Node、PowerShell或C++运行时DLL。二进制发行所需MinGW-w64 runtime版权说明、GCC Runtime Library Exception 3.1及GPL-3.0全文随包保存在resources/floating/licenses，构建来源副本位于desktop/native/licenses。许可例外适用于符合条件的GCC运行库组合，不改变应用自身许可证。

The DSH source selector uses the unmodified official Harness favicon at `static/assets/dsh-logo.svg`, distinct from the DeepSeek API whale. Source: [DSH favicon](https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/web/public/favicon.svg). This identifies the data source; it is not the Lingxi application mark.

## Local text analysis (0.1.28)

[jieba-wasm 2.4.0](https://github.com/fengkx/jieba-wasm), MIT, provides the actual Node.js Jieba/WASM segmentation and POS runtime. License is retained at `static/vendor/jieba-wasm/LICENSE` and in the bundled dependency. Local task extraction combines these tokens with explicit date/location rules; it is not a trained neural NER model.

[https-proxy-agent 7.0.6](https://github.com/TooTallNate/proxy-agents/tree/main/packages/https-proxy-agent), MIT, enables explicitly configured HTTP(S) proxy tunnels for public pricing requests; upstream licenses remain in the bundled runtime dependencies.

## Frontend layout reference (0.1.32)

Bootstrap 5.3.8, Copyright (c) 2011-2025 The Bootstrap Authors, MIT License.
Source: official npm distribution `bootstrap@5.3.8` (`https://registry.npmjs.org/bootstrap/-/bootstrap-5.3.8.tgz`), file `dist/css/bootstrap.min.css`.
Vendored copy: `static/vendor/bootstrap/bootstrap.min.css` (verbatim upstream bytes plus one trailing LF), with the upstream MIT license at `static/vendor/bootstrap/LICENSE` and the version/source/SHA-256 record at `static/vendor/bootstrap/SOURCE.json`.

The vendored stylesheet is a **design-language audit baseline only**; it is never linked into any page. The actually-loaded layer is the project's own `static/bootstrap-scope.css`, which maps Bootstrap's semantic variables onto this project's tokens and only applies inside `.bs-scope` containers. No Bootstrap JavaScript, Popper, or upstream component behaviour is shipped. Upstream is not rebuilt or modified.

## Windows Electron release

The Windows installer bundles Electron, Chromium, Node.js and a Win32 taskbar helper. Electron and Chromium notices are included in the installation, and the Node distribution notice is in the bundled backend.

### Agent 标识

- OpenCode 的浅色和深色标识来自官方品牌资源。 [OpenCode 品牌规范](https://opencode.ai/brand)
- Cursor 图标来自 Cursor 官方品牌资源中的 2.5D Cube。 [Cursor 品牌规范](https://cursor.com/brand)
- Gemini 标识来自 Simple Icons，SVG 素材使用 CC0 1.0，标识权利归其各自所有者。 [Simple Icons](https://github.com/simple-icons/simple-icons)
- Antigravity 彩色图标来自 Google 官方媒体资源。 [Google Antigravity 媒体资源](https://antigravity.google/press)

## Semanote-Agent Git 时间轴

分支泳道、提交卡交互和差异解析移植自 Ceeyu-iooi/Semanote-Agent 的 GitTimeline.vue 与 gitPresentation.js（cd8842d）。

MIT License

Copyright (c) 2026 Ceeyu-iooi and Semanote-Agent contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Papilot 设置与 README

设置框架、相关图标和样式来自 Papilot 的 src/web/settings.tsx、icons.tsx、settings.css 与 style.css（32f176e）。ChipSelect、窗口定位和开关样式来自后续上游版本（0cadda4）。README 使用同仓库的 HTML 展示结构。

MIT License

Copyright (c) 2026 Cui Chen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Vue 3

Git 时间轴独立入口使用 Vue 编译上游模板。

The MIT License (MIT)

Copyright (c) 2018-present, Yuxi (Evan) You

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

## Token Monitor activity skyline

The 3D activity renderer is adapted from [Javis603/token-monitor](https://github.com/Javis603/token-monitor), commit 077889572f738a7dedd26f0cc05165f7207e3952. Copyright (c) 2026 Javis. MIT license and source record are included in static/vendor/token-monitor.

## Cloud account and management

The cloud administration interface uses [React-admin](https://github.com/marmelab/react-admin) (MIT), its Material UI dependencies, Polyglot i18n and [ra-language-chinese](https://github.com/chen4w/ra-language-chinese) (MIT). MySQL connectivity uses mysql2 (MIT), email delivery uses Nodemailer (MIT-0), and Fastify cookie/rate-limit plugins retain their MIT notices. Installed package licenses are retained in the cloud runtime. MySQL Community Server is a separate GPL server image, not embedded in the desktop application.

The design refinement workflow used Unslop by [Damir Sokolovsky (@heydamir)](https://heydamir.design/unslop), licensed CC BY 4.0; no third-party template source or imagery was copied. The optional 1Panel skill is installed in the maintainer environment and is not bundled into the product.

- Archify viewer, tt-a1i and contributors, Apache-2.0. The technical architecture page includes its generated viewer. See `docs/licenses/archify` and the notices embedded in the viewer.
