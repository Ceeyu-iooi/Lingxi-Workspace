#!/usr/bin/env node
// Standalone, headless collector. Its Profile is separate from the desktop app.

import { homedir, hostname } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const command = process.argv[2] || "help";
if (!['connect','run','sync','status','disconnect'].includes(command)) {
  console.log('Lingxi collector (Node.js 24+)\n  node collector.mjs connect  生成设备码并连接账号\n  node collector.mjs run      持续采集，每 30 分钟同步\n  node collector.mjs sync     采集并同步一次\n  node collector.mjs status   查看连接状态\n  node collector.mjs disconnect 断开连接\n资料目录：LINGXI_COLLECTOR_PROFILE 或 ~/.lingxi/profile');
  process.exit(command === 'help' ? 0 : 1);
}
if(Number(process.versions.node.split('.')[0]) < 24) throw Error('请安装 Node.js 24 或更新版本');
const profilePath = resolve(process.env.LINGXI_COLLECTOR_PROFILE || join(homedir(),'.lingxi','profile'));
const { startServer } = await import("./server/main.mjs");
const { app, profile } = await startServer({root,profile:profilePath,port:0,host:'127.0.0.1',assets:join(root,'static')});
let closing = false;
const close = async () => { if(closing) return; closing=true; await app.close(); };
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>void close());
async function call(url, payload) {
  const response = await app.inject({method:payload === undefined?'GET':'POST',url,headers:{host:'localhost'},...(payload===undefined?{}:{payload})});
  const result=response.json();if(response.statusCode >= 400) throw Error(result.error || '操作失败');return result;
}
try {
  if(!profile.meta) {
    if(command !== 'connect') throw Error('尚未连接，请先运行 connect');
    await call('/api/profile/create',{username:[...hostname()].slice(0,30).join('')});
  }
  if(command === 'connect') {
    const current=await call('/api/cloud/status');if(current.connected) throw Error('已连接 '+current.accountEmail+'，切换账号前请先 disconnect');
    const grant=await call('/api/cloud/pair',{origin:process.env.LINGXI_ACCOUNT_ORIGIN || 'https://lingxi.ceeyuiooi.com'});
    console.log('在浏览器打开 '+grant.verification_uri+'?user_code='+encodeURIComponent(grant.user_code));
    console.log('核对设备：'+hostname()+'\n设备码：'+grant.user_code+'\n授权前不会上传用量。');
    const deadline=Date.now()+grant.expires_in*1000;let linked=false;
    while(Date.now()<deadline && !closing) {
      await new Promise(r=>setTimeout(r,grant.interval*1000));if(closing) break;
      const result=await call('/api/cloud/poll',{});
      if(!result.pending) {console.log('已连接 '+result.accountEmail+'。运行 run 开始持续采集同步，或 sync 同步一次。');linked=true;break;}
    }
    if(!linked && !closing) throw Error('设备码已过期，请重新运行 connect');
  } else if(command==='disconnect') console.log(await call('/api/cloud/disconnect',{}));
  else if(command==='status') console.log(await call('/api/cloud/status'));
  else {
    const state=await call('/api/cloud/status');if(!state.connected) throw Error('请先运行 connect 完成设备授权');
    // Explicit run/sync is consent to collect usage only; never business documents.
    await call('/api/cloud/config',{enabled:command==='run',includeBusiness:false});
    let collecting=false;
    const collect=async()=>{if(collecting||closing)return;collecting=true;try{const result=await call('/api/control');const scopes=['codex','zcode','dsh','claude','copilot','opencode','antigravity'];const enabled=Object.fromEntries(scopes.filter(scope=>result.localAgentStatus?.[scope]?.detected).map(scope=>[scope+'Enabled',true]));if(Object.keys(enabled).length)await call('/api/control/config',enabled);for(const scope of scopes){if(enabled[scope+'Enabled']){try{await call(scope==='codex'?'/api/usage/sync':'/api/usage/'+scope+'/sync',{});}catch(e){console.error(scope+': '+e.message);}}}console.log(await call('/api/cloud/sync',{}));}finally{collecting=false;}};
    await collect();
    if(command==='run') {console.log('采集同步运行中；Ctrl+C 停止。');await new Promise(r=>{for(const signal of ['SIGINT','SIGTERM'])process.once(signal,r);});}
  }
} catch(error) {console.error(error.message);process.exitCode=1;}
finally {await close();}
