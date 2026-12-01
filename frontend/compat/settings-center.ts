// @ts-nocheck
// Compatibility controller: retain the validated interactions during the React migration.
/* Keep the current module mounted while its account-scoped settings are open. */
(() => {
  let dialog = null,
    baseHash = "#/overview",
    focus = null,
    identity = null,restorePending=false;
  const content = () => dialog?.querySelector(".settings-center-content");
  const dirty = () =>
    !!content()?.querySelector("#settings-panel")?._wbUnsaved?.();
  let navigation = 0;
  async function flush() {
    const panel = content()?.querySelector('#settings-panel');
    const ok = panel?._wbFlush ? await panel._wbFlush() : !dirty() || confirm('当前操作尚未提交，放弃并离开？');
    if (!ok) panel?.querySelector('[role=alert]:not(:empty)')?.scrollIntoView({block:'nearest'});
    return ok;
  }
  async function close(restore = true, force = false) {
    if (!dialog) return true;
    const current = dialog;
    if (!force && !await flush()) return false;
    if (dialog !== current) return !dialog;
    navigation++;
    const d = dialog;
    dialog = null;
    window.workbenchDesign?.dispose(contentFor(d));
    window.WorkbenchPapilotSettings.dispose(contentFor(d));
    window.usageCharts?.dispose(d);
    d._settingsAbort?.abort();
    d.close();
    if (restore && location.hash.startsWith("#/settings"))
      { restorePending=true;history.replaceState(null, "", baseHash); window.dispatchEvent(new HashChangeEvent("hashchange")); }
    if (focus?.isConnected) focus.focus({ preventScroll: true });
    identity = null;
    return true;
  }
  const contentFor = (d) => d.querySelector(".settings-center-content");
  async function open(renderer, returnHash) {
    if(location.hash === "#/settings/updates")history.replaceState(null,"","#/settings/about");
    const turn = ++navigation, route = location.hash;
    if (typeof user === "undefined" || !user) return Promise.resolve();
    if (dialog && identity !== user.username) await close(false, true);
    if (
      dialog &&
      dialog.dataset.settingsRoute !== location.hash &&
      !await flush()
    ) {
      history.replaceState(null, "", dialog.dataset.settingsRoute);
      return Promise.resolve();
    }
    if (turn !== navigation || route !== location.hash) return;
    if (!dialog) {
      identity = user.username;
      baseHash =
        returnHash && !returnHash.startsWith("#/settings")
          ? returnHash
          : "#/overview";
      focus = document.activeElement;
      const d = document.createElement("dialog");
      d.className = "control-dialog wb-redesign settings-center-modal lingxi-dialog";
      const returnFocus = focus;
      d.addEventListener("close", () => {
        d.remove();
        if (returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
      }, {once:true});
      d.id = "settings-center-dialog";
      d.dataset.dialogSize="settings";
      d.setAttribute("aria-label", "设置中心");
      d.innerHTML =
        '<div class="settings-center-content module-surface wb-redesign"></div>';
      d._settingsAbort = new AbortController();
      contentFor(d)._wbAbort = d._settingsAbort;
      d.addEventListener("input", (e) => {
        if (e.target.matches("input,textarea,select"))
          e.target.dataset.wbDirty = "true";
      });
      d.addEventListener("change", (e) => {
        if (e.target.matches("input,textarea,select"))
          e.target.dataset.wbDirty = "true";
      });
      d.addEventListener("cancel", (e) => {
        e.preventDefault();
        close();
      });
      d.addEventListener("click", (e) => {
        if (e.target !== d) return;
        const r = d.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          close();
      });
      document.body.append(d);
      dialog = d;
      d.showModal();
    }
    dialog.dataset.settingsRoute = location.hash;
    return Promise.resolve(renderer(content())).then(() => {
      if (dialog && location.hash.startsWith("#/settings/usage"))
        window.dispatchEvent(new CustomEvent("workbench:usage-enter"));
    });
  }
  window.addEventListener("workbench:state", (e) => {
    if (!e.detail?.user || (identity && e.detail.user.username !== identity))
      close(false, true);
  });
  window.settingsCenter = {
    open,
    close,
    dirty,
    isOpen: () => !!dialog,
    baseHash: () => baseHash,
    currentRoute: () => dialog?.dataset.settingsRoute,
    consumeRestore:()=>{const pending=restorePending;restorePending=false;return pending;},
  };
})();
