import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
export const id = () => randomBytes(16).toString("hex");
export const token = () => randomBytes(32).toString("base64url");
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const otp = () => String(randomInt(0, 1000000)).padStart(6, "0");
export const otpDigest = (
  secret: string,
  email: string,
  purpose: string,
  code: string,
) =>
  createHmac("sha256", secret)
    .update([email, purpose, code].join("\0"))
    .digest("hex");
export function equal(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function email(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(value)
  )
    throw problem(400, "请填写有效邮箱");
  return value.trim().toLowerCase();
}
export function password(value: unknown): string {
  if (typeof value !== "string" || value.length < 12 || value.length > 128)
    throw problem(400, "密码需为 12–128 个字符");
  return value;
}
export async function passwordHash(value: string) {
  const salt = randomBytes(16).toString("hex");
  const key = (await derive(value, salt, 64)) as Buffer;
  return "scrypt:" + salt + ":" + key.toString("hex");
}
export async function verifyPassword(value: string, encoded: string) {
  const [kind, salt, hash] = encoded.split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const key = (await derive(value, salt, 64)) as Buffer;
  return equal(key.toString("hex"), hash);
}
export const problem = (statusCode: number, message: string) =>
  Object.assign(new Error(message), { statusCode });
