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
  };

  // 機能の前提。前提が満たされない間はスイッチを無効化する。
  // 同じカテゴリ内の機能だけを前提にし、別カテゴリへは依存させない。
  const FEATURE_DEPENDENCIES = {
    are_button: ["nameless"],
    page_public: ["page_outline"],
  };
  const FEATURE_LABELS = {
    nameless: "無名無描写",
    page_outline: "ページ輪郭を使う",
  };

  const CATEGORIES = [
    {
      title: "全体",
      items: [
        {
          key: "enabled",
          label: "Delite Util 全体",
          desc:
            "拡張機能の動作をまとめてオン・オフします。オフにすると、下の個別設定も含めてすべて停止します。",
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
            "知名に含まれる {輪郭名} や {K#...} を検索・作成して前景へ引き入れ、知名から波括弧を外します。書き直しで知名を変えたときも動作します。",
        },
        {
          key: "dln",
          label: "描写の自動引き入れ",
          desc:
            "新規描出時に、描写内の名前だけの {輪郭名} を検索・作成して前景へ引き入れます。入れ子の波括弧は1段にまとめます。",
        },
        {
          key: "copy_dln",
          label: "描写の全コピー",
          desc:
            "書き直し画面と描出フォームの描写欄に、全文をコピーするボタンを表示します。",
        },
        {
          key: "brace_tab",
          label: "描写に {} を挿入",
          desc:
            "描写欄で文字を選択して Tab キーを押すと、選択範囲を {} で囲んだり外したりできます。",
        },
        {
          key: "nameless",
          label: "無名無描写",
          desc:
            "知名と描写を空のまま描出できるようにします。書き直しで両方空にしても削除せず残します。",
        },
        {
          key: "are_button",
          label: "「あれ」ボタン",
          desc:
            "前景・後景欄の右端に、新しい無名無描写の輪郭を作って引き入れるボタンを表示します。（「無名無描写」がオンのとき有効）",
        },
        {
          key: "warn_duplicate",
          label: "同名輪郭の警告",
          desc:
            "新規描出や知名の変更時に同じ知名の輪郭が見つかると、保存前に「同名描出あり」と表示して確認します。",
        },
      ],
    },
    {
      title: "引き入れ欄",
      items: [
        {
          key: "link_field",
          label: "前景・後景欄の文字列引き入れ",
          desc:
            "通常の輪郭やページ輪郭の前景・後景欄で、入力した名前や知番から輪郭を検索・作成して引き入れます。",
        },
        {
          key: "prevent_self",
          label: "自分自身を前景・後景に引き入れない",
          desc: "輪郭自身を自分の前景・後景へ追加しないようにします。",
        },
        {
          key: "field_hover_focus",
          label: "前景・後景欄のホバーフォーカス",
          desc:
            "前景・後景欄にカーソルを合わせると自動でフォーカスし、離すと外します。",
        },
      ],
    },
    {
      title: "描出フォーム",
      items: [
        {
          key: "draw_form",
          label: "描出フォームでの引き入れ",
          desc:
            "描出フォームから前景・後景を引き入れられるようにします。欄への名前・知番入力やドラッグ＆ドロップ、リロード後の下書き復元に対応します。",
        },
        {
          key: "draw_top",
          label: "描出フォームを一番上に",
          desc: "一覧ページの描出フォームを先頭に移動します。",
        },
      ],
    },
    {
      title: "ホバー",
      items: [
        {
          key: "hover",
          label: "ホバーを吹き描きに置き換え",
          desc:
            "チップや描写内リンクのホバー表示を吹き描きに置き換えます。吹き描き内からの引き入れや、チップ・見出しの輪符コピーも利用できます。",
        },
      ],
    },
    {
      title: "輪郭の編集",
      items: [
        {
          key: "delete_button",
          label: "輪郭の削除ボタン",
          desc:
            "書き直し画面の「完了」の横に、輪郭を削除するボタンを追加します。",
        },
      ],
    },
    {
      title: "ページ輪郭",
      items: [
        {
          key: "page_outline",
          label: "ページ輪郭を使う",
          desc:
            "デライト以外のページを1つの輪郭として扱い、前景・後景を編集できるようにします。オフのときは、ツールバーのアイコンからこの設定画面を開きます。",
        },
        {
          key: "page_public",
          label: "ページ輪郭を公開する",
          desc:
            "新しく作るページ輪郭と、ページ輪郭の欄から新規作成する輪郭を公開にします。オフのときは未公開で作成します。",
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
    return `「${dependencies
      .map((dependency) => FEATURE_LABELS[dependency] || dependency)
      .join("」「")}」をオンにすると変更できます`;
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
      "変更はすぐに保存され、開いているデライトのタブやページ輪郭に反映されます。";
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
        hint = "全体がオフのため、個別の設定は停止しています。";
      } else if (!is_effective()) {
        hint = "すべての機能がオフのため、現在は動作していません。";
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
