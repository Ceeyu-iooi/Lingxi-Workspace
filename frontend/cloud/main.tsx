import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { PageFrame, api, ErrorMessage } from "./ui";
import { AuthForm } from "./auth-form";
import { SetupGuide } from "./setup";
const CloudAdmin = React.lazy(() =>
  import("./management").then((m) => ({ default: m.CloudAdmin })),
);
function AdminEntry() {
  const [account, setAccount] = useState<any>(undefined);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api("/api/admin/session").then(result => setAccount(result.account)).catch(() => setAccount(null));
  }, []);
  if (account === undefined) return <p role="status">正在检查管理会话…</p>;
  if (account) return <React.Suspense fallback={<p role="status">正在加载管理后台…</p>}><CloudAdmin account={account} /></React.Suspense>;
  return <main className="signin-page"><section className="cloud-auth signin-card">
    <h1>登录管理后台</h1>
    <form className="cloud-form" onSubmit={async event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      setError("");
      try { setAccount((await api("/api/admin/login", data)).account); }
      catch (error) { setError((error as Error).message); }
      finally { setBusy(false); }
    }}>
      <label className="cloud-field">管理员用户名<input name="username" defaultValue="Admin" autoComplete="username" readOnly /></label>
      <label className="cloud-field">密码<input name="password" type="password" autoComplete="current-password" maxLength={128} required /></label>
      <button className="primary" disabled={busy}>{busy ? "正在登录…" : "登录"}</button>
    </form>
    <ErrorMessage message={error} />
  </section></main>;
}
function AccountApp() {
  const [account, setAccount] = useState<any>(null),
    [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [devices, setDevices] = useState<any[]>([]),
    [summary, setSummary] = useState<any>(null),
    [code, setCode] = useState(new URLSearchParams(location.search).get("user_code") || ""),
    [preview, setPreview] = useState("");
  useEffect(() => {
    let live = true;
    api("/api/auth/session")
      .then((session) => {
        if (live) {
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
  if (!ready)
    return (
      <PageFrame>
        <p role="status">正在读取账号状态…</p>
      </PageFrame>
    );
  return (
    <PageFrame>
      {!account ? (
        <AuthForm onSuccess={result => setAccount(result.account)} />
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
createRoot(document.getElementById("root")!).render(location.pathname === "/setup" ? <SetupGuide /> : /^\/admin(?:\/|$)/.test(location.pathname) ? <AdminEntry /> : <AccountApp />);
