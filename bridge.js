// popup の設定をページの MAIN world (content.js) に伝えるブリッジ。
// MAIN world からは chrome.storage を直接読めないため、ISOLATED world で動かす。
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
  const LOCAL_STORAGE_KEYS = {
    enabled: "dlt_util_enabled",
    knm: "dlt_util_knm",
    dln: "dlt_util_dln",
    nameless: "dlt_util_nameless",
    link_field: "dlt_util_link_field",
    are_button: "dlt_util_are_button",
    draw_form: "dlt_util_draw_form",
    draw_top: "dlt_util_draw_top",
    copy_dln: "dlt_util_copy_dln",
    hover: "dlt_util_hover",
    warn_duplicate: "dlt_util_warn_duplicate",
    prevent_self: "dlt_util_prevent_self",
    field_hover_focus: "dlt_util_field_hover_focus",
    delete_button: "dlt_util_delete_button",
    brace_tab: "dlt_util_brace_tab",
    chip_copy: "dlt_util_chip_copy",
    relation_sync: "dlt_util_relation_sync",
  };

  const current = {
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
  const DEFAULTS = Object.assign({}, current);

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
        knm: current.knm,
        dln: current.dln,
        nameless: current.nameless,
        link_field: current.link_field,
        are_button: current.are_button,
        draw_form: current.draw_form,
        draw_top: current.draw_top,
        copy_dln: current.copy_dln,
        hover: current.hover,
        warn_duplicate: current.warn_duplicate,
        prevent_self: current.prevent_self,
        field_hover_focus: current.field_hover_focus,
        delete_button: current.delete_button,
        brace_tab: current.brace_tab,
        chip_copy: current.chip_copy,
        relation_sync: current.relation_sync,
      },
      "*"
    );
  }

  // AI機能削除後の残存設定を片付ける。
  try {
    chrome.storage.local.remove([
      "dltUtilAiApiKey",
      "dltUtilAiModel",
      "dltUtilAiProvider",
      "dltUtilAiGenerate",
    ]);
  } catch (error) {
    // 削除できなくても設定同期は続ける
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
        return;
      }
      storage_ready = true;
      const initial = {
        enabled: values[STORAGE_KEYS.enabled] !== false,
        knm: values[STORAGE_KEYS.knm] !== false,
        dln: values[STORAGE_KEYS.dln] !== false,
        nameless: values[STORAGE_KEYS.nameless] !== false,
        link_field: values[STORAGE_KEYS.link_field] !== false,
        are_button: values[STORAGE_KEYS.are_button] !== false,
        draw_form: values[STORAGE_KEYS.draw_form] !== false,
        draw_top: values[STORAGE_KEYS.draw_top] !== false,
        copy_dln: values[STORAGE_KEYS.copy_dln] !== false,
        hover: values[STORAGE_KEYS.hover] !== false,
        warn_duplicate: values[STORAGE_KEYS.warn_duplicate] !== false,
        prevent_self: values[STORAGE_KEYS.prevent_self] !== false,
        field_hover_focus:
          values[STORAGE_KEYS.field_hover_focus] !== false,
        delete_button: values[STORAGE_KEYS.delete_button] !== false,
        brace_tab: values[STORAGE_KEYS.brace_tab] !== false,
        chip_copy: values[STORAGE_KEYS.chip_copy] !== false,
        relation_sync: values[STORAGE_KEYS.relation_sync] !== false,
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
      if (!change) continue;
      patch[key] =
        typeof change.newValue === "boolean"
          ? change.newValue
          : DEFAULTS[key];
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
      knm: current.knm,
      dln: current.dln,
      nameless: current.nameless,
      link_field: current.link_field,
      are_button: current.are_button,
      draw_form: current.draw_form,
      draw_top: current.draw_top,
      copy_dln: current.copy_dln,
      hover: current.hover,
      warn_duplicate: current.warn_duplicate,
      prevent_self: current.prevent_self,
      field_hover_focus: current.field_hover_focus,
      delete_button: current.delete_button,
      brace_tab: current.brace_tab,
      chip_copy: current.chip_copy,
      relation_sync: current.relation_sync,
    });
  });

})();
