(() => {
  "use strict";

  const STORAGE_KEYS = {
    enabled: "dltUtilEnabled",
    dln: "dltUtilDln",
    nameless: "dltUtilNameless",
    link_field: "dltUtilLinkField",
    are_button: "dltUtilAreButton",
    draw_form: "dltUtilDrawForm",
    draw_top: "dltUtilDrawTop",
    copy_dln: "dltUtilCopyDln",
    ai_generate: "dltUtilAiGenerate",
    hover: "dltUtilHover",
    warn_duplicate: "dltUtilWarnDuplicate",
  };

  const toggle = document.getElementById("toggle");
  const toggleDln = document.getElementById("toggle-dln");
  const toggleNameless = document.getElementById("toggle-nameless");
  const toggleLinkField = document.getElementById("toggle-link-field");
  const toggleAreButton = document.getElementById("toggle-are-button");
  const toggleDrawForm = document.getElementById("toggle-draw-form");
  const toggleDrawTop = document.getElementById("toggle-draw-top");
  const toggleCopyDln = document.getElementById("toggle-copy-dln");
  const toggleAiGenerate = document.getElementById("toggle-ai-generate");
  const toggleHover = document.getElementById("toggle-hover");
  const toggleWarnDuplicate = document.getElementById("toggle-warn-duplicate");
  const status = document.getElementById("status");
  const options = document.getElementById("options");
  const hint = document.getElementById("hint");
  const settings = document.getElementById("settings");
  const shareButton = document.getElementById("share-page");
  const shareStatus = document.getElementById("share-status");
  const aiSettings = document.getElementById("ai-settings");
  const aiProvider = document.getElementById("ai-provider");
  const aiModel = document.getElementById("ai-model");
  const aiApiKey = document.getElementById("ai-api-key");
  const aiStatus = document.getElementById("ai-status");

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

  const AI_STORAGE_KEYS = {
    provider: "dltUtilAiProvider",
    model: "dltUtilAiModel",
    api_key: "dltUtilAiApiKey",
  };

  let ai_save_timer = null;
  let ai_status_timer = null;

  const state = {
    enabled: true,
    dln: false,
    nameless: true,
    link_field: true,
    are_button: true,
    draw_form: true,
    draw_top: false,
    copy_dln: true,
    ai_generate: false,
    hover: true,
    warn_duplicate: true,
  };

  // 初期読み込み中にユーザーが操作した項目は、その操作を優先する
  let settings_inactive = true;

  const touched = {
    enabled: false,
    dln: false,
    nameless: false,
    link_field: false,
    are_button: false,
    draw_form: false,
    draw_top: false,
    copy_dln: false,
    ai_generate: false,
    hover: false,
    warn_duplicate: false,
  };

  function normalizeAreButton() {
    if ((!state.link_field || !state.nameless) && state.are_button) {
      state.are_button = false;
      chrome.storage.local.set({ [STORAGE_KEYS.are_button]: false });
    }
  }

  function render() {
    toggle.checked = state.enabled;
    toggleDln.checked = state.dln;
    toggleNameless.checked = state.nameless;
    toggleLinkField.checked = state.link_field;
    const areAvailable = state.link_field && state.nameless;
    toggleAreButton.checked = state.are_button && areAvailable;
    toggleDrawForm.checked = state.draw_form;
    toggleDrawTop.checked = state.draw_top;
    toggleCopyDln.checked = state.copy_dln;
    toggleAiGenerate.checked = state.ai_generate;
    toggleHover.checked = state.hover;
    toggleWarnDuplicate.checked = state.warn_duplicate;

    const effective =
      state.enabled &&
      (state.dln ||
        state.nameless ||
        state.link_field ||
        state.draw_form ||
        state.draw_top ||
        state.copy_dln ||
        state.ai_generate ||
        state.hover ||
        state.warn_duplicate);
    status.textContent = !state.enabled ? "無効" : effective ? "有効" : "停止中";
    status.dataset.enabled = String(effective);

    const disabled = !state.enabled || settings_inactive;
    toggle.disabled = settings_inactive;
    toggleDln.disabled = disabled;
    toggleNameless.disabled = disabled;
    toggleLinkField.disabled = disabled;
    toggleAreButton.disabled = disabled || !areAvailable;
    toggleDrawForm.disabled = disabled;
    toggleDrawTop.disabled = disabled;
    toggleCopyDln.disabled = disabled;
    toggleAiGenerate.disabled = !state.enabled;
    toggleHover.disabled = disabled;
    toggleWarnDuplicate.disabled = disabled;
    toggleAreButton.title = areAvailable
      ? ""
      : "「前景・後景の欄」と「無名無描写」をオンにすると有効化できます";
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

    if (disabled) {
      set_hint("全体がオフの間は、個別の設定は反映されません。");
    } else if (
      !state.dln &&
      !state.nameless &&
      !state.link_field &&
      !state.draw_form &&
      !state.draw_top &&
      !state.copy_dln &&
      !state.ai_generate &&
      !state.hover &&
      !state.warn_duplicate
    ) {
      set_hint("すべての項目がオフのため、処理は行われません。");
    } else if (!state.dln) {
      const available = [];
      if (state.nameless) available.push("無名無描写");
      if (state.link_field) available.push("前景・後景の欄");
      if (state.draw_form) available.push("描出フォーム関連");
      if (state.draw_top) available.push("描出フォームを一番上に");
      if (state.copy_dln) available.push("描写の全コピー");
      if (state.ai_generate) available.push("AI自動描写");
      if (state.hover) available.push("ホバー置き換え");
      if (state.warn_duplicate) available.push("同名輪郭の警告");
      set_hint(
        `描写の自動処理はオフです。${available.join("と")}のみ利用できます。`
      );
    } else {
      set_hint(null);
    }
  }

  function set_ai_status(message) {
    if (!aiStatus) return;
    if (ai_status_timer) {
      clearTimeout(ai_status_timer);
      ai_status_timer = null;
    }
    aiStatus.hidden = !message;
    aiStatus.textContent = message || "";
    if (message) {
      ai_status_timer = setTimeout(() => {
        ai_status_timer = null;
        aiStatus.hidden = true;
        aiStatus.textContent = "";
      }, 2500);
    }
  }

  function update_ai_model_placeholder() {
    if (!aiModel) return;
    const placeholders = {
      openai: "gpt-4o-mini",
      gemini: "gemini-2.0-flash",
      opencode: "kimi-k3",
      "opencode-go": "deepseek-v4.1-flash",
      anthropic: "claude-sonnet-4-5",
    };
    aiModel.placeholder =
      placeholders[aiProvider?.value] || placeholders.openai;
  }

  function save_ai_settings() {
    if (!aiProvider || !aiModel || !aiApiKey) return;
    chrome.storage.local.set(
      {
        [AI_STORAGE_KEYS.provider]: aiProvider.value,
        [AI_STORAGE_KEYS.model]: aiModel.value.trim(),
        [AI_STORAGE_KEYS.api_key]: aiApiKey.value.trim(),
      },
      () => {
        if (chrome.runtime.lastError) {
          set_ai_status("AI設定を保存できませんでした。");
          return;
        }
        set_ai_status("AI設定を保存しました。");
      }
    );
  }

  function schedule_ai_save() {
    if (ai_save_timer) clearTimeout(ai_save_timer);
    ai_save_timer = setTimeout(() => {
      ai_save_timer = null;
      save_ai_settings();
    }, 400);
  }

  if (aiProvider && aiModel && aiApiKey) {
    aiProvider.addEventListener("change", () => {
      update_ai_model_placeholder();
      save_ai_settings();
    });
    aiModel.addEventListener("input", schedule_ai_save);
    aiModel.addEventListener("change", save_ai_settings);
    aiApiKey.addEventListener("input", schedule_ai_save);
    aiApiKey.addEventListener("change", save_ai_settings);
  }

  chrome.storage.local.get(
    {
      [AI_STORAGE_KEYS.provider]: "openai",
      [AI_STORAGE_KEYS.model]: "",
      [AI_STORAGE_KEYS.api_key]: "",
    },
    (values) => {
      if (chrome.runtime.lastError) return;
      if (!aiProvider || !aiModel || !aiApiKey) return;
      const saved_provider = String(
        values[AI_STORAGE_KEYS.provider] || "openai"
      );
      aiProvider.value = [
        "openai",
        "gemini",
        "opencode",
        "opencode-go",
        "anthropic",
      ].includes(saved_provider)
        ? saved_provider
        : "openai";
      aiModel.value = String(values[AI_STORAGE_KEYS.model] || "");
      aiApiKey.value = String(values[AI_STORAGE_KEYS.api_key] || "");
      update_ai_model_placeholder();
      if (!aiApiKey.value && aiSettings) {
        aiSettings.open = true;
      }
    }
  );

  function save(key, value) {
    chrome.storage.local.set({ [STORAGE_KEYS[key]]: value }, () => {
      if (chrome.runtime.lastError) {
        console.warn("[Dlite Util] 設定を保存できませんでした", chrome.runtime.lastError);
        set_hint("設定を保存できませんでした。");
      }
    });
  }

  function set_share_status(message) {
    if (!shareStatus) return;
    shareStatus.hidden = !message;
    shareStatus.textContent = message || "";
  }

  function build_share_url(title, url) {
    const label = `『${(title || url || "").trim() || url}』`;
    return `https://dlt.kitetu.com/?kw=${encodeURIComponent(
      label
    )}&dln=${encodeURIComponent(url)}#drw`;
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
        chrome.tabs.create({ url: build_share_url(tab.title, tab.url) }, () => {
          if (chrome.runtime.lastError) {
            shareButton.disabled = false;
            set_share_status("シェア画面を開けませんでした。");
            return;
          }
          window.close();
        });
      });
    });
  }

  function update_settings_scope() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const error = chrome.runtime.lastError;
      const tab = tabs && tabs[0];
      const url = (!error && tab && tab.url) || "";
      const is_delite = /^https:\/\/dlt\.kitetu\.com(?:\/|$)/i.test(url);
      const next = !is_delite;
      if (settings_inactive === next) return;
      settings_inactive = next;
      render();
    });
  }

  chrome.storage.local.get(
    {
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.dln]: false,
      [STORAGE_KEYS.nameless]: true,
      [STORAGE_KEYS.link_field]: true,
      [STORAGE_KEYS.are_button]: true,
      [STORAGE_KEYS.draw_form]: true,
      [STORAGE_KEYS.draw_top]: false,
      [STORAGE_KEYS.copy_dln]: true,
      [STORAGE_KEYS.ai_generate]: false,
      [STORAGE_KEYS.hover]: true,
      [STORAGE_KEYS.warn_duplicate]: true,
    },
    (values) => {
      if (chrome.runtime.lastError) {
        console.warn("[Dlite Util] 設定を読み込めませんでした", chrome.runtime.lastError);
        set_hint("設定を読み込めませんでした。");
        return;
      }
      for (const key of Object.keys(state)) {
        if (touched[key]) continue;
        state[key] = values[STORAGE_KEYS[key]] !== false;
      }
      normalizeAreButton();
      render();
    }
  );

  toggle.addEventListener("change", () => {
    touched.enabled = true;
    state.enabled = toggle.checked;
    render();
    save("enabled", state.enabled);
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
    normalizeAreButton();
    render();
    save("nameless", state.nameless);
  });

  toggleLinkField.addEventListener("change", () => {
    touched.link_field = true;
    state.link_field = toggleLinkField.checked;
    normalizeAreButton();
    render();
    save("link_field", state.link_field);
  });

  toggleAreButton.addEventListener("change", () => {
    if (!state.link_field || !state.nameless) {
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

  toggleAiGenerate.addEventListener("change", () => {
    touched.ai_generate = true;
    state.ai_generate = toggleAiGenerate.checked;
    render();
    save("ai_generate", state.ai_generate);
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

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    let changed = false;
    for (const key of Object.keys(STORAGE_KEYS)) {
      const change = changes[STORAGE_KEYS[key]];
      if (!change) continue;
      state[key] = change.newValue !== false;
      changed = true;
    }
    if (changed) {
      normalizeAreButton();
      render();
    }
  });

  // 非同期の読み込みを待たずに既定値を表示しておく
  render();
  update_settings_scope();
})();
