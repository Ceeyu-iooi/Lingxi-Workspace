---
name: Lingxi Workspace
description: 以任务为先、白蓝浅灰与雾蓝深色共享语义的个人工作台。
colors:
  shell: "#f1f4f8"
  canvas: "#f6f8fb"
  surface: "#ffffff"
  surface-soft: "#f2f5f9"
  ink: "#172337"
  ink-2: "#46566e"
  ink-3: "#627086"
  line: "#dce3ed"
  accent: "#2563eb"
  accent-soft: "#eaf0ff"
  accent-text: "#1d4ed8"
  success: "#16734b"
  warning: "#925d0d"
  danger: "#c12b42"
  success-soft: "#eaf5ef"
  warning-soft: "#fff4dd"
  danger-soft: "#fff0f2"
  dark-shell: "#101923"
  dark-canvas: "#131e2a"
  dark-surface: "#1a2838"
  dark-surface-soft: "#223247"
  dark-ink: "#edf2fa"
  dark-ink-2: "#bbc8da"
  dark-ink-3: "#9cabc1"
  dark-line: "#34465d"
  dark-accent: "#6b9cff"
  dark-accent-soft: "#233b61"
  dark-accent-text: "#adc8ff"
  dark-success: "#7bd8af"
  dark-warning: "#f1c676"
  dark-danger: "#ff9eac"
  dark-success-soft: "#173d32"
  dark-warning-soft: "#3b301d"
  dark-danger-soft: "#432a36"
typography:
  body:
    fontFamily: '"Segoe UI Variable", "Segoe UI", "Microsoft YaHei", "PingFang SC", system-ui, sans-serif'
    fontSize: "var(--ui-font-size, 14px)"
  title:
    fontSize: "calc(var(--ui-font-size, 14px) * 1.714286)"
    fontWeight: 650
    lineHeight: 1.35
  section:
    fontSize: "calc(var(--ui-font-size, 14px) * 1.142857)"
    fontWeight: 600
  caption:
    fontSize: "calc(var(--ui-font-size, 14px) * .857143)"
  metric:
    fontSize: "calc(var(--ui-font-size, 14px) * 2.285714)"
  brand:
    fontFamily: '"Lingxi Brush", serif'
  code:
    fontFamily: '"Cascadia Code", Consolas, monospace'
rounded:
  xs: "4px"
  sm: "6px"
  control: "8px"
  card: "12px"
  shell: "10px"
  popover: "12px"
  pill: "999px"
spacing:
  one: "4px"
  two: "8px"
  three: "12px"
  four: "16px"
  five: "20px"
  six: "24px"
  eight: "32px"
  ten: "40px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "{spacing.six}"
  select:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  window:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.popover}"
  window-titlebar:
    height: "48px"
---

# Design System: 灵犀工作坊

## Overview

**Creative North Star: "安静的个人工作台"**

灵犀让使用者从当前事项进入工作。白色工作表面、浅灰框架与蓝色动作形成清楚的阅读顺序，雾蓝深色沿用同一套角色。紧凑、可读、稳定的操作界面优先于展陈装饰。

原创双弧连接 Logo 是视觉签名，书法仅用于品牌。相同行为复用控件和状态语义；未知、失败、未授权与明确为零分别呈现。界面调整保留资料、精确金额、权限及未保存草稿边界。

**Key Characteristics:**

- 事项先行，辅助分析随后。
- 白蓝浅灰与雾蓝深色共用语义角色。
- 标准控件、稳定容器与清楚的键盘焦点。
- 滚动内容持续可见，动态效果服从操作。

本文件的令牌摘自 `src/shared/design-palette.ts` 与 `static/design-tokens.css`；调色板经 `scripts/build_design_tokens.cjs` 生成 `static/design-palette.css`。更新源头后同步这里、`.impeccable/design.json`、浅深预览及 `docs/design-coverage.json`。实现职责见 `UI_DESIGN.md`，产品与资料规则见 `PRODUCT.md`、`AGENTS.md`。文档与 sidecar 不是第二套运行时主题。

## Colors

### Primary

清晰工作蓝用于动作、焦点、链接、选中图标与图表；柔蓝表面和强调文字分别承担轻选择背景与可读文字。默认浅深色数值在 frontmatter，实际预设和保存的颜色由主题控制器计算。

### Neutral

冷灰框架、浅灰画布、白色表面和柔灰表面表达层级；深色依次采用雾蓝背景与较亮表面。正文、次级文字、辅助文字、边界各有独立角色，不用同一灰色承担全部层级。

### Semantic

成功绿、警告琥珀与错误玫红仅表达真实状态，搭配文字或图标。USD、CNY 必须显示币种，参考价值与真实账单分别说明；零、未知、失败不能靠颜色混同。深色使用对应角色，不用整页反色。

**The Role Rule.** 页面消费语义变量，颜色改变先修正共享源头；原生任务栏默认色也来自共享调色板，用户已保存的外观覆盖继续有效。

六套浅色主框架预设来自 `src/shared/theme-presets.ts`；深色统一雾蓝。独立预览、价格与规范界面只继承浅／深模式，浅色导航为白色。实心强调动作的白字使用对比度调整后的强色，软色配对应可读文字，不将原始强调色直接当作所有文字底色。

## Typography

**Body Font:** frontmatter 的系统 UI 字体栈，中文优先可读。
**Display Font:** 品牌使用 Lingxi Brush；操作页面不使用书法标题。
**Label/Mono Font:** 代码使用 Cascadia Code 与 Consolas 回退。

### Hierarchy

默认正文字号为 14px，可按现有设置调整；标题、章节、说明和指标按共享比例变化。总览标题与章节字重分别沿用实现中的 650、600。预览展陈标题允许专用尺寸，不推广到操作页面。

数字使用等宽数字；用量主指标为完整输入加输出的“总 Token”，包含缓存且只计一次，非缓存量单列明细。Token 保留精确整数语义，额度、金额和单位按业务精度展示。未知显示 `--` 或现有中性占位，不能伪装成零。长文本可换行，技能 README 功能表的名称、Agent 和说明允许长单词换行，表格超出可用宽度时在自身容器滚动。代码、模板与正文保留选取及复制，按钮和导航文字不作为正文选取。

**The Brand Rule.** 书法只承担品牌识别，表格、设置、金额和输入使用工作字体。

## Layout

根框架铺满视口，主标题栏 40px；侧栏只有 240px 展开与 64px 图标两态，导航行高 44px，头像入口 48px。主体四周留出 12px 框架间隙，圆角使用 shell。有效视口窄于 960px 时收为图标栏，不新增底部导航。320ms 轨道过渡保持图标、Logo、头像纵坐标和内容滚动锚点。

总览最大宽 1500px，主网格为 `minmax(0,1.65fr) minmax(280px,1fr)`，待办占左主区，用量与记账在右分析区，资源入口在下方。1100px 以下缩小辅助列和间距，760px 以下按任务、用量、记账顺序单列；不靠缩字强塞多列。总览是页面表达，不要求所有业务模块套同一列比。

项目使用目录与任务工作区；记账趋势、分布各占一行并复用用量筛选与图表；提示词和技能使用模块顶部导航、工具栏与内容区，详情保留现有全屏阅读与编辑入口。用量监测和任务栏插件属于本次全站重构范围，按任务层次改进表面与组件，真实数据、筛选语义和草稿归属保持不变。

常规间距使用 frontmatter 的 4px 节拍。页面缩放与字号分开管理，控件按有效空间换行。下拉文字和最右箭头分离，长标签可换行；普通下拉与 Papilot ChipSelect 共用浮层几何换算，按渲染层真实缩放定位、向上避让并限制在视口内，不使用页面偏移补丁。表格在自身容器横向滚动。

预览是正常文档流的紧凑设计说明，展示实际控件与合成业务组合；首屏文案与品牌图形可随原生滚动产生轻微视差，减少动态效果时归零。视差不拦截滚轮、不收缩首屏，其他业务内容持续可见，不重新隐藏已读内容。浅深预览分别从指定主题开始，独立窗口不写 Profile 或覆盖主窗口输入。规范阅读目录使用原生滚动，当前章节变化时才按需跟随。

## Elevation & Depth

基础表面靠色阶、留白和细边界分组，常规卡片无阴影。浮层与阻塞窗口用共享投影说明层级；遮罩只用于阻塞关系。浅深投影的精确值在 sidecar，源头为 `static/design-tokens.css`。

**The Surface Rule.** 卡片不以强阴影争夺注意力；层次由任务顺序、文字和表面共同建立。

## Shapes

小角、标记、普通控件、卡片和壳体分别消费 frontmatter 的角色，不将一个圆角应用所有组件。普通共享窗口消费 popover 圆角（12px），可拖动标题栏为 48px；主应用顶栏仍为 40px。任务栏详情使用专用紧凑表面与正文拖动，不硬套共享标题栏。圆形用于复选、额度环和状态图形，胶囊仅保留适合的日期、JellyRadio 等既有控件。

第三方图标保留身份、边界和许可，统一视觉尺寸；不得作为灵犀身份标识。

## Components

### Buttons

主动作使用强调实心与可读白字，次动作使用中性表面与边界，轻动作保持低干扰。共享 action 高度为 36px，交互目标令牌为 44px；已有专用控件可保留其尺寸，迁移时核对实际可点区域。hover、focus-visible、active、disabled 和 saving 各有明确反馈；保存中防重复提交，失败保留输入。

### Inputs / Fields

输入使用同主题表面、细边和 control 圆角，标签、错误和说明分别占位。错误与字段关联，不将凭据、堆栈放进 Toast。密钥遮罩输入支持粘贴，不能进入 URL 或日志。下拉使用同一选择器与 Portal 生命周期，标签可换行，箭头固定右侧；选项默认、悬停、键盘焦点、选中和禁用必须可辨。

### Chips

筛选与状态使用柔和表面、名称与必要的勾选标识。模型多选使用GPT／DeepSeek／GLM等可折叠家族树、全部、紧凑方形复选和键盘等价；同一模型条件按“或”，其他条件按“且”。状态不得只用颜色表达。

### Cards / Containers

工作卡片使用 surface、line、card 圆角与无阴影默认状态。按任务分组，避免所有内容都变成同级小卡。加载、空结果、未知、部分覆盖和失败保留容器；只更新所属区域，避免重建输入、焦点和滚动。

### Navigation

侧栏当前项用中性选中背景、正文文字与强调图标；字号随设置适配。更新按钮独占头像入口上方一行，收起侧栏时保留图标，不叠加在头像右侧。模块内页签属于模块，不改变全局侧栏。技能保留原名主标题与中文副标题，提示词预览和编辑共享现有资料与版本边界。Esc 关闭浮层并恢复焦点，按钮不参与拖窗。

### Settings

设置沿用 Papilot 的紧凑双栏和独立滚动，以平面行式属性列表组织名称、说明与右侧控件，组间用细分隔线建立层级。用量采集按 Papilot 智能体布局采用响应式卡片，左上实际 Agent 图标与名称、右上采集开关，下方真实目录检测状态和展开箭头；路径与可见性在卡内按需展开。其他设置沿用行式属性列表。外观页复用 Papilot 主题缩略图与 ChipSelect，字号、亮度和缩放各占自己的设置行；任务栏数值使用等宽下拉框。

普通偏好在修改后自动保存，串行写入并保留保存期间的新编辑；显示等待、保存中、已保存与失败状态，失败保留输入并提供重试。切换设置栏目或关闭设置前排空待保存修改，失败时留在当前页。备份、恢复、迁移、导入、密钥及授权提交保留各自明确动作和未提交保护，不通过普通偏好的自动保存触发。

### Signature Components

SquishSwitch、JellyRadio、SlideCommit 和 SwipeToast 沿用已集成原组件、适配与许可证。JellyRadio 立即反馈；准备进度只读并跟随真实完成量；SwipeToast 右下角最多三条，支持关闭、滑走与停留暂停。Logo 加载仅表现真实等待，减少动态效果时静态。

重置卡为只读数量与到期时间列表，不使用电池图形。逐张显示接口返回的实际到期时间（上海时区）和剩余时间，已过期、时间未返回及数量未知分别说明；返回张数不足时保留缺失说明，不按数量编造日期。

任务栏入口保留额度／重置同心双环；仅点击展开详情，外点、再次点击或 Esc 关闭。详情与设置复用类型契约，默认色由 `floatingAppearance` 从共享 palette 计算，正文与辅助文字对比保护阈值为 4.5，图表与强调图形为 3；透明模式背景后的实际对比仍取决于桌面内容，不能声称全部透明背景已验证。标准与透明两种材质、用户自定义色、来源、日期和缓存身份保持现有规则。

任务栏主设置和独立设置共用自动保存表单及轻量样式预览，只提交修改字段并携带配置修订号。其他窗口的非冲突字段可更新；同字段冲突保留本地输入，用户选择采用新设置或保留自己的修改后继续保存，旧响应不得清除新编辑。失败提供重试，离开前排空保存队列。

### Motion and State

共享 press、state、reveal 时长来自令牌；页面到达使用 180ms、4px、0.92→1 的整体轻过渡，滚动路径不逐行隐藏或重新武装 reveal。预览首屏视差限于文案与品牌图形的内层，不影响业务区阅读及轮播位移。共享 dialog 打开 180ms、关闭 120ms；任务栏原生锚点开关、数值插值和主题径向切换保留所属实现，不将全站状态时长硬套其原生生命周期。动态偏好减少时直接切换并清零首屏视差，离页释放动画、观察器、监听和计时器。

读取中保留上次已知结果和已提交查询身份；空记录、未知、部分覆盖、失败分别说明。保存失败与修订冲突保留草稿并提供恢复动作；旧响应不得覆盖新输入。普通筛选读缓存，完整准备遮罩依据实际业务条件触发。

### Implementation Boundaries

运行时令牌已建立共享入口，主站与任务栏默认调色板接入同一来源。`frontend/compat` DOM 控制器、业务专用 CSS、历史别名及部分固定尺寸仍存在；当前工作不等于全源码组件化或所有硬编码迁移完成。sidecar 的小型样例用于独立展示共享视觉语言，不能替代真实组件或证明所有交互已测试。覆盖清单是实现与验证范围索引，不是通过回执；自动验证、真实来源、原生行为和人工检查分别记录。本次人工验收由用户取消，取消不写为通过。

## Do's and Don'ts

### Do:

- **Do** 从共享调色板和语义令牌修正规则源头，再同步规范和预览。
- **Do** 先呈现工作事项，再呈现辅助分析，窄屏按阅读顺序重排。
- **Do** 分别表达未知、零、等待、失败和部分覆盖，保留草稿及焦点。
- **Do** 保持滚动内容可见，提供键盘焦点并尊重减少动态效果。

### Don't:

- **Don't** 用重复页面覆盖或另一套主题数值替代共享规则。
- **Don't** 将书法用于操作内容，或用装饰动画阻碍输入和阅读。
- **Don't** 向真实 Profile 写合成数据，或改变精确金额和权限边界。
- **Don't** 将构建成功、协议模拟或取消人工验收写成完整产品验收通过。

用量筛选按实际内容容器宽度（包括页面缩放）自适应；宽屏按时间分段、实际日期范围、服务商、模型、工作区同排；窄屏自然换行，不产生时间条横向滚动。模型下拉有足够宽度，长名换行。保留5项主指标和5项辅助指标，时间分段等宽扁长圆角，选中不放大，窄屏三列；主数值完整显示并沿用280ms数值递增，不整段翻页，万／亿以浅色小字辅助，预估费用下用红色两位美元金额，未知不补零。总览与各Agent同构，额外显示单一工具占比（Token/费用切换），右侧为星期×24小时分时活跃图（Token/费用/时长切换）；Codex账户左右模块等高；上方155°断弧表示5小时，下方155°表示周额度，红色内带为剩余额度、蓝色外带为剩余重置时间；两带直接拼接、近白底轨，外引线显示xhxm或xdxh，环内两行百分比。共享弧形实现支持悬停信息和高亮，点击不出现方框。右侧7/30/90日周额度消耗筛选放右上，默认7日；缺少观测的日期显示0并提示未观测，原始历史仍为未知。订阅邮箱与有效期仅取已授权同账户的明确字段，逐张重置卡到期从官方独立接口读取；没有返回的信息不推断。活动固定截至今天的近一年，不受页面时间筛选影响，仍跟随Agent、模型、项目；支持Token/费用/明确时长和平面/可旋转3D；两视图共用历史紫色五档色阶（浅色 #fafafa/#c7c1fb/#9587fc/#624efd/#1f01fe，深色由相同角色适配），3D含浅色日期／星期／数值坐标轴，命中坐标按实际画布缩放换算，切换使用260ms快照淡出与新视图淡入，未报告时长保持空底格与提示，不画斜线。提示优先鼠标右上方，碰撞后向左或下回退；问号按钮用 pointer 光标，移除重复原生 title。模型饼图独立切换 Token／费用，选中扇区时其他扇区灰化，环心两行显示百分比与当前数值；离开恢复总计。当前单价表独立维护，汇率默认每日自动更新；未知保留缺口。减少动态效果时停用视差和入场动画。

说明采用名词旁的问号与共享Tooltip，支持悬停、键盘焦点、Escape及视口避让；错误、未知、授权和恢复状态保持可见。头像上方更新按钮固定36px圆形图标。

活动色阶由design-palette.ts的heat-0至heat-4统一生成；平面、三维与图例共同消费上述紫色色阶。三维轴文字在离开画面后裁除，不贴边堆叠，日期采用可读的正文辅助色。

模型与会话占比宽屏并排、窄屏按阅读顺序叠放，独立切换Token/费用；会话身份为来源与真实ID，不以名称合并，未知部分用圆问号解释。柱状趋势不显示虚线准星，标题旁模型图例支持叠加选中，其余色块灰化，未选或全选均显示全部颜色。预估费用问号点击打开当前筛选模型的定价匹配表，并可进入完整价表。设置ChipSelect触发器与弹出列表等宽176px、受视口约束；任务栏数值调节使用下拉，保留当前精确值。
