(() => {
  "use strict";

  const STORAGE_KEYS = {
    enabled: "dltUtilEnabled",
    knm: "dltUtilKnm",
    dln: "dltUtilDln",
  };

  const toggle = document.getElementById("toggle");
  const toggleKnm = document.getElementById("toggle-knm");
  const toggleDln = document.getElementById("toggle-dln");
  const status = document.getElementById("status");
  const options = document.getElementById("options");
  const hint = document.getElementById("hint");

  const state = {
    enabled: true,
    knm: true,
    dln: true,
  };

  // 初期読み込み中にユーザーが操作した項目は、その操作を優先する
  const touched = {
    enabled: false,
    knm: false,
    dln: false,
  };

  function render() {
    toggle.checked = state.enabled;
    toggleKnm.checked = state.knm;
    toggleDln.checked = state.dln;

    const effective = state.enabled && (state.knm || state.dln);
    status.textContent = !state.enabled ? "無効" : effective ? "有効" : "停止中";
    status.dataset.enabled = String(effective);

    const disabled = !state.enabled;
    toggleKnm.disabled = disabled;
    toggleDln.disabled = disabled;
    options.classList.toggle("is-disabled", disabled);
    options.setAttribute("aria-disabled", String(disabled));

    if (disabled) {
      hint.hidden = false;
      hint.textContent = "全体がオフの間は、知名・描写の個別設定は反映されません。";
    } else if (!state.knm && !state.dln) {
      hint.hidden = false;
      hint.textContent = "知名・描写ともにオフのため、自動処理は行われません。";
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
