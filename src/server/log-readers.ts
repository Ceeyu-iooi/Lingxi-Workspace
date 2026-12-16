import {
  createReadStream,
  openSync,
  readSync,
  closeSync,
  statSync,
  readdirSync,
  realpathSync,
} from "node:fs";
import { join, relative, isAbsolute, sep } from "node:path";
import { open } from "node:fs/promises";
import { zstdDecompressSync, createZstdDecompress, constants } from "node:zlib";
import { Readable } from "node:stream";
import { parseExact } from "./profile.ts";

// Node's Zstandard decoder stops at the first frame. Read the framing (RFC
// 8878) separately so each complete frame is decoded once, without rescanning
// partial input or retaining the entire transcript in memory.
async function* zstdFrames(file: string, maxBytes: number) {
  const handle = await open(file, "r");
  let offset = 0, decoded = 0, frames = 0;
  const read = async (length: number, eof = false) => {
    const result = Buffer.allocUnsafe(length);
    let filled = 0;
    while (filled < length) {
      const { bytesRead } = await handle.read(result, filled, length - filled, offset);
      if (!bytesRead) {
        if (!filled && eof) return null;
        throw new Error("Harness 压缩帧尚未写完或已截断");
      }
      offset += bytesRead; filled += bytesRead;
    }
    return result;
  };
  try {
    for (;;) {
      const magic = await read(4, true);
      if (!magic) break;
      const number = magic.readUInt32LE();
      if ((number >>> 4) === (0x184d2a50 >>> 4)) {
        const size = (await read(4))!.readUInt32LE();
        if (offset + size > (await handle.stat()).size) throw new Error("Harness 元数据帧已截断");
        offset += size;
        continue;
      }
      if (number !== 0xfd2fb528) throw new Error("Harness 压缩帧标识不正确");
      const descriptor = (await read(1))!, flags = descriptor[0];
      if (flags & 8) throw new Error("Harness 压缩帧使用不支持的格式");
      const single = !!(flags & 32), contentFlag = flags >>> 6;
      const headerSize = (single ? 0 : 1) + [0, 1, 2, 4][flags & 3] + (contentFlag ? [0, 2, 4, 8][contentFlag] : single ? 1 : 0);
      const parts: Buffer[] = [magic, descriptor];
      if (headerSize) parts.push((await read(headerSize))!);
      let frameBytes = 5 + headerSize;
      for (;;) {
        const block = (await read(3))!, value = block.readUIntLE(0, 3);
        const type = (value >>> 1) & 3, size = value >>> 3;
        if (type === 3 || size > 131072) throw new Error("Harness 压缩块不正确");
        const physicalSize = type === 1 ? 1 : size;
        frameBytes += 3 + physicalSize;
        if (frameBytes > 128 * 1024 * 1024) throw new Error("Harness 压缩帧超过读取限制");
        parts.push(block);
        if (physicalSize) parts.push((await read(physicalSize))!);
        if (value & 1) break;
      }
      if (flags & 4) parts.push((await read(4))!);
      const remaining = maxBytes - decoded;
      if (remaining <= 0) throw new Error("解压或读取数据超过单次限制");
      const output = zstdDecompressSync(Buffer.concat(parts), {
        maxOutputLength: Math.min(remaining, 64 * 1024 * 1024),
        params: { [constants.ZSTD_d_windowLogMax]: 26 },
      });
      decoded += output.length;
      yield output;
      if (++frames % 32 === 0) await new Promise<void>(resolve => setImmediate(resolve));
    }
  } finally { await handle.close(); }
}

// Codex archives can contain very large frames. Decode each frame as a stream
// so their chat content is never materialized in memory or written to disk.
async function* codexZstdFrames(file: string, maxBytes: number) {
  const handle = await open(file, "r");
  let offset = 0, decoded = 0;
  const read = async (length: number, eof = false): Promise<Buffer | null> => {
    const result = Buffer.allocUnsafe(length);
    let filled = 0;
    while (filled < length) {
      const {bytesRead} = await handle.read(result, filled, length - filled, offset);
      if (!bytesRead) {
        if (!filled && eof) return null;
        throw new Error("Codex 压缩帧已截断");
      }
      offset += bytesRead; filled += bytesRead;
    }
    return result;
  };
  try {
    for (;;) {
      const magic = await read(4, true);
      if (!magic) break;
      const number = magic.readUInt32LE();
      if ((number >>> 4) === (0x184d2a50 >>> 4)) {
        const size = (await read(4))!.readUInt32LE();
        if (offset + size > (await handle.stat()).size) throw new Error("Codex 元数据帧已截断");
        offset += size;
        continue;
      }
      if (number !== 0xfd2fb528) throw new Error("Codex 压缩帧标识不正确");
      async function* frame() {
        yield magic!;
        const descriptor = (await read(1))!, flags = descriptor[0];
        if (flags & 8) throw new Error("Codex 压缩帧使用不支持的格式");
        yield descriptor;
        const single = !!(flags & 32), contentFlag = flags >>> 6;
        const headerSize = (single ? 0 : 1) + [0, 1, 2, 4][flags & 3] + (contentFlag ? [0, 2, 4, 8][contentFlag] : single ? 1 : 0);
        if (headerSize) yield (await read(headerSize))!;
        for (;;) {
          const block = (await read(3))!, value = block.readUIntLE(0, 3);
          const type = (value >>> 1) & 3, size = value >>> 3;
          if (type === 3 || size > 131072) throw new Error("Codex 压缩块不正确");
          yield block;
          const physicalSize = type === 1 ? 1 : size;
          if (physicalSize) yield (await read(physicalSize))!;
          if (value & 1) break;
        }
        if (flags & 4) yield (await read(4))!;
      }
      const input = Readable.from(frame()), decoder = createZstdDecompress({params:{[constants.ZSTD_d_windowLogMax]:27}});
      input.on("error", error => decoder.destroy(error));
      input.pipe(decoder);
      try {
        for await (const chunk of decoder) {
          decoded += chunk.length;
          if (decoded > maxBytes) throw new Error("解压或读取数据超过单次限制");
          yield chunk as Buffer;
        }
      } finally {input.destroy(); decoder.destroy();}
    }
  } finally {await handle.close();}
}

export async function* records(
  file: string,
  options: {
    compressed?: boolean;
    maxBytes?: number;
    allowLargeResponse?: boolean;
    state?: { offset: number };
    start?: number;
    end?: number;
    onChunk?: (chunk: Buffer) => void;
    stopAfterLine?: () => boolean;
    codexUsageOnly?: boolean;
    onCodexSkillMessage?: (row: Record<string, any>) => void;
  } = {},
) {
  let stream: any;
  if (options.compressed) {
    if (!options.codexUsageOnly && statSync(file).size > 128 * 1024 * 1024)
      throw new Error("Harness 压缩文件超过单次限制");
    const fd = openSync(file, "r"),
      magic = Buffer.alloc(4);
    try {
      readSync(fd, magic, 0, 4, 0);
    } finally {
      closeSync(fd);
    }
    if (magic.readUInt32LE() === 0xfd2fb528 || (magic.readUInt32LE() >>> 4) === (0x184d2a50 >>> 4)) {
      stream = options.codexUsageOnly
        ? codexZstdFrames(file, options.maxBytes ?? Infinity)
        : zstdFrames(file, options.maxBytes ?? 256 * 1024 * 1024);
    } else if (options.codexUsageOnly) {
      throw new Error("Codex 压缩文件标识不正确");
    }
  }
  stream ??= createReadStream(file, { start: options.start ?? 0, end:options.end, highWaterMark: (options.codexUsageOnly ? 1024 : 128) * 1024 });
  let chunks: Buffer[] = [],
    length = 0,
    total = 0,
    skipping = false,
    offset = options.start ?? 0;
  // Codex's canonical envelope identifies chat-only response items before
  // their potentially huge payload. Noncanonical ordering falls back to JSON.
  const chatOnly = (parts:Buffer[], complete = false) => {
    const first=parts[0];
    let text:string;
    if(parts.length===1||first.length>=384)text=first.toString('utf8',0,Math.min(first.length,384));
    else {
    let remaining=384;const head:Buffer[]=[];
    for(const part of parts){if(!remaining)break;const n=Math.min(remaining,part.length);head.push(part.subarray(0,n));remaining-=n;}
    text=Buffer.concat(head).toString('utf8');
    }
    // Newer Codex logs put scalar envelope metadata (for example ordinal)
    // between timestamp and type. Never classify a nested type as the envelope.
    const scalar='(?:"(?:[^"\\\\]|\\\\.)*"|-?\\d+(?:\\.\\d+)?|true|false|null)';
    const envelope=new RegExp('^\\s*\\{\\s*(?:"(?:[^"\\\\]|\\\\.)+"\\s*:\\s*'+scalar+'\\s*,\\s*)*?"type"\\s*:\\s*"([^"\\\\]+)"\\s*,\\s*"payload"\\s*:').exec(text);
    if(!envelope)return false;
    if (envelope[1] === "response_item" && options.onCodexSkillMessage) {
      // Do not decode ordinary user messages, tool output or artwork. A skill
      // block's positional metadata can follow the content, across chunks.
      const payload = text.slice(envelope[0].length);
      const kind = /^\s*\{\s*"type"\s*:\s*"([^"\\]+)"/.exec(payload);
      if (kind && kind[1] !== "message") return true;
      if (!complete) return length > 8 * 1024 * 1024;
      if (length > 8 * 1024 * 1024) return true;
      const line = parts.length === 1 ? first : Buffer.concat(parts);
      return !line.includes('"skills.selected_skill_instructions"') &&
        !(line.includes("<skill>") && line.includes('"content_item_metadata"'));
    }
    if(!['session_meta','turn_context','event_msg','token_usage_record'].includes(envelope[1]))return true;
    if(envelope[1]!=='event_msg')return false;
    const kind=/^\s*\{\s*"type"\s*:\s*"([^"\\]+)"\s*[,}]/.exec(text.slice(envelope[0].length));
    return !!kind&&!['token_count','thread_settings_applied','task_started','turn_started','task_complete','task_completed','turn_completed','turn_aborted'].includes(kind[1]);
  };
  try {
    // A compressed cursor is an uncompressed, whole-line position inside
    // an unchanged archive, never a seek to the middle of a Zstandard frame.
    let skip = options.compressed ? options.start ?? 0 : 0;
    for await (let chunk of stream as AsyncIterable<Buffer>) {
      total += chunk.length;
      if (total > (options.maxBytes ?? Infinity))
        throw new Error("解压或读取数据超过单次限制");
      if (skip) {
        const bytes = Math.min(skip,chunk.length);
        skip -= bytes;
        if (bytes===chunk.length) continue;
        chunk = chunk.subarray(bytes);
      }
      let start = 0;
      for (let i = chunk.indexOf(10); i !== -1; i = chunk.indexOf(10, i + 1)) {
          const part = chunk.subarray(start, i);
          offset += part.length + 1;
          if (!skipping) {
            chunks.push(part);
            length += part.length;
            if(options.codexUsageOnly&&chatOnly(chunks,true))skipping=true;
            if(!skipping){
            if (length > 8 * 1024 * 1024)
              throw new Error("单条用量或元数据记录超过 8 MB");
            const line = (chunks.length===1?chunks[0]:Buffer.concat(chunks)).toString("utf8").trim();
            if (line) {
              try {
                if (options.codexUsageOnly) {
                  // Inspect only record kind using the native parser. Exact-number
                  // revival remains mandatory for every retained usage record.
                  const header = JSON.parse(line);
                  if (header?.type === "response_item") options.onCodexSkillMessage?.(header);
                  else if (['session_meta','turn_context'].includes(header?.type) || header?.type==='event_msg' && ['thread_settings_applied','task_started','turn_started','task_complete','task_completed','turn_completed','turn_aborted'].includes(header.payload?.type)) yield header;
                  else if (header?.type === 'token_usage_record' || header?.type === 'event_msg' && header.payload?.type === 'token_count') {
                    // Any unsafe integer must have at least sixteen digits.
                    // False positives inside strings only use the exact fallback.
                    yield /\d{16,}/.test(line) ? parseExact(line) : header;
                  }
                } else yield parseExact(line);
              } catch (error) {
                if (
                  /"(?:token_count|token_usage_record)"/.test(line.slice(0, 500)) ||
                  !options.allowLargeResponse
                )
                  throw new Error("用量记录 JSON 损坏");
              }
            }
            }
          }
          if (options.state) options.state.offset = offset;
          if (options.stopAfterLine?.()) {
            options.onChunk?.(chunk.subarray(0,i+1));
            return;
          }
          chunks = [];
          length = 0;
          skipping = false;
          start = i + 1;
        }
      if (start < chunk.length) {
        const part = chunk.subarray(start);
        offset += part.length;
        if (!skipping) {
          chunks.push(part);
          length += part.length;
          if(options.codexUsageOnly&&length>=128&&chatOnly(chunks)){skipping=true;chunks=[];length=0;}
          if (length > 8 * 1024 * 1024) {
            const head = Buffer.concat(chunks)
              .subarray(0, 2048)
              .toString("utf8");
            if (
              options.allowLargeResponse &&
              /"type"\s*:\s*"response_item"/.test(head)
            ) {
              skipping = true;
              chunks = [];
              length = 0;
            } else throw new Error("单条用量或元数据记录超过 8 MB");
          }
        }
      }
      options.onChunk?.(chunk);
    }
    if(skip) throw Error("压缩日志在读取时被截断");
  } finally {
    stream.destroy?.();
  }
}
export async function listFiles(
  root: string,
  match: (name: string) => boolean,
  limit = 50000,
) {
  const canonical = realpathSync(root),
    files: string[] = [],
    seen = new Set<string>();
  const walk = async (path: string, depth: number) => {
    if (depth > 30 || files.length >= limit) return;
    let real: string;
    try {
      real = realpathSync(path);
    } catch {
      return;
    }
    const rel = relative(canonical, real);
    if (
      rel === ".." ||
      rel.startsWith(".." + sep) ||
      isAbsolute(rel) ||
      seen.has(real)
    )
      return;
    seen.add(real);
    let children: ReturnType<typeof readdirSync>;
    try {
      children = readdirSync(real, { withFileTypes: true }) as any;
    } catch {
      return;
    }
    for (const child of children as any[]) {
      if (child.isDirectory() && !["node_modules", ".git"].includes(child.name))
        await walk(join(real, child.name), depth + 1);
      else if (child.isFile() && match(child.name))
        files.push(realpathSync(join(real, child.name)));
    }
    if (seen.size % 100 === 0) await new Promise<void>((r) => setImmediate(r));
  };
  await walk(canonical, 0);
  return files.sort();
}
