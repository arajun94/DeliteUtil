(() => {
  "use strict";

  const STORAGE_KEYS = {
    enabled: "dltUtilEnabled",
    knm: "dltUtilKnm",
    dln: "dltUtilDln",
    nameless: "dltUtilNameless",
  };

  const toggle = document.getElementById("toggle");
  const toggleKnm = document.getElementById("toggle-knm");
  const toggleDln = document.getElementById("toggle-dln");
  const toggleNameless = document.getElementById("toggle-nameless");
  const status = document.getElementById("status");
  const options = document.getElementById("options");
  const hint = document.getElementById("hint");
  const deleteButton = document.getElementById("delete-current");
  const deleteInfo = document.getElementById("delete-info");
  const deleteResult = document.getElementById("delete-result");

  const state = {
    enabled: true,
    knm: true,
    dln: true,
    nameless: true,
  };

  // 初期読み込み中にユーザーが操作した項目は、その操作を優先する
  const touched = {
    enabled: false,
    knm: false,
    dln: false,
    nameless: false,
  };

  let deleteArmed = false;
  let deleteArmTimer = null;
  const DELETE_LABEL = "この輪郭を削除（非表示化）";

  function render() {
    toggle.checked = state.enabled;
    toggleKnm.checked = state.knm;
    toggleDln.checked = state.dln;
    toggleNameless.checked = state.nameless;

    const effective =
      state.enabled && (state.knm || state.dln || state.nameless);
    status.textContent = !state.enabled ? "無効" : effective ? "有効" : "停止中";
    status.dataset.enabled = String(effective);

    const disabled = !state.enabled;
    toggleKnm.disabled = disabled;
    toggleDln.disabled = disabled;
    toggleNameless.disabled = disabled;
    options.classList.toggle("is-disabled", disabled);
    options.setAttribute("aria-disabled", String(disabled));

    if (disabled) {
      hint.hidden = false;
      hint.textContent = "全体がオフの間は、個別の設定は反映されません。";
    } else if (!state.knm && !state.dln && !state.nameless) {
      hint.hidden = false;
      hint.textContent = "すべての項目がオフのため、処理は行われません。";
    } else if (!state.knm && !state.dln) {
      hint.hidden = false;
      hint.textContent =
        "知名・描写の自動処理はオフです。無名無描写の作成のみ利用できます。";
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

  function get_active_tab(callback) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      callback(tabs && tabs[0] ? tabs[0] : null);
    });
  }

  function render_delete_info(info) {
    const canDelete = !!(info && info.canDelete);
    deleteButton.disabled = !canDelete;
    deleteArmed = false;
    clearTimeout(deleteArmTimer);
    deleteButton.textContent = DELETE_LABEL;
    deleteResult.hidden = true;
    deleteResult.textContent = "";

    if (!info) {
      deleteInfo.textContent = "対象を確認できません";
      deleteInfo.dataset.state = "off";
      return;
    }

    if (!info.kno) {
      deleteInfo.textContent = info.reason || "輪郭ページを開いてください";
      deleteInfo.dataset.state = "off";
      return;
    }

    if (info.own === false) {
      deleteInfo.textContent = "自分の輪郭ではありません";
      deleteInfo.dataset.state = "off";
      return;
    }

    deleteInfo.textContent =
      info.kno + (info.own === null ? "（ページ側で確認）" : "");
    deleteInfo.dataset.state = "on";
  }

  function query_delete_info() {
    get_active_tab((tab) => {
      if (!tab || tab.id === undefined) {
        render_delete_info({ canDelete: false, reason: "タブを確認できません" });
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        { source: "dlt-util-popup", type: "dlt-util-delete-info" },
        (info) => {
          if (chrome.runtime.lastError || !info) {
            render_delete_info({
              canDelete: false,
              reason: "デライトの輪郭ページを開いてください",
            });
            return;
          }
          render_delete_info(info);
        }
      );
    });
  }

  deleteButton.addEventListener("click", () => {
    if (deleteButton.disabled) return;

    // ポップアップ内の confirm() は環境によって閉じられることがあるため、
    // 2回クリックによる確認にする。
    if (!deleteArmed) {
      deleteArmed = true;
      deleteButton.textContent = "もう一度クリックで削除（非表示化）";
      deleteResult.hidden = false;
      deleteResult.textContent =
        "知名と描写を空にします。元に戻せません。もう一度クリックしてください。";
      clearTimeout(deleteArmTimer);
      deleteArmTimer = setTimeout(() => {
        deleteArmed = false;
        deleteButton.textContent = DELETE_LABEL;
        deleteResult.hidden = true;
        deleteResult.textContent = "";
      }, 5000);
      return;
    }

    clearTimeout(deleteArmTimer);
    deleteArmed = false;
    deleteButton.textContent = DELETE_LABEL;
    deleteButton.disabled = true;
    deleteResult.hidden = false;
    deleteResult.textContent = "実行しています...";

    get_active_tab((tab) => {
      if (!tab || tab.id === undefined) {
        deleteResult.textContent = "タブを確認できません";
        deleteButton.disabled = false;
        return;
      }

      chrome.tabs.sendMessage(
        tab.id,
        { source: "dlt-util-popup", type: "dlt-util-delete-current" },
        (res) => {
          if (chrome.runtime.lastError || !res) {
            deleteResult.textContent =
              "実行できませんでした。デライトの輪郭ページで再試行してください。";
            deleteButton.disabled = false;
            return;
          }

          if (!res.ok) {
            deleteResult.textContent = res.reason || "実行できませんでした";
            deleteButton.disabled = false;
            return;
          }

          deleteResult.textContent =
            "実行しました。ページ側で確認後、再読み込みします。";
        }
      );
    });
  });

  // 非同期の読み込みを待たずに既定値を表示しておく
  render();
  query_delete_info();
})();
