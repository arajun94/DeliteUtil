(() => {
  "use strict";

  const STORAGE_KEYS = {
    enabled: "dltUtilEnabled",
    knm: "dltUtilKnm",
    dln: "dltUtilDln",
    nameless: "dltUtilNameless",
    link_field: "dltUtilLinkField",
    are_button: "dltUtilAreButton",
    draw_form: "dltUtilDrawForm",
    draw_top: "dltUtilDrawTop",
    copy_dln: "dltUtilCopyDln",
    hover: "dltUtilHover",
    warn_duplicate: "dltUtilWarnDuplicate",
    prevent_self: "dltUtilPreventSelf",
    field_hover_focus: "dltUtilFieldHoverFocus",
    delete_button: "dltUtilDeleteButton",
    brace_tab: "dltUtilBraceTab",
    chip_copy: "dltUtilChipCopy",
    relation_sync: "dltUtilRelationSync",
  };

  const toggle = document.getElementById("toggle");
  const toggleKnm = document.getElementById("toggle-knm");
  const toggleDln = document.getElementById("toggle-dln");
  const toggleNameless = document.getElementById("toggle-nameless");
  const toggleLinkField = document.getElementById("toggle-link-field");
  const toggleAreButton = document.getElementById("toggle-are-button");
  const toggleDrawForm = document.getElementById("toggle-draw-form");
  const toggleDrawTop = document.getElementById("toggle-draw-top");
  const toggleCopyDln = document.getElementById("toggle-copy-dln");
  const toggleHover = document.getElementById("toggle-hover");
  const toggleWarnDuplicate = document.getElementById("toggle-warn-duplicate");
  const toggleFieldHoverFocus = document.getElementById(
    "toggle-field-hover-focus"
  );
  const togglePreventSelf = document.getElementById("toggle-prevent-self");
  const toggleDeleteButton = document.getElementById("toggle-delete-button");
  const toggleBraceTab = document.getElementById("toggle-brace-tab");
  const toggleChipCopy = document.getElementById("toggle-chip-copy");
  const toggleRelationSync = document.getElementById("toggle-relation-sync");
  const status = document.getElementById("status");
  const options = document.getElementById("options");
  const hint = document.getElementById("hint");
  const settings = document.getElementById("settings");
  const shareButton = document.getElementById("share-page");
  const shareStatus = document.getElementById("share-status");
  const reloadNotice = document.getElementById("reload-notice");
  const pageOutlineOptions = document.getElementById(
    "page-outline-options"
  );
  const pagePublic = document.getElementById("page-public");
  const PAGE_PUBLIC_KEY = "dltUtilPagePublic";
  const RELOAD_HINT_KEY = "dltUtilReloadedForScripting";

  function set_hint(message) {
    if (!hint) return;
    if (message === null) {
      hint.hidden = true;
      hint.textContent = "";
      return;
    }
    hint.hidden = false;
    hint.textContent = message;
  }

  const FEATURE_DEPENDENCIES = {
    are_button: ["nameless"],
  };
  const FEATURE_LABELS = {
    nameless: "無名無描写",
  };

  const state = {
    enabled: true,
    knm: true,
    dln: false,
    nameless: true,
    link_field: true,
    are_button: true,
    draw_form: true,
    draw_top: false,
    copy_dln: true,
    hover: true,
    warn_duplicate: true,
    prevent_self: true,
    field_hover_focus: true,
    delete_button: true,
    brace_tab: true,
    chip_copy: true,
    relation_sync: true,
  };
  const DEFAULTS = Object.assign({}, state);

  // 初期読み込み中にユーザーが操作した項目は、その操作を優先する
  let settings_inactive = true;

  const touched = {
    enabled: false,
    knm: false,
    dln: false,
    nameless: false,
    link_field: false,
    are_button: false,
    draw_form: false,
    draw_top: false,
    copy_dln: false,
    hover: false,
    warn_duplicate: false,
    prevent_self: false,
    field_hover_focus: false,
    delete_button: false,
    brace_tab: false,
    chip_copy: false,
    relation_sync: false,
  };

  function dependencies_met(key) {
    return (FEATURE_DEPENDENCIES[key] || []).every(
      (dependency) => !!state[dependency]
    );
  }

  function dependency_message(key) {
    const dependencies = FEATURE_DEPENDENCIES[key] || [];
    if (dependencies.length === 0) return "";
    return `${dependencies
      .map((dependency) => FEATURE_LABELS[dependency] || dependency)
      .join("と")}をオンにすると有効化できます`;
  }

  function render() {
    toggle.checked = state.enabled;
    toggleKnm.checked = state.knm;
    toggleDln.checked = state.dln;
    toggleNameless.checked = state.nameless;
    toggleLinkField.checked = state.link_field;
    // 「あれ」ボタンの前提は無名無描写だけ。
    const areAvailable = dependencies_met("are_button");
    toggleAreButton.checked = state.are_button && areAvailable;
    toggleDrawForm.checked = state.draw_form;
    toggleDrawTop.checked = state.draw_top;
    toggleCopyDln.checked = state.copy_dln;
    toggleHover.checked = state.hover;
    toggleWarnDuplicate.checked = state.warn_duplicate;
    toggleFieldHoverFocus.checked = state.field_hover_focus;
    togglePreventSelf.checked = state.prevent_self;
    toggleDeleteButton.checked = state.delete_button;
    toggleBraceTab.checked = state.brace_tab;
    toggleChipCopy.checked = state.chip_copy;
    toggleRelationSync.checked = state.relation_sync;

    const effective =
      state.enabled &&
      (state.knm ||
        state.dln ||
        state.nameless ||
        state.link_field ||
        state.draw_form ||
        state.draw_top ||
        state.copy_dln ||
        state.hover ||
        state.warn_duplicate ||
        state.delete_button ||
        state.brace_tab ||
        state.chip_copy ||
        state.relation_sync);
    status.textContent = !state.enabled ? "無効" : effective ? "有効" : "停止中";
    status.dataset.enabled = String(effective);

    const disabled = !state.enabled || settings_inactive;
    toggle.disabled = settings_inactive;
    toggleKnm.disabled = disabled;
    toggleDln.disabled = disabled;
    toggleNameless.disabled = disabled;
    toggleLinkField.disabled = disabled;
    toggleAreButton.disabled = disabled || !areAvailable;
    toggleDrawForm.disabled = disabled;
    toggleDrawTop.disabled = disabled;
    toggleCopyDln.disabled = disabled;
    toggleHover.disabled = disabled;
    toggleWarnDuplicate.disabled = disabled;
    toggleFieldHoverFocus.disabled = disabled;
    togglePreventSelf.disabled = disabled;
    toggleDeleteButton.disabled = disabled;
    toggleBraceTab.disabled = disabled;
    toggleChipCopy.disabled = disabled;
    toggleRelationSync.disabled = disabled;
    toggleAreButton.title = areAvailable
      ? ""
      : dependency_message("are_button");
    toggleAreButton
      .closest(".switch")
      .classList.toggle("is-locked", disabled || !areAvailable);
    options.classList.toggle("is-disabled", !state.enabled);
    options.setAttribute("aria-disabled", String(disabled));
    if (settings) {
      settings.classList.toggle("is-inactive", settings_inactive);
      settings.toggleAttribute("inert", settings_inactive);
      settings.setAttribute(
        "aria-disabled",
        String(settings_inactive || !state.enabled)
      );
    }

    if (settings_inactive) {
      set_hint(
        "設定はデライトのページでのみ変更できます。ページ輪郭では保存済みの設定を使用します。"
      );
    } else if (disabled) {
      set_hint("全体がオフの間は、個別の設定は反映されません。");
    } else if (
      !state.knm &&
      !state.dln &&
      !state.nameless &&
      !state.link_field &&
      !state.draw_form &&
      !state.draw_top &&
      !state.copy_dln &&
      !state.hover &&
      !state.warn_duplicate &&
      !state.delete_button &&
      !state.brace_tab &&
      !state.chip_copy &&
      !state.relation_sync
    ) {
      set_hint("すべての項目がオフのため、処理は行われません。");
    } else if (!state.knm && !state.dln) {
      const available = [];
      if (state.nameless) available.push("無名無描写");
      if (state.link_field) available.push("引き入れ欄");
      if (state.draw_form) available.push("描出フォーム関連");
      if (state.draw_top) available.push("描出フォームを一番上に");
      if (state.copy_dln) available.push("描写の全コピー");
      if (state.hover) available.push("ホバー置き換え");
      if (state.warn_duplicate) available.push("同名輪郭の警告");
      if (state.delete_button) available.push("この輪郭を削除");
      if (state.brace_tab) available.push("描写に {} を挿入");
      if (state.chip_copy) available.push("チップの輪符コピー");
      if (state.relation_sync) available.push("関係変更時の一覧同期");
      set_hint(
        `知名・描写の自動処理はオフです。${available.join(
          "と"
        )}のみ利用できます。`
      );
    } else if (!state.dln) {
      const available = [];
      if (state.knm) available.push("知名の自動引き入れ");
      if (state.nameless) available.push("無名無描写");
      if (state.link_field) available.push("引き入れ欄");
      if (state.draw_form) available.push("描出フォーム関連");
      if (state.draw_top) available.push("描出フォームを一番上に");
      if (state.copy_dln) available.push("描写の全コピー");
      if (state.hover) available.push("ホバー置き換え");
      if (state.warn_duplicate) available.push("同名輪郭の警告");
      if (state.delete_button) available.push("この輪郭を削除");
      if (state.brace_tab) available.push("描写に {} を挿入");
      if (state.chip_copy) available.push("チップの輪符コピー");
      if (state.relation_sync) available.push("関係変更時の一覧同期");
      set_hint(
        `描写の自動処理はオフです。${available.join("と")}のみ利用できます。`
      );
    } else {
      set_hint(null);
    }
  }

  function save(key, value) {
    chrome.storage.local.set({ [STORAGE_KEYS[key]]: value }, () => {
      if (chrome.runtime.lastError) {
        console.warn("[Delite Util] 設定を保存できませんでした", chrome.runtime.lastError);
        set_hint("設定を保存できませんでした。");
      }
    });
  }

  function set_share_status(message, kind = "error") {
    if (!shareStatus) return;
    shareStatus.hidden = !message;
    shareStatus.textContent = message || "";
    shareStatus.classList.toggle("is-info", kind === "info");
  }

  function build_share_url(title, url) {
    const label = `『${(title || url || "").trim() || url}』`;
    return `https://dlt.kitetu.com/?kw=${encodeURIComponent(
      label
    )}&dln=${encodeURIComponent(url)}#drw`;
  }

  function send_to_tab(tabId, message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.tabs.sendMessage(tabId, message, (response) => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve(response);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function reload_extension_for_scripting() {
    return new Promise((resolve, reject) => {
      try {
        chrome.storage.local.set({ [RELOAD_HINT_KEY]: Date.now() }, () => {
          try {
            chrome.runtime.reload();
            resolve();
          } catch (error) {
            chrome.storage.local.remove(RELOAD_HINT_KEY);
            reject(error);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function inject_page_outline(tabId) {
    return new Promise((resolve, reject) => {
      if (
        !chrome.scripting ||
        typeof chrome.scripting.executeScript !== "function"
      ) {
        // 1.49 以前の拡張機能インスタンスが動いていると scripting 権限が
        // 無いため、マニフェストを読み直して新しい権限を適用する。
        reload_extension_for_scripting().catch(() => {});
        reject(
          new Error(
            "拡張機能の権限が古いため、ページ輪郭を表示できません。" +
              "edge://extensions で Delite Util を再読み込みしてください。"
          )
        );
        return;
      }
      try {
        chrome.scripting.executeScript(
          {
            target: { tabId },
            files: ["page_outline.js"],
          },
          (results) => {
            const error = chrome.runtime.lastError;
            if (error) reject(new Error(error.message));
            else resolve(results);
          }
        );
      } catch (error) {
        reject(error);
      }
    });
  }

  function update_overlay_state(response) {
    if (!shareButton) return;
    if (response && response.visible) {
      shareButton.textContent = "ページ輪郭を非表示";
      const kno = response.pageKno
        ? `ページ輪郭: ${response.pageKno}`
        : "ページ輪郭: 未描出";
      set_share_status(
        response.busy ? `${kno}（処理中…）` : kno,
        "info"
      );
    } else {
      shareButton.textContent = "ページ輪郭を表示";
      set_share_status(null);
    }
  }

  function open_share_form(tab) {
    chrome.tabs.create({ url: build_share_url(tab.title, tab.url) }, () => {
      if (chrome.runtime.lastError) {
        if (shareButton) shareButton.disabled = false;
        set_share_status("シェア画面を開けませんでした。");
        return;
      }
      window.close();
    });
  }

  async function toggle_page_outline(tab) {
    set_share_status(null);
    shareButton.disabled = true;
    try {
      let response;
      try {
        response = await send_to_tab(tab.id, {
          type: "dlt-page-outline:toggle",
        });
      } catch (error) {
        await inject_page_outline(tab.id);
        response = await send_to_tab(tab.id, {
          type: "dlt-page-outline:toggle",
        });
      }
      if (!response) {
        throw new Error("ページ輪郭の応答がありません");
      }
      if (response.error) {
        throw new Error(response.error);
      }
      update_overlay_state(response);
    } catch (error) {
      set_share_status(
        error && error.message
          ? `ページ輪郭を表示できませんでした: ${error.message}`
          : "ページ輪郭を表示できませんでした。"
      );
    } finally {
      shareButton.disabled = false;
    }
  }

  if (shareButton) {
    shareButton.addEventListener("click", () => {
      set_share_status(null);
      shareButton.disabled = true;
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const error = chrome.runtime.lastError;
        const tab = tabs && tabs[0];
        if (error || !tab || !/^https?:/i.test(tab.url || "")) {
          shareButton.disabled = false;
          set_share_status(
            error
              ? "現在のページを取得できませんでした。"
              : "このページはシェアできません。"
          );
          return;
        }
        if (
          /^https:\/\/dlt\.kitetu\.com(?:\/|$)/i.test(tab.url || "")
        ) {
          open_share_form(tab);
          return;
        }
        toggle_page_outline(tab);
      });
    });
  }

  function refresh_active_tab() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const error = chrome.runtime.lastError;
      const tab = (!error && tabs && tabs[0]) || null;
      const url = (tab && tab.url) || "";
      const is_delite = /^https:\/\/dlt\.kitetu\.com(?:\/|$)/i.test(
        url
      );
      const is_http = /^https?:/i.test(url);

      const next_inactive = !is_delite;
      if (settings_inactive !== next_inactive) {
        settings_inactive = next_inactive;
        render();
      }

      if (!shareButton) return;

      if (!is_http) {
        shareButton.disabled = true;
        shareButton.textContent = "Webページをシェア";
        if (pageOutlineOptions) pageOutlineOptions.hidden = true;
        set_share_status("このページはシェアできません。");
        return;
      }

      if (is_delite) {
        shareButton.disabled = false;
        shareButton.textContent = "Webページをシェア";
        // ページ輪郭の公開設定はデライトのポップアップから変更できる。
        if (pageOutlineOptions) pageOutlineOptions.hidden = false;
        set_share_status(null);
        return;
      }

      shareButton.disabled = false;
      shareButton.textContent = "ページ輪郭を表示";
      if (pageOutlineOptions) pageOutlineOptions.hidden = false;

      send_to_tab(tab.id, { type: "dlt-page-outline:state" })
        .then((response) => {
          if (response && response.error) {
            throw new Error(response.error);
          }
          if (response) update_overlay_state(response);
        })
        .catch(() => {
          set_share_status(
            "ボタンを押すとページ輪郭を表示できます。",
            "info"
          );
        });
    });
  }

  chrome.storage.local.get(
    {
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.knm]: true,
      [STORAGE_KEYS.dln]: false,
      [STORAGE_KEYS.nameless]: true,
      [STORAGE_KEYS.link_field]: true,
      [STORAGE_KEYS.are_button]: true,
      [STORAGE_KEYS.draw_form]: true,
      [STORAGE_KEYS.draw_top]: false,
      [STORAGE_KEYS.copy_dln]: true,
      [STORAGE_KEYS.hover]: true,
      [STORAGE_KEYS.warn_duplicate]: true,
      [STORAGE_KEYS.prevent_self]: true,
      [STORAGE_KEYS.field_hover_focus]: true,
      [STORAGE_KEYS.delete_button]: true,
      [STORAGE_KEYS.brace_tab]: true,
      [STORAGE_KEYS.chip_copy]: true,
      [STORAGE_KEYS.relation_sync]: true,
    },
    (values) => {
      if (chrome.runtime.lastError) {
        console.warn("[Delite Util] 設定を読み込めませんでした", chrome.runtime.lastError);
        set_hint("設定を読み込めませんでした。");
        return;
      }
      for (const key of Object.keys(state)) {
        if (touched[key]) continue;
        state[key] = values[STORAGE_KEYS[key]] !== false;
      }
      render();
    }
  );

  toggle.addEventListener("change", () => {
    touched.enabled = true;
    state.enabled = toggle.checked;
    render();
    save("enabled", state.enabled);
  });

  toggleKnm.addEventListener("change", () => {
    touched.knm = true;
    state.knm = toggleKnm.checked;
    render();
    save("knm", state.knm);
  });

  toggleDln.addEventListener("change", () => {
    touched.dln = true;
    state.dln = toggleDln.checked;
    render();
    save("dln", state.dln);
  });

  toggleNameless.addEventListener("change", () => {
    touched.nameless = true;
    state.nameless = toggleNameless.checked;
    render();
    save("nameless", state.nameless);
  });

  toggleLinkField.addEventListener("change", () => {
    touched.link_field = true;
    state.link_field = toggleLinkField.checked;
    render();
    save("link_field", state.link_field);
  });

  toggleAreButton.addEventListener("change", () => {
    if (!dependencies_met("are_button")) {
      render();
      return;
    }
    touched.are_button = true;
    state.are_button = toggleAreButton.checked;
    render();
    save("are_button", state.are_button);
  });

  toggleDrawForm.addEventListener("change", () => {
    touched.draw_form = true;
    state.draw_form = toggleDrawForm.checked;
    render();
    save("draw_form", state.draw_form);
  });

  toggleDrawTop.addEventListener("change", () => {
    touched.draw_top = true;
    state.draw_top = toggleDrawTop.checked;
    render();
    save("draw_top", state.draw_top);
  });

  toggleCopyDln.addEventListener("change", () => {
    touched.copy_dln = true;
    state.copy_dln = toggleCopyDln.checked;
    render();
    save("copy_dln", state.copy_dln);
  });

  toggleHover.addEventListener("change", () => {
    touched.hover = true;
    state.hover = toggleHover.checked;
    render();
    save("hover", state.hover);
  });

  toggleWarnDuplicate.addEventListener("change", () => {
    touched.warn_duplicate = true;
    state.warn_duplicate = toggleWarnDuplicate.checked;
    render();
    save("warn_duplicate", state.warn_duplicate);
  });

  toggleFieldHoverFocus.addEventListener("change", () => {
    touched.field_hover_focus = true;
    state.field_hover_focus = toggleFieldHoverFocus.checked;
    render();
    save("field_hover_focus", state.field_hover_focus);
  });

  togglePreventSelf.addEventListener("change", () => {
    touched.prevent_self = true;
    state.prevent_self = togglePreventSelf.checked;
    render();
    save("prevent_self", state.prevent_self);
  });

  toggleDeleteButton.addEventListener("change", () => {
    touched.delete_button = true;
    state.delete_button = toggleDeleteButton.checked;
    render();
    save("delete_button", state.delete_button);
  });

  toggleBraceTab.addEventListener("change", () => {
    touched.brace_tab = true;
    state.brace_tab = toggleBraceTab.checked;
    render();
    save("brace_tab", state.brace_tab);
  });

  toggleChipCopy.addEventListener("change", () => {
    touched.chip_copy = true;
    state.chip_copy = toggleChipCopy.checked;
    render();
    save("chip_copy", state.chip_copy);
  });

  toggleRelationSync.addEventListener("change", () => {
    touched.relation_sync = true;
    state.relation_sync = toggleRelationSync.checked;
    render();
    save("relation_sync", state.relation_sync);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    let changed = false;
    for (const key of Object.keys(STORAGE_KEYS)) {
      const change = changes[STORAGE_KEYS[key]];
      if (!change) continue;
      state[key] =
        typeof change.newValue === "boolean"
          ? change.newValue
          : DEFAULTS[key];
      changed = true;
    }
    if (changed) {
      render();
    }
  });

  if (pagePublic) {
    chrome.storage.local.get(
      { [PAGE_PUBLIC_KEY]: false },
      (values) => {
        if (chrome.runtime.lastError) return;
        pagePublic.checked = values[PAGE_PUBLIC_KEY] === true;
      }
    );
    pagePublic.addEventListener("change", () => {
      chrome.storage.local.set({
        [PAGE_PUBLIC_KEY]: pagePublic.checked,
      });
    });
  }

  // 非同期の読み込みを待たずに既定値を表示しておく
  render();
  refresh_active_tab();

  // 権限更新のための再読み込み後、最初のポップアップで案内する。
  setTimeout(() => {
    chrome.storage.local.get({ [RELOAD_HINT_KEY]: 0 }, (values) => {
      if (chrome.runtime.lastError) return;
      if (!values[RELOAD_HINT_KEY]) return;
      chrome.storage.local.remove(RELOAD_HINT_KEY);
      if (reloadNotice) {
        reloadNotice.hidden = false;
        reloadNotice.textContent =
          "拡張機能を再読み込みしました。もう一度「ページ輪郭を表示」を押してください。";
      }
    });
  }, 300);
})();
