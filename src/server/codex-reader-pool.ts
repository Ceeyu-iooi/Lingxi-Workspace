import {Worker} from 'node:worker_threads';
import {existsSync,statSync} from 'node:fs';
import {readCodexJob, type CodexJob} from './codex-reader.ts';
type Parsed=Awaited<ReturnType<typeof readCodexJob>>;

// Preserve the scan order even when a worker finishes early. A reader may
// retain only one result; it receives no next file until the consumer resumes.
export async function* parseCodexBatch(jobs:CodexJob[]):AsyncGenerator<Parsed> {
  const compiled=new URL('./codex-reader-worker.mjs',import.meta.url);
  const bytes=jobs.reduce((sum,job)=>sum+Number(statSync(job.path,{throwIfNoEntry:false})?.size||0),0);
  if(jobs.length<4 || bytes<32*1024*1024 || !existsSync(compiled)){
    for(const job of jobs) yield await readCodexJob(job);
    return;
  }
  const workers: Worker[]=[];
  const run=(worker:Worker,job:CodexJob)=>new Promise<Parsed>((resolve,reject)=>{
    const clean=()=>{
      worker.off('message',done);
      worker.off('error',fail);
      worker.off('exit',exit);
    };
    const done=(result:Parsed)=>{clean();resolve(result);};
    const fail=(error:Error)=>{clean();reject(error);};
    const exit=(code:number)=>fail(Error('Codex只读解析未完成（'+code+'）'));
    worker.once('message',done);
    worker.once('error',fail);
    worker.once('exit',exit);
    worker.postMessage(job);
  });
  try {
    for(let i=0;i<2;i++)workers.push(new Worker(compiled,{resourceLimits:{maxOldGenerationSizeMb:128}}));
    for(let i=0;i<jobs.length;i+=workers.length){
      const pair=jobs.slice(i,i+workers.length);
      yield* await Promise.all(pair.map((job,index)=>run(workers[index],job)));
    }
  } finally {
    await Promise.all(workers.map(worker=>worker.terminate()));
  }
}
