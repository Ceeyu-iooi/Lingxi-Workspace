# 账号与云端同步

灵犀包含本机采集服务与可选 Linux 云服务。本机后台继续读取已授权日志、维护离线数据库与 Profile；云服务用 MySQL 8.4 保存邮箱账号、设备授权、同步资料、精确用量与管理审计。安装端不连接公网 MySQL。

## 使用

软件侧栏打开“账号与同步”，填写自己的 HTTPS 账号服务地址，生成设备码。浏览器登录 `/account`，输入设备码，核对设备名称后授权。回到软件保存同步范围，再点“立即同步”。启用自动同步后，软件后台运行期间每 30 分钟执行一次；关闭软件后停止。

源码安装也可以运行：

```powershell
node scripts/cloud_sync.mjs connect https://你的账号服务域名
node scripts/cloud_sync.mjs sync
node scripts/cloud_sync.mjs status
```

CLI 只请求本机工作坊服务，设备令牌保存在对应 Profile 服务端凭据目录，不在终端显示。`WORKBENCH_PORT` 可指定本机端口。设备码 10 分钟过期、5 秒轮询、仅可消费一次；设备令牌可在账号页撤销。重置密码会撤销全部会话与设备。

## 注册和密码恢复

邮箱验证码为六位数字，10 分钟内有效、同一用途一次性使用、60 秒重新发送、最多尝试五次。注册和重置分开校验；验证码使用服务端密钥 HMAC 保存，密码使用带随机盐的 scrypt。登录同时限制 IP 与邮箱尝试次数。Cookie 使用 HttpOnly、SameSite=Strict，生产环境强制 Secure；所有 Cookie 写操作核对来源。

邮件未配置时，注册和邮件重置明确禁用，接口返回 503，不返回验证码或虚假发送成功。正式邮件送达、退信、域名 SPF/DKIM/DMARC 须在发信服务配置后实测。正式账号入口为 https://lingxi.ceeyuiooi.com/account，邮件已使用杭州 SMTP 接入。管理员账号仍由维护者稍后配置。

## MySQL 中的数据

| 内容 | 存储与精度 | 迁移边界 |
|---|---|---|
| 邮箱账号、会话、设备、验证码、审计 | 独立 InnoDB 表、账号外键与过期索引 | 新账号资料以 MySQL 为准 |
| 逐次用量 | `usage_metrics`，Token BIGINT/DECIMAL，费用 DECIMAL(65,30)，原字段 JSON | 保留完整输入输出、缓存、推理、耗时、币种与未知状态 |
| 当前价格、每日汇率、估值、Codex 周额度观测 | `sync_records` 按集合保存无损行 | 包括大整数十进制字符串、二进制值显式 base64 标签 |
| 项目、待办、账单、提示词与版本 | 用户启用业务资料后按设备快照保存 | 不合并、覆盖其他设备的业务资料 |
| 本机凭据、日志原文、游标、配置、技能正文 | 本机 Profile | 不上传；可重建缓存不迁移 |

这是云端 MySQL 与本地离线库分工，不是把 MySQL 驱动伪装成同步 SQLite API。已有本机数据库不会被删掉或替换为空库；未连接账号、未执行同步的真实资料仍只在本机。云端快照是上传资料与查询来源，不会未经确认向其他设备回写业务资料。

项目与会话身份在上传前匿名化。任务、账单和提示词可能包含用户主动保存的内容，只在启用“同时同步业务资料”后上传。设置、供应商凭据及本机路径不随业务配置上传。

## 同步一致性与查询

本机在一致性读取事务中生成有界分页暂存，每页最多 256 条、约 1.5 MB，暂存结束后才联网。云端先写待提交快照，批次摘要保证同页重试幂等，全部页到齐才在事务中提升设备指针。中断保留上一次完整结果；重新开始会替代同设备尚未提交的上传，不改变已提交数据。

用量按来源和稳定消费编号跨设备去重；同一身份存在更正时选取最近提交的版本。云端总量保持 `complete-input-output` 口径，不把缓存或推理再加到完整总量；存在未知完整量时，总量返回 null 并另给已知部分。费用统一解析十进制与科学计数法。日汇总统一按上海日期。

连接池最多八个连接、等待队列最多 64，查询按账号、来源、时间及设备快照索引限定。管理后台的数据库行数来自 InnoDB 估算，容量来自 information_schema。运行图为实际 10 秒采样，最多保留当前进程最近 30 分钟，重启后重新开始；主机和容器历史由 1Panel 查看。

## 构建和部署

```powershell
npm ci --include=dev
npm run check:cloud
npm run build:cloud
```

`.runtime/cloud` 是云服务运行文件，`.runtime/cloud-ui` 是账号与管理页面。使用 `deploy/cloud/Dockerfile`、`compose.yaml` 部署时将它们分别放到部署目录的 `server` 与 `ui`，并在 server 运行 `npm install --package-lock-only --ignore-scripts` 生成独立云运行锁文件。Docker 只安装这份锁文件的运行依赖。

服务器使用稳定 `profile` 保存 MySQL 资料、TLS 证书、环境配置与备份；不得覆盖已有目标。Compose 使用 host 网络，但 MySQL 13306、MySQL X 13360、云服务 8787 都明确只绑定 127.0.0.1，数据库不开放公网。该布局避免依赖宿主机的 Docker bridge 转发策略，外部邮件使用宿主机正常出站通道。

MySQL 使用专用 CA、带 `localhost` 与 `127.0.0.1` SAN 的服务器证书，并开启 `require_secure_transport`。服务端设置 `MYSQL_SSL_CA=/run/lingxi-mysql-ca.pem`，校验 CA 与服务器身份。CA 私钥单独保存在受限目录，不放到应用容器；服务器私钥仅 MySQL 账户可读。

先从示例创建 `profile/cloud.env`，随机生成至少 32 字符的 `LINGXI_AUTH_SECRET`，配置应用专用 MySQL 用户。根口令与应用口令通过 `profile/compose.env` 注入 Compose，文件均 chmod 600，不提交 Git。

```sh
docker compose --env-file profile/compose.env up -d --build
curl http://127.0.0.1:8787/health
```

私有部署暂未配置 HTTPS 域名时使用 `NODE_ENV=development`、`LINGXI_CLOUD_ORIGIN=http://127.0.0.1:8787`，保持服务回环绑定，经 SSH 隧道访问：

```sh
ssh -N -L 8787:127.0.0.1:8787 root@你的服务器
```

浏览器打开 `http://127.0.0.1:8787/account`。这是本机回环 HTTP，数据通过 SSH 加密传输；不得把 development 配置直接开放公网。

配置正式域名后，设置 `NODE_ENV=production`、`LINGXI_CLOUD_ORIGIN=https://自己的域名`，由已有 OpenResty/1Panel 反向代理到 127.0.0.1:8787。只把实际代理地址加入 `LINGXI_TRUSTED_PROXIES`；代理必须覆盖而不是信任外部传入的 X-Forwarded-For。公开入口使用 HTTPS，注册真实邮件服务后复验。

## 管理员与恢复

管理入口为 `/admin`。固定用户名为 `Admin`，使用独立的 HttpOnly 会话。通过服务器受限环境变量 `LINGXI_ADMIN_PASSWORD_HASH` 配置与账号系统相同格式的 scrypt 密码哈希，服务重启后管理会话失效。部署凭据交付不得写入仓库。邮箱账号用于应用和设备接入。

后台支持账号状态、设备撤销和审计。账号存储分布基于同步记录 JSON 的存储字节数，包含历史快照。共享表、索引、页内空闲和额外开销无法按该口径归到用户，需与数据库页的物理容量分别阅读。

升级前对 MySQL 做一致性 `mysqldump --single-transaction`，同时保存当前 server/ui 和环境配置为一份受限恢复基线；备份不放公网。升级复用 profile，不运行 `down -v`。回滚先停止 cloud，再恢复上一份程序；涉及模式变更时从对应一致性备份恢复到新目录，核对账号与用量后再切换。完整本机 Profile 加密备份与云端数据库备份分别管理。

数据库查询与协议模拟通过不代表真实邮件送达或 Windows 安装升级验收；当前验证范围以当次交付报告为准。

## 启动登录与独立采集

未连接账号的应用启动进入登录／注册／验证码重置表单。已有本地 Profile 不改名、不覆盖；新设备在用户主动登录成功后创建本地 Profile 并完成设备授权。应用进入工作台前检查设备授权。用量监测使用当前账号已提交的云端快照。

应用通过本机后台向固定账号服务提交登录；密码仅用于本次请求，不写入 Profile。云端会话只在后台内存短暂用于授权此设备，随后退出，客户端只保存设备令牌。登录不自动上传；在“账号与同步”明确保存同步范围后启用。私有部署可在本机后台设置 LINGXI_ACCOUNT_ORIGIN，普通前端不能指定密码发往任意地址。

[设备接入指南](https://lingxi.ceeyuiooi.com/setup) 提供 Windows 客户端和 Linux/macOS 独立 CLI。CLI 需要 Node.js 24+ 和 npm；安装脚本校验版本化归档的 SHA-256，再安装锁定的运行依赖。程序位于 ~/.local/share/lingxi-collector/版本，资料固定在 ~/.lingxi/profile，可用 LINGXI_COLLECTOR_PROFILE 指定其他独立位置。

```sh
curl -fsSLo lingxi-install.sh https://lingxi.ceeyuiooi.com/install.sh
sh lingxi-install.sh
~/.local/bin/lingxi connect
~/.local/bin/lingxi run
```

connect 显示设备名称、设备码和网页链接，网页先预览名称再确认；授权并不开始上传。run 明确启用本机已检测来源的用量采集并每 30 分钟同步，终端关闭或 Ctrl+C 后停止，可交由用户自己的 systemd 等进程管理器运行。sync 采集上传一次；status 查询状态；disconnect 仅断开此设备。业务资料始终排除。客户端与 CLI 可绑定同一邮箱；不同设备凭据与 Profile 独立，云端按稳定来源身份去重。

账号服务通过已有 OpenResty 反向代理，80 跳转 HTTPS，使用 Let's Encrypt 证书与自动续期部署钩子；代理覆盖 X-Forwarded-For，本机后台仅信任 127.0.0.1。MySQL 与账号端口仍仅绑定回环。主站及邮件 DNS 记录保留。


HTTPS 由香港服务器上的 Certbot 使用 ACME HTTP-01 验证域名控制权，向 Let's Encrypt 申请。OpenResty 代理对外 HTTPS，Certbot 系统定时器续期，部署钩子更新 OpenResty 证书并重载。Cloudflare 提供 DNS 解析。证书颁发与备案、个人信息处理义务分别核查。

发布前结合实际运营主体、服务地区和留存策略审查个人信息告知、权利申请和适用的数据跨境要求。应用内的说明记录已实现的数据流程与上传选项。运营者联系方式及对外承诺由维护者按真实运营情况补齐。参考[《个人信息保护法》](https://www.cac.gov.cn/2021-08/20/c_1631050028355286.htm)和[《网络数据安全管理条例》](https://www.cac.gov.cn/2024-09/30/c_1729384452307680.htm)。
