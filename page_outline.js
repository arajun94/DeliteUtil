// 任意サイトの画面全体を 1 つの輪郭として扱う「ページ輪郭」。
// デライトの前景・後景メニューに相当するバーを画面上部・下部へ表示し、
// 前景・後景の欄、ホバー、ページ輪郭の遅延描出を提供する。
(() => {
  "use strict";

  if (window.__dltUtilPageOutlineLoaded) return;
  window.__dltUtilPageOutlineLoaded = true;
  if (window.top !== window) return;

  const DLT_ORIGIN = "https://dlt.kitetu.com";
  const HOST_ID = "dlt-util-page-outline";
  const HOST_FONT_FAMILY =
    'Verdana, Arial, "ヒラギノ角ゴ Pro W3", ' +
    '"Hiragino Kaku Gothic ProN", "Meiryo", sans-serif';
  if (document.getElementById(HOST_ID)) return;
  const KNO_RE =
    /K#(?:[0-9A-Z]+(?:-[0-9A-Z]+)*)?\/[0-9A-Z]+(?:-[0-9A-Z]+)*/i;
  const TIMESTAMP = () => String(Date.now());

  const SETTING_KEYS = {
    enabled: "dltUtilEnabled",
    link_field: "dltUtilLinkField",
    are_button: "dltUtilAreButton",
    nameless: "dltUtilNameless",
    hover: "dltUtilHover",
    field_hover_focus: "dltUtilFieldHoverFocus",
    prevent_self: "dltUtilPreventSelf",
    page_outline: "dltUtilPageOutline",
    page_public: "dltUtilPagePublic",
  };
  const SETTING_DEFAULTS = {
    [SETTING_KEYS.enabled]: true,
    [SETTING_KEYS.link_field]: true,
    [SETTING_KEYS.are_button]: true,
    [SETTING_KEYS.nameless]: true,
    [SETTING_KEYS.hover]: true,
    [SETTING_KEYS.field_hover_focus]: true,
    [SETTING_KEYS.prevent_self]: true,
    [SETTING_KEYS.page_outline]: false,
    [SETTING_KEYS.page_public]: false,
  };

  const settings = {
    enabled: true,
    link_field: true,
    are_button: true,
    nameless: true,
    hover: true,
    field_hover_focus: true,
    prevent_self: true,
    page_outline: false,
    page_public: false,
  };

  const state = {
    visible: false,
    busy: false,
    dragging: false,
    host: null,
    shadow: null,
    els: null,
    session: null,
    session_promise: null,
    pageKno: null,
    pageName: "",
    pageUrl: null,
    pageStatus: "",
    pagePromise: null,
    fg: [],
    bg: [],
    fgCount: 0,
    bgCount: 0,
    fieldOpen: { fg: false, bg: false },
    officialCss: null,
    iconSprite: null,
    assetsPromise: null,
    theme: null,
    themePromise: null,
    lastThemeSyncAt: 0,
    statusTimer: null,
    previewTimer: null,
    previewHideTimer: null,
    previewKno: null,
    previewMouseX: null,
    lastMouseX: null,
    lastMouseY: null,
    previewCache: new Map(),
    customHover: null,
    customHoverBusy: false,
    drawBallCache: new Map(),
    drawBallLayers: [],
    drawBallChildHideTimers: new Map(),
    relationsRefreshing: false,
    relationsRefreshPending: false,
    lastRelationsRefreshAt: 0,
    pageUrlTimer: null,
    copyTipEl: null,
    copyTipTimer: null,
    hoverTipTarget: null,
    linkStatusEl: null,
    linkStatusTimer: null,
    touchMoved: false,
    touchStartX: 0,
    touchStartY: 0,
    touchPending: null,
    lastTouchScrollAt: 0,
    lastTouchOpenAt: 0,
    lastTouchOpenEl: null,
  };

  // ---------------------------------------------------------------------
  // Chrome API helpers

  function runtimeMessage(message, timeout_ms = 20000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error("デライトの応答がタイムアウトしました"));
      }, timeout_ms);
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const error = chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message));
          } else {
            resolve(response);
          }
        });
      } catch (error) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(error);
        }
      }
    });
  }

  function storageGet(defaults) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(defaults, (values) => {
          if (chrome.runtime.lastError) {
            resolve(Object.assign({}, defaults));
            return;
          }
          resolve(values || {});
        });
      } catch (error) {
        resolve(Object.assign({}, defaults));
      }
    });
  }

  function readSettings(values) {
    const data = values || {};
    settings.enabled = data[SETTING_KEYS.enabled] !== false;
    settings.link_field = data[SETTING_KEYS.link_field] !== false;
    settings.are_button = data[SETTING_KEYS.are_button] !== false;
    settings.nameless = data[SETTING_KEYS.nameless] !== false;
    settings.hover = data[SETTING_KEYS.hover] !== false;
    settings.field_hover_focus =
      data[SETTING_KEYS.field_hover_focus] !== false;
    settings.prevent_self = data[SETTING_KEYS.prevent_self] !== false;
    settings.page_outline =
      data[SETTING_KEYS.page_outline] === true;
    settings.page_public = data[SETTING_KEYS.page_public] === true;
  }

  async function loadSettings() {
    const values = await storageGet(SETTING_DEFAULTS);
    readSettings(values);
    if ((!settings.enabled || !settings.page_outline) && state.visible) {
      hide_overlay();
    } else if (state.visible) {
      if (!settings.hover && state.drawBallLayers.length > 0) {
        close_draw_ball_from(0, true);
      }
      render();
    }
    return settings;
  }

  // ---------------------------------------------------------------------
  // Delite API

  async function dltFetch(path, options = {}) {
    const url = new URL(path, DLT_ORIGIN).href;
    const response = await runtimeMessage({
      type: "dlt-util-fetch",
      url,
      method: options.method || "GET",
      headers: options.headers || {},
      body: options.body,
    });
    if (!response || response.error) {
      throw new Error(
        (response && response.error) || "デライトに接続できませんでした"
      );
    }
    return response;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function applyDeliteTheme(theme) {
    if (theme === "dark" || theme === "light") {
      state.theme = theme;
      if (state.host) state.host.dataset.dliteTheme = theme;
    } else {
      state.theme = null;
      if (state.host) delete state.host.dataset.dliteTheme;
    }
  }

  function theme_from_doc(doc) {
    const bodyClass =
      (doc && doc.body && doc.body.className) || "";
    return /(?:^|\s)drk(?:\s|$)/.test(bodyClass)
      ? "dark"
      : "light";
  }

  function normalizeEgo(raw) {
    if (!raw) return "";
    const match = String(raw).match(/K#[0-9A-Z]+(?:-[0-9A-Z]+)*/i);
    if (!match) return "";
    return "K#" + match[0].slice(2).toUpperCase();
  }

  function normalizeKno(raw, ego) {
    if (!raw) return null;
    const match = String(raw).match(KNO_RE);
    if (!match) return null;
    let kno = "K#" + match[0].slice(2).toUpperCase();
    if (kno.startsWith("K#/") && ego) {
      kno = normalizeEgo(ego) + kno.slice(2);
    }
    return kno;
  }

  function knoToPath(kno) {
    return String(kno).replace(/^K#/, "KNo.");
  }

  function knoOwner(kno) {
    return String(kno).split("/")[0];
  }

  function knoFromHref(href) {
    if (!href) return null;
    try {
      const url = new URL(href, DLT_ORIGIN);
      if (url.origin !== DLT_ORIGIN) return null;
      const pathMatch = url.pathname.match(
        /^\/KNo\.([0-9A-Z-]+)\/([0-9A-Z-]+)\/?$/i
      );
      if (pathMatch) {
        return `K#${pathMatch[1].toUpperCase()}/${pathMatch[2].toUpperCase()}`;
      }
      for (const key of ["fg", "bg"]) {
        const value = url.searchParams.get(key) || "";
        const match = value.match(
          /^KNo\.([0-9A-Z-]+)\/([0-9A-Z-]+)/i
        );
        if (match) {
          return `K#${match[1].toUpperCase()}/${match[2].toUpperCase()}`;
        }
      }
    } catch (error) {
      // 解釈できない URL は対象外
    }
    return null;
  }

  function knoOwnerFromHref(href) {
    if (!href) return null;
    try {
      const url = new URL(href, DLT_ORIGIN);
      const keyword = url.searchParams.get("kw") || "";
      const match = keyword.match(/K#([0-9A-Z]+(?:-[0-9A-Z]+)*)/i);
      if (match) return `K#${match[1].toUpperCase()}`;
    } catch (error) {
      // 解釈できない URL は対象外
    }
    return null;
  }

  function currentPageTitle() {
    return (document.title || "").trim().slice(0, 480);
  }

  const TRACKING_QUERY_KEYS = new Set([
    "fbclid",
    "gclid",
    "yclid",
    "mc_cid",
    "mc_eid",
    "utm_campaign",
    "utm_content",
    "utm_medium",
    "utm_source",
    "utm_term",
  ]);

  function canonical_page_url(raw) {
    let url;
    try {
      url = new URL(String(raw || location.href), location.href);
    } catch (error) {
      return String(raw || "");
    }
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) {
      if (
        TRACKING_QUERY_KEYS.has(key) ||
        /^utm_/i.test(key)
      ) {
        url.searchParams.delete(key);
      }
    }
    const params = Array.from(url.searchParams.entries()).sort(
      (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
    );
    url.search = "";
    for (const [key, value] of params) {
      url.searchParams.append(key, value);
    }
    return url.href;
  }

  function currentPageUrl() {
    return canonical_page_url(location.href);
  }

  function page_url_matches(value, target) {
    if (!value || !target) return false;
    let text = String(value);
    try {
      text = htmlToText(text);
    } catch (error) {
      // そのまま使う
    }
    const urls = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
    if (urls.length > 0) {
      return urls.some((url) => canonical_page_url(url) === target);
    }
    return canonical_page_url(text) === target;
  }

  function pageLabel() {
    return currentPageTitle() || location.hostname || currentPageUrl();
  }

  function currentPageName() {
    return `『${pageLabel()}』`;
  }

  function pageUpub() {
    return settings.page_public ? "0" : "14";
  }

  function prepare_official_css(raw) {
    return String(raw || "")
      .replace(/:root\s*\{/g, ":host {")
      // body.drk は変数定義だけでなく、ボタンやアイコンの暗色用
      // セレクタにも使われる。すべてシャドウ DOM の :host に寄せる。
      .replace(/body\.drk/g, ':host([data-dlite-theme="dark"])')
      // rem はサイト側の html の font-size に左右されるため、
      // デライト既定の 16px を基準に px へ固定する。
      .replace(
        /(-?(?:\d+\.?\d*|\.\d+))rem\b/g,
        (match, value) => `${Number(value) * 16}px`
      );
  }

  function collect_css_links(doc) {
    const links = [];
    const seen = new Set();
    for (const link of doc.querySelectorAll("link[href]")) {
      const href = link.getAttribute("href") || "";
      if (!/\.css(?:[?#]|$)/i.test(href)) continue;
      try {
        const url = new URL(href, DLT_ORIGIN).href;
        if (new URL(url).origin !== DLT_ORIGIN) continue;
        if (seen.has(url)) continue;
        seen.add(url);
        links.push(url);
      } catch (error) {
        // 不正な URL は無視する
      }
    }
    return links;
  }

  async function load_official_assets() {
    if (state.officialCss && state.iconSprite) return;
    if (state.assetsPromise) return state.assetsPromise;

    state.assetsPromise = (async () => {
      const response = await dltFetch(
        `/?kw=%26&_=${TIMESTAMP()}`,
        { headers: { Accept: "text/html" } }
      );
      const doc = new DOMParser().parseFromString(
        response.text || "",
        "text/html"
      );
      const theme = theme_from_doc(doc);
      state.lastThemeSyncAt = Date.now();
      applyDeliteTheme(theme);

      const egoEl =
        doc.querySelector("#ego") || doc.querySelector("address.ego");
      const raw =
        (egoEl && egoEl.getAttribute("data-kno")) ||
        (egoEl && egoEl.textContent) ||
        "";
      const ego = normalizeEgo(raw);
      state.session = ego ? { ego, theme } : null;

      const parts = Array.from(doc.querySelectorAll("style"))
        .map((style) => style.textContent || "")
        .filter(Boolean);
      for (const url of collect_css_links(doc)) {
        try {
          const cssResponse = await dltFetch(url, {
            headers: { Accept: "text/css" },
          });
          if (cssResponse.status >= 200 && cssResponse.status < 300) {
            parts.push(cssResponse.text || "");
          }
        } catch (error) {
          // 取得できない CSS は無視する
        }
      }

      let sprite = "";
      try {
        const spriteResponse = await dltFetch(
          `/icn.svgz?_=${TIMESTAMP()}`,
          { headers: { Accept: "image/svg+xml" } }
        );
        if (spriteResponse.status >= 200 && spriteResponse.status < 300) {
          sprite = spriteResponse.text || "";
        }
      } catch (error) {
        // アイコンが取れなくてもレイアウトは続ける
      }

      state.officialCss = prepare_official_css(parts.join("\n"));
      state.iconSprite = sprite;
    })();

    try {
      return await state.assetsPromise;
    } finally {
      state.assetsPromise = null;
    }
  }

  async function sync_delite_theme(force = false) {
    const now = Date.now();
    if (!force && now - state.lastThemeSyncAt < 5000) return;
    if (state.themePromise) return state.themePromise;
    state.themePromise = (async () => {
      const response = await dltFetch(
        `/?kw=%26&_=${TIMESTAMP()}`,
        { headers: { Accept: "text/html" } }
      );
      if (response.status < 200 || response.status >= 300) return;
      const doc = new DOMParser().parseFromString(
        response.text || "",
        "text/html"
      );
      const theme = theme_from_doc(doc);
      state.lastThemeSyncAt = Date.now();
      applyDeliteTheme(theme);
      if (state.session) state.session.theme = theme;
    })();
    try {
      return await state.themePromise;
    } finally {
      state.themePromise = null;
    }
  }

  async function getSession() {
    if (state.session) return state.session;
    if (state.session_promise) return state.session_promise;

    state.session_promise = (async () => {
      await load_official_assets();
      if (!state.session) {
        throw new Error("デライトにログインしてください");
      }
      return state.session;
    })();

    try {
      return await state.session_promise;
    } finally {
      state.session_promise = null;
    }
  }

  function parseArticle(article, ego) {
    if (!article) return null;
    const kno = normalizeKno(article.getAttribute("data-kno"), ego);
    if (!kno) return null;
    const knm = article.querySelector(".ikon .knm");
    const nameRoll =
      (knm && knm.getAttribute("data-src")) ||
      (knm && knm.textContent) ||
      "";
    const dlnEl = article.querySelector(".dln");
    const dln = dlnEl ? dlnEl.textContent || "" : "";
    const dlnHtml = dlnEl ? dlnEl.innerHTML || "" : "";
    const name = String(nameRoll).trim();
    const isNameless =
      !knm ||
      knm.classList.contains("unk") ||
      (!knm.getAttribute("data-src") && name === "あれ");
    return {
      kno,
      name,
      dln: dln.trim(),
      dlnHtml,
      nameless: isNameless && !dln.trim(),
    };
  }

  function article_timestamp_key(article) {
    if (!article) return "";
    const values = Array.from(
      article.querySelectorAll("time[datetime]")
    ).map((time) => time.getAttribute("datetime") || "");
    const meta = article.querySelector(
      'meta[itemprop*="dateCreated"]'
    );
    if (meta) values.push(meta.getAttribute("content") || "");
    return values.filter(Boolean).sort().pop() || "";
  }

  function find_created_outline_kno(
    text,
    ego,
    expectedName,
    requireNameless
  ) {
    let data = null;
    try {
      data = JSON.parse(text || "{}");
    } catch (error) {
      data = null;
    }
    if (data && data.kno) {
      const kno = normalizeKno(data.kno, ego);
      if (kno && knoOwner(kno) === ego) {
        if (
          expectedName == null ||
          !data.knm ||
          data.knm === expectedName
        ) {
          if (!requireNameless || !data.knm) return kno;
        }
      }
    }

    let doc;
    try {
      doc = new DOMParser().parseFromString(
        String(text || ""),
        "text/html"
      );
    } catch (error) {
      return null;
    }
    let best = null;
    let bestKey = "";
    for (const article of doc.querySelectorAll(
      "article.mg.oln[data-kno]"
    )) {
      const item = parseArticle(article, ego);
      if (!item || knoOwner(item.kno) !== ego) continue;
      if (requireNameless && !item.nameless) continue;
      if (expectedName != null && item.name !== expectedName) continue;
      const key = article_timestamp_key(article);
      if (!best || key > bestKey) {
        best = item.kno;
        bestKey = key;
      }
    }
    return best;
  }

  async function fetchListByKeyword(keyword, page = 1) {
    const pn = page > 1 ? `&pn=${page}` : "";
    const query = `/?kw=%26${encodeURIComponent(
      keyword
    )}${pn}&ls&_=${TIMESTAMP()}`;
    const response = await dltFetch(query, {
      headers: { Accept: "text/html" },
    });
    if (response.status === 404) return [];
    if (response.status < 200 || response.status >= 400) {
      throw new Error(
        `ページ輪郭の一覧を取得できませんでした (HTTP ${response.status})`
      );
    }
    const doc = new DOMParser().parseFromString(
      response.text || "",
      "text/html"
    );
    return Array.from(
      doc.querySelectorAll("article.mg.oln[data-kno]")
    )
      .map((article) =>
        parseArticle(article, state.session && state.session.ego)
      )
      .filter(Boolean);
  }

  async function fetchNamelessList() {
    const results = [];
    for (const query of ["%26%20", "%20"]) {
      try {
        const response = await dltFetch(
          `/?kw=${query}&ls&_=${TIMESTAMP()}`,
          { headers: { Accept: "text/html" } }
        );
        if (response.status < 200 || response.status >= 400) continue;
        const doc = new DOMParser().parseFromString(
          response.text || "",
          "text/html"
        );
        for (const article of doc.querySelectorAll(
          "article.mg.oln[data-kno]"
        )) {
          const item = parseArticle(
            article,
            state.session && state.session.ego
          );
          if (!item || !item.nameless) continue;
          if (
            state.session &&
            knoOwner(item.kno) !== state.session.ego
          ) {
            continue;
          }
          results.push(item);
        }
      } catch (error) {
        // もう一方の検索方法を試す
      }
    }
    return results;
  }

  async function searchByName(name, owner = null) {
    const keyword = owner
      ? `${knoOwner(owner)} & ${name}`
      : `&${name}`;
    const response = await dltFetch(
      `/?kw=${encodeURIComponent(
        keyword
      )}&rdr&fmt=JSON&_=${TIMESTAMP()}`,
      { headers: { Accept: "application/json" } }
    );
    if (response.status === 200) {
      try {
        const data = JSON.parse(response.text || "{}");
        const kno = normalizeKno(
          data.kno,
          state.session && state.session.ego
        );
        if (kno) {
          return {
            kno,
            name: data.knm || name,
            dln: data.dln || "",
          };
        }
      } catch (error) {
        // 解析できない場合は見つからない扱いにする
      }
    }
    if (response.status === 300) return { multiple: true };
    if (response.status === 403) return { forbidden: true };
    if (response.status === 404) return { missing: true };
    throw new Error(`輪郭を検索できませんでした (HTTP ${response.status})`);
  }

  async function fetchOutlineInfo(kno) {
    const response = await dltFetch(
      `/${knoToPath(kno)}?fmt=JSON&_=${TIMESTAMP()}`,
      { headers: { Accept: "application/json" } }
    );
    if (response.status === 404) {
      throw new Error(`輪郭 ${kno} が見つかりません`);
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `輪郭 ${kno} を取得できませんでした (HTTP ${response.status})`
      );
    }
    let data = {};
    try {
      data = JSON.parse(response.text || "{}");
    } catch (error) {
      data = {};
    }
    const doc = new DOMParser().parseFromString(
      data.dln || "",
      "text/html"
    );
    return {
      kno:
        normalizeKno(data.kno, state.session && state.session.ego) ||
        kno,
      name: data.knm || "",
      dln: (doc.body.textContent || "").trim(),
      dlnHtml: data.dln || "",
    };
  }

  async function fetchRelations(kno, direction) {
    try {
      const response = await dltFetch(
        `/${knoToPath(kno)}?${direction}&_=${TIMESTAMP()}`,
        { headers: { Accept: "application/json" } }
      );
      if (response.status < 200 || response.status >= 300) {
        return { ok: false, cnt: 0, oln: [] };
      }
      const data = JSON.parse(response.text || "{}");
      const oln = Array.isArray(data.oln) ? data.oln : [];
      const ego = state.session && state.session.ego;
      const hasSelf = oln.some(
        (one) => normalizeKno(one && one.kno, ego) === kno
      );
      return {
        ok: true,
        cnt: Math.max(0, (Number(data.cnt) || 0) - (hasSelf ? 1 : 0)),
        oln,
      };
    } catch (error) {
      return { ok: false, cnt: 0, oln: [] };
    }
  }

  function htmlToText(html) {
    try {
      const doc = new DOMParser().parseFromString(
        String(html || ""),
        "text/html"
      );
      return (doc.body.textContent || "").trim();
    } catch (error) {
      return String(html || "").replace(/<[^>]*>/g, "").trim();
    }
  }

  function relationItems(data, pageKno) {
    const ego = state.session && state.session.ego;
    const seen = new Set();
    const out = [];
    for (const one of data.oln || []) {
      const kno = normalizeKno(one && one.kno, ego);
      if (!kno || kno === pageKno || seen.has(kno)) continue;
      seen.add(kno);
      const rawName = String(
        (one && one.knm) || htmlToText(one && one.knm_HTML)
      ).trim();
      out.push({ kno, name: rawName || "あれ" });
    }
    return out;
  }

  async function refreshRelations() {
    if (state.relationsRefreshing) {
      state.relationsRefreshPending = true;
      return;
    }
    state.relationsRefreshing = true;
    try {
      do {
        state.relationsRefreshPending = false;
        const pageKno = state.pageKno;
        if (!pageKno) {
          state.fg = [];
          state.bg = [];
          state.fgCount = 0;
          state.bgCount = 0;
          render();
          break;
        }
        const [fgData, bgData] = await Promise.all([
          fetchRelations(pageKno, "fg"),
          fetchRelations(pageKno, "bg"),
        ]);
        if (state.pageKno !== pageKno) {
          state.relationsRefreshPending = true;
          continue;
        }
        if (fgData.ok) {
          state.fg = relationItems(fgData, pageKno);
          state.fgCount = Math.max(state.fg.length, fgData.cnt);
        }
        if (bgData.ok) {
          state.bg = relationItems(bgData, pageKno);
          state.bgCount = Math.max(state.bg.length, bgData.cnt);
        }
        state.lastRelationsRefreshAt = Date.now();
        render();
      } while (state.relationsRefreshPending && state.pageKno);
    } finally {
      state.relationsRefreshing = false;
    }
  }

  // ---------------------------------------------------------------------
  // ページ輪郭の検索・作成

  async function findPageOutlineCandidates(
    keyword,
    url,
    ego,
    baseline,
    maxPages = 2
  ) {
    const name = currentPageName();
    const targetUrl = url ? canonical_page_url(url) : null;
    const found = [];
    const seen = new Set();
    for (let page = 1; page <= maxPages; page++) {
      const list = await fetchListByKeyword(keyword, page);
      if (list.length === 0) break;
      for (const item of list) {
        if (knoOwner(item.kno) !== ego) continue;
        if (item.name !== name) continue;
        if (baseline && baseline.has(item.kno)) continue;
        if (
          targetUrl &&
          !page_url_matches(item.dlnHtml || item.dln, targetUrl)
        ) {
          continue;
        }
        if (seen.has(item.kno)) continue;
        seen.add(item.kno);
        found.push(item);
      }
    }
    return found;
  }

  function resetPageState() {
    state.pageKno = null;
    state.pageName = "";
    state.pageUrl = null;
    state.pageStatus = "";
    state.fg = [];
    state.bg = [];
    state.fgCount = 0;
    state.bgCount = 0;
  }

  function resetPageStateIfUrlChanged() {
    if (
      state.pageKno &&
      state.pageUrl &&
      state.pageUrl !== currentPageUrl()
    ) {
      resetPageState();
    }
  }

  function setPage(item) {
    state.pageKno = item.kno;
    state.pageName = item.name || currentPageName();
    state.pageUrl = currentPageUrl();
    state.pageStatus = "";
    setPageStatus("");
    render();
  }

  async function ensurePageOutline() {
    resetPageStateIfUrlChanged();
    if (state.pageKno) {
      await refreshRelations();
      return state.pageKno;
    }
    if (state.pagePromise) return state.pagePromise;

    state.pagePromise = (async () => {
      setPageStatus("ページ輪郭を検索中…");
      const session = await getSession();
      const title = currentPageTitle();
      const keyword = title || pageLabel();
      const url = currentPageUrl();
      const name = currentPageName();

      // 同じ URL のページ輪郭が既にある場合は再利用する。
      const existing = await findPageOutlineCandidates(
        keyword,
        url,
        session.ego,
        null,
        2
      );
      if (existing.length > 0) {
        setPage(existing[0]);
        await refreshRelations();
        return state.pageKno;
      }

      // 作成前に同名の輪郭を控えておき、作成後の知番を特定する。
      const baseline = new Set();
      try {
        const before = await fetchListByKeyword(keyword, 1);
        for (const item of before) {
          if (knoOwner(item.kno) === session.ego && item.name === name) {
            baseline.add(item.kno);
          }
        }
      } catch (error) {
        // 基準が取れなくても作成は続ける
      }

      if (currentPageUrl() !== url) {
        throw new Error("ページが変わりました。もう一度操作してください");
      }

      setPageStatus("ページ輪郭を作成中…");
      const body = new URLSearchParams({
        ego: session.ego,
        knm: name,
        dln: url,
        upub: pageUpub(),
      });
      const response = await dltFetch("/?fmt=stt", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(
          `ページ輪郭を作成できませんでした (HTTP ${response.status})`
        );
      }

      for (let attempt = 0; attempt < 8; attempt++) {
        await delay(attempt === 0 ? 250 : 350 * attempt);
        let found = [];
        try {
          // 作成後は同名の既存輪郭と区別できればよいので、URL の
          // 一覧表示が途中で切れていても見つけられるようにする。
          found = await findPageOutlineCandidates(
            keyword,
            null,
            session.ego,
            baseline,
            2
          );
        } catch (error) {
          // 再試行する
        }
        if (found.length > 0) {
          setPage(found[0]);
          await refreshRelations();
          set_status(`ページ輪郭を作成しました: ${found[0].kno}`, false, 3000);
          return state.pageKno;
        }
      }

      // 一覧に出てこない場合の最後の手段。
      try {
        const searched = await searchByName(keyword);
        if (
          searched.kno &&
          !baseline.has(searched.kno) &&
          knoOwner(searched.kno) === session.ego
        ) {
          setPage({ kno: searched.kno, name: searched.name || name });
          await refreshRelations();
          return state.pageKno;
        }
      } catch (error) {
        // 下でエラーにする
      }

      throw new Error("ページ輪郭の知番を取得できませんでした");
    })();

    try {
      return await state.pagePromise;
    } catch (error) {
      setPageStatus(
        error && error.message
          ? error.message
          : "ページ輪郭を作成できませんでした"
      );
      throw error;
    } finally {
      state.pagePromise = null;
    }
  }

  // ---------------------------------------------------------------------
  // 前景・後景の解決と引き入れ

  function split_outline_field_links(value) {
    const segments = [];
    const opens = new Set(["{", "｛", "[", "［"]);
    const closes = new Set(["}", "｝", "]", "］"]);
    let layer = 0;
    let link = "";
    let last = 0;
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      if (opens.has(ch)) {
        if (layer === 0) {
          if (i > last) {
            segments.push({ type: "text", text: value.slice(last, i) });
          }
        } else {
          link += ch;
        }
        layer++;
      } else if (closes.has(ch)) {
        layer -= 1;
        if (layer === 0) {
          segments.push({ type: "braced", raw: link });
          link = "";
          last = i + 1;
        } else if (layer > 0) {
          link += ch;
        } else {
          layer = 0;
        }
      } else if (layer > 0) {
        link += ch;
      }
    }
    if (last < value.length) {
      segments.push({ type: "text", text: value.slice(last) });
    }
    return segments;
  }

  function parse_outline_field_entries(value, ego) {
    const text = String(value || "").trim();
    if (!text) return [];

    const entries = [];
    const seen = new Set();
    const add_kno = (raw, braced = false) => {
      const kno = normalizeKno(raw, ego);
      if (!kno || seen.has(kno)) return;
      seen.add(kno);
      entries.push({ kno, name: "", raw, braced });
    };
    const add_name = (raw, braced = false) => {
      const name = stripSingleLink(raw);
      if (!name || seen.has(name)) return;
      seen.add(name);
      entries.push({ kno: "", name, raw, braced });
    };

    const segments = split_outline_field_links(text);
    const has_braced = segments.some(
      (segment) => segment.type === "braced"
    );
    for (const segment of segments) {
      if (segment.type === "braced") {
        const raw = segment.raw.trim();
        if (!raw) continue;
        const kno = normalizeKno(raw, ego);
        if (kno) {
          add_kno(kno, true);
        } else {
          add_name(raw, true);
        }
        continue;
      }

      const trimmed = segment.text.trim();
      if (!trimmed) continue;
      const knos = extract_drop_knos(trimmed);
      if (knos.length > 0) {
        knos.forEach((kno) => add_kno(kno, false));
        continue;
      }
      if (has_braced) continue;
      add_name(trimmed, false);
    }
    return entries;
  }

  function format_remaining_field_entries(entries, remaining) {
    if (remaining.length === 0) return "";
    const remaining_set = new Set(remaining);
    return entries
      .filter((entry) => remaining_set.has(entry))
      .map((entry) => (entry.braced ? `{${entry.raw}}` : entry.raw))
      .join(" ");
  }

  async function resolve_outline_field_name(name) {
    try {
      const searched = await searchByName(name);
      if (searched.kno) {
        return {
          kno: searched.kno,
          name: searched.name || name,
          created: false,
        };
      }
      if (searched.multiple) {
        return { multiple: true };
      }
      if (searched.missing) {
        try {
          const created = await createTargetByName(name);
          return {
            kno: created.kno,
            name: created.name || name,
            created: true,
          };
        } catch (error) {
          return { failed: true, error };
        }
      }
      return { failed: true };
    } catch (error) {
      return { failed: true, error };
    }
  }

  async function resolve_outline_field_entries(entries) {
    const resolved = [];
    const ambiguous = [];
    const failed = [];
    const seen = new Set();

    for (const entry of entries) {
      let kno = entry.kno || null;
      let name = entry.name || null;
      let created = false;

      if (!kno && name) {
        const result = await resolve_outline_field_name(name);
        if (result.multiple) {
          ambiguous.push(entry);
          continue;
        }
        if (!result.kno) {
          failed.push(entry);
          continue;
        }
        kno = result.kno;
        name = result.name || name;
        created = !!result.created;
      }

      if (!kno) {
        failed.push(entry);
        continue;
      }
      if (seen.has(kno)) continue;
      seen.add(kno);
      resolved.push({
        kno,
        name: name || kno,
        raw: entry.raw,
        created,
      });
    }

    return { resolved, ambiguous, failed };
  }

  function filter_self_outline_entries(entries, selfKno) {
    if (!settings.prevent_self || !selfKno) return entries;
    return entries.filter((entry) => entry.kno !== selfKno);
  }

  function stripSingleLink(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    const pairs = [
      ["{", "}"],
      ["｛", "｝"],
      ["[", "]"],
      ["［", "］"],
    ];
    for (const [left, right] of pairs) {
      if (text.startsWith(left) && text.endsWith(right)) {
        return text.slice(1, -1).trim();
      }
    }
    return text;
  }

  async function createTargetByName(name) {
    const session = await getSession();
    const baseline = new Set();
    let baseline_ok = true;
    try {
      const before = await fetchListByKeyword(name, 1);
      for (const item of before) {
        if (
          item.name === name &&
          knoOwner(item.kno) === session.ego
        ) {
          baseline.add(item.kno);
        }
      }
    } catch (error) {
      baseline_ok = false;
    }

    const body = new URLSearchParams({
      ego: session.ego,
      knm: name,
      dln: "",
      upub: pageUpub(),
    });
    const response = await dltFetch("/?fmt=stt", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `輪郭「${name}」を作成できませんでした (HTTP ${response.status})`
      );
    }

    const created = find_created_outline_kno(
      response.text,
      session.ego,
      name,
      false
    );
    if (created) return { kno: created, name };

    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(attempt === 0 ? 250 : 350 * attempt);
      try {
        const searched = await searchByName(name);
        if (
          searched.kno &&
          knoOwner(searched.kno) === session.ego &&
          !baseline.has(searched.kno)
        ) {
          return { kno: searched.kno, name: searched.name || name };
        }
      } catch (error) {
        // 再試行する
      }
      if (!baseline_ok) continue;
      try {
        const list = await fetchListByKeyword(name, 1);
        for (const item of list) {
          if (
            item.name === name &&
            knoOwner(item.kno) === session.ego &&
            !baseline.has(item.kno)
          ) {
            return { kno: item.kno, name: item.name };
          }
        }
      } catch (error) {
        // 再試行する
      }
    }

    throw new Error(`作成した輪郭「${name}」の知番を取得できませんでした`);
  }

  async function createNamelessTarget() {
    const session = await getSession();
    const baseline = new Set();
    let baseline_ok = true;
    try {
      const before = await fetchNamelessList();
      for (const item of before) {
        if (knoOwner(item.kno) === session.ego) {
          baseline.add(item.kno);
        }
      }
    } catch (error) {
      baseline_ok = false;
    }

    const body = new URLSearchParams({
      ego: session.ego,
      knm: "",
      dln: "",
      upub: pageUpub(),
    });
    const response = await dltFetch("/?fmt=stt", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `無名無描写輪郭を作成できませんでした (HTTP ${response.status})`
      );
    }

    const created = find_created_outline_kno(
      response.text,
      session.ego,
      null,
      true
    );
    if (created) return { kno: created, name: "あれ" };

    if (baseline_ok) {
      for (let attempt = 0; attempt < 8; attempt++) {
        await delay(attempt === 0 ? 250 : 350 * attempt);
        try {
          const list = await fetchNamelessList();
          const found = list.find(
            (item) =>
              knoOwner(item.kno) === session.ego &&
              !baseline.has(item.kno)
          );
          if (found) {
            return { kno: found.kno, name: "あれ" };
          }
        } catch (error) {
          // 再試行する
        }
      }
    }

    throw new Error("無名無描写輪郭の知番を取得できませんでした");
  }

  async function post_relation(fg, bg, out = false) {
    const body = new URLSearchParams({
      [out ? "drg_out" : "drg_in"]: bg,
    });
    const response = await dltFetch(`/${knoToPath(fg)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `${out ? "引き外し" : "引き入れ"}できませんでした (HTTP ${
          response.status
        })`
      );
    }
    return response;
  }

  async function linkRelation(direction, targetKno, pageKno) {
    if (
      settings.prevent_self &&
      targetKno === pageKno
    ) {
      throw new Error("自分自身を前景・後景に引き入れることはできません");
    }
    const fg = direction === "fg" ? targetKno : pageKno;
    const bg = direction === "fg" ? pageKno : targetKno;
    const body = new URLSearchParams({ drg_in: bg });
    const response = await dltFetch(`/${knoToPath(fg)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `引き入れできませんでした (HTTP ${response.status})`
      );
    }
    await refreshRelations();
  }

  // ---------------------------------------------------------------------
  // UI

  // ---------------------------------------------------------------------
  // Official Delite markup/CSS for the foreground/background rows and mini.

  const MINI_CSS = `
    .mini,
    .bln.fg.mini .bg {
      display: block;
      width: 64px;
      height: 32px;
      position: absolute;
      background-color: var(--bg-col-mini-fbg);
      border: solid 1px var(--bdr-col-mini);
      padding: 4px 0 0;
      text-align: center;
    }
    .mini > button,
    .bln.fg.mini .bg > button {
      margin-right: 4px;
      --icn-col: #0b8;
    }
    .mini > button[disabled],
    .bln.fg.mini .bg > button[disabled] {
      filter: grayscale(1);
      opacity: 0.5;
    }
    .mini > button:hover,
    .bln.fg.mini .bg > button:hover {
      --icn-col: gold;
      --icn-col-clp: #0b8;
    }
    .mini {
      animation: fdi 0.1s linear;
      font-size: 0.9em;
      border-radius: 16px 4px 16px 2px;
      z-index: 9998;
      height: 40px;
      width: 80px;
      padding-top: 6px;
    }
    .mini.fdo {
      animation: fdo 0.2s linear !important;
    }
    .mini > button {
      margin-right: 8px;
      --icn-sz: 20px;
    }
    .mini > a.sgn_bg {
      float: none;
      margin: 0;
      padding: 3px 2px;
      --icn-sz: 20px;
    }
    .mini .mg .ikon {
      margin-left: 0;
      margin-right: 0;
      margin-bottom: 1em;
    }
    .mini .mg .ikon .knm::after {
      display: none;
    }
    .mini .mg .ikon .kno {
      margin-right: 0;
    }
    .mini .mg .dln {
      max-height: 10em;
      margin-top: 0.5em;
      padding-left: 0.5em;
      padding-right: 0.5em;
      padding-bottom: 0.5em;
    }
    .mini .mg {
      text-align: left;
      position: absolute;
      background-color: var(--bg-col-mini);
      width: 280px;
      height: auto;
      left: -1px;
      top: 40px;
      padding: 0;
      border: 1px solid var(--bdr-col-mini);
      border-radius: 2px 4px;
      box-shadow: 2px 2px 5px 2px var(--shdw-col-mini);
      z-index: 999;
      animation: none;
    }
    .mini .mg .dln {
      position: sticky;
      overflow: auto;
    }
    .mini .mg button.cnc {
      position: absolute;
      width: 24px;
      height: 24px;
      top: -18px;
      right: -12px;
      background-color: var(--bg-col-mini-fbg);
      border-radius: 50%;
      font-weight: bold;
      box-shadow: 1px 1px 1px 2px var(--shdw-col-mini);
    }
    .mini .mg button.cnc .icn_ {
      vertical-align: -1px;
      --icn-sz: 12px;
      --icn-strk-wdt: 5;
      --icn-col: var(--col);
    }
    .mini .mg button.cnc:hover {
      background-color: var(--bg-col-seld);
    }
    .mini .mg button.cnc:hover .icn_ {
      --icn-col: black;
      --icn-strk-wdt: 6;
    }
    .mini .bg {
      right: 0;
      bottom: -34px;
      box-shadow: 2px 2px 5px 2px var(--shdw-col-mini);
      border-radius: 16px 2px 16px 4px;
    }
  `;

  const OVERLAY_CSS = `
    :host {
      all: initial;
      background: transparent !important;
      color: var(--col);
      font-family: ${HOST_FONT_FAMILY};
      font-size: 16px;
      position: fixed;
      inset: 0;
      z-index: 2147483646;
      pointer-events: none;
      display: block;
      overflow: visible !important;
    }
    .po-bar {
      position: fixed;
      left: 0;
      right: 0;
      z-index: 2;
      pointer-events: auto;
    }
    .po-bar.po-fg {
      top: 0;
    }
    .po-bar.po-bg {
      bottom: 0;
      pointer-events: none;
    }
    .po-bar > .bln {
      margin: 0 auto !important;
      width: 91.2% !important;
    }
    .po-bar.po-fg > .bln {
      min-height: 38.4px;
      padding: 8px 2% 0 !important;
    }
    .po-bar.po-bg > .bln {
      background: transparent !important;
      padding: 0 !important;
      border-radius: 0 !important;
      pointer-events: none;
    }
    .po-bar.po-bg > .bln > .bg {
      width: 100% !important;
      min-height: 16px;
      margin-left: 0 !important;
      padding: 8px !important;
      pointer-events: auto;
    }
    .po-bar .sgn_bg {
      cursor: pointer;
    }
    .po-bar.po-busy .sgn_bg {
      pointer-events: none;
      opacity: 0.45;
    }
    .po-bar.po-busy .drg_in {
      opacity: 0.6;
    }
    /* set_status() が使う中央メッセージ。未使用に見えても削除しない。 */
    .po-status {
      position: fixed;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      z-index: 1000;
      max-width: min(520px, calc(100vw - 32px));
      padding: 0.6em 1em;
      border: 1px solid var(--bdr-col-mini, rgba(128, 128, 128, 0.4));
      border-radius: 8px;
      background-color: var(--bg-col-mini, #fff);
      color: var(--col, #333);
      box-shadow: 2px 2px 5px 2px var(--shdw-col-mini, rgba(0, 0, 0, 0.2));
      font-size: 14px;
      line-height: 1.6;
      text-align: center;
      pointer-events: none;
    }
    .po-status.is-error {
      border-color: var(--bg-col-err, mistyrose);
      background-color: var(--bg-col-err, mistyrose);
    }
    /* show_copy_tip() が使うチップそばのメッセージ。公式の #tip に合わせる。 */
    .po-copy-tip {
      position: fixed;
      z-index: 9999;
      padding: 6.4px;
      border: 0;
      border-radius: 8px;
      background-color: var(--bg-col-tip, #ffefaa);
      color: #000;
      font-family: ${HOST_FONT_FAMILY};
      font-size: 12.8px;
      font-weight: 400;
      line-height: normal;
      text-align: start;
      white-space: nowrap;
      pointer-events: none;
      box-shadow: 2px 2px 5px 2px var(--shdw-col-mini, rgba(0, 0, 0, 0.2));
    }
    .po-copy-tip.is-error {
      background-color: var(--bg-col-err, mistyrose);
    }
    .po-are-btn {
      position: absolute;
      z-index: 6;
      box-sizing: border-box;
      width: 38px;
      height: 26px;
      padding: 0 7px;
      border: 0;
      border-radius: 13px 0 13px 0;
      background: var(--bg-col-bln-mg, #fff);
      color: var(--col, #333);
      font-family: ${HOST_FONT_FAMILY};
      font-size: 11px;
      font-weight: 400;
      line-height: 24px;
      text-align: center;
      white-space: nowrap;
      cursor: pointer;
      opacity: 0.92;
    }
    .po-are-btn:hover {
      background: var(--bg-col-seld, #ffefaa);
      color: #000;
    }
    .po-are-btn:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .po-draw-ball {
      position: fixed;
      z-index: 4;
      width: min(660px, calc(100vw - 24px));
      max-height: min(80vh, 860px);
      overflow: auto;
      overflow-x: hidden;
      padding: 8px 12px 12px 28px;
      border: 1px solid var(--bdr-col-mini, rgba(128, 128, 128, 0.4));
      border-radius: 12px;
      background: var(--bg-col-bln-mg, #fff);
      color: var(--col, #000);
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
      font-size: 0.9em;
      text-align: left;
      pointer-events: auto;
    }
    .po-draw-ball .po-draw-ball-ldg {
      padding: 12px;
      color: gray;
    }
    .po-draw-ball .bln {
      margin: 0 !important;
    }
    .po-draw-ball .dln {
      max-height: 15em;
      overflow-y: auto;
      overflow-x: hidden;
    }
    .po-draw-ball .dln textarea,
    .po-draw-ball .dln input {
      max-width: 100%;
      box-sizing: border-box;
    }
    .po-draw-ball .po-draw-ball-status {
      margin-top: 6px;
      color: var(--col);
      font-size: 12px;
    }
    .po-draw-ball .po-draw-ball-status.is-error {
      color: #d33;
    }
    .po-mini-wrap {
      position: fixed;
      z-index: 4;
      width: 0;
      height: 0;
      pointer-events: none;
    }
    .po-mini-wrap > .bln.fg.mini {
      pointer-events: auto;
      margin: 0 !important;
    }
    .po-sprite {
      position: absolute;
      width: 0;
      height: 0;
      overflow: hidden;
    }
    .po-bar span.oln.ikon {
      border-radius: 8px;
    }
    .po-bar .oln.ikon.dlt-util-hl .knm,
    .po-bar .oln.ikon.dlt-util-hl .knm * {
      background-color: rgba(255, 239, 170, 0.5) !important;
      color: #333 !important;
    }
    .po-draw-ball .dln a.po-link-status-hl {
      background-color: rgba(255, 239, 170, 0.5) !important;
      color: #333 !important;
    }
    .po-bar span.icn_,
    .po-mini-wrap span.icn_,
    .po-mini-wrap button.icn_ {
      display: inline-block;
      position: relative;
      width: var(--icn-wdt, var(--icn-sz));
      height: var(--icn-hgt, var(--icn-sz));
      line-height: 0;
      --icn-sz: 16px;
    }
    .po-bar span.icn_ > svg,
    .po-mini-wrap span.icn_ > svg,
    .po-mini-wrap button.icn_ > svg {
      width: 100%;
      height: 100%;
      display: block;
    }
  `;

  const BARS_TEMPLATE = `
    <div class="po-bar po-fg">
      <div class="bln l top II fg" id="po-fg-bln">
        <a class="sgn_bg icn_ lkl_r" id="po-fg-sgn" href="#" aria-label="前景を引き入れる"></a>
        <input class="drg_in" id="po-fg-input" type="text" size="20" placeholder="引き入れられたい輪郭" autocomplete="off" spellcheck="false">
        <span class="cnt" id="po-fg-cnt">(0)</span>
      </div>
    </div>
    <div class="po-bar po-bg">
      <div class="bln l top II fg" id="po-bg-bln">
        <div class="bg" id="po-bg-zone">
          <a class="sgn_bg icn_ lkl_r" id="po-bg-sgn" href="#" aria-label="後景を引き入れたい"></a>
          <input class="drg_in" id="po-bg-input" type="text" size="20" placeholder="引き入れたい輪郭" autocomplete="off" spellcheck="false">
          <span class="cnt" id="po-bg-cnt">(0)</span>
        </div>
      </div>
    </div>
    <div class="po-status" hidden></div>
  `;

  const HOVER_CAPABLE = window.matchMedia(
    "(hover: hover) and (pointer: fine)"
  ).matches;
  const TOUCH_MODE =
    !HOVER_CAPABLE ||
    (navigator.maxTouchPoints > 0 &&
      window.matchMedia("(pointer: coarse)").matches);

  function is_touch_mode() {
    return TOUCH_MODE;
  }

  function icon_svg(id, viewBox = "0 0 32 32") {
    const svg = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg"
    );
    svg.setAttribute("viewBox", viewBox);
    const use = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "use"
    );
    use.setAttribute("href", `#${id}`);
    svg.appendChild(use);
    return svg;
  }

  function icon_span(id, classes) {
    const span = document.createElement("span");
    span.className = classes || "icn_";
    span.appendChild(icon_svg(id));
    return span;
  }

  function direction_label(direction) {
    return direction === "fg" ? "前景" : "後景";
  }

  function link_icon_href(direction) {
    if (!state.pageKno) return "#";
    const view = direction === "fg" ? "bg" : "fg";
    return `${DLT_ORIGIN}/?${view}=${knoToPath(state.pageKno)}`;
  }

  async function copy_text_to_clipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      // 下の execCommand を試す
    }
    let textarea = null;
    try {
      textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "0";
      textarea.style.left = "0";
      textarea.style.width = "10em";
      textarea.style.height = "2em";
      textarea.style.opacity = "0.01";
      textarea.style.zIndex = "100000";
      textarea.style.fontSize = "16px";
      (document.body || document.documentElement).appendChild(textarea);
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      textarea.remove();
      return ok;
    } catch (error) {
      if (textarea) textarea.remove();
      return false;
    }
  }

  function show_copy_tip(target, message, isError = false, hold = 1200) {
    if (!state.shadow) return;
    if (!state.copyTipEl) {
      const tip = document.createElement("div");
      tip.className = "po-copy-tip";
      tip.hidden = true;
      state.shadow.appendChild(tip);
      state.copyTipEl = tip;
    }
    const tip = state.copyTipEl;
    tip.textContent = message || "";
    tip.hidden = false;
    tip.classList.toggle("is-error", !!isError);
    const rect = target.getBoundingClientRect();
    const width = tip.offsetWidth || 80;
    const height = tip.offsetHeight || 20;
    const left = Math.max(
      4,
      Math.min(rect.left, window.innerWidth - width - 4)
    );
    let top = rect.bottom + 4;
    if (top + height > window.innerHeight - 4) {
      top = rect.top - height - 4;
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(Math.max(4, top))}px`;
    if (hold > 0) state.hoverTipTarget = null;
    if (state.copyTipTimer) clearTimeout(state.copyTipTimer);
    state.copyTipTimer = null;
    if (hold > 0) {
      state.copyTipTimer = setTimeout(() => {
        state.copyTipTimer = null;
        if (state.copyTipEl) state.copyTipEl.hidden = true;
      }, hold);
    }
  }

  function show_hover_tip(target, message) {
    if (!settings.hover || !target) return;
    state.hoverTipTarget = target;
    show_copy_tip(target, message, false, 0);
  }

  function hide_hover_tip(target) {
    if (
      target &&
      state.hoverTipTarget &&
      state.hoverTipTarget !== target
    ) {
      return;
    }
    if (target && !state.hoverTipTarget) return;
    // コピー完了の表示は、吹き描きの開閉に巻き込まれず
    // 公式と同じように一定時間だけ残す。
    if (!target && state.copyTipTimer) return;
    state.hoverTipTarget = null;
    if (state.copyTipTimer) {
      clearTimeout(state.copyTipTimer);
      state.copyTipTimer = null;
    }
    if (state.copyTipEl) state.copyTipEl.hidden = true;
  }

  function show_link_status(link, message) {
    if (!link || !link.isConnected) return;
    show_copy_tip(link, message, false, 2500);
    if (state.linkStatusEl && state.linkStatusEl !== link) {
      state.linkStatusEl.classList.remove("po-link-status-hl");
    }
    if (state.linkStatusTimer) {
      clearTimeout(state.linkStatusTimer);
      state.linkStatusTimer = null;
    }
    state.linkStatusEl = link;
    link.classList.add("po-link-status-hl");
    state.linkStatusTimer = setTimeout(() => {
      state.linkStatusTimer = null;
      if (state.linkStatusEl) {
        state.linkStatusEl.classList.remove("po-link-status-hl");
      }
      state.linkStatusEl = null;
    }, 2500);
  }

  function clear_icon_selection() {
    if (!state.shadow) return;
    state.shadow
      .querySelectorAll(".ikon.seld, .oln.ikon.seld, .knm.seld")
      .forEach((el) => el.classList.remove("seld"));
  }

  function add_hover_selection(target) {
    if (!settings.hover || !target) return;
    target.classList.add("seld");
  }

  function remove_hover_selection(target) {
    if (!target) return;
    target.classList.remove("seld");
  }

  function drag_payload(name, kno, context) {
    const ikon = kno ? `{${name} ${kno}}` : `{${name}}`;
    return {
      ikon,
      kno_fg: (context && context.kno_fg) || null,
      kno_bg: (context && context.kno_bg) || null,
    };
  }

  function bind_drag_source(element, label, kno, context, bound_key) {
    if (!element || element.dataset[bound_key]) return;
    element.dataset[bound_key] = "1";
    const anchor = element instanceof HTMLAnchorElement;
    const make_draggable = () => {
      // 公式の通常リンクは draggable 属性を持たず、ブラウザ標準の
      // アンカードラッグを使う。見出しや {} は押下時だけ draggable にする。
      if (!anchor) element.setAttribute("draggable", "true");
    };
    if (!anchor) {
      element.addEventListener("mousedown", (event) => {
        if (event.button === 0) make_draggable();
      });
    }
    element.addEventListener("dragstart", (event) => {
      make_draggable();
      const name =
        String(label || element.textContent || "あれ").trim() || "あれ";
      const payload = drag_payload(name, kno, context);
      state.dragging = true;
      event.stopPropagation();
      if (!event.dataTransfer) return;
      try {
        event.dataTransfer.setData(
          "application/json",
          JSON.stringify(payload)
        );
        event.dataTransfer.setData("text/plain", payload.ikon);
        event.dataTransfer.effectAllowed = "copyLink";
      } catch (error) {
        // ドラッグデータを作れなくても既定の動作を妨げない
      }
    });
    element.addEventListener("dragend", () => {
      state.dragging = false;
      if (!anchor) element.removeAttribute("draggable");
    });
  }

  function bind_name_drag(link, label, kno, context = null) {
    bind_drag_source(link, label, kno, context, "poNameDragBound");
  }

  function bind_name_copy(element, label) {
    // 公式の知名は、クリックで知名だけをコピーする。
    // ページ輪郭ではリンク遷移よりコピーを優先する。
    if (!element || element.dataset.poNameCopyBound) return;
    element.dataset.poNameCopyBound = "1";
    element.addEventListener("click", (event) => {
      if (!settings.hover) return;
      if (state.dragging) return;
      event.preventDefault();
      event.stopPropagation();
      const text = String(
        label ||
          element.getAttribute("data-src") ||
          element.textContent ||
          ""
      ).trim();
      if (!text) return;
      copy_text_to_clipboard(text).then((ok) => {
        if (!settings.hover) return;
        element.classList.remove("seld");
        if (ok) element.classList.add("cpd");
        show_copy_tip(
          element,
          ok ? "コピー完了" : "コピーできませんでした",
          !ok
        );
      });
    });
  }

  function bind_knob_drag(knob, label, kno, context = null) {
    bind_drag_source(knob, label, kno, context, "poKnobDragBound");
  }

  function bind_knob_copy(knob, item, name, context = null) {
    // チップの輪符コピーはホバー置き換えの一部として動作する。
    const chip = knob.closest(".oln.ikon");
    const heading = knob.closest(".ikon");
    const target = chip || heading;
    const is_chip = !!chip;
    const label = String(name || item.name || "あれ").trim() || "あれ";
    const text = `{${label} ${item.kno}}`;
    const copy = () => {
      copy_text_to_clipboard(text).then((ok) => {
        if (!settings.hover) return;
        if (ok && target) {
          clear_icon_selection();
          target.classList.add("cpd", "seld");
          if (is_chip) chip.classList.add("mini_b");
        }
        // コピー完了はサイト実装のチップと同じく、チップのそばに表示する。
        show_copy_tip(
          knob,
          ok ? "コピー完了" : "コピーできませんでした",
          !ok
        );
      });
    };
    bind_knob_drag(knob, label, item.kno, context);
    knob.addEventListener("mouseenter", () => {
      if (!settings.hover) return;
      add_hover_selection(target);
      show_hover_tip(knob, "クリックでコピー");
    });
    knob.addEventListener("mouseleave", () => {
      remove_hover_selection(target);
      hide_hover_tip(knob);
    });
    knob.addEventListener("click", (event) => {
      if (!settings.hover) return;
      event.preventDefault();
      event.stopPropagation();
      // 公式は見出し・チップとも、`{}` のクリックで即座にコピーする。
      copy();
    });
  }

  function update_are_button(direction) {
    const els = state.els && state.els[direction];
    if (!els || !els.areButton) return;
    const button = els.areButton;
    const available =
      state.visible &&
      settings.enabled &&
      settings.are_button &&
      settings.nameless &&
      state.fieldOpen[direction] &&
      !state.busy;
    button.hidden = !available;
    if (!available) return;
    const input = els.input;
    const parent = input.parentElement;
    if (!parent) return;
    const inputRect = input.getBoundingClientRect();
    const parentRect = parent.getBoundingClientRect();
    const parentStyle = getComputedStyle(parent);
    const borderLeft = parseFloat(parentStyle.borderLeftWidth) || 0;
    const borderTop = parseFloat(parentStyle.borderTopWidth) || 0;
    const width = button.offsetWidth || 38;
    const height = button.offsetHeight || 26;
    const gap = Math.max(0, (inputRect.height - height) / 2);
    button.style.left = `${Math.round(
      Math.max(
        0,
        inputRect.right - parentRect.left - borderLeft - width - gap
      )
    )}px`;
    button.style.top = `${Math.round(
      inputRect.top - parentRect.top - borderTop + gap
    )}px`;
    button.disabled = state.busy;
  }

  function extract_drop_knos(text) {
    const value = String(text || "");
    const ego = state.session && state.session.ego;
    const out = [];
    const seen = new Set();
    const add = (raw) => {
      const kno = normalizeKno(raw, ego);
      if (!kno || seen.has(kno)) return;
      seen.add(kno);
      out.push(kno);
    };
    for (const match of value.matchAll(
      new RegExp(KNO_RE.source, "gi")
    )) {
      add(match[0]);
    }
    for (const match of value.matchAll(
      /KNo\.([0-9A-Z-]+\/[0-9A-Z-]+)/gi
    )) {
      add(`K#${match[1]}`);
    }
    return out;
  }

  function drop_text(dataTransfer) {
    if (!dataTransfer) return "";
    let text = "";
    try {
      text =
        dataTransfer.getData("text/plain") ||
        dataTransfer.getData("text/uri-list") ||
        "";
    } catch (error) {
      text = "";
    }
    try {
      const html = dataTransfer.getData("text/html");
      if (html) {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const anchors = Array.from(doc.querySelectorAll("a[href]"));
        const extra = anchors.length
          ? anchors
              .map(
                (anchor) =>
                  `${anchor.textContent || ""}\n${
                    anchor.getAttribute("href") || ""
                  }`
              )
              .join("\n")
          : (doc.body && doc.body.textContent) || "";
        if (extra) text = `${text}\n${extra}`;
      }
    } catch (error) {
      // text/plain だけを使う
    }
    return text.trim();
  }

  async function add_knos(direction, knos) {
    if (state.busy || !settings.enabled) return;
    const list = Array.from(new Set(knos || [])).filter(Boolean);
    if (!list.length) return;
    set_busy(true);
    try {
      const pageKno = await ensurePageOutline();
      const ego = state.session && state.session.ego;
      for (const raw of list) {
        const kno = normalizeKno(raw, ego);
        if (!kno) continue;
        await linkRelation(direction, kno, pageKno);
      }
      set_busy(false);
      open_field(direction, true);
    } catch (error) {
      set_busy(false);
      open_field(direction, true);
      set_status_direction(
        direction,
        error && error.message ? error.message : String(error),
        true
      );
    }
  }

  async function handle_drop(direction, dataTransfer) {
    if (state.busy || !settings.enabled) return;
    const text = drop_text(dataTransfer);
    if (!text) return;
    const knos = extract_drop_knos(text);
    if (knos.length > 0) {
      await add_knos(direction, knos);
      return;
    }
    const name = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(
        (line) =>
          line && !line.startsWith("#") && !/^https?:\/\//i.test(line)
      );
    if (name) {
      await add_relation(direction, name);
    }
  }

  function create_official_chip(item, direction) {
    const chip = document.createElement("span");
    chip.className = "oln ikon III";
    chip.dataset.kno = item.kno;
    chip.dataset.name = item.name || "";
    const drag_context = {
      kno_fg: direction === "bg" ? state.pageKno : null,
      kno_bg: direction === "fg" ? state.pageKno : null,
    };

    const left = document.createElement("span");
    left.className = "knob l";
    left.textContent = "{";
    bind_knob_copy(left, item, null, drag_context);
    chip.appendChild(left);

    if (
      state.session &&
      knoOwner(item.kno) !== state.session.ego
    ) {
      const img = document.createElement("img");
      img.className = "icon";
      img.width = 16;
      img.height = 16;
      img.decoding = "async";
      img.src = `${DLT_ORIGIN}/${knoToPath(
        knoOwner(item.kno)
      )}?icon&${TIMESTAMP()}`;
      chip.appendChild(img);
    }

    const link = document.createElement("a");
    link.className = "knm";
    link.dataset.src = item.name || "";
    link.href = `${DLT_ORIGIN}/?fg=${knoToPath(item.kno)}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = item.name || "あれ";
    bind_name_drag(
      link,
      item.name || "あれ",
      item.kno,
      drag_context
    );
    bind_name_copy(link, item.name || "あれ");
    link.addEventListener("mouseenter", () => {
      if (!settings.hover) return;
      link.classList.add("seld");
      chip.classList.add("mini_b");
    });
    link.addEventListener("mouseleave", () => {
      link.classList.remove("seld");
    });
    chip.appendChild(link);

    const right = document.createElement("span");
    right.className = "knob r";
    right.textContent = "}";
    bind_knob_copy(right, item, null, drag_context);
    chip.appendChild(right);

    chip.addEventListener("mouseenter", (event) => {
      schedule_mini(chip, item, direction, event.clientX);
    });
    chip.addEventListener("mouseleave", () => {
      if (is_touch_mode()) return;
      schedule_mini_hide();
    });
    return chip;
  }

  function touch_event_element(event) {
    const path =
      typeof event.composedPath === "function"
        ? event.composedPath()
        : [];
    for (const node of path) {
      if (node instanceof Element) return node;
    }
    return event.target instanceof Element ? event.target : null;
  }

  function event_in_host(event) {
    const path =
      typeof event.composedPath === "function"
        ? event.composedPath()
        : [];
    return path.includes(state.host) || path.includes(state.shadow);
  }

  function find_touch_hover_target(target) {
    if (!(target instanceof Element)) return null;
    const chip = target.closest(".oln.ikon[data-kno]");
    if (chip && !chip.closest(".bln.mini")) {
      const layer = chip.closest(".po-draw-ball");
      const bar = chip.closest(".po-bar");
      if (!layer && !bar) return null;
      const knm = chip.querySelector(".knm");
      const item = {
        kno: chip.dataset.kno,
        name: (
          (knm && (knm.getAttribute("data-src") || knm.textContent)) ||
          chip.dataset.name ||
          "あれ"
        ).trim() || "あれ",
      };
      const direction = chip.closest(".bg") ? "bg" : "fg";
      if (layer) {
        const record = state.drawBallLayers.find(
          (one) => one.layer === layer
        );
        if (!record) return null;
        return {
          type: "chip",
          el: chip,
          chip,
          item,
          direction,
          depth: record.depth + 1,
          parentItem: record.item,
        };
      }
      return {
        type: "chip",
        el: chip,
        chip,
        item,
        direction,
        depth: 0,
        parentItem: null,
      };
    }
    const link = target.closest(".po-draw-ball .dln a");
    if (link) {
      if (typeof link._poOpenHover !== "function") return null;
      const layer = link.closest(".po-draw-ball");
      const record = state.drawBallLayers.find(
        (one) => one.layer === layer
      );
      if (!record) return null;
      return {
        type: "link",
        el: link,
        link,
        depth: record.depth + 1,
        parentItem: record.item,
      };
    }
    return null;
  }

  function is_touch_hover_open(hover) {
    if (!hover) return false;
    if (hover.type === "chip") {
      if (
        state.drawBallLayers.some(
          (record) => record.chip === hover.chip
        )
      ) {
        return true;
      }
      return !!(
        state.els.mini &&
        state.els.mini.dataset.kno === hover.item.kno
      );
    }
    if (hover.type === "link") {
      return state.drawBallLayers.some(
        (record) => record.chip === hover.link
      );
    }
    return false;
  }

  function touch_hover_destination(hover) {
    if (!hover) return null;
    if (hover.type === "chip") {
      const link = hover.chip.querySelector(
        "a.knm[href], a[href]"
      );
      return link ? link.getAttribute("href") : null;
    }
    if (hover.type === "link") {
      const record = state.drawBallLayers.find(
        (one) => one.chip === hover.link
      );
      if (record && record.item && record.item.kno) {
        return `${DLT_ORIGIN}/?fg=${knoToPath(record.item.kno)}`;
      }
      return hover.link.getAttribute("href");
    }
    return null;
  }

  function touch_is_chip_knob(hover, target) {
    if (!hover || hover.type !== "chip" || !target) return false;
    const knob = target.closest(".knob");
    return !!(knob && hover.chip.contains(knob));
  }

  function is_interactive_touch_target(target) {
    if (!(target instanceof Element)) return false;
    if (
      target.closest(
        "input, textarea, button, select, label, [contenteditable='true']"
      )
    ) {
      return true;
    }
    const anchor = target.closest("a[href]");
    if (anchor && !find_touch_hover_target(anchor)) return true;
    return false;
  }

  function cancel_pending_description_hovers() {
    if (!state.shadow) return;
    state.shadow
      .querySelectorAll(".po-draw-ball .dln a")
      .forEach((link) => {
        if (typeof link._poCancelHover === "function") {
          link._poCancelHover();
        }
      });
  }

  function open_touch_hover(hover, touchX) {
    if (!hover) return;
    cancel_pending_description_hovers();
    if (hover.type === "chip") {
      if (settings.hover) {
        show_draw_ball(
          hover.chip,
          hover.item,
          hover.direction,
          hover.parentItem ? hover.parentItem.kno : state.pageKno,
          hover.depth,
          null,
          false
        );
      } else {
        state.previewMouseX = Number.isFinite(touchX)
          ? touchX
          : null;
        show_mini(hover.chip, hover.item, hover.direction);
      }
      return;
    }
    if (
      hover.type === "link" &&
      typeof hover.link._poOpenHover === "function"
    ) {
      hover.link._poOpenHover(true);
    }
  }

  function handle_touch_start(event) {
    if (!state.visible || !is_touch_mode()) return;
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    state.touchMoved = false;
    state.touchStartX = touch.clientX;
    state.touchStartY = touch.clientY;
    state.touchPending = null;
    cancel_pending_description_hovers();
    if (state.previewHideTimer) {
      clearTimeout(state.previewHideTimer);
      state.previewHideTimer = null;
    }
    clear_draw_ball_child_hides(0);
    const target = touch_event_element(event);
    if (!target || !event_in_host(event)) return;
    const hover = find_touch_hover_target(target);
    if (hover) state.touchPending = hover;
  }

  function handle_touch_move(event) {
    if (!state.visible || !is_touch_mode()) return;
    const touch = event.touches && event.touches[0];
    if (!touch) return;
    if (
      Math.abs(touch.clientX - state.touchStartX) > 10 ||
      Math.abs(touch.clientY - state.touchStartY) > 10
    ) {
      state.touchMoved = true;
      state.touchPending = null;
      state.lastTouchScrollAt = Date.now();
    }
  }

  function handle_touch_end(event) {
    if (!state.visible || !is_touch_mode()) return;
    const moved = state.touchMoved;
    state.touchMoved = false;
    const pending = state.touchPending;
    state.touchPending = null;
    const target = touch_event_element(event);
    const inside = event_in_host(event);

    if (moved) {
      state.lastTouchScrollAt = Date.now();
      return;
    }

    if (!inside) {
      cancel_pending_description_hovers();
      if (state.els.mini || state.drawBallLayers.length) {
        hide_mini();
        hide_custom_hover();
      }
      // サイトと同じく、欄の外側をタップしても欄は閉じず、
      // フォーカスだけを外す。
      blur_fields();
      return;
    }

    if (pending) {
      if (pending.type === "link" && pending.link._poStatusShown) {
        const dest = touch_hover_destination(pending);
        if (dest) {
          event.preventDefault();
          event.stopPropagation();
          state.lastTouchOpenAt = 0;
          state.lastTouchOpenEl = null;
          location.assign(dest);
          return;
        }
      }
      if (is_touch_hover_open(pending)) {
        if (touch_is_chip_knob(pending, target)) {
          // 2回目の { } タップは、そのままクリック処理でコピーする。
          state.lastTouchOpenAt = 0;
          state.lastTouchOpenEl = null;
          return;
        }
        const dest = touch_hover_destination(pending);
        if (dest) {
          event.preventDefault();
          event.stopPropagation();
          state.lastTouchOpenAt = 0;
          state.lastTouchOpenEl = null;
          location.assign(dest);
          return;
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      state.lastTouchOpenAt = Date.now();
      state.lastTouchOpenEl = pending.el;
      const touch =
        event.changedTouches && event.changedTouches[0];
      open_touch_hover(pending, touch ? touch.clientX : null);
      return;
    }

    if (is_interactive_touch_target(target)) return;

    const panel = target && target.closest(".po-draw-ball");
    if (panel) {
      const record = state.drawBallLayers.find(
        (one) => one.layer === panel
      );
      if (record) close_draw_ball_from(record.depth + 1, true);
      return;
    }
    if (target && target.closest(".po-mini-wrap")) return;

    // 吹き描きの外側（バーや余白、ホスト自体）をタップしても、
    // サイトと同じく欄は閉じず、フォーカスだけを外す。
    cancel_pending_description_hovers();
    if (state.els.mini || state.drawBallLayers.length) {
      hide_mini();
      hide_custom_hover();
    }
    blur_fields();
  }

  function handle_touch_cancel() {
    state.touchMoved = false;
    state.touchPending = null;
  }

  function handle_touch_click(event) {
    if (!state.visible || !is_touch_mode()) return;
    if (Date.now() - state.lastTouchScrollAt < 600) return;
    const target = touch_event_element(event);
    if (!target) return;
    if (!event_in_host(event)) {
      if (state.els.mini || state.drawBallLayers.length) {
        hide_mini();
        hide_custom_hover();
      }
      return;
    }
    if (
      Date.now() - state.lastTouchOpenAt < 500 &&
      state.lastTouchOpenEl &&
      (state.lastTouchOpenEl === target ||
        state.lastTouchOpenEl.contains(target))
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function create_overlay() {
    if (state.host) return;
    const host = document.createElement("div");
    host.id = HOST_ID;
    host.hidden = true;
    host.style.position = "fixed";
    host.style.inset = "0";
    host.style.zIndex = "2147483646";
    host.style.pointerEvents = "none";
    host.style.display = "none";
    // サイト側の div / * へのフォント指定より優先し、見た目を固定する。
    host.style.setProperty("font-family", HOST_FONT_FAMILY, "important");
    host.style.setProperty("font-size", "16px", "important");
    host.style.setProperty("line-height", "normal", "important");
    host.style.setProperty("font-weight", "normal", "important");
    host.style.setProperty("font-style", "normal", "important");
    host.style.setProperty("letter-spacing", "normal", "important");
    const shadow = host.attachShadow({ mode: "open" });

    const css = `${state.officialCss || ""}\n${MINI_CSS}\n${OVERLAY_CSS}`;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      shadow.adoptedStyleSheets = [sheet];
    } catch (error) {
      const style = document.createElement("style");
      style.textContent = css;
      shadow.appendChild(style);
    }

    const wrapper = document.createElement("div");
    wrapper.innerHTML = BARS_TEMPLATE;
    while (wrapper.firstChild) shadow.appendChild(wrapper.firstChild);

    const sprite = document.createElement("div");
    sprite.className = "po-sprite";
    sprite.innerHTML = state.iconSprite || "";
    shadow.appendChild(sprite);

    const fgSgn = shadow.querySelector("#po-fg-sgn");
    const bgSgn = shadow.querySelector("#po-bg-sgn");
    fgSgn.appendChild(icon_svg("lkl_r"));
    bgSgn.appendChild(icon_svg("lkl_r"));

    state.els = {
      fg: setup_bar(
        "fg",
        shadow.querySelector("#po-fg-bln"),
        fgSgn,
        shadow.querySelector("#po-fg-input"),
        shadow.querySelector("#po-fg-cnt")
      ),
      bg: setup_bar(
        "bg",
        shadow.querySelector("#po-bg-zone"),
        bgSgn,
        shadow.querySelector("#po-bg-input"),
        shadow.querySelector("#po-bg-cnt")
      ),
      status: shadow.querySelector(".po-status"),
      mini: null,
    };

    for (const type of [
      "click",
      "dblclick",
      "mousedown",
      "mouseup",
      "pointerdown",
      "pointerup",
      "keydown",
      "keyup",
      "keypress",
      "contextmenu",
      "submit",
      "dragstart",
      "dragend",
      "dragenter",
      "dragover",
      "drop",
    ]) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }

    document.documentElement.appendChild(host);
    state.host = host;
    state.shadow = shadow;
    document.addEventListener(
      "mousemove",
      (event) => {
        state.lastMouseX = event.clientX;
        state.lastMouseY = event.clientY;
      },
      { capture: true, passive: true }
    );
    document.addEventListener(
      "mouseover",
      handle_hover_mouseover,
      true
    );
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!state.visible) return;
        if (
          event.pointerType === "touch" ||
          event.pointerType === "pen"
        ) {
          return;
        }
        const path =
          typeof event.composedPath === "function"
            ? event.composedPath()
            : [];
        if (path.includes(host)) return;
        for (const direction of ["fg", "bg"]) {
          close_field(direction, false);
        }
        hide_mini();
        hide_custom_hover();
      },
      true
    );
    document.addEventListener("touchstart", handle_touch_start, {
      capture: true,
      passive: true,
    });
    document.addEventListener("touchmove", handle_touch_move, {
      capture: true,
      passive: true,
    });
    document.addEventListener("touchend", handle_touch_end, {
      capture: true,
      passive: false,
    });
    document.addEventListener("touchcancel", handle_touch_cancel, {
      capture: true,
      passive: true,
    });
    document.addEventListener("click", handle_touch_click, true);
    document.addEventListener(
      "dragend",
      () => {
        state.dragging = false;
      },
      true
    );
    document.addEventListener(
      "drop",
      () => {
        state.dragging = false;
      },
      true
    );
    const theme =
      state.theme || (state.session && state.session.theme) || null;
    if (theme) applyDeliteTheme(theme);
    render();
  }

  function open_delite_field_search(direction, name, parentKno) {
    const parent = parentKno || state.pageKno;
    const label = String(name || "").trim();
    if (!parent || !label) return false;
    const view = direction === "fg" ? "bg" : "fg";
    const url = `${DLT_ORIGIN}/?kw=${encodeURIComponent(
      label
    )}&${view}=${encodeURIComponent(parent)}`;

    const open_fallback = () => {
      try {
        const link = document.createElement("a");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";
        link.style.display = "none";
        (document.body || document.documentElement).appendChild(link);
        link.click();
        link.remove();
        return true;
      } catch (error) {
        return false;
      }
    };

    try {
      // ページ輪郭作成の await 後でも、ポップアップブロックされない
      // よう、拡張機能側で新しいタブを開く。
      chrome.runtime.sendMessage(
        { type: "dlt-util-open-tab", url },
        (response) => {
          if (chrome.runtime.lastError || !response || response.error) {
            open_fallback();
          }
        }
      );
      return true;
    } catch (error) {
      return open_fallback();
    }
  }

  function setup_bar(direction, container, sgn, input, cnt) {
    const bar = container.closest(".po-bar") || container;
    const els = {
      direction,
      bar,
      container,
      sgn,
      input,
      cnt,
      areButton: null,
      composing: false,
    };

    const areButton = document.createElement("button");
    areButton.type = "button";
    areButton.className = "po-are-btn";
    areButton.textContent = "あれ";
    areButton.setAttribute(
      "aria-label",
      `${direction_label(direction)}に無名無描写輪郭を引き入れる`
    );
    areButton.hidden = true;
    areButton.addEventListener("mousedown", (event) => {
      // クリックで入力欄からフォーカスが外れないようにする。
      event.preventDefault();
    });
    areButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      add_nameless(direction);
    });
    const inputParent = input.parentElement;
    if (inputParent) {
      // 影のルートへ接続する前は computed style が当てにならないため、
      // 「あれ」ボタンの基準になるよう常に relative を指定する。
      inputParent.style.position = "relative";
      inputParent.appendChild(areButton);
    }
    els.areButton = areButton;
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        update_are_button(direction);
      });
      observer.observe(input);
    }
    areButton.addEventListener("mouseleave", (event) => {
      if (is_touch_mode()) return;
      if (!settings.field_hover_focus || state.busy) return;
      const related = event.relatedTarget;
      if (related instanceof Node && input.contains(related)) return;
      if (state.shadow && state.shadow.activeElement === input) {
        input.blur();
      }
    });

    sgn.addEventListener("mouseenter", () => {
      if (is_touch_mode()) return;
      if (!HOVER_CAPABLE || state.busy) return;
      open_field(direction, false);
    });
    sgn.addEventListener("click", (event) => {
      if (state.busy || !settings.enabled) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const href = sgn.getAttribute("href");
      if (
        is_touch_mode() &&
        state.fieldOpen[direction] &&
        href &&
        href !== "#"
      ) {
        // スマホで欄が表示済みなら、公式UIと同じくリンク先へ移動する。
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (
        event.shiftKey &&
        settings.are_button &&
        settings.nameless
      ) {
        add_nameless(direction);
        return;
      }
      if (is_touch_mode() && !state.fieldOpen[direction]) {
        // 公式UIと同じく、スマホでリンクアイコンから開いた直後の
        // 空欄クリックでは閉じず、ロックを解除するだけにする。
        input.classList.add("lck");
      }
      open_field(direction, true);
    });
    sgn.addEventListener("dragstart", (event) => {
      event.preventDefault();
    });

    input.addEventListener("mouseenter", () => {
      if (is_touch_mode()) return;
      if (state.busy) return;
      if (!state.fieldOpen[direction]) {
        open_field(direction, false);
      }
      if (!settings.field_hover_focus) return;
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus();
      }
    });
    input.addEventListener("mouseleave", (event) => {
      if (is_touch_mode()) return;
      if (!settings.field_hover_focus || state.busy) return;
      const related = event.relatedTarget;
      if (
        related instanceof Node &&
        (input.contains(related) ||
          (els.areButton && els.areButton.contains(related)))
      ) {
        return;
      }
      if (state.shadow && state.shadow.activeElement === input) {
        input.blur();
      }
    });
    sgn.addEventListener("mouseleave", (event) => {
      if (is_touch_mode()) return;
      if (!settings.field_hover_focus || state.busy) return;
      const related = event.relatedTarget;
      if (
        related instanceof Node &&
        (input.contains(related) ||
          (els.areButton && els.areButton.contains(related)))
      ) {
        return;
      }
      if (state.shadow && state.shadow.activeElement === input) {
        input.blur();
      }
    });
    input.addEventListener("focus", () => {
      if (!state.fieldOpen[direction]) {
        open_field(direction, false);
      }
    });
    input.addEventListener(
      "pointerdown",
      (event) => {
        input._poPointerType = event.pointerType || "";
        input._poWasFocusedAtTouch = input.matches(":focus");
      },
      { capture: true }
    );
    input.addEventListener("click", (event) => {
      if (state.busy || !settings.enabled) return;
      const value = input.value.trim();
      if (!value) {
        event.preventDefault();
        event.stopPropagation();
        if (input.classList.contains("lck")) {
          input.classList.remove("lck");
          return;
        }
        close_field(direction);
        return;
      }
      const pointer = input._poPointerType || "";
      const from_touch =
        pointer === "touch" || (pointer === "" && is_touch_mode());
      if (from_touch && !input._poWasFocusedAtTouch) {
        // スマホの1回目のタップはフォーカスだけを行う。
        event.stopPropagation();
        try {
          input.focus({ preventScroll: true });
        } catch (error) {
          input.focus();
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      add_relation(direction, value);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close_field(direction);
        return;
      }
      if (event.key !== "Enter" || event.isComposing || els.composing) {
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      input.classList.remove("lck");
      add_relation(direction, input.value);
    });
    input.addEventListener("compositionstart", () => {
      els.composing = true;
    });
    input.addEventListener("compositionend", () => {
      els.composing = false;
    });
    for (const target of [container, input]) {
      target.addEventListener("dragover", (event) => {
        if (!settings.enabled || state.busy) return;
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = "copy";
        }
      });
      target.addEventListener("drop", (event) => {
        if (!settings.enabled || state.busy) return;
        event.preventDefault();
        event.stopPropagation();
        handle_drop(direction, event.dataTransfer).catch((error) => {
          set_status_direction(
            direction,
            error && error.message ? error.message : String(error),
            true
          );
        });
      });
    }

    return els;
  }

  function open_field(direction, focus) {
    const els = state.els && state.els[direction];
    if (!els) return;
    state.fieldOpen[direction] = true;
    els.input.style.display = "inline-block";
    els.input.classList.add("shw");
    update_are_button(direction);
    setTimeout(() => update_are_button(direction), 0);
    setTimeout(() => update_are_button(direction), 140);
    if (focus) {
      const apply_focus = () => {
        if (
          !state.visible ||
          !state.fieldOpen[direction] ||
          els.input.disabled
        ) {
          return;
        }
        try {
          els.input.focus({ preventScroll: true });
        } catch (error) {
          els.input.focus();
        }
      };
      apply_focus();
      setTimeout(apply_focus, 0);
      setTimeout(apply_focus, 60);
    }
  }

  function blur_fields() {
    for (const direction of ["fg", "bg"]) {
      const els = state.els && state.els[direction];
      if (!els || !state.fieldOpen[direction]) continue;
      els.input.blur();
    }
  }

  function close_field(direction, clear = true) {
    const els = state.els && state.els[direction];
    state.fieldOpen[direction] = false;
    if (!els) return;
    if (clear) els.input.value = "";
    els.input.removeAttribute("aria-busy");
    els.input.style.opacity = "";
    els.input.classList.remove("shw", "lck");
    els.input.style.display = "none";
    els.input.blur();
    update_are_button(direction);
  }

  function set_busy(busy) {
    state.busy = !!busy;
    render();
  }

  function setPageStatus(message) {
    set_page_status(message);
  }

  function set_page_status(message) {
    let text = message || "";
    let error = false;
    if (
      /ログイン|できません|失敗|エラー|取得|複数|見つかり/.test(text)
    ) {
      error = true;
    }
    let visible =
      text &&
      text !== "未描出" &&
      !text.startsWith("ページ輪郭を検索中") &&
      !text.startsWith("ページ輪郭を作成中");
    if (
      text.startsWith("ページ輪郭を検索中") ||
      text.startsWith("ページ輪郭を作成中")
    ) {
      visible = true;
    }
    if (!visible) {
      set_status("", false, 0);
      return;
    }
    set_status(text, error, error ? 6000 : 0);
  }

  function set_status(message, isError = false, hold = 0) {
    const el = state.els && state.els.status;
    if (!el) return;
    if (state.statusTimer) {
      clearTimeout(state.statusTimer);
      state.statusTimer = null;
    }
    el.hidden = !message;
    el.textContent = message || "";
    el.classList.toggle("is-error", !!isError);
    if (message && hold > 0) {
      state.statusTimer = setTimeout(() => {
        state.statusTimer = null;
        if (el) {
          el.hidden = true;
          el.textContent = "";
        }
      }, hold);
    }
  }

  function set_status_direction(direction, message, isError = false) {
    set_status(message, isError, isError ? 6000 : 3000);
  }

  function render() {
    if (!state.visible || !state.els) return;
    render_bar("fg");
    render_bar("bg");
    if (state.previewKno && !state.customHover) {
      const exists =
        state.previewKno === state.pageKno ||
        state.fg.some((item) => item.kno === state.previewKno) ||
        state.bg.some((item) => item.kno === state.previewKno);
      if (!exists) hide_mini();
    }
  }

  function render_bar(direction) {
    const els = state.els && state.els[direction];
    if (!els) return;
    const items = direction === "fg" ? state.fg : state.bg;

    els.container
      .querySelectorAll(":scope > .oln.ikon")
      .forEach((el) => el.remove());
    const fragment = document.createDocumentFragment();
    for (const item of items) {
      fragment.appendChild(create_official_chip(item, direction));
    }
    if (direction === "fg") {
      els.container.insertBefore(fragment, els.sgn);
    } else {
      els.cnt.after(fragment);
    }

    const count =
      direction === "fg" ? state.fgCount : state.bgCount;
    els.cnt.textContent = `(${count})`;
    els.input.placeholder =
      direction === "fg"
        ? "引き入れられたい輪郭"
        : "引き入れたい輪郭";
    els.input.disabled = state.busy;
    els.sgn.setAttribute("href", link_icon_href(direction));

    if (state.fieldOpen[direction]) {
      els.input.style.display = "inline-block";
      els.input.classList.add("shw");
    } else {
      els.input.style.display = "none";
      els.input.classList.remove("shw");
    }
    els.bar.classList.toggle("po-busy", state.busy);
    update_are_button(direction);
  }

  async function add_relation(direction, raw) {
    if (state.busy || !settings.enabled) return;
    const els = state.els && state.els[direction];
    if (!els) return;
    const input = els.input;
    const value = String(raw != null ? raw : input.value || "").trim();
    if (!value) {
      close_field(direction);
      return;
    }
    if (input.getAttribute("aria-busy") === "true") return;

    // 拡張機能を有効化したデライトの欄と同じく、処理中も入力欄を
    // 無効化せず、フォーカスとスマホのキーボードを維持する。
    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    const finish = (focus = true) => {
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      if (focus) open_field(direction, true);
    };

    const session = await getSession().catch(() => null);
    const ego = session && session.ego;
    const directKnos = extract_drop_knos(value);

    // 「前景・後景の欄に文字列で引き入れ」がオフのときは、名前を
    // 公式UIと同じ検索・新規描出画面へ回し、輪符だけをその場で
    // 引き入れる。輪符が含まれる場合は、公式と同じく輪符を優先する。
    if (!settings.link_field) {
      if (directKnos.length === 0) {
        // 公式の欄と同じく、外側の括弧を削らずに入力値をそのまま
        // 検索画面へ渡す。{A}{B} のような複数名もサイト側の扱いに任せる。
        const name = value;
        try {
          // ページ輪郭がまだ無い場合は、サイトの現在の輪郭に相当する
          // ページ輪郭を作ってから、公式UIと同じ検索・新規描出画面を開く。
          const pageKno = await ensurePageOutline();
          if (open_delite_field_search(direction, name, pageKno)) {
            input.value = "";
            finish(false);
            close_field(direction, true);
            return;
          }
          finish(true);
          set_status_direction(
            direction,
            "検索・新規描出画面を開けませんでした",
            true
          );
        } catch (error) {
          finish(true);
          set_status_direction(
            direction,
            error && error.message ? error.message : String(error),
            true
          );
        }
        return;
      }

      try {
        const pageKno = await ensurePageOutline();
        const errors = [];
        for (const kno of directKnos) {
          if (settings.prevent_self && kno === pageKno) continue;
          try {
            await linkRelation(direction, kno, pageKno);
          } catch (error) {
            errors.push(error);
          }
        }
        input.value = "";
        finish(true);
        if (errors.length > 0) {
          set_status_direction(
            direction,
            errors[0] && errors[0].message
              ? errors[0].message
              : String(errors[0]),
            true
          );
        }
      } catch (error) {
        finish(true);
        set_status_direction(
          direction,
          error && error.message ? error.message : String(error),
          true
        );
      }
      return;
    }

    // 自動引き入れがオンのときは、拡張機能を有効化したデライトの欄と
    // 同じように、名前と輪符をまとめて解決する。解決できた分だけを
    // 引き入れ、複数描出あり・取得できなかった分は欄に残す。
    const entries = parse_outline_field_entries(value, ego);
    if (entries.length === 0) {
      finish(true);
      set_status_direction(
        direction,
        "輪郭名または知番を入力してください",
        true
      );
      return;
    }

    try {
      const pageKno = await ensurePageOutline();
      const { resolved, ambiguous, failed } =
        await resolve_outline_field_entries(entries);
      const filtered = filter_self_outline_entries(resolved, pageKno);
      const errors = [];
      for (const entry of filtered) {
        try {
          await linkRelation(direction, entry.kno, pageKno);
        } catch (error) {
          errors.push(error);
        }
      }
      input.value = format_remaining_field_entries(entries, [
        ...ambiguous,
        ...failed,
      ]);
      finish(true);
      if (ambiguous.length > 0) {
        set_status_direction(direction, "複数描出あり", true);
      } else if (failed.length > 0) {
        set_status_direction(
          direction,
          `輪郭「${
            failed[0].name || failed[0].raw || failed[0].kno
          }」を取得できませんでした`,
          true
        );
      } else if (errors.length > 0) {
        set_status_direction(
          direction,
          errors[0] && errors[0].message
            ? errors[0].message
            : String(errors[0]),
          true
        );
      }
    } catch (error) {
      finish(true);
      set_status_direction(
        direction,
        error && error.message ? error.message : String(error),
        true
      );
    }
  }

  async function add_nameless(direction) {
    if (state.busy || !settings.enabled) return;
    if (!settings.are_button || !settings.nameless) {
      return;
    }
    set_busy(true);
    try {
      const pageKno = await ensurePageOutline();
      const target = await createNamelessTarget();
      await linkRelation(direction, target.kno, pageKno);
      set_busy(false);
      open_field(direction, true);
    } catch (error) {
      set_busy(false);
      open_field(direction, true);
      set_status_direction(
        direction,
        error && error.message ? error.message : String(error),
        true
      );
    }
  }

  async function unlink_relation(direction, targetKno) {
    if (state.busy || !state.pageKno) return;
    set_busy(true);
    try {
      const fg = direction === "fg" ? targetKno : state.pageKno;
      const bg = direction === "fg" ? state.pageKno : targetKno;
      const body = new URLSearchParams({ drg_out: bg });
      const response = await dltFetch(`/${knoToPath(fg)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(
          `引き外しできませんでした (HTTP ${response.status})`
        );
      }
      await refreshRelations();
      set_busy(false);
      hide_mini();
    } catch (error) {
      set_busy(false);
      set_status_direction(
        direction,
        error && error.message ? error.message : String(error),
        true
      );
    }
  }

  // ---------------------------------------------------------------------
  // Official mini hover.

  function schedule_mini(target, item, direction, mouseX) {
    if (!state.visible || state.dragging || is_touch_mode()) return;
    if (!item || !item.kno) return;
    if (state.previewTimer) clearTimeout(state.previewTimer);
    if (state.previewHideTimer) {
      clearTimeout(state.previewHideTimer);
      state.previewHideTimer = null;
    }
    state.previewMouseX = Number.isFinite(mouseX) ? mouseX : null;
    if (settings.hover && state.pageKno) {
      load_draw_ball_markup(
        item,
        direction,
        state.pageKno
      ).catch(() => {});
    }
    state.previewTimer = setTimeout(() => {
      state.previewTimer = null;
      if (settings.hover) {
        show_draw_ball(target, item, direction);
      } else {
        show_mini(target, item, direction);
      }
    }, settings.hover ? 400 : 260);
  }

  function pointer_is_over_hover_area() {
    const in_rect = (el) => {
      if (!el || !el.isConnected) return false;
      const rect = el.getBoundingClientRect();
      return (
        state.lastMouseX >= rect.left &&
        state.lastMouseX <= rect.right &&
        state.lastMouseY >= rect.top &&
        state.lastMouseY <= rect.bottom
      );
    };
    if (state.lastMouseX == null || state.lastMouseY == null) {
      return !!(
        (state.els &&
          state.els.mini &&
          state.els.mini.matches(":hover")) ||
        state.drawBallLayers.some(
          (record) =>
            record.layer && record.layer.matches(":hover")
        )
      );
    }
    if (state.els && in_rect(state.els.mini)) return true;
    return state.drawBallLayers.some((record) =>
      in_rect(record.layer)
    );
  }

  function handle_hover_mouseover(event) {
    if (!state.visible || state.dragging || is_touch_mode()) return;
    if (
      !state.drawBallLayers.length &&
      !(state.els && state.els.mini)
    ) {
      return;
    }
    const target = touch_event_element(event);
    if (!target) return;

    // サイトと同じく、吹き描き・ミニの上では閉じる予約を取り消す。
    if (target.closest(".po-draw-ball, .po-mini-wrap")) {
      if (state.previewHideTimer) {
        clearTimeout(state.previewHideTimer);
        state.previewHideTimer = null;
      }
      return;
    }
    // チップ自身の mouseenter が新しいホバーを開く。
    if (target.closest(".oln.ikon[data-kno]")) return;

    // 吹き描きの外へ出たときは、サイトと同じく少し待ってから閉じる。
    schedule_mini_hide();
  }

  function schedule_mini_hide() {
    if (state.previewTimer) {
      clearTimeout(state.previewTimer);
      state.previewTimer = null;
    }
    if (state.previewHideTimer) clearTimeout(state.previewHideTimer);
    state.previewHideTimer = setTimeout(() => {
      state.previewHideTimer = null;
      // サイトと同じく、閉じる直前にカーソルが吹き描き・ミニの上に
      // 残っていれば閉じない。
      if (pointer_is_over_hover_area()) return;
      hide_mini();
    }, state.customHover ? 400 : 220);
  }

  function hide_mini() {
    if (state.previewTimer) {
      clearTimeout(state.previewTimer);
      state.previewTimer = null;
    }
    if (state.previewHideTimer) {
      clearTimeout(state.previewHideTimer);
      state.previewHideTimer = null;
    }
    if (state.els && state.els.mini) {
      state.els.mini.remove();
      state.els.mini = null;
    }
    hide_custom_hover();
    state.previewKno = null;
  }

  function clear_draw_ball_child_hides(minDepth = 0) {
    for (const [depth, timer] of state.drawBallChildHideTimers) {
      if (depth < minDepth) continue;
      clearTimeout(timer);
      state.drawBallChildHideTimers.delete(depth);
    }
  }

  function cancel_draw_ball_child_hides_up_to(depth) {
    for (const [level, timer] of state.drawBallChildHideTimers) {
      if (level > depth) continue;
      clearTimeout(timer);
      state.drawBallChildHideTimers.delete(level);
    }
  }

  function schedule_draw_ball_child_hide(depth) {
    const previous = state.drawBallChildHideTimers.get(depth);
    if (previous) clearTimeout(previous);
    const timer = setTimeout(() => {
      state.drawBallChildHideTimers.delete(depth);
      close_draw_ball_from(depth);
    }, 200);
    state.drawBallChildHideTimers.set(depth, timer);
  }

  function close_draw_ball_from(depth, force = false) {
    if (!force) {
      const record = state.drawBallLayers.find(
        (item) => item.depth === depth
      );
      if (record) {
        if (record.layer.matches(":hover")) return;
        if (
          record.chip &&
          record.chip.isConnected &&
          record.chip.matches(":hover")
        ) {
          return;
        }
      }
      if (
        state.drawBallLayers.some(
          (item) => item.depth > depth && item.layer.matches(":hover")
        )
      ) {
        return;
      }
    }
    clear_draw_ball_child_hides(depth);
    for (let i = state.drawBallLayers.length - 1; i >= 0; i -= 1) {
      const record = state.drawBallLayers[i];
      if (record.depth < depth) continue;
      if (record.chip && record.chip.classList) {
        record.chip.classList.remove("mini_b", "dlt-util-hl");
      }
      record.layer.remove();
      state.drawBallLayers.splice(i, 1);
    }
    hide_hover_tip();
    if (!state.drawBallLayers.length) {
      state.customHover = null;
      state.customHoverBusy = false;
      state.previewKno = null;
      return;
    }
    const top = state.drawBallLayers[state.drawBallLayers.length - 1];
    state.customHover = top.layer;
    state.previewKno = top.item.kno;
    if (
      !is_touch_mode() &&
      !state.previewTimer &&
      !state.drawBallLayers.some((record) =>
        record.layer.matches(":hover")
      )
    ) {
      schedule_mini_hide();
    }
  }

  function hide_custom_hover() {
    if (state.previewHideTimer) {
      clearTimeout(state.previewHideTimer);
      state.previewHideTimer = null;
    }
    clear_draw_ball_child_hides(0);
    for (const record of state.drawBallLayers) {
      if (record.chip && record.chip.classList) {
        record.chip.classList.remove("mini_b", "dlt-util-hl");
      }
      record.layer.remove();
    }
    state.drawBallLayers = [];
    state.customHover = null;
    state.customHoverBusy = false;
    state.previewKno = null;
    hide_hover_tip();
  }

  async function fetch_mini_info(kno) {
    const cached = state.previewCache.get(kno);
    if (cached && Date.now() - cached.ts < 30000) return cached.info;
    let info = null;
    try {
      info = await fetchOutlineInfo(kno);
    } catch (error) {
      info = null;
    }
    state.previewCache.set(kno, { ts: Date.now(), info });
    if (state.previewCache.size > 60) {
      const first = state.previewCache.keys().next().value;
      state.previewCache.delete(first);
    }
    return info;
  }

  function strip_unsafe_preview_attributes(root) {
    if (!root) return;
    root.querySelectorAll("*").forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (/^on/i.test(attr.name)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (
          ["href", "src", "xlink:href"].includes(attr.name) &&
          /^\s*javascript:/i.test(attr.value)
        ) {
          el.removeAttribute(attr.name);
        }
      }
    });
  }

  function absolutize_html(html) {
    const template = document.createElement("template");
    template.innerHTML = String(html || "");
    template.content
      .querySelectorAll("script, iframe, object, embed")
      .forEach((el) => el.remove());
    strip_unsafe_preview_attributes(template.content);
    template.content.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href");
      if (href && !/^(?:https?:|mailto:|#)/i.test(href)) {
        try {
          a.setAttribute("href", new URL(href, DLT_ORIGIN).href);
        } catch (error) {
          // そのまま
        }
      }
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener");
    });
    template.content.querySelectorAll("img[src]").forEach((img) => {
      const src = img.getAttribute("src");
      if (src && !/^(?:https?:|data:)/i.test(src)) {
        try {
          img.setAttribute("src", new URL(src, DLT_ORIGIN).href);
        } catch (error) {
          // そのまま
        }
      }
    });
    return template.innerHTML;
  }

  function mini_title(item, info) {
    const h1 = document.createElement("h1");
    h1.className = "ikon";
    const left = document.createElement("span");
    left.className = "knob l";
    left.textContent = "{";
    h1.appendChild(left);

    const name = (info && info.name) || item.name || "あれ";
    bind_knob_copy(left, item, name);
    const knm = document.createElement("span");
    knm.className = "knm";
    knm.dataset.src = name;
    const nameLink = document.createElement("a");
    nameLink.href = `${DLT_ORIGIN}/?kw=${encodeURIComponent(name)}`;
    nameLink.target = "_blank";
    nameLink.rel = "noopener";
    nameLink.textContent = name;
    knm.appendChild(nameLink);
    bind_name_drag(knm, name, item.kno, null);
    bind_name_copy(knm, name);
    h1.appendChild(knm);

    const spc = document.createElement("span");
    spc.className = "spc";
    spc.textContent = " ";
    h1.appendChild(spc);

    const right = document.createElement("span");
    right.className = "r";
    const kno = document.createElement("span");
    kno.className = "kno";
    const sgn = document.createElement("span");
    sgn.className = "sgn";
    sgn.textContent = "K#";
    kno.appendChild(sgn);
    const knoLink = document.createElement("a");
    knoLink.href = `${DLT_ORIGIN}/${knoToPath(item.kno)}`;
    knoLink.target = "_blank";
    knoLink.rel = "noopener";
    const same_ego =
      state.session && knoOwner(item.kno) === state.session.ego;
    knoLink.textContent = same_ego
      ? item.kno.replace(/^K#[^/]+/, "")
      : item.kno.replace(/^K#/, "");
    const mxmz = icon_span("mxmz", "icn_ mxmz sz16");
    knoLink.appendChild(mxmz);
    kno.appendChild(knoLink);
    right.appendChild(kno);
    const knobR = document.createElement("span");
    knobR.className = "knob r";
    knobR.textContent = "}";
    const cbd = icon_span("cbd", "icn_ cbd sz16");
    knobR.appendChild(cbd);
    bind_knob_copy(knobR, item, name);
    right.appendChild(knobR);
    h1.appendChild(right);
    return h1;
  }

  function mini_button(isOut, position, item, wrap) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `${
      isOut ? "out icn_ btn_mns" : "in icn_ btn_pls"
    }`;
    button.appendChild(icon_svg(isOut ? "btn_mns" : "btn_pls"));
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggle_mini_relation(position, isOut, item, wrap);
    });
    return button;
  }

  function mini_link(id, href) {
    const link = document.createElement("a");
    link.className = "sgn_bg icn_ lkl_r";
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener";
    link.appendChild(icon_svg(id));
    return link;
  }

  async function toggle_mini_relation(position, isOut, item, wrap) {
    if (state.busy || !state.pageKno) return;
    hide_mini();
    const direction = position === "top" ? "bg" : "fg";
    if (isOut) {
      await unlink_relation(direction, item.kno);
    } else {
      if (state.busy) return;
      set_busy(true);
      try {
        await linkRelation(direction, item.kno, state.pageKno);
        set_busy(false);
      } catch (error) {
        set_busy(false);
        set_status_direction(
          direction,
          error && error.message ? error.message : String(error),
          true
        );
      }
    }
  }

  async function show_mini(chip, item, direction) {
    if (!state.visible || !chip.isConnected) return;
    hide_mini();
    state.previewKno = item.kno;

    const wrap = document.createElement("div");
    wrap.className = "po-mini-wrap";
    wrap.dataset.kno = item.kno;

    const mini = document.createElement("div");
    mini.className = "bln fg mini";

    const inFg = state.fg.some((one) => one.kno === item.kno);
    const inBg = state.bg.some((one) => one.kno === item.kno);
    mini.appendChild(mini_button(inBg, "top", item, wrap));
    mini.appendChild(
      mini_link("lkl_r", `${DLT_ORIGIN}/?bg=${knoToPath(item.kno)}`)
    );

    const mg = document.createElement("div");
    mg.className = "mg oln mini";
    mg.dataset.kno = item.kno;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "cnc";
    close.appendChild(icon_span("crs", "icn_ crs sz16"));
    close.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      hide_mini();
    });
    mg.appendChild(close);
    mg.appendChild(mini_title(item, null));

    const dln = document.createElement("div");
    dln.className = "dln";
    dln.textContent = "読み込み中…";
    mg.appendChild(dln);

    const bgMini = document.createElement("div");
    bgMini.className = "bg mini";
    bgMini.appendChild(mini_button(inFg, "bottom", item, wrap));
    bgMini.appendChild(
      mini_link("lkl_r", `${DLT_ORIGIN}/?fg=${knoToPath(item.kno)}`)
    );
    mg.appendChild(bgMini);

    mini.appendChild(mg);
    wrap.appendChild(mini);
    state.shadow.appendChild(wrap);
    state.els.mini = wrap;

    wrap.addEventListener("mouseenter", () => {
      if (state.previewHideTimer) {
        clearTimeout(state.previewHideTimer);
        state.previewHideTimer = null;
      }
    });
    wrap.addEventListener("mouseleave", () => {
      if (is_touch_mode()) return;
      schedule_mini_hide();
    });

    position_mini(wrap, chip, direction, state.previewMouseX);

    const info = await fetch_mini_info(item.kno);
    if (!wrap.isConnected || state.previewKno !== item.kno) return;

    const oldTitle = mg.querySelector(":scope > h1.ikon");
    if (oldTitle) {
      const newTitle = mini_title(item, info);
      oldTitle.replaceWith(newTitle);
    }
    dln.innerHTML = absolutize_html(info && info.dlnHtml);
    dln.hidden = !(info && info.dlnHtml);
    position_mini(wrap, chip, direction, state.previewMouseX);
  }

  function position_mini(wrap, chip, direction, mouseX) {
    const rect = chip.getBoundingClientRect();
    const margin = 8;
    // 公式ミニと同じく、カーソルの 32px 左に置く。
    let left =
      Number.isFinite(mouseX) && mouseX !== null
        ? mouseX - 32
        : rect.left - 8;
    if (left + 280 > window.innerWidth) {
      left -= left + 280 - window.innerWidth + 24;
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - 304));
    wrap.style.left = `${Math.round(left)}px`;
    wrap.style.bottom = "auto";
    if (direction === "fg") {
      wrap.style.top = `${Math.round(rect.bottom + 4)}px`;
      return;
    }

    // 下バーのチップでは、ミニの下側ボタンをチップの上に置く。
    // 内容の高さは取得後にも変わるため、都度測り直す。
    wrap.style.top = "0px";
    const wrapTop = wrap.getBoundingClientRect().top;
    const bgBar = wrap.querySelector(".bg.mini");
    const bgBottom = bgBar
      ? bgBar.getBoundingClientRect().bottom - wrapTop
      : 74;
    wrap.style.top = `${Math.max(
      margin,
      Math.round(rect.top - bgBottom - margin)
    )}px`;
  }

  // ---------------------------------------------------------------------
  // dlt_util custom hover (hover replacement).

  // ---------------------------------------------------------------------
  // Official draw-ball hover (same markup/CSS as the Delite outline).

  function find_draw_ball_article(doc, item) {
    const ego = state.session && state.session.ego;
    return Array.from(
      doc.querySelectorAll("article.mg.oln[data-kno]")
    ).find(
      (article) =>
        normalizeKno(article.getAttribute("data-kno"), ego) === item.kno
    );
  }

  function normalize_draw_ball_layout(ball, orientation) {
    const target = orientation === "btm" ? "btm" : "top";
    ball.classList.remove("top", "btm");
    ball.classList.add(target);

    const article = ball.querySelector(":scope > article.mg.oln");
    if (!article) return;
    const bg = article.querySelector(":scope > .bg");
    const outer = [...ball.childNodes].filter(
      (node) => node !== article
    );

    if (target === "top") {
      for (const node of outer) ball.insertBefore(node, article);
      if (bg) article.appendChild(bg);
    } else {
      for (const node of outer) ball.appendChild(node);
      if (bg) article.insertBefore(bg, article.firstChild);
    }
  }

  function rewrite_draw_ball_assets(ball) {
    ball.querySelectorAll("a[href]").forEach((anchor) => {
      const href = anchor.getAttribute("href") || "";
      if (href && !/^(?:https?:|mailto:|#)/i.test(href)) {
        try {
          anchor.setAttribute("href", new URL(href, DLT_ORIGIN).href);
        } catch (error) {
          // そのまま
        }
      }
      anchor.setAttribute("target", "_blank");
      anchor.setAttribute("rel", "noopener");
    });
    ball.querySelectorAll("img[src]").forEach((img) => {
      const src = img.getAttribute("src") || "";
      if (src && !/^(?:https?:|data:)/i.test(src)) {
        try {
          img.setAttribute("src", new URL(src, DLT_ORIGIN).href);
        } catch (error) {
          // そのまま
        }
      }
    });
    ball.querySelectorAll("use").forEach((use) => {
      const raw =
        use.getAttribute("href") ||
        use.getAttribute("xlink:href") ||
        "";
      const hash = raw.includes("#")
        ? raw.slice(raw.lastIndexOf("#"))
        : "";
      if (hash) {
        use.setAttribute("href", hash);
        use.removeAttribute("xlink:href");
      }
    });
  }

  async function fetch_draw_ball_page(path) {
    const separator = path.includes("?") ? "&" : "?";
    const response = await dltFetch(
      `${path}${separator}_=${TIMESTAMP()}`,
      { headers: { Accept: "text/html" } }
    );
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.text || "";
  }

  async function load_draw_ball_markup(
    item,
    direction,
    base,
    own = false
  ) {
    const view = direction === "bg" ? "fg" : "bg";
    const key = `${own ? "own" : "view"}:${view}:${base}:${item.kno}`;
    const cached = state.drawBallCache.get(key);
    if (cached && Date.now() - cached.ts < 30000) {
      return cached.html;
    }

    const basePath = own
      ? `/?fg=${knoToPath(item.kno)}`
      : `/?${view}=${knoToPath(base)}`;
    let fallback = !!own;
    let html = await fetch_draw_ball_page(basePath);
    let doc = new DOMParser().parseFromString(html, "text/html");
    let article = find_draw_ball_article(doc, item);

    if (!own) {
      for (let page = 2; page <= 5 && !article; page += 1) {
        const pageHtml = await fetch_draw_ball_page(
          `${basePath}&pn=${page}`
        );
        doc = new DOMParser().parseFromString(pageHtml, "text/html");
        article = find_draw_ball_article(doc, item);
      }
    }

    if (!article) {
      const ownPath = own
        ? `/${knoToPath(item.kno)}`
        : `/?${view}=${knoToPath(item.kno)}`;
      if (ownPath !== basePath) {
        const ownHtml = await fetch_draw_ball_page(ownPath);
        doc = new DOMParser().parseFromString(ownHtml, "text/html");
        article = find_draw_ball_article(doc, item);
        fallback = !!article;
      }
    }

    if (!article) throw new Error("輪郭の表示データが見つかりません");
    const ball = article.closest(".bln");
    if (!ball) throw new Error("輪郭の表示データが見つかりません");

    const clone = ball.cloneNode(true);
    if (fallback) {
      // ページの見出し輪郭としての見た目を外し、通常の吹き描きにする。
      clone.classList.remove("hng", "xpd");
    }
    clone
      .querySelectorAll(
        "script, style, .fixbl, nav.misc, iframe, object, embed"
      )
      .forEach((el) => el.remove());
    clone
      .querySelectorAll("article.mg.oln > .etc button.ed")
      .forEach((el) => el.remove());
    strip_unsafe_preview_attributes(clone);
    clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    // 前景を上、後景を下に統一する（後景チップのホバーも同じ向き）。
    normalize_draw_ball_layout(clone, "top");
    rewrite_draw_ball_assets(clone);
    const markup = clone.outerHTML;
    state.drawBallCache.set(key, { ts: Date.now(), html: markup });
    if (state.drawBallCache.size > 20) {
      const first = state.drawBallCache.keys().next().value;
      state.drawBallCache.delete(first);
    }
    return markup;
  }

  function bind_draw_ball_copy(layer) {
    const base = layer.dataset.item || layer.dataset.base || "";
    layer.querySelectorAll(".knob").forEach((knob) => {
      if (knob.dataset.poCopyBound) return;
      const chip = knob.closest(".oln.ikon");
      const heading = knob.closest(".ikon");
      const target = chip || heading;
      if (!target) return;
      const article = target.closest("article.mg.oln[data-kno]");
      const kno =
        (chip && chip.dataset.kno) ||
        (article && article.getAttribute("data-kno")) ||
        "";
      if (!kno) return;
      const knm = target.querySelector(".knm");
      const name = (
        (knm && (knm.getAttribute("data-src") || knm.textContent)) ||
        ""
      ).trim() || "あれ";
      const drag_context = chip
        ? {
            kno_fg: chip.closest(".bg") ? base : null,
            kno_bg: chip.closest(".bg") ? null : base,
          }
        : null;
      bind_knob_copy(knob, { kno, name }, name, drag_context);
      if (!chip && knm) {
        bind_name_drag(knm, name, kno, null);
        bind_name_copy(knm, name);
      }
      knob.dataset.poCopyBound = "1";
    });

    const heading = layer.querySelector("article.mg.oln > .ikon");
    const article =
      heading && heading.closest("article.mg.oln[data-kno]");
    if (!heading || !article) return;
    const headingName = heading.querySelector(".knm");
    if (headingName && !heading.dataset.poHeadingHoverBound) {
      heading.dataset.poHeadingHoverBound = "1";
      const bln = article.closest(".bln");
      const editTip =
        bln && bln.classList.contains("II")
          ? "Ctrl + ダブルクリックで描き方を見る"
          : "Ctrl + ダブルクリックで描き直す";
      headingName.addEventListener("mouseenter", () => {
        if (!settings.hover) return;
        add_hover_selection(headingName);
        show_hover_tip(headingName, editTip);
      });
      headingName.addEventListener("mouseleave", () => {
        remove_hover_selection(headingName);
        hide_hover_tip(headingName);
      });
    }

    const knoSign = heading.querySelector(".kno .sgn");
    const knoEl = heading.querySelector(".kno");
    const articleKno = article.getAttribute("data-kno") || "";
    if (headingName) {
      const headingLabel = (
        headingName.getAttribute("data-src") ||
        headingName.textContent ||
        ""
      ).trim();
      bind_name_copy(headingName, headingLabel);
    }
    if (knoSign && knoEl && articleKno && !knoSign.dataset.poKnoCopyBound) {
      knoSign.dataset.poKnoCopyBound = "1";
      knoSign.addEventListener("mouseenter", () => {
        if (!settings.hover) return;
        show_hover_tip(knoSign, "クリックでコピー");
      });
      knoSign.addEventListener("mouseleave", () => {
        hide_hover_tip(knoSign);
      });
      knoSign.addEventListener("click", (event) => {
        if (!settings.hover) return;
        event.preventDefault();
        event.stopPropagation();
        copy_text_to_clipboard(articleKno).then((ok) => {
          if (!settings.hover) return;
          if (ok) knoEl.classList.add("cpd");
          show_copy_tip(
            knoSign,
            ok ? "コピー完了" : "コピーできませんでした",
            !ok
          );
        });
      });
    }
  }

  function wire_draw_ball_chips(layer, parentItem, depth) {
    if (!parentItem) return;
    layer.querySelectorAll(".oln.ikon").forEach((chip) => {
      if (chip.dataset.poHoverBound) return;
      chip.dataset.poHoverBound = "1";
      const kno = chip.dataset.kno;
      if (!kno) return;
      const knm = chip.querySelector(".knm");
      const name = (
        (knm && (knm.getAttribute("data-src") || knm.textContent)) ||
        ""
      ).trim() || "あれ";
      const inBg = !!chip.closest(".bg");
      if (knm) {
        bind_name_drag(knm, name, kno, {
          kno_fg: inBg ? parentItem.kno : null,
          kno_bg: inBg ? null : parentItem.kno,
        });
        bind_name_copy(knm, name);
        knm.addEventListener("mouseenter", () => {
          if (!settings.hover) return;
          knm.classList.add("seld");
          chip.classList.add("mini_b");
        });
        knm.addEventListener("mouseleave", () => {
          knm.classList.remove("seld");
        });
      }
      let openTimer = null;
      chip.addEventListener("mouseenter", (event) => {
        event.stopPropagation();
        if (state.dragging || is_touch_mode()) return;
        cancel_draw_ball_child_hides_up_to(depth + 1);
        load_draw_ball_markup(
          { kno, name },
          inBg ? "bg" : "fg",
          parentItem.kno
        ).catch(() => {});
        if (openTimer) clearTimeout(openTimer);
        openTimer = setTimeout(() => {
          openTimer = null;
          if (
            !state.visible ||
            !chip.isConnected ||
            !chip.matches(":hover")
          ) {
            return;
          }
          show_draw_ball(
            chip,
            { kno, name },
            inBg ? "bg" : "fg",
            parentItem.kno,
            depth + 1
          );
        }, 400);
      });
      chip.addEventListener("mouseleave", () => {
        if (is_touch_mode()) return;
        if (openTimer) {
          clearTimeout(openTimer);
          openTimer = null;
        }
        schedule_draw_ball_child_hide(depth + 1);
      });
    });
  }

  async function resolve_description_link(link, name, owner) {
    const href = link.getAttribute("href") || "";
    if (!href) return null;
    try {
      const response = await dltFetch(href, {
        headers: { Accept: "text/html" },
      });
      const urlKno = knoFromHref(response.url);
      if (urlKno) return urlKno;
      const doc = new DOMParser().parseFromString(
        response.text || "",
        "text/html"
      );
      const matches = Array.from(
        doc.querySelectorAll("article.mg.oln[data-kno]")
      ).filter((el) => {
        const knm = el.querySelector(".ikon .knm");
        const articleName = (
          (knm && (knm.getAttribute("data-src") || knm.textContent)) ||
          ""
        ).trim();
        return articleName === name;
      });
      const preferred =
        matches.find(
          (el) =>
            knoOwner(
              normalizeKno(el.getAttribute("data-kno"), owner) || ""
            ) === owner
        ) || (matches.length === 1 ? matches[0] : null);
      if (preferred) {
        return normalizeKno(
          preferred.getAttribute("data-kno"),
          owner
        );
      }
    } catch (error) {
      // 解決できない場合は何もしない
    }
    return null;
  }

  function wire_draw_ball_description_links(layer, parentItem, depth) {
    if (!parentItem) return;
    const owner = knoOwner(parentItem.kno);
    layer
      .querySelectorAll(".dln a.oln, .dln a.oln_unk, .dln a[data-kno]")
      .forEach((link) => {
        if (link.dataset.poDescHoverBound) return;
        link.dataset.poDescHoverBound = "1";
        const rawKno = link.dataset.kno || "";
        const href = link.getAttribute("href") || "";
        const hrefKno = knoFromHref(href);
        const hrefOwner = knoOwnerFromHref(href);
        const textMatch = String(link.textContent || "").match(KNO_RE);
        const textRaw = textMatch ? textMatch[0] : "";
        const textHasOwner =
          !!textRaw && !textRaw.startsWith("K#/");
        const textKno = normalizeKno(textRaw, hrefOwner || owner);
        let knownKno = hrefKno;
        if (!knownKno) {
          if (rawKno && !rawKno.startsWith("K#/")) {
            knownKno = normalizeKno(rawKno, owner);
          } else if (textHasOwner) {
            knownKno = textKno;
          } else if (rawKno && hrefOwner) {
            knownKno = normalizeKno(rawKno, hrefOwner);
          } else {
            knownKno =
              normalizeKno(rawKno, owner) || textKno;
          }
        }
        const linkOwner =
          (knownKno && knoOwner(knownKno)) ||
          hrefOwner ||
          owner;
        const name = (
          (link.getAttribute("data-src") || link.textContent || "")
        ).trim() || "あれ";
        bind_name_drag(link, name, knownKno || "", null);
        let openTimer = null;

        const cancel_pending = () => {
          link._poDescHoverToken = null;
          if (openTimer) {
            clearTimeout(openTimer);
            openTimer = null;
          }
          link._poDescOpenTimer = null;
        };
        link._poCancelHover = cancel_pending;

        const show = (targetKno, fromTouch = false) => {
          if (!targetKno) return;
          if (!state.visible || !link.isConnected) return;
          if (!fromTouch && !link.matches(":hover")) return;
          link._poStatusShown = false;
          show_draw_ball(
            link,
            { kno: targetKno, name },
            "fg",
            targetKno,
            depth + 1,
            "below",
            true
          );
        };

        const open_hover = (fromTouch = false) => {
          cancel_draw_ball_child_hides_up_to(depth + 1);
          if (knownKno) {
            load_draw_ball_markup(
              { kno: knownKno, name },
              "fg",
              knownKno,
              true
            ).catch(() => {});
            if (fromTouch) {
              show(knownKno, true);
              return;
            }
            if (openTimer) clearTimeout(openTimer);
            openTimer = setTimeout(() => {
              openTimer = null;
              show(knownKno);
            }, 400);
            link._poDescOpenTimer = openTimer;
            return;
          }
          const started = Date.now();
          const token = {};
          link._poDescHoverToken = token;
          (async () => {
            let targetKno = null;
            let statusMessage = "";
            try {
              let searched = await searchByName(name, linkOwner);
              if (searched && searched.missing && linkOwner) {
                searched = await searchByName(name);
              }
              if (searched && searched.kno) {
                targetKno = searched.kno;
              } else if (searched && searched.multiple) {
                statusMessage = "複数描出あり";
              } else if (searched && searched.forbidden) {
                statusMessage = "権限なし";
              } else if (searched && searched.missing) {
                statusMessage = "描出なし";
              }
            } catch (error) {
              // 検索できない場合はHTML検索へ進む
            }
            if (link._poDescHoverToken !== token) return;
            if (statusMessage) {
              if (
                !state.visible ||
                !link.isConnected ||
                (!fromTouch && !link.matches(":hover"))
              ) {
                return;
              }
              link._poStatusShown = true;
              show_link_status(link, statusMessage);
              return;
            }
            if (!targetKno) {
              targetKno = await resolve_description_link(
                link,
                name,
                linkOwner
              );
            }
            if (link._poDescHoverToken !== token) return;
            if (targetKno) {
              load_draw_ball_markup(
                { kno: targetKno, name },
                "fg",
                targetKno,
                true
              ).catch(() => {});
            }
            if (fromTouch) {
              show(targetKno, true);
              return;
            }
            const remaining = Math.max(
              0,
              400 - (Date.now() - started)
            );
            if (openTimer) clearTimeout(openTimer);
            if (remaining > 0) {
              openTimer = setTimeout(() => {
                openTimer = null;
                if (link._poDescHoverToken !== token) return;
                show(targetKno);
              }, remaining);
              link._poDescOpenTimer = openTimer;
            } else {
              show(targetKno);
            }
          })();
        };
        link._poOpenHover = open_hover;

        link.addEventListener("mouseenter", (event) => {
          event.stopPropagation();
          if (state.dragging || is_touch_mode()) return;
          open_hover(false);
        });
        link.addEventListener("mouseleave", () => {
          if (is_touch_mode()) return;
          cancel_pending();
          schedule_draw_ball_child_hide(depth + 1);
        });
      });
  }

  function hydrate_draw_ball_icons(layer) {
    const ids = new Set();
    for (const match of String(state.iconSprite || "").matchAll(
      /id="([^"]+)"/g
    )) {
      ids.add(match[1]);
    }
    layer.querySelectorAll(".icn_").forEach((el) => {
      if (el.querySelector("svg")) return;
      const classes = [...el.classList];
      // 公式の展開ボタンは btn_mxmz の横長アイコンを使う。
      // mxmz クラスだけを先に拾うと 32x32 の別アイコンになる。
      let id = classes.includes("btn_mxmz")
        ? "btn_mxmz"
        : classes.find((name) => ids.has(name));
      if (!id && classes.includes("arw")) {
        id = classes.includes("top")
          ? "arw_top"
          : classes.includes("btm")
          ? "arw_btm"
          : "arw";
      }
      if (!id || !ids.has(id)) return;
      // ell は 64x32、btn_mxmz は 320x32 の横長アイコン。
      el.appendChild(
        icon_svg(
          id,
          id === "ell"
            ? "0 0 64 32"
            : id === "btn_mxmz"
            ? "0 0 320 32"
            : "0 0 32 32"
        )
      );
    });
  }

  function wire_draw_ball_fields(layer, item) {
    layer.querySelectorAll("input.drg_in").forEach((input) => {
      if (input.dataset.poFieldBound) return;
      input.dataset.poFieldBound = "1";
      const parent = input.parentElement;
      if (!parent) return;
      parent.style.position = "relative";
      const isBg = parent.classList.contains("bg");
      const sgn = parent.querySelector(":scope > .sgn_bg");

      const are = document.createElement("button");
      are.type = "button";
      are.className = "po-are-btn";
      are.textContent = "あれ";
      are.hidden = true;
      are.title = isBg
        ? "無名無描写輪郭を後景に引き入れる"
        : "無名無描写輪郭を前景に引き入れる";
      are.addEventListener("mousedown", (event) => {
        event.preventDefault();
      });
      are.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        add_draw_ball_nameless(
          layer,
          item,
          isBg ? "bg" : "fg"
        );
      });
      parent.appendChild(are);

      const update_are = () => {
        const visible = getComputedStyle(input).display !== "none";
        are.hidden = !visible;
        if (!visible) return;
        const inputRect = input.getBoundingClientRect();
        const parentRect = parent.getBoundingClientRect();
        const parentStyle = getComputedStyle(parent);
        const borderLeft =
          parseFloat(parentStyle.borderLeftWidth) || 0;
        const borderTop =
          parseFloat(parentStyle.borderTopWidth) || 0;
        const width = are.offsetWidth || 38;
        const height = are.offsetHeight || 26;
        const gap = Math.max(0, (inputRect.height - height) / 2);
        are.style.left = `${Math.round(
          Math.max(
            0,
            inputRect.right -
              parentRect.left -
              borderLeft -
              width -
              gap
          )
        )}px`;
        are.style.top = `${Math.round(
          inputRect.top - parentRect.top - borderTop + gap
        )}px`;
      };

      const show = () => {
        input.style.display = "inline-block";
        input.classList.add("shw");
        update_are();
        setTimeout(update_are, 0);
        try {
          input.focus({ preventScroll: true });
        } catch (error) {
          input.focus();
        }
      };
      if (sgn) {
        sgn.addEventListener("mouseenter", () => {
          if (is_touch_mode()) return;
          show();
        });
        // スマホでは公式UIと同じく、リンクアイコンの1回目のタップで
        // 隣の引き入れ欄を開く。表示済みなら通常のリンク移動に任せる。
        sgn.addEventListener("click", (event) => {
          if (!is_touch_mode()) return;
          const shown = getComputedStyle(input).display !== "none";
          if (!shown) {
            event.preventDefault();
            event.stopPropagation();
            input.classList.add("lck");
            show();
            return;
          }
          // 欄が表示済みなら、公式UIと同じく現在のタブでリンク先へ移動する。
          const href = sgn.getAttribute("href");
          if (href) {
            event.preventDefault();
            event.stopPropagation();
            location.assign(href);
          }
        });
      }
      if (typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(update_are);
        observer.observe(input);
      }
      input.addEventListener(
        "pointerdown",
        (event) => {
          input._poPointerType = event.pointerType || "";
          input._poWasFocusedAtTouch = input.matches(":focus");
        },
        { capture: true }
      );
      input.addEventListener("click", (event) => {
        if (state.customHoverBusy || !settings.enabled) return;
        const value = input.value.trim();
        if (!value) {
          event.preventDefault();
          event.stopPropagation();
          if (input.classList.contains("lck")) {
            input.classList.remove("lck");
            return;
          }
          hide_draw_ball_field(layer, isBg ? "bg" : "fg");
          return;
        }
        const pointer = input._poPointerType || "";
        const from_touch =
          pointer === "touch" || (pointer === "" && is_touch_mode());
        if (from_touch && !input._poWasFocusedAtTouch) {
          // スマホの1回目のタップはフォーカスだけを行う。
          event.stopPropagation();
          try {
            input.focus({ preventScroll: true });
          } catch (error) {
            input.focus();
          }
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        add_draw_ball_relation(
          layer,
          item,
          isBg ? "bg" : "fg",
          value
        );
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          hide_draw_ball_field(layer, isBg ? "bg" : "fg");
          return;
        }
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        input.classList.remove("lck");
        add_draw_ball_relation(
          layer,
          item,
          isBg ? "bg" : "fg",
          input.value
        );
      });

      const direction = isBg ? "bg" : "fg";
      for (const target of [input, parent]) {
        target.addEventListener("dragover", (event) => {
          if (!settings.enabled || state.customHoverBusy) return;
          const source = event.target;
          if (
            source instanceof Element &&
            source !== input &&
            source.closest(".dln, .ikon")
          ) {
            return;
          }
          event.preventDefault();
          if (event.dataTransfer) {
            event.dataTransfer.dropEffect = "copy";
          }
          parent.classList.add("hl");
        });
        target.addEventListener("dragleave", (event) => {
          if (
            !event.relatedTarget ||
            !parent.contains(event.relatedTarget)
          ) {
            parent.classList.remove("hl");
          }
        });
        target.addEventListener("drop", (event) => {
          const source = event.target;
          if (
            source instanceof Element &&
            source !== input &&
            source.closest(".dln, .ikon")
          ) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          parent.classList.remove("hl");
          if (!settings.enabled || state.customHoverBusy) return;
          const text = drop_text(event.dataTransfer);
          if (!text) return;
          add_draw_ball_relation(layer, item, direction, text);
        });
      }
    });
  }

  function set_draw_ball_busy(layer, busy, disableInputs = true) {
    state.customHoverBusy = !!busy;
    if (!layer) return;
    layer.classList.toggle("po-draw-ball-busy", !!busy);
    if (!disableInputs) return;
    layer.querySelectorAll("input.drg_in").forEach((input) => {
      input.disabled = !!busy;
    });
  }

  function set_draw_ball_field_busy(input, busy) {
    if (!input) return;
    if (busy) {
      input.setAttribute("aria-busy", "true");
      input.style.opacity = "0.6";
    } else {
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
    }
  }

  function set_draw_ball_status(layer, message, isError = false) {
    if (message) {
      set_status(message, isError, isError ? 6000 : 3000);
    }
    if (!layer || !layer.isConnected) return;
    let status = layer.querySelector(".po-draw-ball-status");
    if (!status) {
      status = document.createElement("div");
      status.className = "po-draw-ball-status";
      layer.appendChild(status);
    }
    status.textContent = message || "";
    status.classList.toggle("is-error", !!isError);
  }

  function setup_draw_ball_description(layer) {
    if (!layer) return;
    const dln = layer.querySelector("article.mg.oln > .dln, .dln");
    if (!dln) return;
    const top = dln.querySelector(":scope > .shdw.top");
    const bottom = dln.querySelector(":scope > .shdw.btm");
    if (!bottom) return;
    const button = bottom.querySelector("button.mxmz, button.mnmz");
    if (!button) return;

    // 吹き描きを開いた直後は、公式と同じく折りたたんだ状態にする。
    dln.classList.remove("xpd", "shk");
    button.classList.remove("mnmz");
    button.classList.add("mxmz");
    button.setAttribute("aria-label", "描写を展開");
    button.setAttribute("aria-expanded", "false");
    if (top) {
      top.style.display = "none";
      // 以前の実装で上部に作った折りたたみボタンを除去する。
      top.querySelectorAll("button").forEach((el) => el.remove());
    }
    bottom.classList.add("hid");

    const is_scrollable = () =>
      dln.scrollHeight > dln.clientHeight + 14;
    const is_at_bottom = () =>
      dln.clientHeight + dln.scrollTop + 1 >= dln.scrollHeight;
    const is_expanded = () => dln.classList.contains("xpd");

    const update_shadow = () => {
      if (!dln.isConnected) return;
      const scrollable = is_scrollable();
      if (scrollable) {
        dln.style.paddingBottom = "24px";
      }
      if (top) {
        top.style.display = dln.scrollTop > 0 ? "block" : "none";
      }
      // 公式と同じく、展開中もボタンは下部に残す。
      const show_bottom = scrollable || is_expanded();
      bottom.style.display = show_bottom ? "block" : "none";
      button.style.display = show_bottom ? "block" : "none";
      const show_gradient = scrollable && !is_at_bottom();
      bottom.classList.toggle("hid", !show_gradient);
      button.style.opacity = show_gradient ? "0.5" : "0.2";
    };

    const finish_toggle = () => {
      update_shadow();
      const expanded = is_expanded();
      button.classList.toggle("mxmz", !expanded);
      button.classList.toggle("mnmz", expanded);
      button.setAttribute(
        "aria-label",
        expanded ? "描写を折りたたむ" : "描写を展開"
      );
      button.setAttribute("aria-expanded", expanded ? "true" : "false");
      position_draw_ball(
        layer,
        layer._poChip,
        layer._poPlacement,
        layer._poAnchorRect
      );
    };

    const collapse = (event) => {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      dln.classList.remove("xpd");
      dln.classList.add("shk");
      if (top) top.style.display = "none";
      bottom.classList.add("hid");
      setTimeout(finish_toggle, 100);
    };

    const expand = (event) => {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      dln.classList.remove("shk");
      dln.classList.add("xpd");
      dln.scrollTop = 0;
      if (top) top.style.display = "none";
      bottom.classList.add("hid");
      setTimeout(finish_toggle, 100);
    };

    button.addEventListener("click", (event) => {
      if (button.classList.contains("mnmz")) {
        collapse(event);
      } else {
        expand(event);
      }
    });

    dln.addEventListener("scroll", update_shadow);
    update_shadow();

    // 画像などで高さが変わった場合も、影とボタンの状態を更新する。
    if (dln._poDescResizeObserver) {
      dln._poDescResizeObserver.disconnect();
    }
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        if (!dln.isConnected) {
          observer.disconnect();
          return;
        }
        update_shadow();
      });
      observer.observe(dln);
      dln._poDescResizeObserver = observer;
    }
  }

  async function reload_draw_ball(layer, item) {
    const base = layer.dataset.base;
    const direction = layer.dataset.direction;
    state.drawBallCache.clear();
    const markup = await load_draw_ball_markup(
      item,
      direction,
      base,
      !!layer._poOwn
    );
    if (!layer.isConnected) return;
    layer.innerHTML = markup;
    hydrate_draw_ball_icons(layer);
    bind_draw_ball_copy(layer);
    wire_draw_ball_fields(layer, item);
    wire_draw_ball_relation_buttons(layer, item);
    wire_draw_ball_chips(layer, item, layer._poDepth || 0);
    wire_draw_ball_description_links(
      layer,
      item,
      layer._poDepth || 0
    );
    setup_draw_ball_description(layer);
    position_draw_ball(
      layer,
      layer._poChip,
      layer._poPlacement,
      layer._poAnchorRect
    );
  }

  function wire_draw_ball_relation_buttons(layer, item) {
    if (!layer || !item || !item.kno) return;
    layer.querySelectorAll("button.drg").forEach((button) => {
      if (button.dataset.poDrgBound) return;
      button.dataset.poDrgBound = "1";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggle_draw_ball_relation(layer, item, button).catch((error) => {
          set_draw_ball_status(
            layer,
            error && error.message ? error.message : String(error),
            true
          );
        });
      });
    });
  }

  async function toggle_draw_ball_relation(layer, item, button) {
    if (state.customHoverBusy || !settings.enabled) return;
    const base = layer && layer.dataset.base;
    if (!base || !item || !item.kno || base === item.kno) return;

    // 公式の吹き描き内ボタンと同じ向きで、基準輪郭とホバー中の
    // 輪郭の関係を引き入れ／引き外しする。
    const in_bg = !!button.closest(".bg");
    const fg = in_bg ? item.kno : base;
    const bg = in_bg ? base : item.kno;
    const is_out = button.classList.contains("out");
    const depth = Number(layer._poDepth || 0);

    state.customHoverBusy = true;
    button.disabled = true;
    try {
      await post_relation(fg, bg, is_out);
      state.drawBallCache.clear();
      try {
        await refreshRelations();
      } catch (error) {
        // 一覧を更新できなくても吹き描きは閉じる
      }
      const parent =
        depth > 0
          ? state.drawBallLayers.find(
              (record) => record.depth === depth - 1
            )
          : null;
      close_draw_ball_from(depth, true);
      if (parent && parent.layer && parent.layer.isConnected) {
        try {
          await reload_draw_ball(parent.layer, parent.item);
        } catch (error) {
          // 親の吹き描きを更新できなくても処理は完了している
        }
      }
    } catch (error) {
      button.disabled = false;
      set_draw_ball_status(
        layer,
        error && error.message ? error.message : String(error),
        true
      );
    } finally {
      state.customHoverBusy = false;
    }
  }

  function draw_ball_field_input(layer, zone) {
    if (!layer) return null;
    return (
      Array.from(layer.querySelectorAll("input.drg_in")).find(
        (one) => (one.closest(".bg") ? "bg" : "fg") === zone
      ) || null
    );
  }

  function focus_draw_ball_input(input) {
    if (!input) return;
    const apply = () => {
      if (!input.isConnected || input.disabled) return;
      if (getComputedStyle(input).display === "none") return;
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus();
      }
    };
    apply();
    setTimeout(apply, 0);
    setTimeout(apply, 60);
  }

  function show_draw_ball_field(layer, zone, value) {
    const input = draw_ball_field_input(layer, zone);
    if (!input) return;
    input.value = value || "";
    input.style.display = "inline-block";
    input.classList.add("shw");
    input.classList.remove("lck");
    focus_draw_ball_input(input);
  }

  function hide_draw_ball_field(layer, zone) {
    const input = draw_ball_field_input(layer, zone);
    if (!input) return;
    input.value = "";
    input.style.display = "none";
    input.classList.remove("shw", "lck");
    input.blur();
  }

  async function add_draw_ball_nameless(layer, item, zone) {
    if (state.customHoverBusy || !settings.enabled) return;
    if (!settings.are_button || !settings.nameless) {
      return;
    }
    set_draw_ball_busy(layer, true);
    set_draw_ball_status(layer, "");
    try {
      const target = await createNamelessTarget();
      if (zone === "fg") {
        await post_relation(target.kno, item.kno, false);
      } else {
        await post_relation(item.kno, target.kno, false);
      }
      state.drawBallCache.clear();
      set_draw_ball_busy(layer, false);
      await reload_draw_ball(layer, item);
    } catch (error) {
      set_draw_ball_busy(layer, false);
      set_draw_ball_status(
        layer,
        error && error.message ? error.message : String(error),
        true
      );
    }
  }

  async function add_draw_ball_relation(layer, item, zone, raw) {
    if (state.customHoverBusy || !settings.enabled) return;
    const currentInput = draw_ball_field_input(layer, zone);
    const value = String(
      raw != null ? raw : currentInput ? currentInput.value : ""
    ).trim();
    if (!value) {
      hide_draw_ball_field(layer, zone);
      return;
    }

    // 公式の吹き描き内の欄と同じく、処理中も入力欄を無効化せず、
    // フォーカスとスマホのキーボードを維持する。
    set_draw_ball_busy(layer, true, false);
    set_draw_ball_field_busy(currentInput, true);
    set_draw_ball_status(layer, "");
    const session = await getSession().catch(() => null);
    const ego = session && session.ego;
    const directKnos = extract_drop_knos(value);

    // 「前景・後景の欄に文字列で引き入れ」がオフのときは、名前を
    // 公式UIと同じ検索・新規描出画面へ回し、輪符だけをその場で
    // 引き入れる。輪符が含まれる場合は、公式と同じく輪符を優先する。
    if (!settings.link_field) {
      if (directKnos.length === 0) {
        // 公式の欄と同じく、外側の括弧を削らずに入力値をそのまま
        // 検索画面へ渡す。{A}{B} のような複数名もサイト側の扱いに任せる。
        const name = value;
        if (open_delite_field_search(zone, name, item.kno)) {
          hide_draw_ball_field(layer, zone);
          set_draw_ball_busy(layer, false, false);
          set_draw_ball_field_busy(currentInput, false);
        } else {
          set_draw_ball_busy(layer, false, false);
          set_draw_ball_field_busy(currentInput, false);
          set_draw_ball_status(
            layer,
            "検索・新規描出画面を開けませんでした",
            true
          );
        }
        return;
      }

      try {
        const errors = [];
        for (const kno of directKnos) {
          if (settings.prevent_self && kno === item.kno) continue;
          try {
            if (zone === "fg") {
              await post_relation(kno, item.kno, false);
            } else {
              await post_relation(item.kno, kno, false);
            }
          } catch (error) {
            errors.push(error);
          }
        }
        state.drawBallCache.clear();
        set_draw_ball_busy(layer, false, false);
        set_draw_ball_field_busy(currentInput, false);
        await reload_draw_ball(layer, item);
        show_draw_ball_field(layer, zone, "");
        if (errors.length > 0) {
          set_draw_ball_status(
            layer,
            errors[0] && errors[0].message
              ? errors[0].message
              : String(errors[0]),
            true
          );
        }
      } catch (error) {
        set_draw_ball_busy(layer, false, false);
        set_draw_ball_field_busy(currentInput, false);
        show_draw_ball_field(layer, zone, value);
        set_draw_ball_status(
          layer,
          error && error.message ? error.message : String(error),
          true
        );
      }
      return;
    }

    // 自動引き入れがオンのときは、拡張機能を有効化したデライトの欄と
    // 同じように、名前と輪符をまとめて解決する。解決できた分だけを
    // 引き入れ、複数描出あり・取得できなかった分は欄に残す。
    const entries = parse_outline_field_entries(value, ego);
    if (entries.length === 0) {
      set_draw_ball_busy(layer, false, false);
      set_draw_ball_field_busy(currentInput, false);
      set_draw_ball_status(layer, "輪郭名または知番を入力してください", true);
      return;
    }

    try {
      const { resolved, ambiguous, failed } =
        await resolve_outline_field_entries(entries);
      const filtered = filter_self_outline_entries(resolved, item.kno);
      const errors = [];
      for (const entry of filtered) {
        try {
          if (zone === "fg") {
            await post_relation(entry.kno, item.kno, false);
          } else {
            await post_relation(item.kno, entry.kno, false);
          }
        } catch (error) {
          errors.push(error);
        }
      }
      const remaining = format_remaining_field_entries(entries, [
        ...ambiguous,
        ...failed,
      ]);
      state.drawBallCache.clear();
      set_draw_ball_busy(layer, false, false);
      set_draw_ball_field_busy(currentInput, false);
      if (filtered.length > 0) {
        await reload_draw_ball(layer, item);
      }
      show_draw_ball_field(layer, zone, remaining);
      if (ambiguous.length > 0) {
        set_draw_ball_status(layer, "複数描出あり", true);
      } else if (failed.length > 0) {
        set_draw_ball_status(
          layer,
          `輪郭「${
            failed[0].name || failed[0].raw || failed[0].kno
          }」を取得できませんでした`,
          true
        );
      } else if (errors.length > 0) {
        set_draw_ball_status(
          layer,
          errors[0] && errors[0].message
            ? errors[0].message
            : String(errors[0]),
          true
        );
      }
    } catch (error) {
      set_draw_ball_busy(layer, false, false);
      set_draw_ball_field_busy(currentInput, false);
      show_draw_ball_field(layer, zone, value);
      set_draw_ball_status(
        layer,
        error && error.message ? error.message : String(error),
        true
      );
    }
  }

  function position_draw_ball(layer, chip, placement, anchorRect) {
    if (!layer) return;
    const rect =
      anchorRect ||
      (chip && chip.isConnected ? chip.getBoundingClientRect() : null);
    if (!rect) return;
    const scroll_top = layer.scrollTop;
    const margin = 8;
    const width = layer.offsetWidth || 660;

    layer.style.maxHeight = "none";
    const naturalHeight = layer.offsetHeight;

    let left = rect.left;
    if (left + width > window.innerWidth - margin) {
      left = window.innerWidth - width - margin;
    }
    left = Math.max(margin, left);

    const aboveAvailable = rect.top - margin - 6;
    const belowTop = rect.bottom + 6;
    const belowAvailable =
      window.innerHeight - belowTop - margin;

    const placeAbove = () => {
      const maxHeight = Math.min(860, aboveAvailable);
      layer.style.maxHeight = `${maxHeight}px`;
      const height = Math.min(naturalHeight, maxHeight);
      return rect.top - height - 6;
    };
    const placeBelow = () => {
      layer.style.maxHeight = `${Math.min(860, belowAvailable)}px`;
      return belowTop;
    };

    let top;
    if (placement === "above" && aboveAvailable >= 120) {
      top = placeAbove();
    } else if (placement === "below" && belowAvailable >= 120) {
      top = placeBelow();
    } else if (aboveAvailable >= 120) {
      top = placeAbove();
    } else if (belowAvailable >= 120) {
      top = placeBelow();
    } else {
      top = margin;
      layer.style.maxHeight = `${Math.max(
        160,
        window.innerHeight - margin * 2
      )}px`;
    }
    top = Math.max(margin, top);
    layer.style.left = `${Math.round(left)}px`;
    layer.style.top = `${Math.round(top)}px`;
    if (layer.scrollTop !== scroll_top) {
      layer.scrollTop = scroll_top;
    }
  }

  async function show_draw_ball(
    chip,
    item,
    direction,
    baseOverride = null,
    depth = 0,
    placement = null,
    own = false
  ) {
    if (!state.visible || state.dragging || !chip || !chip.isConnected) {
      return;
    }
    const base = baseOverride || state.pageKno;
    if (!base) return;
    const anchorRect = chip.getBoundingClientRect();
    if (depth === 0) {
      hide_mini();
    } else {
      if (state.previewHideTimer) {
        clearTimeout(state.previewHideTimer);
        state.previewHideTimer = null;
      }
      close_draw_ball_from(depth, true);
    }
    state.previewKno = item.kno;

    const layer = document.createElement("div");
    layer.className = "po-draw-ball";
    layer.dataset.base = base;
    layer.dataset.direction = direction;
    layer.dataset.item = item.kno;
    layer.style.zIndex = String(10 + depth);
    layer._poChip = chip;
    layer._poDepth = depth;
    layer._poPlacement =
      placement || (direction === "fg" ? "above" : "below");
    layer._poOwn = !!own;
    layer._poAnchorRect = anchorRect;
    const loading = document.createElement("div");
    loading.className = "po-draw-ball-ldg";
    loading.textContent = "読み込み中…";
    layer.appendChild(loading);
    state.shadow.appendChild(layer);
    state.drawBallLayers.push({
      layer,
      depth,
      chip,
      item,
      direction,
      base,
    });
    state.customHover = layer;
    state.customHoverBusy = false;
    chip.classList.add("mini_b", "dlt-util-hl");

    layer.addEventListener("mouseenter", () => {
      if (state.previewHideTimer) {
        clearTimeout(state.previewHideTimer);
        state.previewHideTimer = null;
      }
      cancel_draw_ball_child_hides_up_to(depth);
    });
    layer.addEventListener("mouseleave", () => {
      if (is_touch_mode()) return;
      if (depth === 0) {
        schedule_mini_hide();
      } else {
        schedule_draw_ball_child_hide(depth);
      }
    });
    layer.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (depth === 0) {
          hide_custom_hover();
        } else {
          close_draw_ball_from(depth, true);
        }
      }
    });

    position_draw_ball(
      layer,
      chip,
      layer._poPlacement,
      anchorRect
    );

    try {
      const markup = await load_draw_ball_markup(
        item,
        direction,
        base,
        own
      );
      if (!layer.isConnected) return;
      layer.innerHTML = markup;
      hydrate_draw_ball_icons(layer);
      bind_draw_ball_copy(layer);
      wire_draw_ball_fields(layer, item);
      wire_draw_ball_relation_buttons(layer, item);
      wire_draw_ball_chips(layer, item, depth);
      wire_draw_ball_description_links(layer, item, depth);
      setup_draw_ball_description(layer);
      position_draw_ball(
        layer,
        chip,
        layer._poPlacement,
        anchorRect
      );
    } catch (error) {
      if (layer.isConnected) {
        close_draw_ball_from(depth, true);
      }
      if (chip && chip.isConnected) {
        show_copy_tip(chip, "読み込めませんでした", true, 2500);
      }
    }
  }

  // ---------------------------------------------------------------------
  // Show / hide.

  function notify_overlay_visibility() {
    try {
      chrome.runtime.sendMessage(
        {
          type: "dlt-page-outline:visibility",
          visible: state.visible,
        },
        () => {
          void chrome.runtime.lastError;
        }
      );
    } catch (error) {
      // ツールバーの表示状態を更新できなくても動作は続ける
    }
  }

  function check_page_url_change() {
    if (!state.visible || !state.pageUrl) return;
    const next = currentPageUrl();
    if (state.pageUrl === next) return;
    // SPAの画面遷移では、前のページの輪郭表示をそのまま残さない。
    state.drawBallCache.clear();
    state.previewCache.clear();
    hide_overlay();
  }

  function start_page_url_watch() {
    if (state.pageUrlTimer) return;
    state.pageUrlTimer = setInterval(check_page_url_change, 500);
    if (typeof state.pageUrlTimer.unref === "function") {
      state.pageUrlTimer.unref();
    }
  }

  function stop_page_url_watch() {
    if (!state.pageUrlTimer) return;
    clearInterval(state.pageUrlTimer);
    state.pageUrlTimer = null;
  }

  function refresh_relations_on_focus() {
    if (!state.visible || !state.pageKno || document.hidden) return;
    const now = Date.now();
    if (now - state.lastRelationsRefreshAt < 2000) return;
    state.drawBallCache.clear();
    state.previewCache.clear();
    refreshRelations().catch(() => {});
  }

  async function show_overlay() {
    await loadSettings();
    if (!settings.enabled) {
      throw new Error("自動処理がオフです");
    }
    if (!settings.page_outline) {
      throw new Error("ページ輪郭機能はオフです");
    }
    const had_host = !!state.host;
    await load_official_assets();
    resetPageStateIfUrlChanged();
    create_overlay();
    state.visible = true;
    state.host.hidden = false;
    state.host.style.display = "block";
    notify_overlay_visibility();
    render();
    start_page_url_watch();
    // 2回目以降の表示では、Delite 側で変更されたテーマも取り直す。
    sync_delite_theme(had_host).catch(() => {});
    // 表示ボタンを押した時点でページ輪郭を検索し、無ければ描出する。
    // 既存のページ輪郭でも関係一覧は最新化する。
    ensurePageOutline().catch(() => {});
  }

  function hide_overlay() {
    state.visible = false;
    stop_page_url_watch();
    notify_overlay_visibility();
    if (state.host) {
      state.host.hidden = true;
      state.host.style.display = "none";
    }
    hide_mini();
    if (state.copyTipTimer) {
      clearTimeout(state.copyTipTimer);
      state.copyTipTimer = null;
    }
    if (state.copyTipEl) {
      state.copyTipEl.hidden = true;
    }
    if (state.statusTimer) {
      clearTimeout(state.statusTimer);
      state.statusTimer = null;
    }
    for (const direction of ["fg", "bg"]) {
      close_field(direction, false);
      state.fieldOpen[direction] = false;
    }
  }

  async function toggle_overlay() {
    if (state.visible) {
      hide_overlay();
      return;
    }
    await show_overlay();
  }

  function public_state() {
    return {
      visible: state.visible,
      pageKno: state.pageKno,
      pageName: state.pageName || currentPageName(),
      fgCount: state.fgCount,
      bgCount: state.bgCount,
      busy: state.busy,
      enabled: settings.enabled,
    };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "dlt-page-outline:state") {
      sendResponse(public_state());
      return;
    }
    if (message.type === "dlt-page-outline:toggle") {
      toggle_overlay()
        .then(() => sendResponse(public_state()))
        .catch((error) => {
          sendResponse({
            error: error && error.message ? error.message : String(error),
          });
        });
      return true;
    }
    if (message.type === "dlt-page-outline:show") {
      const alreadyVisible = state.visible;
      (alreadyVisible ? Promise.resolve() : show_overlay())
        .then(() => sendResponse(public_state()))
        .catch((error) => {
          sendResponse({
            error: error && error.message ? error.message : String(error),
          });
        });
      return true;
    }
    if (message.type === "dlt-page-outline:hide") {
      hide_overlay();
      sendResponse(public_state());
      return;
    }
    if (message.type === "dlt-page-outline:settings") {
      loadSettings().then(() => sendResponse(public_state()));
      return true;
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    let changed = false;
    for (const key of Object.values(SETTING_KEYS)) {
      if (Object.prototype.hasOwnProperty.call(changes, key)) {
        changed = true;
      }
    }
    if (!changed) return;
    loadSettings();
  });

  window.addEventListener("popstate", check_page_url_change);
  window.addEventListener("focus", () => {
    refresh_relations_on_focus();
    if (state.visible) sync_delite_theme(true).catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    refresh_relations_on_focus();
    if (state.visible && !document.hidden) {
      sync_delite_theme(true).catch(() => {});
    }
  });

  window.addEventListener("pagehide", () => {
    stop_page_url_watch();
    hide_mini();
  });
  window.addEventListener("pageshow", () => {
    if (state.visible) start_page_url_watch();
  });
})();
