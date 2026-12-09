import React, { useState } from "react";
import logo from "../../static/assets/lingxi-logo.svg";
import "../../static/design-tokens.css";
import "./cloud.css";
export const Brand = ({ local = false }: { local?: boolean }) => (
  <a className="cloud-brand" href={local ? "index.html" : "/account"}>
    <img src={logo} alt="" width="32" height="32" />
    <span>灵犀工作坊</span>
  </a>
);
export function ThemeButton() {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  return (
    <button
      className="quiet"
      onClick={() => {
        document.documentElement.dataset.theme = dark ? "light" : "dark";
        setDark(!dark);
      }}
    >
      {dark ? "浅色模式" : "深色模式"}
    </button>
  );
}
export async function api(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
) {
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    ...(body === undefined ? {} : {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  const value = await response.json();
  if (!response.ok)
    throw Object.assign(Error(value.error || "请求失败，请重试"), {
      status: response.status,
    });
  return value;
}
export const ErrorMessage = ({ message }: { message: string }) =>
  message ? (
    <p className="cloud-error" role="alert">
      {message}
    </p>
  ) : null;
export function PageFrame({
  children,
  local = false,
}: {
  children: React.ReactNode;
  local?: boolean;
}) {
  return (
    <>
      <a className="cloud-skip" href="#content">
        跳到主要内容
      </a>
      <header className="cloud-header">
        <Brand local={local} />
        <nav>
          {local ? (
            <a href="index.html">返回工作台</a>
          ) : (
            <><a href="/account">我的账号</a><a href="/setup">连接设备</a></>
          )}
          <ThemeButton />
        </nav>
      </header>
      <main id="content" className="cloud-main">
        {children}
      </main>
    </>
  );
}
export function LineChart({
  data,
  label,
  field,
}: {
  data: any[];
  label: string;
  field: string;
}) {
  if (!data.length) return <p className="muted">尚无运行采样</p>;
  const values = data.map((row) => Number(row[field]) || 0),
    max = Math.max(...values),
    scaleMax = Math.max(max, 1);
  const points = values
    .map(
      (v, i) =>
        `${24 + (i * 952) / Math.max(1, values.length - 1)},${200 - (v / scaleMax) * 168}`,
    )
    .join(" ");
  return (
    <figure className="cloud-chart">
      <figcaption>{label}</figcaption>
      <svg
        viewBox="0 0 1000 240"
        role="img"
        aria-label={label + "，最近 " + data.length + " 个采样点"}
      >
        <path d="M24 32H976M24 116H976M24 200H976" className="chart-grid" />
        <polyline points={points} className="chart-line" />
      </svg>
      <div className="chart-meta">
        <span>{new Date(data[0].at).toLocaleTimeString("zh-CN")}</span>
        <span>峰值 {max.toLocaleString("zh-CN")}</span>
        <span>{new Date(data.at(-1).at).toLocaleTimeString("zh-CN")}</span>
      </div>
    </figure>
  );
}
