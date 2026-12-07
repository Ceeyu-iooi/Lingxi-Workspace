import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { CloudLinkState } from "../../src/shared/cloud-sync";
import { PageFrame, ErrorMessage, api } from "../cloud/ui";
function LocalAccount() {
  const dirty = useRef(false);
  const [state, setState] = useState<CloudLinkState | null>(null),
    [origin, setOrigin] = useState(""),
    [grant, setGrant] = useState<any>(null),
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
    if (s.origin) setOrigin(s.origin);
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
  useEffect(() => {
    if (!grant) return;
    let live = true,
      running = false;
    const timer = setInterval(async () => {
      if (running || !live) return;
      if (Date.now() > grant.expires) {
        setGrant(null);
        setError("设备码已过期，请重新连接");
        return;
      }
      running = true;
      try {
        const result = await api("/api/cloud/poll", {});
        if (live && !result.pending) {
          update(result);
          setGrant(null);
          setNotice("账号已连接，启用同步前请核对范围");
        }
      } catch (e) {
        if (live) {
          setError((e as Error).message);
          setGrant(null);
        }
      } finally {
        running = false;
      }
    }, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [grant]);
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
  return (
    <PageFrame local>
      <div className="cloud-heading-row">
        <div>
          <h1>账号与同步</h1>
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
          <h2>{state?.connected ? "已连接账号" : "连接云端账号"}</h2>
          {state?.connected ? (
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
          ) : (
            <>
              <form
                className="cloud-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    const result = await api("/api/cloud/pair", { origin });
                    setGrant({
                      ...result,
                      expires: Date.now() + result.expires_in * 1000,
                    });
                  });
                }}
              >
                <label className="cloud-field">
                  账号服务地址
                  <input
                    type="url"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                    placeholder="https://你的账号服务域名"
                    required
                    disabled={busy || !!grant}
                  />
                </label>
                <button className="primary" disabled={busy || !!grant}>
                  {busy ? "正在连接…" : "生成设备码"}
                </button>
              </form>
              {grant && (
                <div className="cloud-section">
                  <p className="cloud-device-code">{grant.user_code}</p>
                  <p>
                    <a
                      href={grant.verification_uri}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      打开账号页面并输入设备码
                    </a>
                  </p>
                  <p className="muted" role="status">
                    等待授权 · 设备码 10 分钟内有效
                  </p>
                  <button onClick={() => setGrant(null)}>取消本次连接</button>
                </div>
              )}
            </>
          )}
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
