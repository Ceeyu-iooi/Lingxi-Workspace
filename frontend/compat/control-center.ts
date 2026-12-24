import {helpButton} from "../app/help";
// @ts-nocheck
import {extraAgentSources, extraAgentIds, isExtraAgent} from "../../src/shared/local-agent-sources.ts";
// Compatibility controller: retain the validated interactions during the React migration.
/* Shared settings and usage adapters, scoped to the current account. */
(() => {
  const sections = [
    ["general", "个人资料", "Profile", "account"],
    ["appearance", "外观", "Appearance", "account"],
    ["modelProvider", "AI 服务", "AI services", "services"],
    ["usage", "用量与实验", "Usage", "services"],
    ...(window.workbenchDesktop?.floatingSettings?[["taskbar", "任务栏插件", "Taskbar plugin", "services"]]:[]),
    ["data", "数据与备份", "Data", "account"],
    ["shortcuts", "快捷键", "Shortcuts", "account"],
    ["about", "关于", "About", "account"],
  ];
  const groups = [
    ["account", "个人设置"],
    ["services", "服务与用量"],
  ];
  const e = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const q = (s, r = document) => r.querySelector(s),
    qa = (s, r = document) => [...r.querySelectorAll(s)];
  const call = (method, url, body, options) => api(method, url, body, options);
  const paint = (root, html) =>
    window.workbenchDesign
      ? window.workbenchDesign.paint(root, html)
      : (root.innerHTML = html);
  let data = null,
    owner = "",
    usageTimer = null,
    loadSequence = 0;
  const label = (s) => (data?.config.locale === "en-US" ? s[2] : s[1]);
  const button = (text, id, ghost = true) =>
    `<button type="button" class="btn ${ghost ? "ghost" : ""}" id="${id}">${text}</button>`;
  const title = (text, description, actions = "") =>
    `<div class="control-heading"><div><h2>${e(text)}${description?helpButton(description).outerHTML:""}</h2></div><div class="control-actions">${actions}</div></div>`;
  const field = (name, text, value = "", type = "text") =>
    `<label class="control-field">${text}<input name="${name}" type="${type}" value="${e(value)}" ${type === "number" ? 'min="0" step="any"' : ""}></label>`;
  const blank = (text) => `<div class="control-empty">${e(text)}</div>`;
  async function load(signal) {
    const identity = user?.username,
      ticket = ++loadSequence;
    const result = await api("GET", "/api/control", undefined, { signal });
    if (identity && user?.username === identity && ticket === loadSequence) {
      const switched = owner !== identity;
      data = result;
      owner = identity;
      data.uiOwner = identity;
      window.workbenchControlData = data;
      if (switched) window.workbenchAppearance?.config(data.config);
      refreshFooter();
    }
    return result;
  }
  async function refreshFooter() {
    window.dispatchEvent(new Event("workbench:profile"));
  }
  async function action(fn) {
    const identity = user?.username;
    try {
      await fn();
    } catch (error) {
      if (error.name !== "AbortError" && user?.username === identity)
        toast(error.message, {kind:"error"});
    }
  }
  function dialog(titleText, html, save) {
    const d = document.createElement("dialog");
    d.className =
      "control-dialog lingxi-dialog" +
      (location.hash.includes("usage") ? "" : " wb-redesign");
    d.setAttribute("aria-label", titleText);
    d.dataset.dialogSize="medium";
    d.innerHTML = `<form class="lingxi-dialog-form"><div class="control-dialog-head"><h3>${e(titleText)}</h3><button type="button" class="btn ghost dialog-close" aria-label="关闭">×</button></div><div class="lingxi-dialog-body">${html}<p class="control-form-error" role="alert"></p></div><div class="control-dialog-actions"><button type="submit" class="btn">保存</button><button type="button" class="btn ghost dialog-close">取消</button></div></form>`;
    document.body.append(d);
    const focus = document.activeElement;
    d.addEventListener("close", () => {
      d.remove();
      if (focus?.isConnected) focus.focus();
    });
    const baseline=JSON.stringify([...new FormData(q('form',d))]);let saving=false;
    const close=()=>{if(saving){toast('正在保存，关闭窗口后操作仍会继续',{kind:'info'});d.close();return;}if(JSON.stringify([...new FormData(q('form',d))])!==baseline&&!confirm('尚未保存，关闭窗口并放弃修改？'))return;d.close();};
    qa(".dialog-close", d).forEach((b) => (b.onclick = close));
    d.addEventListener('cancel',event=>{event.preventDefault();close();});
    q("form", d).onsubmit = async (event) => {
      event.preventDefault();
      const submit = q("[type=submit]", d);
      if (submit.disabled) return;
      submit.disabled = true;
      saving=true;
      try {
        await save(Object.fromEntries(new FormData(event.target)), d);
        if(!d.isConnected)toast('保存完成',{kind:'success'});
        d.close();
      } catch (error) {
        if(d.isConnected)q(".control-form-error", d).textContent = error.message;else toast(error.message,{kind:'error'});
      } finally {
        submit.disabled = false;
        saving=false;
      }
    };
    d.showModal();
    q("input,textarea,select", d)?.focus();
    return d;
  }
  function showResult(titleText, text) {
    const d = dialog(
      titleText,
      `<pre class="control-result"></pre>`,
      async () => {},
    );
    q("pre", d).textContent = text;
    q("[type=submit]", d).textContent = "完成";
  }
  function download(value, name) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function viewHeader(root, text, desc, actions) {
    const sharedTitle=root.closest('.settings-dialog')?.querySelector('#settings-title'),same=sharedTitle?.textContent===text;
    if(same){sharedTitle.querySelector('[data-section-help]')?.remove();if(desc){const help=helpButton(desc);help.dataset.sectionHelp='';sharedTitle.append(help);}}
    paint(root,(same?(actions?`<div class="control-heading"><div class="control-actions">${actions}</div></div>`:''):title(text,desc,actions))+'<div class="control-content"></div>');
    return q('.control-content',root);
  }
  async function settings(root, legacy) {
    if (!root.closest("dialog")) clearInterval(usageTimer);
    const hash = location.hash,
      ticket = (root._settingsSequence || 0) + 1;
    root._settingsSequence = ticket;
    if (!root.querySelector(".settings-dialog"))
      root.innerHTML = '<div class="control-loading">正在读取设置…</div>';
    let current;
    try {
      current = await load(root.closest(".module-surface")?._wbAbort?.signal);
    } catch (err) {
      if (root.isConnected && ticket === root._settingsSequence)
        toast(err.message, {kind:"error"});
      return;
    }
    if (
      !root.isConnected ||
      !user ||
      owner !== user.username ||
      location.hash !== hash ||
      ticket !== root._settingsSequence
    )
      return;
    const requestedSection = location.hash.split("/")[2];
    const requested = requestedSection === "updates" ? "about" : (requestedSection || "general");
    if(requestedSection === "updates")history.replaceState(history.state,'',location.pathname+location.search+'#/settings/about');
    const selected = sections.find((s) => s[0] === requested) || sections[0];
    root
      .closest(".module-surface")
      ?.classList.toggle("wb-redesign", selected[0] !== "usage");
    const settingsIcons = { general: "settings", appearance: "sun", modelProvider: "spark", usage: "chart", taskbar: "monitor", data: "database", shortcuts: "keyboard", about: "info" };
    const holder = window.WorkbenchPapilotSettings.render(root, {
      groups: groups.map(([id, name]) => ({
        label: data.config.locale === "en-US" ? (id === "account" ? "Personal" : "Services and usage") : name,
        entries: sections.filter(section => section[3] === id).map(section => ({
          page: section[0], label: label(section), keywords: section[1] + " " + section[2],
          icon: settingsIcons[section[0]],
        })),
      })),
      page: selected[0],
      title: label(selected),
      showIndex: !requestedSection,
      english: data.config.locale === "en-US",
      goTo: id => { location.hash = "#/settings/" + id; },
      close: () => window.settingsCenter?.isOpen() ? window.settingsCenter.close() : (location.hash = "#/overview"),
    });
    if (root.dataset.section === selected[0]) return;
    window.workbenchDesign?.dispose(holder);
    holder.replaceChildren();
    root.dataset.section = selected[0];
    const panel = document.createElement("div");
    panel.className = "settings-card";
    holder.append(panel);
    holder._wbUnsaved = () =>
      panel._wbUnsaved
        ? panel._wbUnsaved()
        : !!panel.querySelector('form [data-wb-dirty="true"]');
    holder._wbFlush = () => panel._wbFlush ? panel._wbFlush() : Promise.resolve(!holder._wbUnsaved() || confirm('当前操作尚未提交，放弃并离开？'));
    holder._wbDispose = () => {
      panel._wbDispose?.();
      panel._wbUnsaved = null;
    };
    if (selected[0] === "about") {
      window.LingxiDesign.mountAbout(panel);
      return;
    }
    if(selected[0]==="taskbar"){void window.mountTaskbarSettings(panel);return;}
    if (selected[0] === "general") return accountSettings(panel);
    if (selected[0] === "data") return dataSettings(panel);
    if (selected[0] === "appearance") return appearance(panel);
    if (selected[0] === "modelProvider") return providers(panel);
    if (selected[0] === "usage") return usageSettings(panel);
    if (selected[0] === "shortcuts") return shortcuts(panel);

  }
  const extraScopes = extraAgentIds.map(id => [id, extraAgentSources[id].label]);
  const logPath = id => data.config[id + "Path"] ?? data.localAgentPaths?.[id] ?? data[{codex:"defaultCodexPath",zcode:"defaultZcodePath",dsh:"defaultDshPath"}[id]] ?? "";
  function usageSettings(root) {
    const scopes = [
      ["codex", "Codex"],
      ["zcode", "ZCode"],
      ["dsh", "DeepSeek Harness"],
      ...extraScopes,
    ];
    const body = viewHeader(root, "用量采集", "");
    const sourceStatus=scope=>{const detected=data.localAgentStatus?.[scope];return detected?.detected?data.config[scope+'Enabled']?'已启用':'已检测到':detected?.configured?'未检测到':'未设置目录';};
    body.innerHTML =
      '<form class="control-section" data-log-settings>' +
      scopes
        .map(
          ([scope, name]) =>
            `<fieldset class="agent-settings-group" aria-label="${name} 用量采集" data-agent-setting="${scope}" data-detected="${!!data.localAgentStatus?.[scope]?.detected}"><div class="agent-setting-head"><span class="agent-setting-name">${usageIcon(scope)}<span>${name}</span></span><input class="switch" role="switch" aria-label="${name} 自动采集" name="${scope}Enabled" type="checkbox" ${scope==="claude"?'aria-describedby="claude-local-observation"':""} ${data.config[scope + "Enabled"] ? "checked" : ""}></div>
            ${scope==="claude"?'<small class="meta" id="claude-local-observation">同时统计 Skill 调用，仅在本机保存日期、技能名和去重摘要，不上传。关闭后保留历史记录。</small>':""}
            <details class="agent-setting-details"><summary><span data-agent-status>${sourceStatus(scope)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary><div class="agent-setting-fields">${field(scope + "Path", extraAgentSources[scope]?.input || "日志目录", logPath(scope))}${isExtraAgent(scope) ? `<label class="settings-row settings-toggle"><span class="settings-name">在用量监测显示</span><input class="switch" role="switch" aria-label="${name} 在用量监测显示" name="${scope}Visible" type="checkbox" ${data.config[scope + "Visible"] !== false ? "checked" : ""}></label>` : ""}</div></details></fieldset>`,
        )
        .join("") +
      '<p class="control-form-error" role="alert"></p><div class="settings-save-status"><span role="status"></span><button type="button" class="btn ghost" data-autosave-retry hidden>重试</button></div></form><a href="#/usage" class="btn ghost">打开用量监测</a>';
    const form = q("form", body);
    root._wbUnsaved = () => !!form.querySelector("[data-wb-dirty=true]");
    const feature = document.createElement("section");
    feature.className = "wb-panel";
    feature.innerHTML = `<h3>实验与提示词</h3>${[
      [
        "promptAutosave",
        "提示词自动保存",
        "",
      ],
      [
        "promptAIEnabled",
        "允许 AI 评估与优化",
        "仅在点击后发送提示词到当前账号配置的 AI 服务。",
      ],
    ]
      .map(
        ([name, label, desc]) =>
          `<label class="wb-setting-switch"><span>${label}${desc?`<small>${desc}</small>`:""}</span><input type="checkbox" class="switch" role="switch" data-feature="${name}" ${data.config[name] ? "checked" : ""}></label>`,
      )
      .join(
        "",
      )}<p class="wb-inline-error" data-feature-error role="alert"></p><a class="btn ghost" href="prices.html" data-price-page>查看模型价格与汇率 ↗</a>`;
    body.append(feature);
    qa("[data-feature]", feature).forEach(
      (input) =>
        (input.onchange = async () => {
          input.disabled = true;
          const before = !input.checked;
          try {
            const r = await call("POST", "/api/features", {
              [input.dataset.feature]: input.checked,
            });
            await load();
            if (!root.isConnected) return;
            delete input.dataset.wbDirty;
            window.dispatchEvent(
              new CustomEvent("workbench:features", { detail: r.features }),
            );
            toast(r.task ? "已开启，价格缓存正在后台准备" : "设置已保存", {kind:"success"});
          } catch (error) {
            if (root.isConnected) {
              input.checked = before;
              q("[data-feature-error]", feature).textContent = error.message;
            }
          } finally {
            if (input.isConnected) {
              input.disabled = false;
              window.WorkbenchUI.refreshControls?.(feature);
            }
          }
        }),
    );
    const read = () => Object.fromEntries(scopes.flatMap(([scope]) => [
      [scope + "Path", form.elements[scope + "Path"].value.trim()],
      [scope + "Enabled", form.elements[scope + "Enabled"].checked],
      ...(isExtraAgent(scope) ? [[scope + "Visible", form.elements[scope + "Visible"].checked]] : []),
    ]));
    const autosave = window.createSettingsAutosave({initial: read(), read,
      write: async patch => { await call("POST", "/api/control/config", patch); await load();scopes.forEach(([scope])=>{const card=form.querySelector('[data-agent-setting="'+scope+'"]');card.dataset.detected=String(!!data.localAgentStatus?.[scope]?.detected);card.querySelector('[data-agent-status]').textContent=sourceStatus(scope);}); },
      status: (state, error) => {
        if (!root.isConnected) return;
        q("[role=status]", form).textContent = ({pending:"等待保存…",saving:"正在保存…",saved:"已保存",error:"保存失败"})[state] || "";
        q("[role=alert]", form).textContent = error?.message || "";
        q("[data-autosave-retry]", form).hidden = state !== "error";
        if (state === "saved") qa("[data-wb-dirty]", form).forEach(el => delete el.dataset.wbDirty);
      },
    });
    form.oninput = form.onchange = () => autosave.change();
    form.onsubmit = event => { event.preventDefault(); void autosave.flush(); };
    q("[data-autosave-retry]", form).onclick = () => autosave.flush();
    root._wbUnsaved = autosave.dirty;
    root._wbFlush = autosave.flush;
    root._wbDispose = autosave.dispose;
  }

  function accountSettings(root) {
    const body = viewHeader(root, "个人资料", "");
    window.LingxiDesign.identity(body, { name: state.settings.display_name || user.display_name, avatar: data.avatar?.url, save: async (name, avatar, remove) => {
      await call("POST", "/api/profile", { displayName: name });
      if (avatar) await call("POST", "/api/profile/avatar", { data: avatar });
      if (remove) await call("POST", "/api/profile/avatar", { remove: true });
      await load(); await refresh(); refreshFooter();
    }});
  }
  function dataSettings(root) {
    const body = viewHeader(
      root,
      "数据与备份",
      "备份整个 Profile，包含工作内容、个人资料、设置与凭据。",
    );
    body.innerHTML =
      '<section class="control-section profile-backup-panel"><header class="backup-heading"><div><h3>加密备份</h3><p>工作内容、设置与凭据</p></div><button class="btn" data-backup>创建备份</button></header><div class="backup-library-heading"><span data-backup-summary>正在读取…</span><button class="btn ghost" data-export-profile>导出当前 Profile</button></div><p class="control-form-error" role="alert"></p><div data-backup-list role="status">正在读取备份…</div><p class="backup-password-note">恢复时需要备份口令，请妥善保存。</p></section>';
    body.classList.add('profile-settings');
    const identity = user.username,
      active = () => root.isConnected && user?.username === identity;
    const passwordDialog = (title, confirmPassword, submit, submitLabel) => {
      const modal=dialog(
        title,
        `<label class="control-field">备份口令${helpButton("口令仅用于本次加密或恢复，不保存在浏览器。").outerHTML}<input type="password" name="password" required minlength="8" maxlength="1024" autocomplete="new-password"></label>${confirmPassword ? '<label class="control-field">再次输入口令<input type="password" name="confirmPassword" required minlength="8" autocomplete="new-password"></label>' : ""}`,
        async (fields) => {
          if (confirmPassword && fields.password !== fields.confirmPassword)
            throw new Error("两次输入的口令不一致");
          await submit(fields.password);
        },
      );
      modal.querySelector("button[type=submit]").textContent=submitLabel;
      return modal;
    };
    const reloadProfile = async () => {
      const result = await call("GET", "/api/profile/session", undefined, {
        auth: true,
      });
      if (result.user?.username !== user?.username) {
        window.settingsCenter?.close(false, true);
        layoutStorage.resetSession();
      }
      user = result.user;
      await refresh();
      render();
    };
    const downloadBackup = async (filename) => {
      const response = await fetch(
        "/api/backups/file?file=" + encodeURIComponent(filename),
      );
      if (!response.ok)
        throw new Error((await response.json()).error || "备份下载失败");
      const url = URL.createObjectURL(await response.blob()),
        a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const list = async () => {
      try {
        const result = await call("GET", "/api/backups");
        if (!active()) return;
        q("[data-backup-summary]",body).textContent=result.backups.length?result.backups.length+" 份备份":"备份记录";
        q("[data-backup-list]", body).innerHTML = result.backups.length
          ? result.backups
              .map(
                (row) =>
                  `<div class="resource-row backup-record"><span class="backup-record-mark" aria-hidden="true">↺</span><div class="resource-details"><h3>${e(new Date(row.at * 1000).toLocaleString())}</h3><small>${(row.size / 1024).toFixed(1)} KB · 已加密</small></div><div class="resource-actions"><button class="btn ghost" data-download-backup="${e(row.file)}">下载</button><button class="btn ghost" data-restore-profile="${e(row.file)}">恢复</button></div></div>`,
              )
              .join("")
          : '<div class="backup-empty"><strong>还没有备份</strong><span>创建第一份备份，保留当前工作空间。</span></div>';
        qa("[data-download-backup]", body).forEach(
          (b) =>
            (b.onclick = () =>
              action(() => downloadBackup(b.dataset.downloadBackup))),
        );
        qa("[data-restore-profile]", body).forEach(
          (b) =>
            (b.onclick = () => {
              if (!confirm("恢复此 Profile 备份？当前资料会先生成加密恢复副本。"))
                return;
              passwordDialog("恢复 Profile", false, async (password) => {
                await call("POST", "/api/restore", {
                  file: b.dataset.restoreProfile,
                  password,
                });
                await reloadProfile();
                toast("Profile 已恢复", {kind:"success"});
              }, "恢复");
            }),
        );
      } catch (error) {
        if (active()) {q("[role=alert]", body).textContent = error.message;const host=q("[data-backup-list]",body);host.innerHTML='<button type="button" class="btn ghost" data-backup-retry>重新读取备份</button>';host.querySelector("button").onclick=list;}
      }
    };
    q("[data-backup]", body).onclick = () =>
      passwordDialog("创建加密备份", true, async (password) => {
        await call("POST", "/api/backup", { password });
        toast("加密备份已创建", {kind:"success"});
        await list();
      }, "创建备份");
    q("[data-export-profile]", body).onclick = () =>
      passwordDialog("导出加密 Profile", true, async (password) => {
        const result = await call("POST", "/api/backup", { password });
        await downloadBackup(result.file);
        await list();
        toast("加密 Profile 已导出", {kind:"success"});
      }, "导出");
    if (!window.workbenchDesktop) {
      const access = document.createElement("section");
      access.className = "control-section";
      access.innerHTML =
        '<h3>局域网访问'+helpButton('重启后台后生效；实例凭证每次启动更新，仅本机可见。').outerHTML+'</h3><label class="control-checkbox"><input type="checkbox" data-lan-enabled>允许局域网设备访问</label><span class="settings-save-status" data-lan-status role="status"></span><button class="btn ghost" data-lan-retry hidden>重试</button><details><summary>查看实例访问凭证</summary><input class="wb-instance-token" readonly aria-label="实例访问凭证" autocomplete="off"><button class="btn ghost" data-copy-token>复制凭证</button></details><p role="alert" class="control-form-error"></p>';
      body.append(access);
      const lanInput=q("[data-lan-enabled]",access);lanInput.disabled=true;
      let autosave;
      call("GET", "/api/instance/access").then(result=>{
        if(!active())return;
        lanInput.checked=result.host==="0.0.0.0";lanInput.disabled=false;
        q(".wb-instance-token",access).value=result.token;
        const read=()=>({enabled:lanInput.checked});
        autosave=window.createSettingsAutosave({initial:read(),read,write:async patch=>{await call("POST","/api/instance/access",patch)},status:(state,error)=>{
          if(!active())return;
          q("[data-lan-status]",access).textContent=({pending:"等待保存…",saving:"正在保存…",saved:"已保存，重启网页后台后生效",error:"保存失败"})[state]||"";
          q("[role=alert]",access).textContent=error?.message||"";
          q("[data-lan-retry]",access).hidden=state!=="error";
          if(state==="saved")delete lanInput.dataset.wbDirty;
        }});
        root._wbFlush=autosave.flush;root._wbUnsaved=autosave.dirty;
        const dispose=root._wbDispose;root._wbDispose=()=>{autosave.dispose();dispose?.()};
        lanInput.onchange=autosave.change;q("[data-lan-retry]",access).onclick=autosave.flush;
      }).catch(()=>access.remove());
      q("[data-copy-token]", access).onclick = () =>
        navigator.clipboard.writeText(q(".wb-instance-token", access).value).then(
          () => toast("实例凭证已复制", {kind:"success"}),
          () => toast("请选中凭证手动复制"),
        );
    }
    const profiles=document.createElement("section");profiles.className="control-section profile-identity-section";body.prepend(profiles);window.LingxiDesign.profileCards(profiles).catch(error=>profiles.textContent=error.message);
    list();
    window.profileManagement?.mount(body);
    const restart = document.createElement("button");
    restart.className = "btn ghost onboarding-start-again";
    restart.textContent = "重新打开启动引导";
    restart.onclick = () =>
      window.lingxiOnboarding?.open().catch((error) => toast(error.message, {kind:"error"}));
    body.append(restart);
  }

  function appearance(root) {
    const body = viewHeader(root, "外观", "");
    const numericOptions = (start, end, step, suffix) =>
      Array.from({length: (end-start)/step + 1}, (_, index) => {
        const value = start + index*step;
        return `<option value="${value}">${value}${suffix}</option>`;
      }).join("");
    const choose = (field, value, suffix = "") => {
      const code = String(value);
      if (!Array.from(field.options || []).some(option => option.value === code) && suffix && Number.isFinite(Number(value)))
        field.add(new Option(code + suffix, code));
      field.value = code;
    };
    body.innerHTML = `<form class="settings-page appearance-settings" data-appearance-form><h3 class="settings-section-title">视觉样式</h3><div class="settings-card appearance-mode-card" data-papilot-theme></div><select id="appearance-theme" hidden aria-hidden="true" tabindex="-1"><option value="system">跟随系统</option><option value="zai-light">浅色</option><option value="zai-dark">深色</option></select><label class="settings-row settings-choice"><span>浅色主题预设</span><select data-papilot-control hidden id="appearance-preset">${window.workbenchAppearance.presets.map(p=>'<option value="'+p.id+'">'+p.name+'</option>').join('')}</select></label><label class="settings-row settings-choice"><span>界面风格</span><select data-papilot-control hidden id="appearance-style" aria-label="界面风格">${window.workbenchAppearance.styles.map(p=>'<option value="'+p.id+'">'+p.label+'</option>').join('')}</select></label><div class="settings-row settings-choice"><div><label for="appearance-font">界面字号</label></div><div class="appearance-range"><select data-papilot-control hidden id="appearance-font" aria-label="界面字号">${numericOptions(12, 18, 2, " px")}</select></div></div><div class="settings-row settings-choice"><div><label for="page-zoom">页面缩放</label></div><div class="appearance-range"><select data-papilot-control hidden id="page-zoom" aria-label="页面缩放">${numericOptions(60, 160, 5, "%")}</select><button type="button" class="btn ghost" data-zoom-reset>100%</button></div></div><label class="settings-row settings-choice"><span>强调色</span><select data-papilot-control hidden id="appearance-accent"><option value="preset">主题默认</option><option value="blue">蓝色</option><option value="violet">紫色</option><option value="teal">青绿色</option><option value="orange">橙色</option></select></label><label class="settings-row settings-choice"><span>界面亮度</span><div><select data-papilot-control hidden id="appearance-brightness" aria-label="界面亮度">${numericOptions(85, 110, 1, "%")}</select></div></label><label class="settings-row settings-choice"><span>减少动画</span><input type="checkbox" class="switch" role="switch" id="appearance-motion"></label><label class="settings-row settings-choice"><span>界面模式</span><select data-papilot-control hidden id="interface-mode"><option value="office">办公</option><option value="coding">编程</option></select></label><label class="settings-row settings-choice"><span>菜单语言</span><select data-papilot-control hidden id="menu-locale"><option value="zh-CN">简体中文</option><option value="en-US">English</option><option value="system">跟随系统</option></select></label><button type="button" class="btn ghost" data-appearance-reset>恢复默认设置</button><p class="control-form-error" role="alert"></p><div class="settings-save-status"><span role="status" aria-live="polite"></span><button type="button" class="btn ghost" data-autosave-retry hidden>重试</button></div></form>`;
    const form = q("form", body),
      appearance = window.workbenchAppearance,
      identity = user.username;
    const fields = {
      theme: q("#appearance-theme", root),
      themePreset: q("#appearance-preset", root),
      interfaceStyle: q("#appearance-style", root),
      uiFontSize: q("#appearance-font", root),
      accent: q("#appearance-accent", root),
      brightness: q("#appearance-brightness", root),
      reduceMotion: q("#appearance-motion", root),
      interfaceMode: q("#interface-mode", root),
      locale: q("#menu-locale", root),
    };
    let saved = {
        theme: appearance.theme,
        themePreset: data.config.themePreset || appearance.preset,
        interfaceStyle: data.config.interfaceStyle || "classic",
        uiFontSize:
          parseInt(
            getComputedStyle(document.documentElement).getPropertyValue(
              "--ui-font-size",
            ),
          ) || 14,
        accent: data.config.accent || "blue",
        brightness: data.config.brightness || 100,
        reduceMotion: !!data.config.reduceMotion,
        interfaceMode: data.config.interfaceMode || "office",
        locale: data.config.locale || "zh-CN",
      };
    const read = () =>
      Object.fromEntries(
        Object.entries(fields).map(([key, field]) => [
          key,
          field.type === "checkbox"
            ? field.checked
            : ["uiFontSize", "brightness"].includes(key)
              ? Number(field.value)
              : field.value,
        ]),
      );
        const preview = (value, origin) => {
      appearance.previewTheme(value.theme, origin);
      appearance.previewFontSize(value.uiFontSize);
      appearance.details(value);
    };
    const selects = window.WorkbenchPapilotSettings.mountSelects(form);
    const syncControls = () => {
      qa("[name=appearanceTheme]", form).forEach(
        (r) => (r.checked = r.value === fields.theme.value),
      );
      qa("[data-font-step]", form).forEach(
        (b) =>
          (b.disabled =
            Number(fields.uiFontSize.value) + Number(b.dataset.fontStep) < 12 ||
            Number(fields.uiFontSize.value) + Number(b.dataset.fontStep) > 18),
      );
      selects.update();
    };
    const show = (value) => {
      Object.entries(fields).forEach(([key, field]) => {
        if (field.type === "checkbox") field.checked = value[key];
        else choose(field, value[key], key === "uiFontSize" ? " px" : key === "brightness" ? "%" : "");
        delete field.dataset.wbDirty;
      });
      syncControls();
    };
    const autosave = window.createSettingsAutosave({initial: saved, read,
      write: async (patch, snapshot) => {
        await call("POST", "/api/control/config", patch);
        if (user?.username !== identity) return;
        saved = snapshot;
        appearance.config(saved);
        preview(read());
        await load();
        applyMode();
      },
      status: (state, error) => {
        if (!root.isConnected) return;
        q("[role=status]", form).textContent = ({pending:"等待保存…",saving:"正在保存…",saved:"已保存",error:"保存失败"})[state] || "";
        q("[role=alert]", form).textContent = error?.message || "";
        q("[data-autosave-retry]", form).hidden = state !== "error";
      },
    });
    const update = () => autosave.change();
    q("[data-autosave-retry]", form).onclick = () => autosave.flush();
    const themeModes = q("[data-papilot-theme]", form);
    window.WorkbenchPapilotSettings.mountThemeModes(themeModes, saved.theme, saved.themePreset);
    show(saved);
    const zoomInput=q('#page-zoom',form);
    const paintZoom=()=>{choose(zoomInput,window.WorkbenchPageZoom.get(),"%");selects.update();};
    zoomInput.onchange=()=>window.WorkbenchPageZoom.set(Number(zoomInput.value));
    q('[data-zoom-reset]',form).onclick=()=>window.WorkbenchPageZoom.set(100);
    window.addEventListener('workbench:zoom',paintZoom,{signal:root._wbAbort?.signal});paintZoom();
    root._wbUnsaved = autosave.dirty;
    root._wbFlush = autosave.flush;
    root._wbDispose = () => {autosave.dispose();window.WorkbenchPapilotSettings.dispose(themeModes);selects.dispose();window.removeEventListener('workbench:zoom',paintZoom);};
    const change = (event) => {
      if(event.target===fields.themePreset)fields.accent.value="preset";
      if (event.target.name === "appearanceTheme")
        fields.theme.value = event.target.value;
      fields.uiFontSize.value = String(
        Math.max(12, Math.min(18, Number(fields.uiFontSize.value) || 14)),
      );
      syncControls();
      preview(read(), event.target.closest(".appearance-mode"));
      update();
    };
    form.onchange = change;
    fields.brightness.oninput = change;
    fields.uiFontSize.oninput = change;
    qa("[data-font-step]", form).forEach(
      (b) =>
        (b.onclick = () => {
          fields.uiFontSize.value = String(
            Number(fields.uiFontSize.value) + Number(b.dataset.fontStep),
          );
          fields.uiFontSize.dispatchEvent(
            new Event("change", { bubbles: true }),
          );
        }),
    );
    q("[data-appearance-reset]", form).onclick = () => {
      show({
        theme: "zai-light",
        themePreset: "mist",
        interfaceStyle: "classic",
        uiFontSize: 14,
        accent: "blue",
        brightness: 100,
        reduceMotion: false,
        interfaceMode: "office",
        locale: "zh-CN",
      });
      preview(read());
      update();
    };
    form.onsubmit = event => { event.preventDefault(); void autosave.flush(); };
  }

  function applyMode() {
    document.documentElement.dataset.interfaceMode =
      data?.config.interfaceMode || "office";
    q("#shell-page")?.setAttribute(
      "title",
      data?.config.interfaceMode === "coding" ? "编程工作模式" : "办公工作模式",
    );
  }
  function providers(root) {
    const body = viewHeader(
      root,
      "模型服务",
      "兼容 Chat Completions 的服务商，密钥只保存在当前账号的服务端。",
      button("添加服务", "provider-add", false),
    );
    const draw = () => {
      if (!body.isConnected) return;
      paint(
        body,
        data.providers.length
          ? `<div class="resource-list">${data.providers.map((p) => `<article class="resource-row" data-id="${e(p.id)}"><div class="resource-icon">API</div><div class="resource-details"><h3>${e(p.name)} ${data.config.defaultProvider === p.id ? '<span class="control-badge">默认</span>' : ""}</h3><p>${e(p.model)} · ${e(p.baseUrl)}</p><small>${p.configured ? "密钥已配置" : "尚未配置密钥"} · ${p.enabled ? "启用" : "停用"} · ${p.rates && Object.keys(p.rates).length ? "已设置估算单价" : "未设置单价"}</small></div><div class="resource-actions"><button class="btn ghost" data-provider-default="${e(p.id)}">设为默认</button><button class="btn ghost" data-provider-test="${e(p.id)}">测试连接</button><button class="btn ghost" data-provider-edit="${e(p.id)}">编辑</button><button class="btn ghost" data-provider-delete="${e(p.id)}">删除</button></div></article>`).join("")}</div>`
          : blank("添加模型服务后，可用于提示词评估、优化与待办识别。"),
      );
      qa("[data-provider-edit]", body).forEach(
        (b) =>
          (b.onclick = () =>
            edit(data.providers.find((p) => p.id === b.dataset.providerEdit))),
      );
      qa("[data-provider-default]", body).forEach(
        (b) =>
          (b.onclick = () =>
            action(async () => {
              await call("POST", "/api/control/config", {
                defaultProvider: b.dataset.providerDefault,
              });
              await load();
              draw();
            })),
      );
      qa("[data-provider-test]", body).forEach(
        (b) =>
          (b.onclick = () =>
            action(async () => {
              b.disabled = true;
              try {
                const r = await call("POST", "/api/control/provider/test", {
                  id: b.dataset.providerTest,
                });
                if (!body.isConnected) return;
                showResult(
                  "服务连接成功",
                  r.models.join("\n") || "连接成功，服务未提供模型列表。",
                );
              } finally {
                b.disabled = false;
              }
            })),
      );
      qa("[data-provider-delete]", body).forEach(
        (b) =>
          (b.onclick = () =>
            action(async () => {
              if (!confirm("删除此服务配置与密钥？")) return;
              await call("POST", "/api/control/provider", {
                id: b.dataset.providerDelete,
                delete: true,
              });
              await load();
              draw();
            })),
      );
      qa(".resource-actions button", body).forEach((b) => {
        const handler = b.onclick;
        b.disabled = !!b._wbPending;
        b.onclick = async (event) => {
          if (b._wbPending) return;
          b._wbPending = true;
          b.disabled = true;
          try {
            return await handler(event);
          } finally {
            b._wbPending = false;
            b.disabled = false;
          }
        };
      });
    };
    const edit = (p = {}) =>
      dialog(
        p.id ? "编辑模型服务" : "添加模型服务",
        `<div class="control-form-grid">${field("name", "服务商名称", p.name || "")}${field("model", "模型名称", p.model || "")}${field("baseUrl", "API 地址（至 /v1）", p.baseUrl || "")}${field("apiKey", p.configured ? "API Key（留空保留）" : "API Key", "", "password")}</div><details><summary>设置费用估算单价（每百万 Token）${helpButton("按实际套餐填写；未填写的分项保持未知。").outerHTML}</summary><div class="control-form-grid">${field("input", "普通输入", p.rates?.input ?? "", "number")}${field("output", "输出", p.rates?.output ?? "", "number")}${field("cached", "缓存输入", p.rates?.cached ?? "", "number")}<label class="control-field">币种<select name="currency"><option>CNY</option><option ${p.rates?.currency === "USD" ? "selected" : ""}>USD</option></select></label></div></details><label class="control-checkbox"><input name="enabled" type="checkbox" ${p.enabled !== false ? "checked" : ""}>启用服务</label>`,
        async (f) => {
          const rates =
            f.input !== "" && f.output !== "" && f.cached !== ""
              ? {
                  input: Number(f.input),
                  output: Number(f.output),
                  cached: Number(f.cached),
                  currency: f.currency,
                }
              : {};
          await call("POST", "/api/control/provider", {
            ...f,
            id: p.id,
            enabled: f.enabled === "on",
            rates,
          });
          await load();
          draw();
          toast("模型服务已保存", {kind:"success"});
        },
      );
    q("#provider-add", root).onclick = () => edit();
    draw();
  }
  function saveForm(form, save) {
    form.onsubmit = async (event) => {
      event.preventDefault();
      const button = q("button", form);
      if (button.disabled) return;
      button.disabled = true;
      const fields = qa("input,textarea,select", form).map((el) => ({
        el,
        value: el.value,
        checked: el.checked,
      }));
      try {
        await save();
        if (form.isConnected) {
          fields.forEach(({ el, value, checked }) => {
            if (el.value === value && el.checked === checked)
              delete el.dataset.wbDirty;
          });
          toast("设置已保存", {kind:"success"});
        }
      } catch (error) {
        if (form.isConnected && error.name !== "AbortError")
          toast(error.message, {kind:"error"});
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    };
  }
  function shortcuts(root) {
    const body = viewHeader(root, "快捷键", "使用不重复的 Ctrl 或 Meta 组合键。"),
      defaults = { search: "Ctrl+K", sidebar: "Ctrl+B", settings: "Ctrl+," },
      values = { ...defaults, ...data.config.shortcuts };
    body.innerHTML = `<form id="shortcut-form" class="control-section">${Object.entries(
      values,
    )
      .map(([key, value]) =>
        field(
          key,
          {
            search: "搜索与跳转",
            sidebar: "收起 / 展开侧边栏",
            settings: "打开设置",
          }[key],
          value,
        ),
      )
      .join(
        "",
      )}<div class="settings-save-status"><span role="status"></span><button type="button" class="btn ghost" data-autosave-retry hidden>重试</button></div><p role="alert" class="control-form-error"></p></form>`;
    const form=q("form",body), read=()=>({shortcuts:Object.fromEntries(new FormData(form))});
    const autosave=window.createSettingsAutosave({initial:read(),read,write:async patch=>{
      const next=patch.shortcuts;
      if(Object.values(next).some(v=>!/^(Ctrl|Meta)\+[a-zA-Z,]$/.test(v)) || new Set(Object.values(next).map(v=>v.toLowerCase())).size!==3) throw Error("请使用不重复的 Ctrl/Meta 组合键");
      await call("POST","/api/control/config",patch);await load();
    },status:(state,error)=>{
      if(!root.isConnected)return;
      q("[role=status]",form).textContent=({pending:"等待保存…",saving:"正在保存…",saved:"已保存",error:"保存失败"})[state]||"";
      q("[role=alert]",form).textContent=error?.message||"";
      q("[data-autosave-retry]",form).hidden=state!=="error";
      if(state==="saved")qa("[data-wb-dirty]",form).forEach(el=>delete el.dataset.wbDirty);
    }});
    root._wbFlush=autosave.flush;root._wbUnsaved=autosave.dirty;root._wbDispose=autosave.dispose;
    form.oninput=autosave.change;form.onsubmit=event=>{event.preventDefault();void autosave.flush()};q("[data-autosave-retry]",form).onclick=autosave.flush;
  }

  function reveal(root) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    [...root.children].forEach((el, i) => {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { opacity: 0, transform: "translateY(12px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        {
          duration: 260,
          delay: Math.min(i, 5) * 24,
          easing: "cubic-bezier(.2,.7,.3,1)",
        },
      );
    });
  }
  function usageIcon(id) {
    if(id==="opencode") return '<picture class="usage-tab-icon agent-opencode"><img src="assets/agent-opencode.svg" alt=""><img src="assets/agent-opencode-dark.svg" alt=""></picture>';
    if(isExtraAgent(id)) return `<img class="usage-tab-icon" src="assets/agent-${id}.svg" alt="">`;
    if(id==="dsh")return '<img class="usage-tab-icon usage-dsh-logo" src="assets/dsh-logo.svg" alt="">';
    if (id === "codex")
      return '<img class="usage-tab-icon usage-codex-logo" src="assets/openai-blossom-black.svg" alt="">';
    return id === "zcode"
      ? '<svg class="usage-tab-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16L4 19h16" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg class="usage-tab-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  async function usage(root) {
    window.usageCharts?.dispose(root);
    clearInterval(usageTimer);
    const surface=root.closest('.module-surface'),restored=surface?._wbSaved?.custom?.usage;
    let valueCurrency =
      window.wbLayoutStorage.getItem("wb-usage-value-currency") || "CNY";
    if (!["USD", "CNY"].includes(valueCurrency)) valueCurrency = "CNY";
    let scope = restored?.scope || window.wbLayoutStorage.getItem("wb-usage-scope") || "overview",
      connections = [],
      generation = 0,
      paintedKey = "",
      detailsPaused = false,
      scheduled;
    const cache = new Map(),
      inflight = new Map(),
      controllers = new Map(),
      filters = new Map(restored?.filters||[]);
    // Reject older responses immediately, but only invalidate other filters
    // after valuation has settled. A brief sync/valuation warm-up must not
    // evict previously usable ranges and turn every filter click into SQL.
    let cacheVersion = "", settledCacheVersion = "";
    const day = at => Math.floor((at + 28800000) / 86400000);
    const cachedEntry = key => {
      const item = cache.get(key);
      if (!item) return;
      const now = Date.now();
      if (day(item.at) !== day(now) || (item.rolling && Math.floor(item.at / 60000) !== Math.floor(now / 60000))) {
        cache.delete(key);
        return;
      }
      return item;
    };
    const putCache = (key, value) => {
      const version = [value.dataVersion, value.priceVersion ?? value.valuation?.priceVersion].join(":");
      const prior = cacheVersion.split(":").map(Number), next = version.split(":").map(Number);
      if (cacheVersion && (next[0] < prior[0] || next[1] < prior[1])) return false;
      if (!value.warming && settledCacheVersion !== version) {
        cache.clear();
        settledCacheVersion = version;
      }
      cacheVersion = version;
      cache.delete(key);
      // Count the dominant objects without serializing an entire chart on
      // every click. A single oversized snapshot remains visible, not cached.
      let weight = 0;
      for (const snapshot of [value, value.valuation]) {
        if (!snapshot) continue;
        weight += (snapshot.activity?.length || 0) + (snapshot.groups?.length || 0) + (snapshot.events?.length || 0);
        for (const row of snapshot.daily || []) weight += 1 + (row.models?.length || 0);
        for (const options of Object.values(snapshot.options || {})) weight += options.length;
      }
      if (weight > 12000) return;
      cache.set(key, {value,version,weight,at:Date.now(),rolling:new URLSearchParams(key).get("period") === "24h"});
      let total = 0;
      for (const entry of cache.values()) total += entry.weight;
      while (cache.size > 8 || total > 12000) {
        const oldest = cache.keys().next().value;
        total -= cache.get(oldest).weight;
        cache.delete(oldest);
      }
    };
    let accountsGeneration = 0;
    if (!["overview", "codex", "zcode", "dsh", ...extraAgentIds.filter(id => data.config[id + "Visible"] !== false)].includes(scope)) scope = "overview";
    window.usageCharts.track(root, () => {
      generation++;
      accountsGeneration++;
      controllers.forEach((c) => c.abort());
      controllers.clear();
      inflight.clear();
      clearTimeout(scheduled);
      clearInterval(usageTimer);
      usageTimer = null;
    });
    root.classList.add("usage-stable");
    root.innerHTML = `<div class="usage-tabs"><div class="usage-tab-list" role="tablist" aria-label="用量来源">${[
      ["overview", "总览"],
      ["codex", "Codex"],
      ["zcode", "ZCode"],
      ["dsh", "DeepSeek Harness"],
      ...extraScopes.filter(([id]) => data.config[id + "Visible"] !== false),

    ]
      .map(
        ([id, name]) =>
          `<button class="btn ${id === scope ? "" : "ghost"}" role="tab" id="usage-tab-${id}" aria-controls="usage-panel" aria-selected="${id === scope}" data-usage-tab="${id}">${usageIcon(id)}<span>${name}</span></button>`,
      )
      .join(
        "",
      )}</div></div><div class="usage-surface" id="usage-panel" role="tabpanel"><div class="usage-account-slot" data-open="false"><div id="usage-accounts"></div></div><div class="usage-toolbar"><label>时间范围<select id="usage-days">${[
      [7, "近 7 天"],
      [30, "近 30 天"],
      [90, "近 90 天"],
      [366, "近一年"],
    ]
      .map(
        ([n, t]) =>
          `<option value="${n}" ${n === 30 ? "selected" : ""}>${t}</option>`,
      )
      .join(
        "",
      )}</select></label><label class="usage-source-slot"><span id="usage-source-label">来源</span><select id="usage-source"><option value="">全部</option></select><span class="usage-account-select" hidden><img class="usage-provider-logo" alt="" hidden><select id="usage-account"><option value="">选择连接</option></select></span></label>${["provider", "model", "project"].map((k) => `<label>${{ provider: "服务商", model: "模型", project: "工作区" }[k]}<select id="usage-${k}"><option value="">全部</option></select></label>`).join("")}</div><p id="usage-source-notice" class="usage-source-notice" role="status" hidden></p><div id="usage-body"></div><section class="control-section usage-connect"><label class="control-field">日志目录<input id="codex-path"></label><div class="control-actions">${button("连接日志", "codex-connect", false)}${button("断开", "codex-disconnect")}<span id="usage-sync-result" class="meta"></span></div></section></div>`;
    const body = q("#usage-body", root),
      accounts = q("#usage-accounts", root);
    window.usageView.init(body);
    // The shell moves these live tabs into the module bar. Keep their original
    // listeners, sorting, ARIA relationships and focus while switching scopes.
    const tabList = q(".usage-tab-list", root);
    const stopSorting = window.workbenchUI?.sortable(
      tabList,
      "[data-usage-tab]",
      "wb-usage-order",
    );
    if (stopSorting) window.usageCharts.track(root, stopSorting);
    const select = (k) => q("#usage-" + k, root);
    const modelFilter = window.usageFilters.models(
      root,
      select("model"),
      () => {
        remember();
        request();
      },
      () => "wb-usage-models:" + scope,
    );
    const dateFilter = window.usageFilters.range(root, () => request(),{segmented:true}),
      keyFilter = window.usageFilters.keys(root, () => {
        remember();
        request();
      });
    const keySlot = document.createElement("label");
    keySlot.className = "usage-key-slot";
    keySlot.hidden = true;
    keySlot.append(document.createTextNode("APIKey"), keyFilter.shell);
    select("provider").closest("label").after(keySlot);
    const query = () => {
      const params = new URLSearchParams({ scope, ...dateFilter.params() });
      if (scope !== "api") params.set("value_currency", valueCurrency);
      if (scope === "codex") params.set("source", "codex");
      ["source", "provider", "project"].forEach((k) => {
        if (scope === "api" && ["source", "project", "provider"].includes(k))
          return;
        const v = select(k).value;
        if (v && !(scope === "codex" && k === "source")) params.set(k, v);
      });
      modelFilter
        .get()
        .slice()
        .sort()
        .forEach((model) => params.append("models", model));
      if (scope === "api") {
        params.set("supplier", select("account").value);
        if (keyFilter.get().length)
          params.set("connection_ids", keyFilter.get().join(","));
      }
      return params;
    };
    const paint = (result, key) => {
      const bindingStarted = performance.now();
      ["source", "provider", "model", "project"].forEach((k) =>
        window.usageView.options(
          select(k),
          (result.options[k] || []).filter(
            (v) => k !== "source" || v !== "official",
          ),
          "全部",
        ),
      );
      modelFilter.update(result.options.model || []);
      if (
        scope === "codex" &&
        result.dataSource?.kind === "local-logs" &&
        !select("source").value
      )
        select("source").value = "codex";
      remember();
      drawUsage(body, result);
      window.usageView.updateSessions(body,key,result.dataVersion+':'+result.priceVersion,scope!=="api"&&!result.aggregated&&result.dataSource?.kind!=="official-account");
      window.usageView.updateHourly(body,key,result.dataVersion+':'+result.priceVersion);
      const notice = q("#usage-source-notice", root);
      if (isExtraAgent(scope) && !result.summary?.observations) {
        notice.hidden = false;
        notice.textContent = data.config[scope + "Enabled"] ? "所选范围暂无已核验的用量记录。" : "尚未连接本机用量来源。";
      } else notice.hidden = true;
      body.dataset.bindingMs = (performance.now() - bindingStarted).toFixed(3);
      paintedKey = key;
      detailsPaused = false;
      body.dataset.snapshotKey = key;
      if (key !== query().toString()) request();
    };
    const showCached = () => {
      const key = query().toString(),
        cached = cachedEntry(key)?.value;
      if (cached && (paintedKey !== key || detailsPaused)) paint(cached, key);
    };
    const update = async (force = false) => {
      clearTimeout(scheduled);
      const ticket = ++generation,
        key = query().toString();
      showCached();
      if (ticket !== generation) return;
      const fresh=cachedEntry(key);
      if(!force&&fresh&&!fresh.value.warming&&Date.now()-fresh.at<60000){
        body.setAttribute("aria-busy","false");
        // If this range survived a warm-up, make its cached short-term paint
        // usable without keeping it for the full cache TTL. Rapid clicks
        // cancel obsolete revalidation; the selected range still settles.
        if(fresh.version!==cacheVersion)scheduled=setTimeout(()=>{
          if(ticket===generation&&body.isConnected)update(true);
        },250);
        return;
      }
      body.setAttribute("aria-busy", "true");
      try {
        let pending = inflight.get(key);
        if (!pending) {
          const controller = new AbortController();
          controllers.set(key, controller);
          pending = call("GET", "/api/usage?" + key, undefined, {
            signal: controller.signal,
          });
          inflight.set(key, pending);
          const current = pending;
          pending
            .finally(() => {
              if (inflight.get(key) === current) {
                inflight.delete(key);
                controllers.delete(key);
              }
            })
            .catch(() => {});
        }
        const result = await pending;
        // Abort is advisory: even a response that raced abort() must not
        // advance a cache revision, evict newer filters or restart polling.
        if (ticket !== generation || !body.isConnected || key !== query().toString()) return;
        const previous = cachedEntry(key)?.value;
        if (putCache(key, result) === false) {
          if (ticket === generation)
            scheduled = setTimeout(() => {
              if (body.isConnected) update();
            }, 250);
          return;
        }
        if (ticket !== generation) return;
        if (
          paintedKey !== key || detailsPaused ||
          !previous ||
          JSON.stringify([previous.dataVersion,previous.priceVersion,previous.warming,previous.valuationErrors,previous.valuation?.summary,previous.quotaDaily]) !==
            JSON.stringify([result.dataVersion,result.priceVersion,result.warming,result.valuationErrors,result.valuation?.summary,result.quotaDaily])
        )
          paint(result, key);
        if (result.warming && ticket === generation)
          scheduled = setTimeout(() => {
            if (ticket === generation && body.isConnected) update();
          }, 250);
      } catch (err) {
        if (ticket === generation && body.isConnected) toast(err.message, {kind:"error"});
      } finally {
        if (ticket === generation) body.setAttribute("aria-busy", "false");
      }
    };
    const request = (force = false) => {
      generation++;
      const next = query().toString();
      if (paintedKey && next !== paintedKey && !detailsPaused) {
        window.usageView.suspendDetails(body);
        detailsPaused = true;
      }
      for (const [key, controller] of controllers)
        if (key !== next) {
          controller.abort();
          controllers.delete(key);
          inflight.delete(key);
        }
      clearTimeout(scheduled);
      const ticket = generation;
      showCached();
      if (generation !== ticket) return;
      // Immediate feedback still comes from the original controls and cache.
      // Coalesce rapid uncached selections before starting SQLite work.
      scheduled = setTimeout(() => {
        if (ticket === generation && body.isConnected) update(force);
      }, force || cache.has(next) ? 0 : 32);
    };
    const groupRows = () =>
      connections.filter(
        (c) =>
          c.kind !== "codex" &&
          window.usageFilters.supplierId(c) === select("account").value,
      );
    const refreshAccounts = async (preferred) => {
      const ticket = ++accountsGeneration;
      if(scope!=="overview"){accounts.hidden=true;await update();return [];}
      accounts.dataset.scope = "codex";
      const next =
        (await window.usageAccounts.render(
          accounts,
          "codex",
          data.providers || [],
          refreshAccounts,
          Number(select("days").value) || 30,
        )) || [];
      if (ticket !== accountsGeneration || !body.isConnected)
        return connections;
      connections = next;
      const account = select("account"),
        prior =
          account.value || window.wbLayoutStorage.getItem("wb-usage-supplier"),
        available = connections.filter((c) => c.kind !== "codex"),
        groups = [
          ...new Map(
            available.map((c) => [
              window.usageFilters.supplierId(c),
              {
                id: window.usageFilters.supplierId(c),
                name:
                  c.kind === "deepseek"
                    ? "DeepSeek"
                    : c.kind === "glm"
                      ? "GLM"
                      : c.kind === "lmu"
                        ? "LMU"
                        : window.usageProviders?.[c.kind]?.name ||
                          c.supplierName ||
                          new URL(c.apiUrl).hostname,
              },
            ]),
          ).values(),
        ];
      const signature = JSON.stringify(groups);
      if (account.dataset.optionsKey !== signature) {
        account.innerHTML = groups
          .map((g) => `<option value="${e(g.id)}">${e(g.name)}</option>`)
          .join("");
        account.dataset.optionsKey = signature;
      }
      const preferredRow = available.find((c) => c.id === preferred),
        preferredGroup =
          preferredRow && window.usageFilters.supplierId(preferredRow);
      account.value = groups.some((g) => g.id === preferredGroup)
        ? preferredGroup
        : groups.some((g) => g.id === prior)
          ? prior
          : groups[0]?.id || "";
      if (account.value)
        window.wbLayoutStorage.setItem("wb-usage-supplier", account.value);
      keyFilter.update(groupRows());
      accountLogo();
      await update();
      return connections;
    };
    const accountLogo = () => {
      const img = q(".usage-provider-logo", root),
        kind = groupRows()[0]?.kind,
        src = {
          deepseek: "assets/deepseek-logo.svg",
          glm: "assets/glm-logo.png",
        }[kind];
      img.hidden = !src;
      if (src) {
        img.src = src;
        img.alt = kind === "glm" ? "GLM" : "DeepSeek";
      }
    };
    const sync = async (local) => {
      const result = await call(
        "POST",
        local === "codex" ? "/api/usage/sync" : "/api/usage/" + local + "/sync",
        {},
      );
      if (body.isConnected && scope === local)
        q("#usage-sync-result", root).textContent =
          `${result.imported} 条新增${result.corrected ? " · " + result.corrected + " 条历史重算" : result.updated ? " · " + result.updated + " 条更新" : ""}${result.errors.length ? " · " + result.errors.length + " 个读取问题" : ""}`;
    };
    const configure = () => {
      q("#usage-source-notice", root).hidden = true;
      root.dataset.usageScope = scope;
      body.dataset.usageScope = scope;
      window.usageAccounts.scope?.(accounts);
      const slot = q(".usage-account-slot", root);
      slot.dataset.open = String(scope === "overview");
      slot.inert = scope !== "overview";
      slot.setAttribute("aria-hidden", String(scope !== "overview"));
      q("#usage-panel", root).setAttribute(
        "aria-labelledby",
        "usage-tab-" + scope,
      );
      qa("[data-usage-tab]", tabList).forEach((b) => {
        const selected = b.dataset.usageTab === scope;
        b.setAttribute("aria-selected", String(selected));
        b.tabIndex = selected ? 0 : -1;
        b.classList.toggle("ghost", !selected);
      });
      select("source").hidden = scope === "api";
      q(".usage-account-select", root).hidden = scope !== "api";
      select("project").closest("label").hidden = scope === "api";
      q(".usage-connect", root).hidden = scope === "api"||scope==="overview";
      accountLogo();
      q(".usage-source-slot",root).hidden=true;
      q("#usage-source-label", root).textContent =
        scope === "api" ? "供应商" : "来源";
      select("provider").closest("label").hidden = scope === "api";
      keySlot.hidden = scope !== "api";
      select("project").disabled = scope === "api";
      const local = scope === "api"||scope==="overview" ? "codex" : scope;
      q("#codex-path", root).value = logPath(local);
      q("#codex-path", root).parentElement.firstChild.textContent = extraAgentSources[local]?.input || "日志目录";
      q("#codex-path", root).disabled = scope === "api";
      q("#codex-connect", root).textContent = data.config[local + "Enabled"]
        ? "同步日志"
        : "连接日志";
      q("#codex-connect", root).disabled = q(
        "#codex-disconnect",
        root,
      ).disabled = scope === "api";
      q("#usage-sync-result", root).textContent = "";
    };
    const remember = () => {
      filters.set(
        scope,
        Object.fromEntries(
          ["source", "provider", "model", "project", "account"].map((k) => [
            k,
            select(k).value,
          ]),
        ),
      );
      if (scope === "api" && select("account").value)
        window.wbLayoutStorage.setItem(
          "wb-usage-supplier",
          select("account").value,
        );
      filters.get(scope).keys = keyFilter.get();
      filters.get(scope).models = modelFilter.get();
    };
    qa("[data-usage-tab]", tabList).forEach(
      (tab) =>
        (tab.onclick = () => {
          if (scope === tab.dataset.usageTab) return;
          remember();
          scope = tab.dataset.usageTab;
          window.wbLayoutStorage.setItem("wb-usage-scope", scope);
          const saved = filters.get(scope) || {};
          ["source", "provider", "model", "project"].forEach((k) => {
            const v = saved[k] || "";
            window.usageView.options(select(k), v ? [v] : []);
            select(k).value = v;
          });
          modelFilter.load();
          modelFilter.set(saved.models || modelFilter.get());
          if (
            saved.account &&
            [...select("account").options].some(
              (o) => o.value === saved.account,
            )
          )
            select("account").value = saved.account;
          keyFilter.update(groupRows());
          keyFilter.set(saved.keys || []);
          configure();
          if(scope==="overview")void refreshAccounts();
          request();
        }),
    );
    tabList.onkeydown = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const tabs = qa("[data-usage-tab]", tabList),
        index = tabs.indexOf(event.target);
      if (
        index < 0 ||
        !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
      )
        return;
      event.preventDefault();
      const next =
        tabs[
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? tabs.length - 1
              : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
                tabs.length
        ];
      next.click();
      next.focus({ preventScroll: true });
    };
    qa(".usage-toolbar select", root).forEach(
      (control) =>
        (control.onchange = () => {
          if (control.id === "usage-account") {
            ["provider", "model"].forEach((k) => (select(k).value = ""));
            keyFilter.update(groupRows());
            keyFilter.set([]);
            accountLogo();
          }
          if (
            scope === "codex" &&
            control.id === "usage-source" &&
            control.value !== "codex"
          ) {
            modelFilter.set([]);
            select("provider").value = "";
            select("project").value = "";
          }
          remember();
          request();
        }),
    );
    q("#codex-connect", root).onclick = () =>
      action(async () => {
        if (scope === "api") return;
        const local = scope,
          b = q("#codex-connect", root);
        b.disabled = true;
        try {
          await call("POST", "/api/control/config", {
            [local + "Enabled"]: true,
            [local + "Path"]: q("#codex-path", root).value,
          });
          await load();
          await sync(local);
          if (scope === local) {
            configure();
            await update();
          }
        } finally {
          b.disabled = scope === "api";
        }
      });
    q("#codex-disconnect", root).onclick = () =>
      action(async () => {
        if (scope === "api") return;
        const local = scope;
        await call("POST", "/api/control/config", {
          [local + "Enabled"]: false,
        });
        await load();
        configure();
      });
    body.addEventListener("usage-value-currency", (event) => {
      if (
        scope === "api" ||
        !["USD", "CNY"].includes(event.detail) ||
        valueCurrency === event.detail
      )
        return;
      valueCurrency = event.detail;
      window.wbLayoutStorage.setItem("wb-usage-value-currency", valueCurrency);
      request();
    });
    body.addEventListener("usage-value-refresh", () => {
      cache.clear();
      request();
    });
    const featureChange = (event) => {
      if (!body.isConnected) return;
      generation++;
      controllers.forEach((c) => c.abort());
      controllers.clear();
      inflight.clear();
      cache.clear();
      cacheVersion=settledCacheVersion="";
      paintedKey = "";
      window.usageView.policy(body, event.detail);
      request();
    };
    const priceChanged=event=>{if(event.key!=="lingxi-current-prices")return;cache.clear();cacheVersion=settledCacheVersion="";request();};window.addEventListener("storage",priceChanged);window.usageCharts.track(root,()=>window.removeEventListener("storage",priceChanged));
    window.addEventListener("workbench:features", featureChange);
    window.usageCharts.track(root, () =>
      window.removeEventListener("workbench:features", featureChange),
    );
    if(restored){
      dateFilter.restore(restored.dates);
      const saved=filters.get(scope)||{};
      ['source','provider','model','project','account'].forEach(k=>{const v=saved[k]||'';window.usageView.options(select(k),v?[v]:[]);select(k).value=v;});
      modelFilter.set(saved.models||[]);
    }
    if(surface)surface._wbSnapshot=()=>{remember();return {usage:{scope,filters:[...filters],dates:dateFilter.params()}};};
    configure();
    // Official quota I/O is independent of the local usage snapshot.
    void update();
    await refreshAccounts();
    if(restored&&body.isConnected){keyFilter.set(restored.filters?.find(([key])=>key===scope)?.[1]?.keys||[]);await update();}
    if (!body.isConnected) return;
    let refreshing=false,collectionKey='',snapshotAt=Date.now();
    const timer=setInterval(async()=>{
      if(!body.isConnected){clearInterval(timer);clearTimeout(scheduled);return;}
      if(document.hidden||refreshing||(!body.closest('dialog[open]')&&!location.hash.startsWith('#/usage')))return;
      refreshing=true;try{const activeScope=scope,collection=await call('GET','/api/usage/collection');
        if(activeScope!==scope||!body.isConnected)return;
        const current=collection[scope];const note=q('#usage-sync-result',root);
        const nextCollectionKey=JSON.stringify([scope,current]);const changed=collectionKey!==nextCollectionKey;collectionKey=nextCollectionKey;
        if(current?.status==='collecting')note.textContent='正在自动读取日志，已出现的用量会继续补齐历史…';
        else if(current?.status==='error')note.textContent=current.error;
        else if(current?.status==='ready')note.textContent=current.error||'已自动同步 '+new Date(current.syncedAt).toLocaleTimeString();
        if(note.textContent&&current?.status!=='error'){const text=note.textContent;note.replaceChildren(helpButton(text));}
        // Keep the previous snapshot so update() can avoid repainting an
        // unchanged result. request() still fetches the latest data.
        if(changed||Date.now()-snapshotAt>=60000){snapshotAt=Date.now();request(true);}
      }catch(_){}finally{refreshing=false;}
    },2000);
    usageTimer = timer;
  }
  function drawUsage(root, s) {
    window.usageView.update(root, s);
  }
  let profilePopover = null, profileMenuOwner = null;
  function hideProfileMenu(restore = false) {
    const trigger=document.getElementById("control-profile");
    if(profilePopover?.matches(":popover-open"))profilePopover.hidePopover();
    profilePopover?.classList.remove("is-open");
    trigger?.setAttribute("aria-expanded","false");
    if(restore)trigger?.focus({preventScroll:true});
  }
  function positionProfileMenu() {
    const trigger=document.getElementById("control-profile"),side=trigger?.closest(".side");
    if(!trigger||!side||!profilePopover)return;
    const box=trigger.getBoundingClientRect(),column=side.getBoundingClientRect();
    const width=Math.min(Math.max(200,column.width-16),innerWidth-16);
    profilePopover.style.width=width+"px";
    profilePopover.style.left=Math.max(8,Math.min(box.right+8,innerWidth-width-8))+"px";
    profilePopover.style.top=Math.max(8,box.bottom-profilePopover.offsetHeight)+"px";
  }
  function profileMenu() {
    if(!user)return;
    const trigger=document.getElementById("control-profile");
    if(profilePopover?.classList.contains("is-open")){hideProfileMenu(true);return;}
    if(!profilePopover){
      profilePopover=document.createElement("div");profilePopover.id="lingxi-profile-menu";
      profilePopover.className="lingxi-profile-popover";profilePopover.setAttribute("role","menu");
      profilePopover.setAttribute("aria-label","个人资料与工作台");
      if(typeof profilePopover.showPopover==="function")profilePopover.setAttribute("popover","auto");
      document.body.append(profilePopover);
      profilePopover.addEventListener("toggle",event=>{if(event.newState==="closed"){profilePopover.classList.remove("is-open");trigger?.setAttribute("aria-expanded","false");}});
      document.addEventListener("pointerdown",event=>{if(profilePopover?.classList.contains("is-open")&&!profilePopover.contains(event.target)&&!trigger.contains(event.target))hideProfileMenu();});
      document.addEventListener("keydown",event=>{if(!profilePopover?.classList.contains("is-open"))return;if(event.key==="Escape"){event.preventDefault();hideProfileMenu(true);return;}if(["ArrowDown","ArrowUp","Home","End"].includes(event.key)){event.preventDefault();const items=[...profilePopover.querySelectorAll('[role="menuitem"]')],index=items.indexOf(document.activeElement);items[event.key==='Home'?0:event.key==='End'?items.length-1:(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus();}});
      window.addEventListener("resize",positionProfileMenu);
      window.addEventListener("hashchange",()=>hideProfileMenu());
    }
    profileMenuOwner=user.username;
    const name=state.settings.display_name||user.display_name||"个人资料",avatar=trigger.querySelector("img")?.src||"";
    profilePopover.innerHTML=window.LingxiDesign.profileMenuMarkup(name,avatar);
    profilePopover.querySelector("[data-profile-switch]").onclick=()=>{hideProfileMenu(true);window.LingxiDesign.selectProfile();};
    profilePopover.querySelector("[data-profile-identity]").onclick=()=>{hideProfileMenu(true);location.hash="#/settings/general";};
    profilePopover.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>hideProfileMenu(true)));
    trigger.setAttribute("aria-haspopup","menu");trigger.setAttribute("aria-controls",profilePopover.id);trigger.setAttribute("aria-expanded","true");
    if(profilePopover.hasAttribute("popover"))profilePopover.showPopover();
    profilePopover.classList.add("is-open");positionProfileMenu();
    profilePopover.querySelector('[role="menuitem"]')?.focus({preventScroll:true});
  }
  window.addEventListener("workbench:state",event=>{if(profileMenuOwner&&event.detail?.user?.username!==profileMenuOwner){hideProfileMenu();profileMenuOwner=null;}});
  window.lingxiProfileMenu = profileMenu;
  function installMenus() {
    const nav = q("#nav");
    if (!nav || q("#usage-nav")) return;
    const items = [
      ["usage", "用量监测"],
      ["prompts", "提示词管理"],
      ["skills", "技能管理"],
    ];
    items.forEach(([view, text]) => {
      const a = document.createElement("a");
      a.id = view + "-nav";
      a.href = "#/" + view;
      a.dataset.view = view;
      a.className = "nav-item";
      a.innerHTML = `<span class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8m-8 4h8m-8 4h5"/></svg></span><span>${text}</span>`;
      nav.insertBefore(a, q("[data-view=settings]", nav));
    });
    const foot = q(".side-foot"),
      profile = document.createElement("button");
    profile.id = "control-profile";
    profile.type = "button";
    profile.className = "profile-trigger";
    profile.textContent = "Profile 与设置";
    profile.onclick = () => (location.hash = "#/settings/general");
    foot.prepend(profile);
    const menus = document.createElement("div");
    menus.className = "workbench-menubar";
    menus.innerHTML =
      '<details><summary>文件</summary><div class="workbench-menu"><a href="#/prompts">提示词库</a><a href="#/settings/data">导入 / 导出 / 备份</a></div></details><details><summary>编辑</summary><div class="workbench-menu"><button data-menu="search">搜索与跳转</button><a href="#/skills">本地技能</a></div></details><details><summary>视图</summary><div class="workbench-menu"><button data-menu="sidebar">收起 / 展开侧边栏</button><button data-menu="theme">切换主题</button><button data-menu="zoom-reset">实际大小</button><a href="#/settings/appearance">界面设置</a></div></details><details><summary>帮助</summary><div class="workbench-menu"><a href="#/settings/shortcuts">快捷键</a><button type="button" data-resource-manager>资源管理器</button><a href="developer.html">开发者中心</a><a href="developer.html#changelog">更新日志</a></div></details>';
    q(".shell-bar").insertBefore(menus, q("#theme-toggle"));
    qa("[data-menu]", menus).forEach(
      (b) =>
        (b.onclick = (event) => {
          if (b.dataset.menu === "search") q("#command-trigger")?.click();
          if (b.dataset.menu === "sidebar") q("#sidebar-toggle").click();
          if (b.dataset.menu === "theme")
            window.workbenchAppearance.commitTheme(
              document.documentElement.dataset.theme === "dark"
                ? "light"
                : "dark",
              event,
            );
          if (b.dataset.menu === "zoom-reset") setPageZoom(100);
          qa("details", menus).forEach((d) => (d.open = false));
        }),
    );
    document.addEventListener("click", (event) => {
      if (!menus.contains(event.target))
        qa("details", menus).forEach((d) => (d.open = false));
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape")
        qa("details", menus).forEach((d) => (d.open = false));
    });
  }
  window.controlCenter = {
    dispose: () => {
      clearInterval(usageTimer);
      usageTimer = null;
    },
    sections,
    settings,
    usage: async (root) => {
      await load();
      if (root.isConnected && user) await usage(root);
    },
    profileMenu,
  };
  onReady(() => {
    installMenus();
    setInterval(refreshFooter, 60000);
  });
  window.addEventListener("workbench:state", (event) => {
    const next = event.detail.user?.username;
    if (!next) {
      clearInterval(usageTimer);
      owner = "";
      data = null;
      window.workbenchControlData = null;
      return;
    }
    if (next !== owner)
      action(async () => {
        await load();
        applyMode();
      });
  });
})();
