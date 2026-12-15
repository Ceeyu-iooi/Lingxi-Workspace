import { lstatSync, opendirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

const labels = {
  databases: "数据库",
  backups: "备份",
  browser: "浏览器资料",
  updates: "更新安装包",
  logs: "日志与崩溃记录",
  other: "其他资料",
};
const workbench = "data/storage/workbench.sqlite";
const databaseFile = /\.(db|sqlite|sqlite3)(-wal|-shm)?$/i;
const browserCache = /^browser\/(Cache|Code Cache|GPUCache)\//;

function reserved(name: string) {
  if (name.startsWith("backups/") || name.startsWith("data/storage/recovery/"))
    return "backups";
  if (name.startsWith("browser/")) return "browser";
  if (name.startsWith("updates/")) return "updates";
  if (name.startsWith("logs/") || name.startsWith("runtime/crashes/"))
    return "logs";
}

// 只读取目录项和文件长度。按固定批次枚举，不保留路径清单或打开文件内容。
// 跳过链接、过深的目录及扫描时被移动的文件；调用方不得把部分结果描述成完整核验。
export function scanFileSizes(
  root: string,
  record: (name: string, bytes: number) => void,
  include: (name: string, directory: boolean) => boolean = () => true,
) {
  if (!isAbsolute(root) || root !== resolve(root) || dirname(root) === root)
    throw Error("需要已规范化的非根目录");
  let incomplete = false;
  function visit(directory: string, prefix: string, depth: number) {
    if (depth > 64) {
      incomplete = true;
      return;
    }
    const dir = opendirSync(directory, { bufferSize: 64 });
    try {
      for (let entry; (entry = dir.readSync()); ) {
        if (entry.isSymbolicLink()) {
          incomplete = true;
          continue;
        }
        const name = prefix + entry.name;
        if (!include(name, entry.isDirectory())) continue;
        const path = join(directory, entry.name);
        try {
          const stat = lstatSync(path);
          if (stat.isDirectory() && entry.isDirectory())
            visit(path, name + "/", depth + 1);
          else if (stat.isFile() && entry.isFile()) record(name, stat.size);
          else incomplete = true;
        } catch {
          incomplete = true;
        }
      }
    } finally {
      dir.closeSync();
    }
  }
  try {
    // 由外向内验证，不能先通过指向外部的父目录解析子项。
    const ancestors: string[] = [];
    for (let dir = root; dirname(dir) !== dir; dir = dirname(dir))
      ancestors.push(dir);
    for (const dir of ancestors.reverse()) {
      if (!lstatSync(dir).isDirectory()) return false;
    }
    visit(root, "", 0);
  } catch {
    incomplete = true;
  }
  return !incomplete;
}

// 两个接口使用同一分类规则。只查库大小时不进入备份、浏览器、更新与日志树，
// 也不查询证据或计价数据。每次现查，不跨请求缓存 WAL 大小。
export function profileFileSizes(root: string, databaseOnly = false) {
  const totals = { databases: 0, backups: 0, browser: 0, updates: 0, logs: 0, other: 0 };
  let businessBytes = 0, browserCacheBytes = 0, usageDatabaseBytes = 0, usageWalBytes = 0;
  let databaseFound = false;
  const complete = scanFileSizes(
    root,
    (name, bytes) => {
      const category = reserved(name) ?? (databaseFile.test(name) ? "databases" : "other");
      totals[category] += bytes;
      if (name.startsWith("data/")) businessBytes += bytes;
      if (browserCache.test(name)) browserCacheBytes += bytes;
      if (name === workbench) {
        usageDatabaseBytes = bytes;
        databaseFound = true;
      }
      if (name === workbench + "-wal") usageWalBytes = bytes;
    },
    databaseOnly
      ? (name, directory) => directory ? !reserved(name + "/") : databaseFile.test(name)
      : undefined,
  );
  const categories = (Object.keys(labels) as Array<keyof typeof labels>).map(
    (id) => ({ id, label: labels[id], bytes: totals[id] }),
  );
  return {
    totalBytes: categories.reduce((n, row) => n + row.bytes, 0),
    categories,
    incomplete: !complete || !databaseFound,
    databaseBytes: totals.databases,
    usageDatabaseBytes,
    usageWalBytes,
    usageStorageBytes: usageDatabaseBytes + usageWalBytes,
    businessBytes,
    backupsBytes: totals.backups,
    browserCacheBytes,
  };
}
