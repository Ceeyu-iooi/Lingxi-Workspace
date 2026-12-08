import React, { useEffect, useState } from "react";
import { api, ErrorMessage, LineChart } from "../cloud/ui";

type Day = { day: string; requests: string; knownTotal: string | null; unknownTotal: string };
type Usage = { summary: { requests: string; total: string | null }; days: Day[] };
const format = (value: string | null) => value === null ? "未知" : BigInt(value).toLocaleString("zh-CN");

export function CloudUsage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const [days, setDays] = useState(30);
  useEffect(() => {
    let live = true;
    setError("");
    Promise.all([api("/api/cloud/usage/summary"), api("/api/cloud/usage/daily")])
      .then(([summary, daily]) => { if (live) setUsage({ summary, days: daily.data }); })
      .catch(error => { if (live) { setError(error.message); setUsage(null); } });
    return () => { live = false; };
  }, [revision]);
  const from = new Date(Date.now() - (days - 1) * 86400000).toLocaleDateString("sv-SE", {timeZone:"Asia/Shanghai"});
  const visible = usage?.days.filter(day => day.day >= from) ?? [];
  return <section className="cloud-main cloud-usage">
    <header className="cloud-heading-row"><div><h1>用量监测</h1><p className="muted">当前账号的云端用量</p></div>
      <button onClick={() => refresh(n => n + 1)}>刷新云端数据</button></header>
    <ErrorMessage message={error} />
    {!usage && !error && <p role="status">正在读取云端用量…</p>}
    {usage && <><div className="cloud-stats">
      <div className="cloud-stat"><span>累计 Token</span><strong>{format(usage.summary.total)}</strong></div>
      <div className="cloud-stat"><span>累计请求</span><strong>{format(usage.summary.requests)}</strong></div>
    </div><section className="cloud-panel">
      <label>日期范围 <select value={days} onChange={event => setDays(Number(event.target.value))}>
        <option value={7}>最近 7 天</option><option value={30}>最近 30 天</option><option value={90}>最近 90 天</option><option value={365}>最近 365 天</option>
      </select></label>
      <LineChart data={[...visible].reverse().filter(row => Number(row.unknownTotal) === 0).map(row => ({at: row.day, total: row.knownTotal}))} label="每日已知 Token" field="total" />
      {visible.length ? <table><thead><tr><th>日期</th><th>请求</th><th>Token</th></tr></thead><tbody>
        {visible.map(row => <tr key={row.day}><td>{row.day}</td><td>{format(row.requests)}</td><td>{format(Number(row.unknownTotal) ? null : row.knownTotal)}</td></tr>)}
      </tbody></table> : <p>所选日期内暂无已提交的用量</p>}
    </section></>}
  </section>;
}
