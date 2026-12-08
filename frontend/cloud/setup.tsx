import React, {useState} from "react";
import {PageFrame} from "./ui";
export function SetupGuide(){
 const [copied,setCopied]=useState(false),[error,setError]=useState("");
 const command='curl -fsSLo lingxi-install.sh https://lingxi.ceeyuiooi.com/install.sh && sh lingxi-install.sh';
 return <PageFrame><div className="cloud-heading-row"><div><h1>连接你的设备</h1><p className="muted">每台设备独立采集，通过设备码连接同一个账号</p></div><a href="/account">我的账号</a></div>
 <div className="cloud-split"><section className="cloud-panel"><h2>使用客户端</h2><p>安装灵犀工作坊，启动后注册或登录。在“账号与同步”选择上传范围，再开启自动同步。</p><a href="https://github.com/Ceeyu-iooi/Lingxi-Workspace/releases">下载 Windows 客户端 ↗</a><p className="muted">已有本地资料会保留。对话原文、凭据和本机路径不会上传。</p></section>
 <section className="cloud-panel"><h2>使用命令行采集</h2><p>适用于 Linux、macOS，需先安装 Node.js 24 或更新版本、npm 与 curl。</p><pre className="cloud-command"><code>{command}</code></pre><button onClick={()=>{void navigator.clipboard.writeText(command).then(()=>setCopied(true)).catch(()=>setError('复制失败，请手动选择并复制命令'));}}>{copied?'已复制':'复制安装命令'}</button>{error&&<p role="alert">{error}</p>}<ol className="cloud-flow"><li>安装完成后运行 <code>~/.local/bin/lingxi connect</code></li><li>打开命令显示的链接，登录并核对设备名称和设备码</li><li>授权后运行 <code>~/.local/bin/lingxi run</code> 持续采集并同步</li></ol><p className="muted">run 在终端持续运行，Ctrl+C 停止；可交给你自己的进程管理器。用 status 查看状态，sync 同步一次，disconnect 断开。命令行采集使用独立本地资料目录 ~/.lingxi/profile，不包含业务资料。</p></section></div></PageFrame>;
}
