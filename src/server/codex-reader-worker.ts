import {parentPort} from 'node:worker_threads';
import {readCodexJob, type CodexJob} from './codex-reader.ts';

// The parent sends only one file at a time and awaits its result before reuse.
parentPort!.on('message',async (job:CodexJob) => {
  parentPort!.postMessage(await readCodexJob(job));
});
