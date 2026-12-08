import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { CloudLinkState } from "../../src/shared/cloud-sync";
import { PageFrame, ErrorMessage, api } from "../cloud/ui";
import { AuthForm } from "../cloud/auth-form";
import { useAccountWindow } from "./account-window";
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
    api("/api/runtime")
      .then(() => api("/api/cloud/status"))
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
  if(!state.connected) return <PageFrame local><AuthForm prefix="/api/cloud/auth" onSuccess={update} /><div className="cloud-auth-footer"><p className="muted">登录后连接此设备；用量与业务资料由你选择是否上传。</p><button onClick={()=>{ sessionStorage.setItem("lingxi-offline", "1"); location.href="index.html"; }}>暂时离线使用</button><p><a href={state.origin + "/setup"} target="_blank" rel="noopener noreferrer">其他设备与命令行接入</a></p></div></PageFrame>;
  return (
    <PageFrame local>
      <div className="cloud-heading-row">
        <div>
          <h1>账号与同步</h1><a href="index.html">进入工作台 →</a>
          <p className="muted">本地采集照常运行，连接账号后由你决定同步范围</p>
        </div>
        {state?.connected && (
          <a
            href={state.origin + "/account"}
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
                      setNotice(
                        "本机已断开连接；云端保留已有数据，可在账号页面撤销设备授权",
                      );
                    })
                  }
                >
                  断开本机连接
                </button>
              </div>
            </>
        </section>
        <aside className="cloud-panel">
          <h2>本机与云端的分工</h2>
          <ol className="cloud-flow">
            <li>本机读取已授权的 Agent 日志，核对用量与计价</li>
            <li>设备码将这台设备连接到你的邮箱账号</li>
            <li>分批上传，全部完成后云端才切换到新数据</li>
          </ol>
          <p className="muted">
            凭据、聊天原文、日志文件、本机路径与技能正文保留在本机。项目与会话标识匿名化，账号与用量在云端按用户隔离。
          </p>
          <p className="muted">
            本机数据库继续支持离线使用；Linux 服务使用 MySQL
            保存账号与同步数据。
          </p>
        </aside>
      </div>
    </PageFrame>
  );
}
createRoot(document.getElementById("cloud-sync-root")!).render(
  <LocalAccount />,
);
