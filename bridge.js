// popup の設定をページの MAIN world (content.js) に伝えるブリッジ。
// MAIN world からは chrome.storage を直接読めないため、ISOLATED world で動かす。
(() => {
  "use strict";

  const STORAGE_KEYS = {
    enabled: "dltUtilEnabled",
    knm: "dltUtilKnm",
    dln: "dltUtilDln",
    nameless: "dltUtilNameless",
  };
  const LOCAL_STORAGE_KEYS = {
    enabled: "dlt_util_enabled",
    knm: "dlt_util_knm",
    dln: "dlt_util_dln",
    nameless: "dlt_util_nameless",
  };

  const current = {
    enabled: true,
    knm: true,
    dln: true,
    nameless: true,
  };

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
        knm: current.knm,
        dln: current.dln,
        nameless: current.nameless,
      },
      "*"
    );
  }

  chrome.storage.local.get(
    {
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.knm]: true,
      [STORAGE_KEYS.dln]: true,
      [STORAGE_KEYS.nameless]: true,
    },
    (values) => {
      if (chrome.runtime.lastError) {
        console.warn("[Dlite Util] 設定を読み込めませんでした", chrome.runtime.lastError);
        return;
      }
      apply({
        enabled: values[STORAGE_KEYS.enabled] !== false,
        knm: values[STORAGE_KEYS.knm] !== false,
        dln: values[STORAGE_KEYS.dln] !== false,
        nameless: values[STORAGE_KEYS.nameless] !== false,
      });
    }
  );

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    const patch = {};
    for (const key of Object.keys(STORAGE_KEYS)) {
      const change = changes[STORAGE_KEYS[key]];
      if (change) patch[key] = change.newValue !== false;
    }
    if (Object.keys(patch).length > 0) apply(patch);
  });

  // content.js 側から状態を問い合わせられた場合に応答する
  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.source !== "dlt-util" || data.type !== "dlt-util-hello") {
      return;
    }
    apply({
      enabled: current.enabled,
      knm: current.knm,
      dln: current.dln,
      nameless: current.nameless,
    });
  });

  function normalize_ego(ego) {
    if (!ego) return "";
    const value = String(ego);
    return /^K#/i.test(value) ? `K#${value.slice(2)}` : `K#${value}`;
  }

  function get_target_kno() {
    const by_path = location.pathname.match(
      /^\/KNo\.([0-9A-Z]+)\/([0-9A-Z-]+)/i
    );
    if (by_path) {
      return `K#${by_path[1].toUpperCase()}/${by_path[2].toUpperCase()}`;
    }

    const query = new URLSearchParams(location.search);
    const ref = query.get("fg") || query.get("bg");
    if (ref) {
      const by_query = ref.match(/^KNo\.([0-9A-Z]+)\/([0-9A-Z-]+)/i);
      if (by_query) {
        return `K#${by_query[1].toUpperCase()}/${by_query[2].toUpperCase()}`;
      }
    }

    const hanging = document.querySelector("div.hng .mg[data-kno]");
    if (hanging && hanging.dataset.kno) return hanging.dataset.kno;
    return null;
  }

  function get_user_ego() {
    const el = document.querySelector("#ego[data-kno]");
    return el && el.dataset.kno ? el.dataset.kno : null;
  }

  function get_delete_info() {
    const kno = get_target_kno();
    if (!kno) {
      return {
        canDelete: false,
        kno: null,
        own: null,
        reason: "輪郭ページを開いてください",
      };
    }

    const ego = get_user_ego();
    const own = ego
      ? normalize_ego(kno.split("/")[0]) === normalize_ego(ego)
      : null;

    if (own === false) {
      return {
        canDelete: false,
        kno,
        own,
        reason: "自分の輪郭ではありません",
      };
    }

    return { canDelete: true, kno, own, reason: "" };
  }

  // popup からの削除（非表示化）要求
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.source !== "dlt-util-popup") return;

    if (message.type === "dlt-util-delete-info") {
      sendResponse(get_delete_info());
      return;
    }

    if (message.type === "dlt-util-delete-current") {
      const info = get_delete_info();
      if (!info.canDelete) {
        sendResponse({ ok: false, kno: info.kno, reason: info.reason });
        return;
      }

      window.postMessage(
        { source: "dlt-util-bridge", type: "dlt-util-delete", kno: info.kno },
        "*"
      );
      sendResponse({ ok: true, kno: info.kno });
    }
  });
})();
