import React, { useEffect, useRef, useState } from "react";
import { api, ErrorMessage } from "./ui";
import "./signin.css";

// Familiar single-column authentication structure, shared by the app and cloud.
export function AuthForm({ prefix = "/api/auth", onSuccess, compact = false }: {
  prefix?: string; compact?: boolean; onSuccess: (result: any) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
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
  const change = (next: typeof mode) => { setShowPassword(false); setMode(next); setError(""); setNotice(""); };
  const title = mode === "login" ? "登录灵犀工作坊" : mode === "register" ? "创建灵犀账号" : "重置密码";
  return <main className={compact ? "signin-page" : undefined}><section className={compact ? "cloud-auth signin-card" : "cloud-auth"}>
    {compact && <span className="signin-mark" aria-hidden="true">灵</span>}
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
        <label className="cloud-field">邮箱<input name="email" type="email" autoComplete="email" placeholder={compact ? "请输入邮箱地址" : undefined} maxLength={254} required value={email} onChange={e=>setEmail(e.target.value)} /></label>
        {mode !== "login" && <>
          <div className="cloud-actions"><button type="button" disabled={!emailEnabled || cooldown > 0} onClick={event => {
            const input = event.currentTarget.form?.elements.namedItem("email") as HTMLInputElement;
            if(!input?.reportValidity()) return;
            void act(async () => { const r = await api(prefix + "/code", {email:input.value,purpose:mode}); if(live.current) {setCooldown(r.retryAfter || 60);setNotice(r.message);} });
          }}>{cooldown ? `${cooldown} 秒后重新获取` : "发送验证码"}</button></div>
          <label className="cloud-field">六位验证码<input name="code" className="code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required /></label>
        </>}
        <div className="cloud-field"><div className="signin-label"><label htmlFor="account-password">{mode === "reset" ? "新密码" : "密码"}</label>{compact && mode === "login" && <button className="quiet" type="button" onClick={() => change("reset")}>忘记密码？</button>}</div><div className="signin-password"><input id="account-password" name="password" placeholder={compact ? "请输入密码" : undefined} type={showPassword ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "login" ? 1 : 12} maxLength={128} required />{compact && <button type="button" className="quiet" aria-pressed={showPassword} aria-label={showPassword ? "隐藏密码" : "显示密码"} onClick={() => setShowPassword(value => !value)}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></button>}</div>{mode !== "login" && <small>12–128 个字符，支持密码管理器</small>}</div>
        {mode !== "login" && <label className="cloud-field">确认密码<input name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>}
        {compact && mode !== "reset" && <label className="signin-remember"><input type="checkbox" name="remember" value="yes" defaultChecked />保持登录 30 天</label>}
        <button className="primary" disabled={mode !== "login" && !emailEnabled}>{busy ? "正在处理…" : mode === "login" ? (prefix === "/api/auth" ? "登录账号" : "登录并连接此设备") : mode === "register" ? "创建账号" : "重置密码"}</button>
      </fieldset>
      <ErrorMessage message={error} />
      {notice && <p className="cloud-success" role="status">{notice}</p>}
      {!ready && error && <button type="button" onClick={()=>void load()}>重新连接</button>}
      <div className="cloud-actions">
        {mode === "login" ? !compact && <><button type="button" className="quiet" disabled={busy} onClick={()=>change("register")}>注册账号</button><button type="button" className="quiet" disabled={busy} onClick={()=>change("reset")}>忘记密码</button></> : <button type="button" className="quiet" disabled={busy} onClick={()=>change("login")}>返回登录</button>}
      </div>
    </form>
  </section>
  {compact && <><p className="signin-create">{mode === "login" && <>没有账号？ <button type="button" className="quiet" disabled={busy} onClick={() => change("register")}>创建账号</button></>}</p>
    <footer><a href="account-info.html#privacy">隐私</a><a href="account-info.html#terms">使用条款</a><a href="https://lingxi.ceeyuiooi.com/health" target="_blank" rel="noreferrer">服务状态</a></footer></>}
  </main>;
}
