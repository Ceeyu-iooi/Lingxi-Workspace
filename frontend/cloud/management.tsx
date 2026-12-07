import React, { useEffect, useState } from "react";
import {
  Admin,
  Resource,
  List,
  Datagrid,
  TextField,
  DateField,
  EditButton,
  Edit,
  SimpleForm,
  SelectInput,
  TextInput,
  FunctionField,
  Title,
  type DataProvider,
  type AuthProvider,
  defaultTheme,
  Layout,
  useRefresh,
  useTheme,
} from "react-admin";
import polyglotI18nProvider from "ra-i18n-polyglot";
import chineseMessages from "ra-language-chinese";
import { designPalette } from "../../src/shared/design-palette";
import { api, LineChart, ErrorMessage } from "./ui";
const p = designPalette.light,
  d = designPalette.dark;
const i18nProvider = polyglotI18nProvider(() => chineseMessages, "zh", {
  allowMissing: true,
});
function CloudLayout(props: any) {
  const [mode] = useTheme();
  useEffect(() => {
    document.documentElement.dataset.theme = mode === "dark" ? "dark" : "light";
  }, [mode]);
  return <Layout {...props} />;
}
const base = {
  ...defaultTheme,
  typography: {
    fontFamily: '"Segoe UI Variable","Segoe UI","Microsoft YaHei",sans-serif',
    fontWeightBold: 500,
  },
  shape: { borderRadius: 8 },
  sidebar: { width: 240, closedWidth: 64 },
};
const theme = {
  ...base,
  palette: {
    mode: "light" as const,
    primary: { main: p.accent },
    secondary: { main: p.accent },
    background: { default: p.canvas, paper: p.surface },
    text: { primary: p.ink, secondary: p["ink-2"] },
    divider: p.line,
  },
  components: {
    ...defaultTheme.components,
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: p.surface,
          color: p.ink,
          boxShadow: "none",
          borderBottom: "1px solid " + p.line,
        },
      },
    },
  },
};
const darkTheme = {
  ...base,
  palette: {
    mode: "dark" as const,
    primary: { main: d.accent },
    secondary: { main: d.accent },
    background: { default: d.canvas, paper: d.surface },
    text: { primary: d.ink, secondary: d["ink-2"] },
    divider: d.line,
  },
  components: {
    ...defaultTheme.components,
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: d.surface,
          color: d.ink,
          boxShadow: "none",
          borderBottom: "1px solid " + d.line,
        },
      },
    },
  },
};
const dataProvider: DataProvider = {
  async getList(resource, params) {
    const q = new URLSearchParams();
    if (resource === "accounts") {
      q.set(
        "offset",
        String(
          ((params.pagination?.page || 1) - 1) *
            (params.pagination?.perPage || 25),
        ),
      );
      q.set("limit", String(params.pagination?.perPage || 25));
      if (params.filter?.q) q.set("q", params.filter.q);
    }
    const result = await api("/api/admin/" + resource + "?" + q);
    return { data: result.data, total: result.total ?? result.data.length };
  },
  async getOne(resource, params) {
    return api("/api/admin/" + resource + "/" + encodeURIComponent(params.id));
  },
  async update(resource, params) {
    const result = await api(
      "/api/admin/" + resource + "/" + encodeURIComponent(params.id),
      { status: params.data.status },
      "PUT",
    );
    return { data: { ...params.data, ...result.data } };
  },
  async getMany(resource, params) {
    const result = await api("/api/admin/" + resource);
    return { data: result.data.filter((r: any) => params.ids.includes(r.id)) };
  },
  getManyReference: async () => ({ data: [], total: 0 }),
  create: async () => {
    throw Error("请通过邮箱验证注册账号");
  },
  delete: async () => {
    throw Error("请停用账号以保留恢复资料");
  },
  deleteMany: async () => {
    throw Error("不支持批量删除");
  },
  updateMany: async () => {
    throw Error("请逐个核对账号状态");
  },
};
const authProvider: AuthProvider = {
  login: async () => {
    location.href = "/account";
  },
  logout: async () => {
    await api("/api/auth/logout", {});
    location.href = "/account";
  },
  checkAuth: async () => {
    const { account } = await api("/api/auth/session");
    if (account.role !== "admin") throw Error("需要管理员权限");
  },
  checkError: async (error) => {
    if (error.status === 401 || error.status === 403) throw error;
  },
  getIdentity: async () => {
    const { account } = await api("/api/auth/session");
    return { id: account.id, fullName: account.display_name };
  },
  getPermissions: async () => "admin",
};
const Accounts = () => (
  <List
    filters={[<TextInput key="q" source="q" label="邮箱或名称" alwaysOn />]}
    sort={{ field: "created_at", order: "DESC" }}
  >
    <Datagrid bulkActionButtons={false} rowClick="edit">
      <TextField source="email" label="邮箱" sortable={false} />
      <TextField source="display_name" label="名称" sortable={false} />
      <TextField source="role" label="角色" sortable={false} />
      <TextField source="status" label="状态" sortable={false} />
      <DateField
        source="created_at"
        label="注册时间"
        showTime
        sortable={false}
      />
      <EditButton label="管理" />
    </Datagrid>
  </List>
);
const AccountEdit = () => (
  <Edit mutationMode="pessimistic" title="管理账号">
    <SimpleForm>
      <TextInput source="email" label="邮箱" disabled />
      <TextInput source="display_name" label="名称" disabled />
      <SelectInput
        source="status"
        label="账号状态"
        choices={[
          { id: "active", name: "正常" },
          { id: "suspended", name: "停用" },
        ]}
      />
      <p>
        停用将撤销当前会话和设备授权；重新启用后，设备需重新连接。管理员账号通过服务器维护命令管理。
      </p>
    </SimpleForm>
  </Edit>
);
function Devices() {
  const [error, setError] = useState("");
  const refresh = useRefresh();
  return (
    <>
      <ErrorMessage message={error} />
      <List pagination={false} perPage={100}>
        <Datagrid bulkActionButtons={false} rowClick={false}>
          <TextField source="name" label="设备" sortable={false} />
          <TextField source="email" label="账号" sortable={false} />
          <FunctionField
            label="最近同步"
            render={(r: any) =>
              r.last_sync
                ? new Date(Number(r.last_sync)).toLocaleString("zh-CN")
                : "尚未同步"
            }
          />
          <FunctionField
            label="操作"
            render={(r: any) =>
              r.revoked_at ? (
                "已撤销"
              ) : (
                <RevokeDevice
                  id={r.id}
                  onComplete={() => {
                    setError("");
                    refresh();
                  }}
                  onError={setError}
                />
              )
            }
          />
        </Datagrid>
      </List>
    </>
  );
}
function RevokeDevice({
  id,
  onComplete,
  onError,
}: {
  id: string;
  onComplete: () => void;
  onError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/api/admin/devices/" + id + "/revoke", {});
          onComplete();
        } catch (error) {
          onError((error as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? "正在撤销…" : "撤销授权"}
    </button>
  );
}
const Database = () => (
  <List pagination={false} perPage={100}>
    <Datagrid bulkActionButtons={false} rowClick={false}>
      <TextField source="table_name" label="数据表" sortable={false} />
      <TextField source="table_rows" label="估算行数" sortable={false} />
      <TextField source="data_length" label="数据字节" sortable={false} />
      <TextField source="index_length" label="索引字节" sortable={false} />
    </Datagrid>
  </List>
);
const Audit = () => (
  <List pagination={false} perPage={100}>
    <Datagrid bulkActionButtons={false} rowClick={false}>
      <TextField source="action" label="操作" sortable={false} />
      <TextField source="account_id" label="操作账号" sortable={false} />
      <TextField source="target_id" label="目标" sortable={false} />
      <FunctionField
        label="时间"
        render={(r: any) => new Date(Number(r.at)).toLocaleString("zh-CN")}
      />
    </Datagrid>
  </List>
);
function Dashboard() {
  const [value, setValue] = useState<any>(null),
    [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    const load = () =>
      api("/api/admin/overview")
        .then((v) => {
          if (alive) {
            setValue(v);
            setError("");
          }
        })
        .catch((e) => {
          if (alive) setError(e.message);
        });
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 10000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="cloud-main">
      <Title title="灵犀工作坊 · 运行概览" />
      <h1>运行概览</h1>
      <p className="muted">账号、设备与 MySQL 的实际状态 · 每 10 秒更新</p>
      <ErrorMessage message={error} />
      {value ? (
        <>
          <div className="cloud-stats">
            <div className="cloud-stat">
              <span>用户账号</span>
              <strong>{value.accounts.total}</strong>
              <small>正常 {value.accounts.active ?? 0}</small>
            </div>
            <div className="cloud-stat">
              <span>已连接设备</span>
              <strong>{value.devices.active ?? 0}</strong>
              <small>共 {value.devices.total} 台</small>
            </div>
            <div className="cloud-stat">
              <span>MySQL 数据与索引</span>
              <strong>
                {(Number(value.database.bytes || 0) / 1048576).toFixed(2)} MB
              </strong>
              <small>以 information_schema 实际统计为准</small>
            </div>
          </div>
          <LineChart
            data={value.metrics}
            field="requests"
            label="API 请求数 / 10 秒"
          />
          <section className="cloud-section cloud-panel">
            <h2>后端进程</h2>
            <dl className="cloud-kv">
              <dt>运行时间</dt>
              <dd>{Math.floor(value.uptime / 60)} 分钟</dd>
              <dt>进程内存</dt>
              <dd>{(value.metrics.at(-1).rss / 1048576).toFixed(1)} MB</dd>
              <dt>堆内存</dt>
              <dd>{(value.metrics.at(-1).heap / 1048576).toFixed(1)} MB</dd>
              <dt>待提交同步</dt>
              <dd>{value.snapshots.pending ?? 0}</dd>
            </dl>
            <p className="muted">
              图表保留最近 30 分钟的本进程采样；重启后重新采集。主机
              CPU、磁盘和容器历史由 1Panel 查看。
            </p>
            <a href="/account">返回个人账号</a>
          </section>
        </>
      ) : (
        <p role="status">正在读取运行指标…</p>
      )}
    </div>
  );
}
export function CloudAdmin({ account }: { account: any }) {
  return (
    <Admin
      title="灵犀工作坊管理后台"
      disableTelemetry
      layout={CloudLayout}
      i18nProvider={i18nProvider}
      dataProvider={dataProvider}
      authProvider={authProvider}
      theme={theme}
      darkTheme={darkTheme}
      defaultTheme="light"
      loginPage={false}
      loading={CloudLoading}
      dashboard={Dashboard}
      requireAuth
    >
      <Resource
        name="accounts"
        options={{ label: "用户账号" }}
        list={Accounts}
        edit={AccountEdit}
      />
      <Resource
        name="devices"
        options={{ label: "设备与授权" }}
        list={Devices}
      />
      <Resource
        name="database"
        options={{ label: "MySQL 数据库" }}
        list={Database}
      />
      <Resource name="audit" options={{ label: "操作记录" }} list={Audit} />
    </Admin>
  );
}
function CloudLoading() {
  return (
    <p className="cloud-notice" role="status">
      正在读取后台状态…
    </p>
  );
}
