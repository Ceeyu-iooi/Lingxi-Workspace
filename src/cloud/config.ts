export function cloudConfig(env: NodeJS.ProcessEnv = process.env) {
  const origin = new URL(env.LINGXI_CLOUD_ORIGIN || "http://localhost:8787");
  const development = env.NODE_ENV !== "production";
  if (!development && origin.protocol !== "https:")
    throw Error("生产账号服务必须配置 HTTPS 域名");
  if (
    origin.pathname !== "/" ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash
  )
    throw Error("账号服务地址必须是 origin");
  const secret = env.LINGXI_AUTH_SECRET || "";
  if (secret.length < 32) throw Error("LINGXI_AUTH_SECRET 至少需要 32 个字符");
  if (!env.MYSQL_URL) throw Error("请配置 MYSQL_URL");
  return {
    origin: origin.origin,
    development,
    secret,
    mysql: env.MYSQL_URL,
    host: env.LINGXI_CLOUD_HOST || "127.0.0.1",
    port: Number(env.LINGXI_CLOUD_PORT || 8787),
    smtp: env.SMTP_HOST
      ? {
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT || 465),
          secure: env.SMTP_SECURE !== "false",
          auth: { user: env.SMTP_USER || "", pass: env.SMTP_PASSWORD || "" },
        }
      : null,
    from: env.SMTP_FROM || "",
    adminEmail: (env.LINGXI_ADMIN_EMAIL || "").trim().toLowerCase(),
    trustedProxies: (env.LINGXI_TRUSTED_PROXIES || "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean),
    assets: env.LINGXI_CLOUD_ASSETS || ".runtime/cloud-ui",
  };
}
export type CloudConfig = ReturnType<typeof cloudConfig>;
