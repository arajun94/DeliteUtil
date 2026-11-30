// デライトの設定ページ（/who）に Delite Util の設定タブを追加する。
// 設定は chrome.storage.local に保存し、bridge.js 経由で content.js と
// ページ輪郭にも反映される。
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
    page_outline: "dltUtilPageOutline",
    page_public: "dltUtilPagePublic",
    delete_button: "dltUtilDeleteButton",
    brace_tab: "dltUtilBraceTab",
    relation_sync: "dltUtilRelationSync",
  };

  const DEFAULTS = {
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
    page_outline: false,
    page_public: false,
    delete_button: true,
    brace_tab: true,
    relation_sync: true,
  };

  // 機能の前提。前提が満たされない間はスイッチを無効化する。
  // 同じカテゴリ内の機能だけを前提にし、別カテゴリへは依存させない。
  const FEATURE_DEPENDENCIES = {
    are_button: ["nameless"],
    page_public: ["page_outline"],
  };
  const FEATURE_LABELS = {
    nameless: "無名無描写",
    page_outline: "ページ輪郭機能",
  };

  const CATEGORIES = [
    {
      title: "全体",
      items: [
        {
          key: "enabled",
          label: "自動処理",
          desc:
            "Delite Util の自動処理全体をオン・オフします。オフの間は個別の設定は反映されません。",
        },
      ],
    },
    {
      title: "描写",
      items: [
        {
          key: "knm",
          label: "知名の自動引き入れ",
          desc:
            "知名内の輪括を検索・作成して引き入れ、知名から波括弧を外します。知名の変更時も同様に処理します。",
        },
        {
          key: "dln",
          label: "描写の自動引き入れ",
          desc: "描写内の輪括を自動で引き入れます。",
        },
        {
          key: "copy_dln",
          label: "描写の全コピー",
          desc:
            "書き直し画面と新規描出フォームに、描写全文をコピーするボタンを表示します。",
        },
        {
          key: "brace_tab",
          label: "描写に {} を挿入",
          desc:
            "描写欄で文字列を選択して Tab キーを押すと、選択範囲を「{}」で囲む／解除します。",
        },
        {
          key: "nameless",
          label: "無名無描写",
          desc: "知名・描写が空でも輪郭を描出できます。",
        },
        {
          key: "are_button",
          label: "「あれ」ボタン",
          desc:
            "前景・後景欄の右端に、新しい無名無描写輪郭を引き入れるボタンを表示します。「無名無描写」がオンのときだけ有効化できます。",
        },
        {
          key: "warn_duplicate",
          label: "同名輪郭の警告",
          desc:
            "新規描出や知名の書き換え時に同名輪郭が見つかった場合、保存前に確認します。",
        },
      ],
    },
    {
      title: "引き入れ欄",
      items: [
        {
          key: "link_field",
          label: "前景・後景の欄に文字列で引き入れ",
          desc:
            "通常の輪郭（とページ輪郭）の前景・後景欄に入れた文字列を自動で引き入れます。描出フォームは「描出フォームに引き入れ」、吹き描き内は「ホバー置き換え」がそれぞれ担当します。",
        },
        {
          key: "prevent_self",
          label: "自分自身を前景・後景に引き入れない",
          desc:
            "編集中の輪郭自身を、その前景・後景へ追加できないようにします。",
        },
        {
          key: "field_hover_focus",
          label: "前景・後景欄のホバーフォーカス",
          desc:
            "欄にマウスを合わせるとフォーカスし、離すと黄色い枠を解除します。",
        },
        {
          key: "relation_sync",
          label: "関係変更時に一覧を同期",
          desc:
            "公式の引き入れ・引き外しで、開いている前景・後景の一覧や件数を更新します。",
        },
      ],
    },
    {
      title: "描出フォーム",
      items: [
        {
          key: "draw_form",
          label: "描出フォームに引き入れ",
          desc:
            "描出フォームの引き入れ欄・チップ・ドラッグ＆ドロップ・保存を有効にします。欄の名前／K# の自動処理と、描出後の一覧更新時の画面位置保持を含みます。",
        },
        {
          key: "draw_top",
          label: "描出フォームを一番上に",
          desc: "一覧ページの描出フォームをページの先頭へ移動します。",
        },
      ],
    },
    {
      title: "ホバー",
      items: [
        {
          key: "hover",
          label: "ホバー置き換え",
          desc:
            "前景・後景・描写内輪括のホバーを、吹き描き表示に置き換えます。吹き描き内の欄の名前／K# の自動処理と、チップの「{」「}」の輪符コピーも含みます。オフのときは公式ミニを表示します。",
        },
      ],
    },
    {
      title: "輪郭の編集",
      items: [
        {
          key: "delete_button",
          label: "この輪郭を削除",
          desc:
            "書き直し画面の「完了」横に、輪郭を削除するボタンを表示します。",
        },
      ],
    },
    {
      title: "ページ輪郭",
      items: [
        {
          key: "page_outline",
          label: "ページ輪郭機能",
          desc:
            "デライト以外のページを輪郭として扱う機能全体をオン・オフします。オフのときは、どのサイトでもツールバーのボタンで設定画面を開きます。",
        },
        {
          key: "page_public",
          label: "ページ輪郭を公開する",
          desc:
            "新しく作成するページ輪郭と、その前景・後景を公開します。オフのときは未公開で作成します。",
        },
      ],
    },
  ];

  const ITEMS = CATEGORIES.flatMap((category) => category.items);
  const state = Object.assign({}, DEFAULTS);
  const inputs = new Map();

  let loaded = false;
  let initialized = false;
  let init_tries = 0;
  let main = null;
  let tabMenu = null;
  let tab = null;
  let section = null;
  let statusEl = null;
  let hintEl = null;
  let saveStatusEl = null;
  let saveStatusTimer = null;

  function storageKey(item) {
    return STORAGE_KEYS[item.key];
  }

  function dependencies_met(key) {
    const dependencies = FEATURE_DEPENDENCIES[key] || [];
    return dependencies.every((dependency) => !!state[dependency]);
  }

  function dependency_message(key) {
    const dependencies = FEATURE_DEPENDENCIES[key] || [];
    if (dependencies.length === 0) return "";
    return `${dependencies
      .map((dependency) => FEATURE_LABELS[dependency] || dependency)
      .join("と")}をオンにすると有効化できます`;
  }

  function create_switch(item) {
    const wrapper = document.createElement("span");
    wrapper.className = "dlt-util-switch";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.setAttribute("aria-label", item.label);

    const track = document.createElement("span");
    track.className = "dlt-util-track";
    const thumb = document.createElement("span");
    thumb.className = "dlt-util-thumb";
    track.appendChild(thumb);

    wrapper.appendChild(input);
    wrapper.appendChild(track);

    input.addEventListener("change", () => {
      if (!loaded || !dependencies_met(item.key)) {
        render();
        return;
      }
      state[item.key] = input.checked;
      render();
      save(item);
    });

    return { wrapper, input };
  }

  function create_row(item) {
    const row = document.createElement("label");
    row.className = "dlt-util-row";
    row.dataset.key = item.key;

    const text = document.createElement("span");
    text.className = "dlt-util-text";

    const label = document.createElement("span");
    label.className = "dlt-util-label";
    label.textContent = item.label;
    text.appendChild(label);

    if (item.key === "enabled") {
      statusEl = document.createElement("span");
      statusEl.id = "dlt-util-status";
      statusEl.className = "dlt-util-status";
      label.appendChild(document.createTextNode(" "));
      label.appendChild(statusEl);
    }

    const desc = document.createElement("span");
    desc.className = "dlt-util-desc";
    desc.textContent = item.desc;
    text.appendChild(desc);

    row.appendChild(text);
    const { wrapper, input } = create_switch(item);
    row.appendChild(wrapper);

    inputs.set(item.key, { input, row, item });
    return row;
  }

  function create_tab() {
    tab = document.createElement("a");
    tab.href = "#dlt-util";
    tab.className = "tab dlt-util";
    tab.setAttribute("aria-label", "Delite Util の設定");

    const gear = document.querySelector("#menu li.who .icn_");
    if (gear) {
      const icon = gear.cloneNode(true);
      icon.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
      tab.appendChild(icon);
    }
    tab.appendChild(document.createTextNode("Delite Util"));

    tab.addEventListener("click", on_own_tab_click, true);
    tabMenu.appendChild(tab);
  }

  function create_section() {
    section = document.createElement("section");
    section.id = "dlt-util-settings";
    section.style.display = "none";

    const intro = document.createElement("p");
    intro.className = "dsc";
    intro.textContent =
      "Delite Util の設定です。変更はすぐに保存され、デライトの各ページとページ輪郭に反映されます。各機能の詳細は FEATURES.md を参照してください。";
    section.appendChild(intro);

    const save_line = document.createElement("p");
    save_line.className = "dsc dlt-util-save-line";
    saveStatusEl = document.createElement("span");
    saveStatusEl.id = "dlt-util-save-status";
    saveStatusEl.className = "dlt-util-save-status";
    saveStatusEl.setAttribute("aria-live", "polite");
    save_line.appendChild(saveStatusEl);
    section.appendChild(save_line);

    for (const category of CATEGORIES) {
      const heading = document.createElement("h3");
      heading.textContent = category.title;
      section.appendChild(heading);

      const group = document.createElement("div");
      group.className = "dlt-util-group";
      for (const item of category.items) {
        group.appendChild(create_row(item));
      }
      section.appendChild(group);
    }

    hintEl = document.createElement("p");
    hintEl.id = "dlt-util-hint";
    hintEl.className = "dsc ntc";
    hintEl.hidden = true;
    section.appendChild(hintEl);

    main.appendChild(section);
  }

  function activate() {
    if (!main || !section || !tab || !tabMenu) return;
    tabMenu.querySelectorAll(".tab").forEach((el) => {
      el.classList.remove("now");
    });
    tab.classList.add("now");
    main.querySelectorAll("section").forEach((el) => {
      el.style.display = "none";
    });
    section.style.display = "block";
    if (location.hash !== "#dlt-util") {
      try {
        history.replaceState(null, "", "#dlt-util");
      } catch (error) {
        // 履歴を変更できなくても表示は続ける
      }
    }
  }

  function on_own_tab_click(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    activate();
  }

  function on_tab_menu_click(event) {
    const target =
      event.target instanceof Element
        ? event.target.closest(".tab")
        : null;
    if (!target || target === tab) return;
    if (tab) tab.classList.remove("now");
    if (section) section.style.display = "none";
    if (location.hash === "#dlt-util") {
      try {
        history.replaceState(
          null,
          "",
          location.pathname + location.search
        );
      } catch (error) {
        // 履歴を変更できなくてもタブ切り替えは続ける
      }
    }
  }

  function is_effective() {
    return (
      state.knm ||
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
      state.relation_sync ||
      state.page_outline
    );
  }

  function render() {
    for (const [key, record] of inputs) {
      const { input, row } = record;
      const available = dependencies_met(key);
      input.checked = !!state[key] && available;

      let disabled = !loaded;
      if (loaded && key !== "enabled" && key !== "page_public") {
        disabled = !state.enabled;
      }
      if (!available) disabled = true;
      input.disabled = disabled;
      input.title = available ? "" : dependency_message(key);
      row.classList.toggle("is-disabled", disabled);
    }

    if (statusEl) {
      if (!loaded) {
        statusEl.textContent = "読み込み中…";
        statusEl.dataset.enabled = "false";
      } else {
        const effective = state.enabled && is_effective();
        statusEl.textContent = !state.enabled
          ? "無効"
          : effective
          ? "有効"
          : "停止中";
        statusEl.dataset.enabled = String(effective);
      }
    }

    if (hintEl) {
      let hint = "";
      if (!loaded) {
        hint = "";
      } else if (!state.enabled) {
        hint = "全体がオフの間は、個別の設定は反映されません。";
      } else if (!is_effective()) {
        hint = "すべての項目がオフのため、処理は行われません。";
      }
      hintEl.hidden = !hint;
      hintEl.textContent = hint;
    }
  }

  function show_saved(message, isError = false) {
    if (!saveStatusEl) return;
    if (saveStatusTimer) {
      clearTimeout(saveStatusTimer);
      saveStatusTimer = null;
    }
    saveStatusEl.textContent = message || "";
    saveStatusEl.classList.toggle("is-error", !!isError);
    if (!isError && message) {
      saveStatusTimer = setTimeout(() => {
        saveStatusTimer = null;
        if (saveStatusEl) saveStatusEl.textContent = "";
      }, 1500);
    }
  }

  function save(item) {
    const key = storageKey(item);
    chrome.storage.local.set({ [key]: !!state[item.key] }, () => {
      if (chrome.runtime.lastError) {
        show_saved("保存できませんでした", true);
        return;
      }
      show_saved("保存しました");
    });
  }

  function load() {
    const defaults = {};
    for (const item of ITEMS) {
      defaults[storageKey(item)] = DEFAULTS[item.key];
    }
    chrome.storage.local.get(defaults, (values) => {
      if (chrome.runtime.lastError) {
        loaded = true;
        render();
        show_saved("設定を読み込めませんでした", true);
        return;
      }
      for (const item of ITEMS) {
        const value = values[storageKey(item)];
        state[item.key] =
          item.key === "page_outline" || item.key === "page_public"
            ? value === true
            : value !== false;
      }
      loaded = true;
      render();
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    let changed = false;
    for (const item of ITEMS) {
      const change = changes[storageKey(item)];
      if (!change) continue;
      if (typeof change.newValue === "boolean") {
        state[item.key] = change.newValue;
      } else {
        state[item.key] = DEFAULTS[item.key];
      }
      changed = true;
    }
    if (changed) {
      render();
    }
  });

  function init() {
    if (initialized) return;
    main = document.querySelector("main.cfg");
    tabMenu = main && main.querySelector(".tab_menu");
    if (!main || !tabMenu) {
      init_tries += 1;
      if (init_tries < 50) setTimeout(init, 200);
      return;
    }
    if (document.getElementById("dlt-util-settings")) {
      initialized = true;
      return;
    }
    initialized = true;
    create_tab();
    create_section();
    tabMenu.addEventListener("click", on_tab_menu_click, true);
    if (location.hash === "#dlt-util") {
      activate();
      requestAnimationFrame(() => {
        if (section) section.scrollIntoView({ block: "start" });
      });
    }
    load();
  }

  window.addEventListener("hashchange", () => {
    if (location.hash !== "#dlt-util") return;
    if (!initialized) {
      init();
      return;
    }
    activate();
    if (section) section.scrollIntoView({ block: "start" });
  });

  init();
})();
