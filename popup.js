(() => {
  "use strict";

  const STORAGE_KEYS = {
    enabled: "dltUtilEnabled",
    knm: "dltUtilKnm",
    dln: "dltUtilDln",
    nameless: "dltUtilNameless",
    link_field: "dltUtilLinkField",
    draw_form_top: "dltUtilDrawFormTop",
  };

  const toggle = document.getElementById("toggle");
  const toggleKnm = document.getElementById("toggle-knm");
  const toggleDln = document.getElementById("toggle-dln");
  const toggleNameless = document.getElementById("toggle-nameless");
  const toggleLinkField = document.getElementById("toggle-link-field");
  const toggleDrawFormTop = document.getElementById("toggle-draw-form-top");
  const status = document.getElementById("status");
  const options = document.getElementById("options");
  const hint = document.getElementById("hint");

  const state = {
    enabled: true,
    knm: true,
    dln: true,
    nameless: true,
    link_field: true,
    draw_form_top: false,
  };

  // 初期読み込み中にユーザーが操作した項目は、その操作を優先する
  const touched = {
    enabled: false,
    knm: false,
    dln: false,
    nameless: false,
    link_field: false,
    draw_form_top: false,
  };

  function render() {
    toggle.checked = state.enabled;
    toggleKnm.checked = state.knm;
    toggleDln.checked = state.dln;
    toggleNameless.checked = state.nameless;
    toggleLinkField.checked = state.link_field;
    toggleDrawFormTop.checked = state.draw_form_top;

    const effective =
      state.enabled &&
      (state.knm ||
        state.dln ||
        state.nameless ||
        state.link_field ||
        state.draw_form_top);
    status.textContent = !state.enabled ? "無効" : effective ? "有効" : "停止中";
    status.dataset.enabled = String(effective);

    const disabled = !state.enabled;
    toggleKnm.disabled = disabled;
    toggleDln.disabled = disabled;
    toggleNameless.disabled = disabled;
    toggleLinkField.disabled = disabled;
    toggleDrawFormTop.disabled = disabled;
    options.classList.toggle("is-disabled", disabled);
    options.setAttribute("aria-disabled", String(disabled));

    if (disabled) {
      hint.hidden = false;
      hint.textContent = "全体がオフの間は、個別の設定は反映されません。";
    } else if (
      !state.knm &&
      !state.dln &&
      !state.nameless &&
      !state.link_field &&
      !state.draw_form_top
    ) {
      hint.hidden = false;
      hint.textContent = "すべての項目がオフのため、処理は行われません。";
    } else if (!state.knm && !state.dln) {
      const available = [];
      if (state.nameless) available.push("無名無描写");
      if (state.link_field) available.push("欄の名前入力");
      if (state.draw_form_top) available.push("描出フォームの位置");
      hint.hidden = false;
      hint.textContent = `知名・描写の自動処理はオフです。${available.join(
        "と"
      )}のみ利用できます。`;
    } else {
      hint.hidden = true;
      hint.textContent = "";
    }
  }

  function save(key, value) {
    chrome.storage.local.set({ [STORAGE_KEYS[key]]: value }, () => {
      if (chrome.runtime.lastError) {
        console.warn("[Dlite Util] 設定を保存できませんでした", chrome.runtime.lastError);
        hint.hidden = false;
        hint.textContent = "設定を保存できませんでした。";
      }
    });
  }

  chrome.storage.local.get(
    {
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.knm]: true,
      [STORAGE_KEYS.dln]: true,
      [STORAGE_KEYS.nameless]: true,
      [STORAGE_KEYS.link_field]: true,
      [STORAGE_KEYS.draw_form_top]: false,
    },
    (values) => {
      if (chrome.runtime.lastError) {
        console.warn("[Dlite Util] 設定を読み込めませんでした", chrome.runtime.lastError);
        hint.hidden = false;
        hint.textContent = "設定を読み込めませんでした。";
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

  toggleDrawFormTop.addEventListener("change", () => {
    touched.draw_form_top = true;
    state.draw_form_top = toggleDrawFormTop.checked;
    render();
    save("draw_form_top", state.draw_form_top);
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
    if (changed) render();
  });

  // 非同期の読み込みを待たずに既定値を表示しておく
  render();
})();
