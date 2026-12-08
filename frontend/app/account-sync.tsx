import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { CloudLinkState } from "../../src/shared/cloud-sync";
import { PageFrame, ErrorMessage, api } from "../cloud/ui";
import { AuthForm } from "../cloud/auth-form";
import { useAccountWindow } from "./account-window";
type Device = { id: string; name: string; last_sync: number | null; revoked_at: number | null };
function Devices({ current }: { current: string }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [grant, setGrant] = useState<{ code: string; name: string } | null>(null);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Device | null>(null);
  const load = async () => setDevices((await api("/api/cloud/devices")).data);
  useEffect(() => {
    let live = true;
    api("/api/cloud/devices").then(result => { if (live) setDevices(result.data); })
      .catch(error => { if (live) setError(error.message); });
    return () => { live = false; };
  }, [current]);
  return <section className="cloud-panel">
    <h2>已授权设备</h2>
    <ErrorMessage message={error} />
    {!devices && !error && <p role="status">正在读取设备…</p>}
    {devices?.map(device => <div className="cloud-device" key={device.id}>
      <div><strong>{device.name}</strong><p className="muted">{device.id === current ? "本机" : device.revoked_at ? "授权已撤销" : device.last_sync ? new Date(Number(device.last_sync)).toLocaleString("zh-CN") : "尚未同步"}</p></div>
      {device.id !== current && !device.revoked_at && <button disabled={busy} onClick={() => setSelected(device)}>撤销授权</button>}
    </div>)}
    <form className="cloud-form cloud-section" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError(""); setNotice("");
      try {
        if (grant) {
          await api("/api/cloud/devices/approve", { code: grant.code });
          setNotice("已授权 " + grant.name);
          setGrant(null);
          setCode("");
          await load();
        } else {
          const result = await api("/api/cloud/devices/preview", { code });
          setGrant({ code, name: result.name });
        }
      } catch (error) { setError((error as Error).message); }
      finally { setBusy(false); }
    }}>
      <label className="cloud-field">连接新设备<input value={code} type="text" autoComplete="off" placeholder="设备码" maxLength={9} disabled={busy} required onChange={event => { setCode(event.target.value); setGrant(null); }} /></label>
      {grant && <p>确认将 {grant.name} 连接到此账号</p>}
      <button disabled={busy}>{grant ? "确认授权" : "核对设备"}</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {selected && <div className="cloud-section">
      <p>撤销 {selected.name} 的授权？已上传的数据仍保留。</p>
      <button disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try { await api("/api/cloud/devices/" + selected.id + "/revoke", {}); setSelected(null); await load(); }
        catch (error) { setError((error as Error).message); }
        finally { setBusy(false); }
      }}>确认撤销</button>
      <button disabled={busy} onClick={() => setSelected(null)}>取消</button>
    </div>}
  </section>;
}
function LocalAccount() {
  useAccountWindow();
  const dirty = useRef(false);
  const [state, setState] = useState<CloudLinkState | null>(null),
    [enabled, setEnabled] = useState(false),
    [business, setBusiness] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const update = (s: CloudLinkState) => {
    setState(s);
    if (!dirty.current) {
      setEnabled(s.enabled);
      setBusiness(s.includeBusiness);
    }
  };
  useEffect(() => {
    let live = true;
    api("/api/cloud/status")
      .then(async status => {
        if (!status.connected) return status;
        try { return await api("/api/cloud/verify"); }
        catch (error) {
          if ((error as {status?: number}).status === 401) return api("/api/cloud/disconnect", {});
          if (live) setError("无法验证账号，请检查网络后重试");
          return status;
        }
      })
      .then((s) => {
        if (live) update(s);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!state?.connected) return;
    let live = true,
      running = false;
    const timer = setInterval(async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        const value = await api("/api/cloud/status");
        if (live) update(value);
      } catch (e) {
        if (live) setError((e as Error).message);
      } finally {
        running = false;
      }
    }, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [state?.deviceId]);
  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if(!state) return <PageFrame local><p role="status">{error || "正在读取本机账号状态…"}</p>{error && <button onClick={()=>{setError("");void api("/api/cloud/status").then(update).catch(e=>setError(e.message));}}>重试</button>}</PageFrame>;
  if (!state.connected) return <AuthForm prefix="/api/cloud/auth" compact onSuccess={() => location.replace("index.html")} />;
  return (
    <PageFrame local>
      <div className="cloud-heading-row">
        <div>
          <h1>账号与同步</h1>
          <p className="muted">本地采集照常运行，连接账号后由你决定同步范围</p>
        </div>
        {state?.connected && (
          <a
            href={state.origin + "/setup"}
            target="_blank"
            rel="noopener noreferrer"
          >
            打开云端账号
          </a>
        )}
      </div>
      <ErrorMessage message={error || state?.error || ""} />
      {notice && (
        <p className="cloud-success" role="status">
          {notice}
        </p>
      )}
      <div className="cloud-split">
        <section className="cloud-panel">
          <h2>已连接账号</h2>
          <>
              <dl className="cloud-kv">
                <dt>邮箱</dt>
                <dd>{state.accountEmail}</dd>
                <dt>账号服务</dt>
                <dd>{state.origin}</dd>
                <dt>设备标识</dt>
                <dd className="mono">{state.deviceId}</dd>
                <dt>最近同步</dt>
                <dd>
                  {state.lastSync
                    ? new Date(state.lastSync).toLocaleString("zh-CN")
                    : "尚未同步"}
                </dd>
              </dl>
              <form
                className="cloud-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    const saved = await api("/api/cloud/config", {
                      enabled,
                      includeBusiness: business,
                    });
                    dirty.current = false;
                    update(saved);
                    setNotice("同步范围已保存");
                  });
                }}
              >
                <label className="cloud-check">
                  <input
                    type="checkbox"
                    disabled={busy || state.status === "uploading"}
                    checked={enabled}
                    onChange={(e) => {
                      dirty.current = true;
                      setEnabled(e.target.checked);
                    }}
                  />
                  <span>
                    每 30 分钟自动同步用量
                    <small style={{ display: "block" }}>
                      仅软件后台运行时执行，关闭软件后停止
                    </small>
                  </span>
                </label>
                <label className="cloud-check">
                  <input
                    type="checkbox"
                    disabled={busy || state.status === "uploading"}
                    checked={business}
                    onChange={(e) => {
                      dirty.current = true;
                      setBusiness(e.target.checked);
                    }}
                  />
                  <span>
                    同时同步业务资料
                    <small style={{ display: "block" }}>
                      项目、待办、账单、提示词及其版本；这些内容会保存到云端
                    </small>
                  </span>
                </label>
                <button disabled={busy || state.status === "uploading"}>
                  保存同步范围
                </button>
              </form>
              <div className="cloud-actions cloud-section">
                <button
                  className="primary"
                  disabled={busy || state.status === "uploading"}
                  onClick={() =>
                    void act(async () => {
                      const result = await api("/api/cloud/sync", {});
                      update(await api("/api/cloud/status"));
                      setNotice("同步完成，已提交 " + result.pages + " 个批次");
                    })
                  }
                >
                  {busy ? "正在处理…" : "立即同步"}
                </button>
                <button
                  disabled={busy || state.status === "uploading"}
                  onClick={() =>
                    void act(async () => {
                      update(await api("/api/cloud/disconnect", {}));

                    })
                  }
                >
                  退出账号 / 切换账号
                </button>
              </div>
            </>
        </section>
        <Devices key={state.deviceId} current={state.deviceId} />
      </div>
    </PageFrame>
  );
}
createRoot(document.getElementById("cloud-sync-root")!).render(
  <LocalAccount />,
);
