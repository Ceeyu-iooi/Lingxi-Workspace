import React, { useEffect, useRef, useState } from "react";
import { api, ErrorMessage } from "./ui";

// Familiar single-column authentication structure, shared by the app and cloud.
export function AuthForm({ prefix = "/api/auth", onSuccess }: {
  prefix?: string; onSuccess: (result: any) => void;
}) {
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [email, setEmail] = useState("");
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const working = useRef(false);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const load = async () => {
    setError(""); setReady(false);
    try { const config = await api(prefix + "/config"); if(live.current) { setEmailEnabled(config.emailEnabled); setReady(true); } }
    catch(e) { if(live.current) setError((e as Error).message); }
  };
  useEffect(() => { void load(); }, [prefix]);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(n => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const act = async (run: () => Promise<void>) => {
    if(working.current) return;
    working.current = true; setBusy(true); setError(""); setNotice("");
    try { await run(); } catch(e) { if(live.current) setError((e as Error).message); }
    finally { working.current = false; if(live.current) setBusy(false); }
  };
  const change = (next: typeof mode) => { setMode(next); setError(""); setNotice(""); };
  const title = mode === "login" ? "登录灵犀工作坊" : mode === "register" ? "创建灵犀账号" : "重置密码";
  return <section className="cloud-auth">
    <h1>{title}</h1>
    <p className="muted">用一个账号，连接你的设备与用量记录</p>
    {!ready && !error && <p role="status">正在连接账号服务…</p>}
    {ready && !emailEnabled && <p className="cloud-notice">邮件服务暂不可用，已有账号仍可登录。</p>}
    <form className="cloud-form" key={mode} onSubmit={event => {
      event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget));
      void act(async () => {
        if(mode !== "login" && data.password !== data.confirmPassword) throw Error("两次输入的密码不一致");
        const result = await api(prefix + "/" + mode, data);
        if(!live.current) return;
        if(mode === "reset") { setMode("login"); setNotice(result.message || "密码已重置，请重新登录"); }
        else onSuccess(result);
      });
    }}>
      <fieldset disabled={busy || !ready} className="cloud-auth-fields">
        {mode === "register" && <label className="cloud-field">昵称<input name="displayName" autoComplete="nickname" minLength={1} maxLength={80} required /></label>}
        <label className="cloud-field">邮箱<input name="email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} /></label>
        {mode !== "login" && <>
          <div className="cloud-actions"><button type="button" disabled={!emailEnabled || cooldown > 0} onClick={event => {
            const input = event.currentTarget.form?.elements.namedItem("email") as HTMLInputElement;
            if(!input?.reportValidity()) return;
            void act(async () => { const r = await api(prefix + "/code", {email:input.value,purpose:mode}); if(live.current) {setCooldown(r.retryAfter || 60);setNotice(r.message);} });
          }}>{cooldown ? `${cooldown} 秒后重新获取` : "发送验证码"}</button></div>
          <label className="cloud-field">六位验证码<input name="code" className="code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required /></label>
        </>}
        <label className="cloud-field">{mode === "reset" ? "新密码" : "密码"}<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? 1 : 12} maxLength={128} required />{mode !== "login" && <small>12–128 个字符，支持密码管理器</small>}</label>
        {mode !== "login" && <label className="cloud-field">确认密码<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>}
        <button className="primary" disabled={mode !== "login" && !emailEnabled}>{busy ? "正在处理…" : mode === "login" ? (prefix === "/api/auth" ? "登录账号" : "登录并连接此设备") : mode === "register" ? "创建账号" : "重置密码"}</button>
      </fieldset>
      <ErrorMessage message={error} />
      {notice && <p className="cloud-success" role="status">{notice}</p>}
      {!ready && error && <button type="button" onClick={()=>void load()}>重新连接</button>}
      <div className="cloud-actions">
        {mode === "login" ? <><button type="button" className="quiet" disabled={busy} onClick={()=>change("register")}>注册账号</button><button type="button" className="quiet" disabled={busy} onClick={()=>change("reset")}>忘记密码</button></> : <button type="button" className="quiet" disabled={busy} onClick={()=>change("login")}>返回登录</button>}
      </div>
    </form>
  </section>;
}
