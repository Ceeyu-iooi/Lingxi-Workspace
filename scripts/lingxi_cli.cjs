'use strict';
// CLI-Anything style: discoverable verbs, bounded machine-readable output,
// and the same running application backend as the UI (no parallel database).
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const commands = [
  ['status', '查看运行状态'],
  ['tasks list [--limit N] [--offset N]', '列出待办'],
  ['tasks create --title TEXT', '新建待办'],
  ['tasks complete ID', '完成待办'],
  ['tasks reopen ID', '重新打开待办'],
  ['skills list [--limit N] [--offset N]', '列出技能名称'],
];
class CliError extends Error {
  constructor(code, message, exit = 1) { super(message); this.code = code; this.exit = exit; }
}
const usage = () => new CliError('INVALID_ARGUMENT', '参数有误，请运行 --help。', 2);
const offline = () => new CliError('INSTANCE_UNAVAILABLE', '未找到对应的运行实例，请先启动灵犀。');
const clean = text => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ');
function parse(argv) {
  let json = false;
  const args = [];
  for(let i = 0; i < argv.length; i++) {
    if(argv[i] === '--title' && i + 1 < argv.length) { args.push(argv[i], argv[++i]); continue; }
    if(argv[i] === '--json') { if(json) throw usage(); json = true; } else args.push(argv[i]);
  }
  if(!args.length || (args.length === 1 && ['help','--help','-h'].includes(args[0]))) return {json, verb:'help'};
  if(args.length === 1 && args[0] === 'status') return {json, verb:'status'};
  const [group, action, ...rest] = args;
  if(['skills','tasks'].includes(group) && action === 'list') {
    const params = new Map();
    for(let i=0; i<rest.length; i+=2) {
      const [key,raw] = rest.slice(i,i+2), n = Number(raw);
      if(!['--limit','--offset'].includes(key) || params.has(key) || !/^\d{1,7}$/.test(raw || '') ||
        (key === '--limit' ? n < 1 || n > 100 : n > 1000000)) throw usage();
      params.set(key,n);
    }
    return {json, verb:group+'-list', limit:params.get('--limit') ?? 25, offset:params.get('--offset') ?? 0};
  }
  if(group === 'tasks' && action === 'create' && rest.length === 2 && rest[0] === '--title') {
    const title = rest[1].trim();
    if(!title || title.length > 300 || clean(title)!==title) throw usage();
    return {json, verb:'task-create', title};
  }
  if(group === 'tasks' && ['complete','reopen'].includes(action) && rest.length === 1 && /^[0-9a-f]{32}$/.test(rest[0]))
    return {json, verb:'task-state', id:rest[0], done:action === 'complete'};
  throw usage();
}

function descriptor(file) {
  const info = fs.lstatSync(file, {throwIfNoEntry:false});
  if(!info?.isFile() || info.size > 4096) throw offline();
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function verifyTarget(target) {
  if(!target || !/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.test(target.origin) ||
    Number(target.origin.split(':').pop())>65535 || !Number.isSafeInteger(target.pid) || target.pid < 1 ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(target.serviceId)) throw offline();
  return target;
}
function request(target, route, body) {
  const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
  return new Promise((resolve,reject) => {
    // No cookies, proxy settings, redirects or caller-provided URL/HTTP verb.
    const req = http.request({
      hostname:'127.0.0.1', port:Number(target.origin.split(':').pop()), path:route,
      method:data ? 'POST' : 'GET', agent:false, signal:AbortSignal.timeout(6000),
      headers:{'Accept':'application/json', 'x-lingxi-expected-service':target.serviceId,
        ...(data ? {'Content-Type':'application/json','Content-Length':data.length} : {})},
    }, res => {
      const code=res.statusCode;
      if(code!==200) {
        res.destroy();
        reject(new CliError(code===409?'CONFLICT':code===403?'FORBIDDEN':'REQUEST_REFUSED',
          code===409?'实例已切换、资料未就绪或正在备份。':code===403?'当前实例拒绝访问。':'请求未完成（HTTP '+code+'）。'));
        return;
      }
      if(!/^application\/json\b/i.test(res.headers['content-type']||'')) {res.destroy();reject(offline());return;}
      let length=0; const chunks=[];
      res.on('error',()=>reject(offline()));
      res.on('data',chunk=>{
        if((length+=chunk.length)>256*1024){res.destroy();reject(new CliError('RESPONSE_LIMIT','响应过大，请缩小分页。'));return;}
        chunks.push(chunk);
      });
      res.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(offline());}});
    });
    req.on('error',()=>reject(offline())); req.end(data);
  });
}
function plain(data) {
  if(data.commands) return ['灵犀 CLI  ·  --json 输出结构化结果', ...data.commands.map(c=>c.usage+'  '+c.description)].join('\n');
  if(data.version) return '灵犀 '+clean(data.version)+' · '+(data.desktop?'桌面':'网页')+' · '+(data.profileReady?'资料已就绪':'未创建资料');
  if(data.items) return ['共 '+data.total+' 项；本页 '+data.items.length+' 项', ...data.items.map(r => [r.id,'done' in r ? (r.done?'[完成]':'[待办]'):'',r.title].filter(Boolean).map(clean).join('  '))].join('\n');
  return [data.id,data.done?'[完成]':'[待办]',data.title].map(clean).join('  ');
}
async function run(argv, options = {}) {
  const out = options.out || (s=>fs.writeSync(1,s+'\n'));
  const err = options.err || (s=>fs.writeSync(2,s+'\n'));
  let json = argv.includes('--json');
  try {
    const a=parse(argv); json=a.json;
    let result;
    if(a.verb==='help') result={commands:commands.map(([usage,description])=>({usage,description})), flags:['--help','--json'],apiVersion:1};
    else {
      let target; try{target=verifyTarget(descriptor(options.locate ? options.locate() : path.resolve(__dirname, '../.runtime/web-cli.json')));}catch{throw offline();}
      const runtime=await request(target,'/api/runtime');
      if(runtime.backend!=='node-typescript' || runtime.pid!==target.pid || runtime.serviceId!==target.serviceId) throw offline();
      if(a.verb==='status') result={version:runtime.version, desktop:runtime.desktop===true, profileReady:!!runtime.profileId};
      else if(a.verb.endsWith('-list')) {
        const resource=a.verb.split('-')[0];
        result=await request(target,'/api/cli/'+resource+'?limit='+a.limit+'&offset='+a.offset);
      } else {
        const row=a.verb==='task-create' ? await request(target,'/api/tasks',{title:a.title}) :
          await request(target,'/api/tasks/'+a.id,{done:a.done});
        result={id:row.task.id,title:row.task.title,done:row.task.done};
      }
    }
    out(json ? JSON.stringify({ok:true,data:result}) : plain(result));
    return 0;
  } catch(e) {
    const problem=e instanceof CliError ? e : new CliError('COMMAND_FAILED','命令未完成。');
    err(json ? JSON.stringify({ok:false,error:{code:problem.code,message:problem.message}}) : problem.message);
    return problem.exit;
  }
}
module.exports={run};
if(require.main===module) run(process.argv.slice(2)).then(code=>{process.exitCode=code;});
