// CLI talks only to a verified loopback Lingxi service. Cloud tokens stay there.
const args = process.argv.slice(2),
  command = args[0] || "status";
const port = Number(process.env.WORKBENCH_PORT || 8765);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw Error("本机服务端口不正确");
const local = "http://127.0.0.1:" + port;
async function request(path, body) {
  const response = await fetch(local + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(path.endsWith("/sync") ? 1800000 : 30000),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error || "请求失败");
  return value;
}
const runtime = await request("/api/runtime");
if (
  runtime.backend !== "node-typescript" ||
  !runtime.profileId ||
  !runtime.serviceId
)
  throw Error("请先启动灵犀工作坊并选择 Profile");
if (command === "connect") {
  if (!args[1])
    throw Error(
      "用法：node scripts/cloud_sync.mjs connect https://账号服务域名",
    );
  const grant = await request("/api/cloud/pair", { origin: args[1] });
  console.info(
    "打开 " + grant.verification_uri + "，登录并核对设备码：" + grant.user_code,
  );
  const expires = Date.now() + grant.expires_in * 1000;
  while (Date.now() < expires) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const result = await request("/api/cloud/poll", {});
    if (!result.pending) {
      console.info(
        "已连接 " +
          result.accountEmail +
          "；运行 sync 手动同步，或在软件“账号与同步”中启用后台同步",
      );
      process.exit(0);
    }
  }
  throw Error("设备码已过期，请重新运行连接命令");
} else if (command === "sync")
  console.info(JSON.stringify(await request("/api/cloud/sync", {}), null, 2));
else if (command === "status")
  console.info(JSON.stringify(await request("/api/cloud/status"), null, 2));
else if (command === "disconnect")
  console.info(
    JSON.stringify(await request("/api/cloud/disconnect", {}), null, 2),
  );
else throw Error("支持 connect、sync、status、disconnect");
