// @ts-nocheck
// Compatibility controller: retain the validated interactions during the React migration.
(() => {
  let popup = null,
    owner = null, releaseOverlay = null;
  let nextId = 0;
  const caption = (select) => {
    const refs = (select.getAttribute("aria-labelledby") || "").trim().split(/\s+/);
    const named = refs.map(id => id && document.getElementById(id)?.textContent?.trim()).filter(Boolean).join(" ");
    if (named || select.getAttribute("aria-label")) return named || select.getAttribute("aria-label");
    // A wrapping label can also contain the select, its generated trigger and all options.
    // Only its own text belongs in the control's name.
    return [...select.labels || []].map(label => {
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      const parts = [];
      while (walker.nextNode()) {
        const text = walker.currentNode;
        if (!text.parentElement?.closest("select,button,[aria-hidden=true]")) parts.push(text.textContent);
      }
      return parts.join(" ").trim().replace(/\s+/g, " ");
    }).filter(Boolean).join(" ");
  };
  const updateButton = (select, button) => {
    let label = button.querySelector(".wb-select-label");
    if (!label) {
      button.innerHTML =
        '<span class="wb-select-label"></span><svg class="wb-select-chevron" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      label = button.firstElementChild;
      label.id = "wb-select-value-" + (++nextId);
    }
    const text = select.selectedOptions[0]?.textContent || "请选择";
    if (label.textContent !== text) label.textContent = text;
    if (button.disabled !== select.disabled) button.disabled = select.disabled;
    const name = caption(select);
    button.setAttribute("aria-label", name || text);
    if (name && name !== text) button.setAttribute("aria-describedby", label.id);
    else button.removeAttribute("aria-describedby");
  };
  const close = (focus) => {
    releaseOverlay?.();releaseOverlay=null;popup?.remove();
    popup = null;
    if (owner) {
      owner.setAttribute("aria-expanded", "false");
      owner.removeAttribute("aria-controls");
      if (focus) owner.focus();
    }
    owner = null;
  };
  function attach(select) {
    const host=select.parentElement?.matches("[data-select-host]")?select.parentElement:null;
    if (
      select.hidden ||
      select.multiple ||
      select.size > 1 ||
      (select.closest(".wb-select") && (!host || host.querySelector(":scope > button"))) ||
      getComputedStyle(select).display === "none"
    )
      return;
    const wrapper = host || document.createElement("span");
    wrapper.className = "wb-select";
    if (!host) { select.before(wrapper); wrapper.append(select); }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wb-select-trigger";
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    wrapper.append(button);
    // Keep the form control as the source of truth; only its usable replacement is exposed.
    select.tabIndex = -1;
    const forwardFocus = () => button.focus({ preventScroll: true });
    select.addEventListener("focus", forwardFocus);
    if (document.activeElement === select) forwardFocus();
    select.setAttribute("aria-hidden", "true");
    const popupId = "wb-select-list-" + (++nextId);
    const paint = () => updateButton(select, button);
    paint();
    select.addEventListener("change", paint);
    button.onclick = () => {
      const same = owner === button;
      close();
      if (same) return;
      paint();
      owner = button;
      button.setAttribute("aria-expanded", "true");
      popup = document.createElement("div");
      popup.id = popupId;
      button.setAttribute("aria-controls", popupId);
      popup.className = "wb-select-popover";
      popup.setAttribute("role", "listbox");
      popup.setAttribute("aria-label", button.getAttribute("aria-label"));
      [...select.options].forEach((option, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.tabIndex = -1;
        item.textContent = option.textContent;
        item.disabled = option.disabled || option.parentElement.disabled;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(option.selected));
        item.onclick = () => {
          const changed = select.selectedIndex !== index;
          if(changed) Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(select,option.value);
          close(true);
          if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
        };
        popup.append(item);
      });
      const container=select.closest('dialog[open]')||document.body;
      container.append(popup);
      releaseOverlay=window.WorkbenchOverlay.follow(popup,button,()=>button.getBoundingClientRect().width,()=>close());
      (popup.querySelector("[aria-selected=true]:not(:disabled)") || popup.querySelector("button:not(:disabled)"))?.focus({preventScroll:true});
      popup.onkeydown = (e) => {
        const items = [...popup.querySelectorAll("button:not(:disabled)")],
          i = items.indexOf(document.activeElement);
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close(true);
        } else if (e.key === "Tab") {
          close(true); // Native Tab continues from the trigger, not the end of the portal.
        } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
          e.preventDefault();
          items[
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? items.length - 1
                : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) %
                  items.length
          ]?.focus();
        }
      };
    };
    button.onkeydown = (e) => {
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (owner !== button) button.click();
      }
    };
  }
  const scan = () => {
    if (
      owner &&
      (!owner.isConnected || owner.disabled || owner.closest("[hidden]"))
    )
      close();
    document.querySelectorAll("select:not([hidden])").forEach(attach);
    document.querySelectorAll(".wb-select").forEach((wrapper) => {
      const select = wrapper.querySelector("select"),
        button = wrapper.querySelector("button");
      if (select && button) {
        if (wrapper.hidden !== select.hidden) wrapper.hidden = select.hidden;
        updateButton(select, button);
      }
    });
  };
  const observer = new MutationObserver(scan);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "disabled"],
  });
  scan();
  document.addEventListener("pointerdown", (event) => {
    if (popup && !popup.contains(event.target) && !owner.contains(event.target))
      close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close(true);
  });
  window.addEventListener("hashchange", () => close());
  document.addEventListener("change", scan);
  window.roundedSelects = { scan, close };
})();
