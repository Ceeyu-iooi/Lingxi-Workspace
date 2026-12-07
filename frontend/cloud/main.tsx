import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Brand, PageFrame, api, ErrorMessage } from "./ui";
const CloudAdmin = React.lazy(() =>
  import("./management").then((m) => ({ default: m.CloudAdmin })),
);
function AccountApp() {
  const [account, setAccount] = useState<any>(null),
    [ready, setReady] = useState(false),
    [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [emailEnabled, setEmailEnabled] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [cooldown, setCooldown] = useState(0);
  const [devices, setDevices] = useState<any[]>([]),
    [summary, setSummary] = useState<any>(null),
    [code, setCode] = useState(""),
    [preview, setPreview] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all([
      api("/api/auth/config"),
      api("/api/auth/session").catch(() => ({ account: null })),
    ])
      .then(([config, session]) => {
        if (live) {
          setEmailEnabled(config.emailEnabled);
          setAccount(session.account);
          setReady(true);
        }
      })
      .catch((e) => {
        if (live) {
          setError(e.message);
          setReady(true);
        }
      });
    return () => {
      live = false;
    };
  }, []);
  const refresh = async () => {
    const [d, s] = await Promise.all([
      api("/api/devices"),
      api("/api/usage/summary"),
    ]);
    setDevices(d.data);
    setSummary(s);
  };
  useEffect(() => {
    if (account) void refresh().catch((e) => setError(e.message));
  }, [account]);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    void act(async () => {
      if (mode === "reset" && data.password !== data.confirmPassword)
        throw Error("两次输入的密码不一致");
      const result = await api("/api/auth/" + mode, data);
      if (mode === "reset") {
        setMessage(result.message);
        setMode("login");
      } else setAccount(result.account);
    });
  };
  if (!ready)
    return (
      <PageFrame>
        <p role="status">正在读取账号状态…</p>
      </PageFrame>
    );
  if (account && location.pathname.startsWith("/admin"))
    return (
      <React.Suspense fallback={<p role="status">正在加载管理后台…</p>}>
        <CloudAdmin account={account} />
      </React.Suspense>
    );
  const title =
    mode === "login"
      ? "登录账号"
      : mode === "register"
        ? "创建灵犀账号"
        : "重置密码";
  return (
    <PageFrame>
      {!account ? (
        <section className="cloud-auth">
          <h1>{title}</h1>
          <p className="muted">连接本地设备，在账号中核对采集与同步数据</p>
          {!emailEnabled && (
            <p className="cloud-notice">
              邮件服务尚未启用，注册与邮件重置暂不可用。已有账号可以登录。
            </p>
          )}
          <form className="cloud-form" onSubmit={submit} key={mode}>
            <label className="cloud-field">
              邮箱
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            {mode === "register" && (
              <label className="cloud-field">
                名称
                <input
                  name="displayName"
                  autoComplete="nickname"
                  required
                  maxLength={80}
                />
              </label>
            )}
            {mode !== "login" && (
              <>
                <div className="cloud-actions">
                  <button
                    type="button"
                    disabled={busy || cooldown > 0 || !emailEnabled}
                    onClick={(e) => {
                      const form = e.currentTarget.form!;
                      const input = form.elements.namedItem(
                        "email",
                      ) as HTMLInputElement;
                      if (!input.reportValidity()) return;
                      void act(async () => {
                        const result = await api("/api/auth/code", {
                          email: input.value,
                          purpose: mode === "register" ? "register" : "reset",
                        });
                        setCooldown(60);
                        setMessage(result.message);
                      });
                    }}
                  >
                    {cooldown > 0 ? `${cooldown} 秒后重新获取` : "发送验证码"}
                  </button>
                </div>
                <label className="cloud-field">
                  六位验证码
                  <input
                    name="code"
                    className="code-input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    required
                  />
                </label>
              </>
            )}
            <label className="cloud-field">
              {mode === "reset" ? "新密码" : "密码"}
              <input
                name="password"
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={mode === "login" ? 1 : 12}
                maxLength={128}
              />
              {mode !== "login" && (
                <small>12–128 个字符，可使用空格与密码管理器</small>
              )}
            </label>
            {mode === "reset" && (
              <label className="cloud-field">
                确认新密码
                <input
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                />
              </label>
            )}
            <ErrorMessage message={error} />
            {message && (
              <p role="status" className="cloud-success">
                {message}
              </p>
            )}
            <button
              className="primary"
              disabled={busy || (mode !== "login" && !emailEnabled)}
            >
              {busy ? "正在处理…" : title}
            </button>
            <div className="cloud-actions">
              {mode === "login" ? (
                <>
                  <button
                    className="quiet"
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError("");
                      setMessage("");
                    }}
                  >
                    注册账号
                  </button>
                  <button
                    className="quiet"
                    type="button"
                    onClick={() => {
                      setMode("reset");
                      setError("");
                      setMessage("");
                    }}
                  >
                    忘记密码
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="quiet"
                  onClick={() => {
                    setMode("login");
                    setError("");
                    setMessage("");
                  }}
                >
                  返回登录
                </button>
              )}
            </div>
          </form>
        </section>
      ) : (
        <>
          <div className="cloud-heading-row">
            <div>
              <h1>账号与设备</h1>
              <p className="muted">
                {account.display_name} · {account.email}
              </p>
            </div>
            <div className="cloud-actions">
              {account.role === "admin" && (
                <a className="cloud-admin-link" href="/admin">
                  打开管理后台
                </a>
              )}
              <button
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    await api("/api/auth/logout", {});
                    setAccount(null);
                    setDevices([]);
                    setSummary(null);
                  })
                }
              >
                退出登录
              </button>
            </div>
          </div>
          <ErrorMessage message={error} />
          {message && (
            <p className="cloud-success" role="status">
              {message}
            </p>
          )}
          <div className="cloud-stats">
            <div className="cloud-stat">
              <span>已同步请求</span>
              <strong>{summary?.requests ?? "—"}</strong>
            </div>
            <div className="cloud-stat">
              <span>完整 Token</span>
              <strong>{summary ? (summary.total ?? "未知") : "—"}</strong>
              {summary?.total === null && (
                <small>已知部分 {summary.knownTotal ?? 0}</small>
              )}
            </div>
            <div className="cloud-stat">
              <span>连接中的设备</span>
              <strong>{devices.filter((d) => !d.revoked_at).length}</strong>
            </div>
          </div>
          <div className="cloud-split">
            <section className="cloud-panel">
              <h2>连接本地设备</h2>
              <p className="muted">
                在灵犀软件的“账号与同步”中生成设备码，再输入到这里。仅授权你正在操作的设备。
              </p>
              <form
                className="cloud-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    const result = await api(
                      "/api/devices/preview?code=" + encodeURIComponent(code),
                    );
                    setPreview(result.name);
                  });
                }}
              >
                <label className="cloud-field">
                  设备码
                  <input
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.toUpperCase());
                      setPreview("");
                    }}
                    placeholder="ABCD-EFGH"
                    autoComplete="off"
                    maxLength={9}
                    pattern="[A-Za-z0-9_]{4}-[A-Za-z0-9_]{4}"
                    required
                  />
                </label>
                <button disabled={busy}>核对设备</button>
              </form>
              {preview && (
                <div className="cloud-section">
                  <p>
                    即将连接：<strong>{preview}</strong>
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api("/api/devices/approve", { user_code: code });
                        setPreview("");
                        setCode("");
                        setMessage("设备已授权，请返回软件完成连接");
                        await refresh();
                      })
                    }
                  >
                    授权此设备
                  </button>
                </div>
              )}
            </section>
            <section className="cloud-panel">
              <h2>同步范围</h2>
              <p>
                设备先在本地解析日志，只上传核对后的用量数据。完整输入与输出相加，缓存与推理不重复计算。
              </p>
              <p className="muted">
                业务资料由设备单独启用。凭据、聊天原文、本机路径和技能正文保留在本机。
              </p>
            </section>
          </div>
          <section className="cloud-section cloud-panel">
            <h2>我的设备</h2>
            {devices.length ? (
              devices.map((d) => (
                <div className="cloud-row" key={d.id}>
                  <div>
                    <p>
                      {d.name}
                      {d.revoked_at ? " · 已撤销" : ""}
                    </p>
                    <small>
                      {d.last_sync
                        ? "最近同步 " +
                          new Date(Number(d.last_sync)).toLocaleString("zh-CN")
                        : "尚未同步"}
                    </small>
                  </div>
                  {!d.revoked_at && (
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          await api("/api/devices/" + d.id + "/revoke", {});
                          await refresh();
                        })
                      }
                    >
                      撤销授权
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="muted">尚未连接设备</p>
            )}
          </section>
        </>
      )}
    </PageFrame>
  );
}
createRoot(document.getElementById("root")!).render(<AccountApp />);
