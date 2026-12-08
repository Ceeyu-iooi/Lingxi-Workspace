import { useLayoutEffect } from "react";
import "../../static/shell/window-controls.js";
import "../../static/shell/window-controls.css";
import "./account-window.css";

// This page runs before the workspace runtime and must reveal a restored window
// even when its initial account request is slow or unavailable.
export function useAccountWindow() {
  useLayoutEffect(() => {
    const host = window as any;
    const desktop = host.workbenchDesktop;
    if (!desktop) return;
    const titlebar = document.createElement("div");
    titlebar.className = "desktop-start-titlebar account-window-titlebar";
    const title = document.createElement("span");
    title.textContent = "账号与同步";
    titlebar.append(title);
    document.body.prepend(titlebar);
    document.documentElement.classList.add("account-desktop");
    const unmount = host.WorkbenchWindow?.mount(titlebar);
    const unsubscribe = desktop.onPrepareLight?.((phase: string) => {
      if (phase !== "prepare") return;
      // Do not serialize email, verification codes or passwords into drafts.
      if (document.querySelector("form fieldset[disabled]") ||
          [...document.querySelectorAll<HTMLInputElement>("form input[name=password],form input[name=confirmPassword],form input[autocomplete=one-time-code]")].some(input => input.value)) {
        throw Error("请先完成登录操作或清空密码与验证码，再关闭主窗口。");
      }
    });
    void desktop.applicationReady?.().catch(() => {});
    return () => {
      unsubscribe?.();
      unmount?.();
      titlebar.remove();
      document.documentElement.classList.remove("account-desktop");
    };
  }, []);
}
