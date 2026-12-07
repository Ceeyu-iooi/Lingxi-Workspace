import nodemailer from "nodemailer";
import type { CloudConfig } from "./config.ts";
import { problem } from "./security.ts";
export interface Mailer {
  send(
    email: string,
    purpose: "register" | "reset",
    code: string,
  ): Promise<void>;
}
export function createMailer(config: CloudConfig): Mailer {
  const transport = config.smtp
    ? nodemailer.createTransport({
        ...config.smtp,
        requireTLS: !config.smtp.secure,
        tls: { minVersion: "TLSv1.2" },
        pool: true,
        maxConnections: 2,
        connectionTimeout: 10000,
        socketTimeout: 15000,
      })
    : null;
  return {
    async send(email, purpose, code) {
      if (!transport || !config.from)
        throw problem(503, "邮件服务尚未启用，请联系管理员");
      const action = purpose === "register" ? "注册账号" : "重置密码";
      await transport.sendMail({
        from: config.from,
        to: email,
        subject: `${code} · 灵犀工作坊${action}验证码`,
        text: `灵犀工作坊\n\n${action}验证码：${code}\n10 分钟内有效，仅可使用一次。请勿向他人提供验证码。\n如果不是你本人操作，请忽略本邮件。`,
        html: `<!doctype html><html lang="zh-CN"><body style="margin:0;background:#f1f4f8;color:#172033;font:16px/1.6 'Segoe UI',sans-serif"><table role="presentation" style="width:100%;padding:40px 16px"><tr><td align="center"><table role="presentation" style="max-width:480px;width:100%;background:white;border-radius:12px;padding:32px"><tr><td><p style="color:#2563eb;font-size:18px">灵犀工作坊</p><h1 style="font-size:24px;font-weight:500">${action}</h1><p>在操作页面输入以下六位验证码</p><p style="font-size:36px;letter-spacing:8px;font-family:monospace;background:#f1f4f8;padding:20px;border-radius:8px;text-align:center">${code}</p><p>10 分钟内有效，仅可使用一次</p><p style="font-size:14px;color:#526175">请勿向他人提供验证码。如果不是你本人操作，请忽略本邮件。</p></td></tr></table></td></tr></table></body></html>`,
      });
    },
  };
}
