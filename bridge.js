// popup の設定をページの MAIN world (content.js) に伝えるブリッジ。
// MAIN world からは chrome.storage を直接読めないため、ISOLATED world で動かす。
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
  const LOCAL_STORAGE_KEYS = {
    enabled: "dlt_util_enabled",
    dln: "dlt_util_dln",
    nameless: "dlt_util_nameless",
    link_field: "dlt_util_link_field",
    are_button: "dlt_util_are_button",
    draw_form: "dlt_util_draw_form",
    draw_top: "dlt_util_draw_top",
    copy_dln: "dlt_util_copy_dln",
    ai_generate: "dlt_util_ai_generate",
    hover: "dlt_util_hover",
    warn_duplicate: "dlt_util_warn_duplicate",
  };

  const current = {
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

  let storage_ready = false;
  let pending_patch = null;

  function apply(patch) {
    for (const key of Object.keys(current)) {
      if (typeof patch[key] === "boolean") {
        current[key] = patch[key];
      }
    }

    // 次回のページ読み込み時に content.js が同期的に読めるよう localStorage にも保存する
    try {
      for (const key of Object.keys(current)) {
        localStorage.setItem(LOCAL_STORAGE_KEYS[key], current[key] ? "1" : "0");
      }
    } catch (error) {
      // 保存できなくても通知は続ける
    }

    window.postMessage(
      {
        source: "dlt-util-bridge",
        type: "dlt-util-state",
        enabled: current.enabled,
        dln: current.dln,
        nameless: current.nameless,
        link_field: current.link_field,
        are_button: current.are_button,
        draw_form: current.draw_form,
        draw_top: current.draw_top,
        copy_dln: current.copy_dln,
        ai_generate: current.ai_generate,
        hover: current.hover,
        warn_duplicate: current.warn_duplicate,
      },
      "*"
    );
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
        return;
      }
      storage_ready = true;
      const initial = {
        enabled: values[STORAGE_KEYS.enabled] !== false,
        dln: values[STORAGE_KEYS.dln] !== false,
        nameless: values[STORAGE_KEYS.nameless] !== false,
        link_field: values[STORAGE_KEYS.link_field] !== false,
        are_button: values[STORAGE_KEYS.are_button] !== false,
        draw_form: values[STORAGE_KEYS.draw_form] !== false,
        draw_top: values[STORAGE_KEYS.draw_top] !== false,
        copy_dln: values[STORAGE_KEYS.copy_dln] !== false,
        ai_generate: values[STORAGE_KEYS.ai_generate] !== false,
        hover: values[STORAGE_KEYS.hover] !== false,
        warn_duplicate: values[STORAGE_KEYS.warn_duplicate] !== false,
      };
      apply(Object.assign(initial, pending_patch || {}));
      pending_patch = null;
    }
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    const patch = {};
    for (const key of Object.keys(STORAGE_KEYS)) {
      const change = changes[STORAGE_KEYS[key]];
      if (change) patch[key] = change.newValue !== false;
    }
    if (Object.keys(patch).length > 0) {
      if (!storage_ready) {
        pending_patch = Object.assign(pending_patch || {}, patch);
        return;
      }
      apply(patch);
    }
  });

  // content.js 側から状態を問い合わせられた場合に応答する
  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.source !== "dlt-util" || data.type !== "dlt-util-hello") {
      return;
    }
    // 保存済み設定を読む前に、初期値(true)を送らない。
    if (!storage_ready) return;
    apply({
      enabled: current.enabled,
      dln: current.dln,
      nameless: current.nameless,
      link_field: current.link_field,
      are_button: current.are_button,
      draw_form: current.draw_form,
      draw_top: current.draw_top,
      copy_dln: current.copy_dln,
      ai_generate: current.ai_generate,
      hover: current.hover,
      warn_duplicate: current.warn_duplicate,
    });
  });

  // ページ側の AI 描写生成リクエストを background へ中継する。
  // API キーは background が chrome.storage から読み、ページ側へは渡さない。
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (
      !data ||
      data.source !== "dlt-util" ||
      data.type !== "dlt-util-ai-request" ||
      typeof data.id !== "string" ||
      typeof data.prompt !== "string"
    ) {
      return;
    }
    chrome.runtime.sendMessage(
      { type: "dlt-util-ai", prompt: data.prompt },
      (response) => {
        const error = chrome.runtime.lastError;
        window.postMessage(
          {
            source: "dlt-util-bridge",
            type: "dlt-util-ai-response",
            id: data.id,
            ok: !error && !!response?.ok,
            text: response?.text || "",
            error: error?.message || response?.error || "",
          },
          "*"
        );
      }
    );
  });
})();
