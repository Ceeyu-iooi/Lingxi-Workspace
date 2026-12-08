const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {requiredPackages}=require('./bundle_backend.cjs');
const root=path.resolve(__dirname,'..'),dest=path.join(root,'.runtime/collector');
async function main(){
  if(fs.existsSync(dest)) {
    const marker=path.join(dest,'.collector-stage');
    if(fs.realpathSync(dest)!==dest || !fs.existsSync(marker) || fs.readFileSync(marker,'utf8')!=='lingxi-collector-stage' || fs.existsSync(path.join(dest,'profile')))throw Error('Existing directory is not verified collector staging');
    fs.rmSync(dest,{recursive:true});
  }
  fs.mkdirSync(path.join(dest,'server'),{recursive:true});fs.mkdirSync(path.join(dest,'static'));
  fs.writeFileSync(path.join(dest,'.collector-stage'),'lingxi-collector-stage');
  for(const file of fs.readdirSync(path.join(root,'.runtime/server')))if(file.endsWith('.mjs'))fs.copyFileSync(path.join(root,'.runtime/server',file),path.join(dest,'server',file));
  for(const file of ['VERSION','LICENSE','THIRD_PARTY_NOTICES.md'])fs.copyFileSync(path.join(root,file),path.join(dest,file));
  fs.copyFileSync(path.join(root,'scripts/collector.mjs'),path.join(dest,'collector.mjs'));
  const deps=await requiredPackages(['src/server/main.ts','src/server/codex-reader-worker.ts','src/server/avatar-worker.ts','src/server/cloud-snapshot-worker.ts']);
  const dependencies=Object.fromEntries(deps.map(name=>[name,JSON.parse(fs.readFileSync(path.join(root,'node_modules',name,'package.json'),'utf8')).version]));
  const notices=[],visited=new Set();
  function license(name,parent=root){const paths=require('node:module').createRequire(path.join(parent,'package.json')).resolve.paths(name)||[];const dir=paths.map(p=>path.join(p,name)).find(p=>fs.existsSync(path.join(p,'package.json')));if(!dir||visited.has(dir))return;visited.add(dir);const info=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));for(const file of fs.readdirSync(dir))if(/^(LICENSE|LICENCE|COPYING)(\.|$)/i.test(file)&&fs.statSync(path.join(dir,file)).isFile())notices.push(info.name+' '+info.version+'\n'+fs.readFileSync(path.join(dir,file),'utf8'));for(const dependency of Object.keys(info.dependencies||{}))license(dependency,dir);}
  for(const name of [...deps,...require('./package_manifest.cjs').backendInline])license(name);
  fs.writeFileSync(path.join(dest,'THIRD_PARTY_LICENSES.txt'),notices.join('\n\n----------------\n\n'));
  fs.writeFileSync(path.join(dest,'package.json'),JSON.stringify({name:'lingxi-collector',private:true,version:fs.readFileSync(path.join(root,'VERSION'),'utf8').trim(),type:'module',engines:{node:'>=24'},dependencies},null,2));
  const result=spawnSync(process.platform==='win32'?'npm.cmd':'npm',['install','--package-lock-only','--omit=dev','--ignore-scripts'],{cwd:dest,stdio:'inherit',shell:process.platform==='win32'});if(result.status!==0)throw Error('Collector lockfile generation failed');
  console.log('Standalone collector staged with '+deps.length+' pinned runtime dependencies');
  const version=fs.readFileSync(path.join(root,'VERSION'),'utf8').trim();
  const tar=path.join(root,'.runtime/collector.tar.gz');
  const packed=spawnSync('tar',['-czf',tar,'--exclude=node_modules','-C',dest,'.'],{stdio:'inherit'});if(packed.status!==0)throw Error('Collector archive failed');
  const sha=require('node:crypto').createHash('sha256').update(fs.readFileSync(tar)).digest('hex');
  fs.writeFileSync(path.join(root,'.runtime/collector.sha256'),sha+'  collector.tar.gz\n');
  fs.writeFileSync(path.join(root,'.runtime/collector-install.sh'),fs.readFileSync(path.join(root,'deploy/cloud/install.sh'),'utf8').replaceAll('__LINGXI_VERSION__',version));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
