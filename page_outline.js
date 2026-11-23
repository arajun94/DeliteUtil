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
  if (document.getElementById(HOST_ID)) return;
  const KNO_RE =
    /K#(?:[0-9A-Z]{1,4})?\/[0-9A-Z]{4}(?:-[0-9A-Z]{4})?/i;
  const TIMESTAMP = () => String(Date.now());

  const SETTING_KEYS = {
    enabled: "dltUtilEnabled",
    link_field: "dltUtilLinkField",
    are_button: "dltUtilAreButton",
    nameless: "dltUtilNameless",
    hover: "dltUtilHover",
    prevent_self: "dltUtilPreventSelf",
    page_public: "dltUtilPagePublic",
  };
  const SETTING_DEFAULTS = {
    [SETTING_KEYS.enabled]: true,
    [SETTING_KEYS.link_field]: true,
    [SETTING_KEYS.are_button]: true,
    [SETTING_KEYS.nameless]: true,
    [SETTING_KEYS.hover]: true,
    [SETTING_KEYS.prevent_self]: true,
    [SETTING_KEYS.page_public]: false,
  };

  const settings = {
    enabled: true,
    link_field: true,
    are_button: true,
    nameless: true,
    hover: true,
    prevent_self: true,
    page_public: false,
  };

  const state = {
    visible: false,
    busy: false,
    host: null,
    shadow: null,
    els: null,
    session: null,
    session_promise: null,
    pageKno: null,
    pageName: "",
    pageUrl: null,
    pageStatus: "",
    pageLookupStarted: false,
    pageLookupPromise: null,
    pagePromise: null,
    fg: [],
    bg: [],
    barStatus: { fg: "", bg: "" },
    barStatusError: { fg: false, bg: false },
    fieldOpen: { fg: false, bg: false },
    previewTimer: null,
    previewHideTimer: null,
    previewEl: null,
    previewKno: null,
    toastTimer: null,
    previewCache: new Map(),
  };

  // ---------------------------------------------------------------------
  // Chrome API helpers

  function runtimeMessage(message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          const error = chrome.runtime.lastError;
          if (error) {
            reject(new Error(error.message));
          } else {
            resolve(response);
          }
        });
      } catch (error) {
        reject(error);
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

  function storageSet(values) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(values, () => resolve());
      } catch (error) {
        resolve();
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
    settings.prevent_self = data[SETTING_KEYS.prevent_self] !== false;
    settings.page_public = data[SETTING_KEYS.page_public] === true;
  }

  async function loadSettings() {
    const values = await storageGet(SETTING_DEFAULTS);
    readSettings(values);
    if (!settings.enabled && state.visible) {
      hideOverlay();
    } else if (state.visible) {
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
    if (!state.host) return;
    if (theme === "dark" || theme === "light") {
      state.host.dataset.dliteTheme = theme;
    } else {
      delete state.host.dataset.dliteTheme;
    }
  }

  function normalizeEgo(raw) {
    if (!raw) return "";
    const match = String(raw).match(/K#[0-9A-Z]+/i);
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

  function currentPageTitle() {
    return (document.title || "").trim().slice(0, 480);
  }

  function currentPageUrl() {
    return location.href;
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

  async function getSession() {
    if (state.session) return state.session;
    if (state.session_promise) return state.session_promise;

    state.session_promise = (async () => {
      const response = await dltFetch(
        `/?kw=%26&_=${TIMESTAMP()}`,
        { headers: { Accept: "text/html" } }
      );
      const doc = new DOMParser().parseFromString(
        response.text || "",
        "text/html"
      );
      const bodyClass =
        (doc.body && doc.body.className) || "";
      const theme = /(?:^|\s)drk(?:\s|$)/.test(bodyClass)
        ? "dark"
        : "light";
      applyDeliteTheme(theme);
      const egoEl =
        doc.querySelector("#ego") || doc.querySelector("address.ego");
      const raw =
        (egoEl && egoEl.getAttribute("data-kno")) ||
        (egoEl && egoEl.textContent) ||
        "";
      const ego = normalizeEgo(raw);
      if (!ego) {
        throw new Error("デライトにログインしてください");
      }
      state.session = { ego, theme };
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

  async function fetchListByKeyword(keyword, page = 1) {
    const pn = page > 1 ? `&pn=${page}` : "";
    const query = `/?kw=%26${encodeURIComponent(
      keyword
    )}${pn}&ls&_=${TIMESTAMP()}`;
    const response = await dltFetch(query, {
      headers: { Accept: "text/html" },
    });
    if (response.status < 200 || response.status >= 400) return [];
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

  async function searchByName(name) {
    const response = await dltFetch(
      `/?kw=%26${encodeURIComponent(
        name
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
    const response = await dltFetch(
      `/${knoToPath(kno)}?${direction}&_=${TIMESTAMP()}`,
      { headers: { Accept: "application/json" } }
    );
    if (response.status < 200 || response.status >= 300) {
      return { cnt: 0, oln: [] };
    }
    try {
      const data = JSON.parse(response.text || "{}");
      const oln = Array.isArray(data.oln) ? data.oln : [];
      const ego = state.session && state.session.ego;
      const hasSelf = oln.some(
        (one) => normalizeKno(one && one.kno, ego) === kno
      );
      return {
        cnt: Math.max(0, (Number(data.cnt) || 0) - (hasSelf ? 1 : 0)),
        oln,
      };
    } catch (error) {
      return { cnt: 0, oln: [] };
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
    if (!state.pageKno) {
      state.fg = [];
      state.bg = [];
      render();
      return;
    }
    const [fgData, bgData] = await Promise.all([
      fetchRelations(state.pageKno, "fg"),
      fetchRelations(state.pageKno, "bg"),
    ]);
    state.fg = relationItems(fgData, state.pageKno);
    state.bg = relationItems(bgData, state.pageKno);
    render();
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
          url &&
          item.dln &&
          !item.dln.includes(url) &&
          !item.dlnHtml.includes(url)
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
    state.pageLookupStarted = false;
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
    render();
  }

  async function ensurePageOutline() {
    resetPageStateIfUrlChanged();
    if (state.pageKno) return state.pageKno;
    if (state.pagePromise) return state.pagePromise;

    state.pagePromise = (async () => {
      // 表示直後の既存ページ輪郭の検索と二重に走らないようにする。
      if (state.pageLookupPromise) {
        try {
          await state.pageLookupPromise;
        } catch (error) {
          // 検索に失敗しても作成を試す
        }
        if (state.pageKno) return state.pageKno;
      }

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
          showToast(`ページ輪郭を作成しました: ${found[0].kno}`);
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

  async function lookupExistingPageOutline() {
    if (!state.visible || state.pageKno || state.pageLookupStarted) return;
    state.pageLookupStarted = true;
    const promise = (async () => {
      try {
        const lookupUrl = currentPageUrl();
        setPageStatus("ページ輪郭を検索中…");
        const session = await getSession();
        const title = currentPageTitle();
        const keyword = title || pageLabel();
        const existing = await findPageOutlineCandidates(
          keyword,
          lookupUrl,
          session.ego,
          null,
          2
        );
        if (lookupUrl !== currentPageUrl()) return;
        if (existing.length > 0) {
          setPage(existing[0]);
          await refreshRelations();
        } else {
          setPageStatus("未描出");
        }
      } catch (error) {
        setPageStatus(
          error && error.message
            ? error.message
            : "ページ輪郭を検索できませんでした"
        );
      }
    })();
    state.pageLookupPromise = promise;
    try {
      await promise;
    } finally {
      state.pageLookupPromise = null;
    }
  }

  // ---------------------------------------------------------------------
  // 前景・後景の解決と引き入れ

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

  async function resolveTarget(raw) {
    const session = await getSession();
    const value = String(raw || "").trim();
    if (!value) {
      throw new Error("輪郭名または知番を入力してください");
    }

    const direct = normalizeKno(value, session.ego);
    if (direct) {
      const info = await fetchOutlineInfo(direct);
      return { kno: direct, name: info.name || direct };
    }

    if (!settings.link_field) {
      throw new Error(
        "前景・後景の欄の自動引き入れはオフです。知番を入力してください"
      );
    }

    const name = stripSingleLink(value);
    if (!name) {
      throw new Error("輪郭名または知番を入力してください");
    }

    const searched = await searchByName(name);
    if (searched.kno) {
      return { kno: searched.kno, name: searched.name || name };
    }
    if (searched.multiple) {
      const list = await fetchListByKeyword(name, 1);
      const exact = [
        ...new Set(
          list
            .filter((item) => item.name === name)
            .map((item) => item.kno)
        ),
      ];
      if (exact.length === 1) {
        return { kno: exact[0], name };
      }
      throw new Error(
        "同名の輪郭が複数あります。知番を入力してください"
      );
    }
    if (searched.missing) {
      return await createTargetByName(name);
    }
    throw new Error(`輪郭「${name}」を検索できませんでした`);
  }

  async function createTargetByName(name) {
    const session = await getSession();
    const baseline = new Set();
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
      // 基準が取れなくても作成する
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

    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(attempt === 0 ? 250 : 350 * attempt);
      try {
        const searched = await searchByName(name);
        if (searched.kno && !baseline.has(searched.kno)) {
          return { kno: searched.kno, name: searched.name || name };
        }
      } catch (error) {
        // 再試行する
      }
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
    try {
      const before = await fetchNamelessList();
      for (const item of before) baseline.add(item.kno);
    } catch (error) {
      // 基準が取れなくても作成する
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

    for (let attempt = 0; attempt < 8; attempt++) {
      await delay(attempt === 0 ? 250 : 350 * attempt);
      try {
        const list = await fetchNamelessList();
        const found = list.find((item) => !baseline.has(item.kno));
        if (found) {
          return { kno: found.kno, name: "あれ" };
        }
      } catch (error) {
        // 再試行する
      }
    }

    throw new Error("無名無描写輪郭の知番を取得できませんでした");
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

  async function unlinkRelation(direction, targetKno) {
    if (!state.pageKno || state.busy) return;
    if (
      settings.prevent_self &&
      targetKno === state.pageKno
    ) {
      return;
    }
    const fg = direction === "fg" ? targetKno : state.pageKno;
    const bg = direction === "fg" ? state.pageKno : targetKno;
    setBusy(true);
    try {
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
      showToast(`${directionLabel(direction)}から引き外しました`);
    } catch (error) {
      setBarStatus(
        direction,
        error && error.message ? error.message : String(error),
        true
      );
    } finally {
      setBusy(false);
    }
  }

  async function addRelation(direction, raw) {
    if (state.busy || !settings.enabled) return;
    const value = String(raw || "").trim();
    if (!value) return;

    setBusy(true);
    setBarStatus(direction, "");
    try {
      // 前景・後景を引き入れる前に、ページ輪郭をまず描出する。
      const pageKno = await ensurePageOutline();
      setBarStatus(direction, "輪郭を解決中…");
      const target = await resolveTarget(value);
      setBarStatus(direction, "引き入れ中…");
      await linkRelation(direction, target.kno, pageKno);
      const input = state.els && state.els[direction].input;
      if (input) input.value = "";
      closeField(direction);
      setBarStatus(direction, "");
      showToast(
        `${directionLabel(direction)}に引き入れました: ${
          target.name || target.kno
        }`
      );
    } catch (error) {
      const message =
        error && error.message ? error.message : String(error);
      setBarStatus(direction, message, true);
      showToast(message, true);
    } finally {
      setBusy(false);
    }
  }

  async function addNameless(direction) {
    if (state.busy || !settings.enabled) return;
    if (!settings.are_button || !settings.nameless) return;
    setBusy(true);
    setBarStatus(direction, "");
    try {
      const pageKno = await ensurePageOutline();
      setBarStatus(direction, "無名無描写輪郭を作成中…");
      const target = await createNamelessTarget();
      setBarStatus(direction, "引き入れ中…");
      await linkRelation(direction, target.kno, pageKno);
      setBarStatus(direction, "");
      showToast(
        `${directionLabel(direction)}に引き入れました: ${target.kno}`
      );
    } catch (error) {
      const message =
        error && error.message ? error.message : String(error);
      setBarStatus(direction, message, true);
      showToast(message, true);
    } finally {
      setBusy(false);
    }
  }

  // ---------------------------------------------------------------------
  // UI

  const CSS = `
    :host {
      all: initial;
      --po-font: Verdana, Arial, "ヒラギノ角ゴ Pro W3",
        "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif;
      --po-mono: Consolas, Menlo, Monaco, monospace, sans-serif;
      --po-bg: #f5f5f5;
      --po-panel: #ffffff;
      --po-fg: #000000;
      --po-muted: #808080;
      --po-border: #d3d3d3;
      --po-link: #14a;
      --po-icon: #36d;
      --po-accent: #0b8;
      --po-input-bg: #ffffff;
      --po-brace: gray;
      --po-remove: #a92d36;
      --po-submit-bg: #d8f5e9;
      --po-submit-fg: #064c3a;
      --po-submit-border: #9fdcc7;
      --po-shadow: rgba(0, 0, 0, 0.16);
    }
    :host([data-dlite-theme="dark"]) {
      --po-bg: #2a2a2a;
      --po-panel: #3a3a3a;
      --po-fg: #ffffff;
      --po-muted: #bbbbbb;
      --po-border: #555555;
      --po-link: #acf;
      --po-icon: #acf;
      --po-accent: #0c8;
      --po-input-bg: #2a2a2a;
      --po-brace: dimgray;
      --po-remove: #ffb3b3;
      --po-submit-bg: #245c4a;
      --po-submit-fg: #eafff8;
      --po-submit-border: #3c7a66;
      --po-shadow: rgba(0, 0, 0, 0.4);
    }
    @media (prefers-color-scheme: dark) {
      :host(:not([data-dlite-theme="light"])) {
        --po-bg: #2a2a2a;
        --po-panel: #3a3a3a;
        --po-fg: #ffffff;
        --po-muted: #bbbbbb;
        --po-border: #555555;
        --po-link: #acf;
        --po-icon: #acf;
        --po-accent: #0c8;
        --po-input-bg: #2a2a2a;
        --po-brace: dimgray;
        --po-remove: #ffb3b3;
        --po-submit-bg: #245c4a;
        --po-submit-fg: #eafff8;
        --po-submit-border: #3c7a66;
        --po-shadow: rgba(0, 0, 0, 0.4);
      }
    }
    *, *::before, *::after {
      box-sizing: border-box;
    }
    [hidden] {
      display: none !important;
    }
    .frame {
      position: fixed;
      inset: 0;
      border: 1px solid var(--po-border);
      pointer-events: none;
      z-index: 0;
    }
    .bar {
      position: fixed;
      left: 0;
      right: 0;
      z-index: 2;
      pointer-events: auto;
      color: var(--po-fg);
      background: var(--po-bg);
      border-color: var(--po-border);
      font-family: var(--po-font);
      font-size: 13px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    .bar.fg {
      top: 0;
      border-bottom: 1px solid var(--po-border);
    }
    .bar.bg {
      bottom: 0;
      border-top: 1px solid var(--po-border);
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .bar.dragover {
      box-shadow: inset 0 0 0 2px var(--po-accent);
    }
    .bar-main {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 32px;
      padding: 4px 10px;
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: thin;
    }
    .bar-main::-webkit-scrollbar,
    .chips::-webkit-scrollbar {
      height: 4px;
    }
    .bar-main::-webkit-scrollbar-thumb,
    .chips::-webkit-scrollbar-thumb {
      background: var(--po-border);
      border-radius: 999px;
    }
    .page-badge {
      display: flex;
      align-items: baseline;
      gap: 3px;
      flex: none;
      max-width: 40vw;
      min-width: 0;
      padding-right: 2px;
    }
    .page-brace {
      flex: none;
      color: var(--po-muted);
      font-family: var(--po-mono);
      font-size: 1.35em;
      font-weight: bold;
      line-height: 1;
    }
    .page-title {
      max-width: 24vw;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: var(--po-fg);
      font-size: 1.05em;
      font-weight: bold;
      letter-spacing: 0.02em;
    }
    .page-kno {
      color: var(--po-link);
      text-decoration: none;
      font-family: var(--po-mono);
      font-size: 0.8em;
      white-space: nowrap;
    }
    .page-kno:hover {
      text-decoration: underline;
    }
    .page-status {
      color: var(--po-muted);
      font-size: 0.8em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .zone {
      display: flex;
      align-items: center;
      gap: 5px;
      flex: 1;
      min-width: 0;
    }
    .zone-label {
      flex: none;
      color: var(--po-muted);
      font-size: 0.8em;
      font-weight: normal;
      letter-spacing: 0.04em;
    }
    .count {
      flex: none;
      color: var(--po-muted);
      font-family: var(--po-mono);
      font-size: 0.8em;
    }
    .count::before {
      content: "(";
    }
    .count::after {
      content: ")";
    }
    .chips {
      display: flex;
      align-items: center;
      gap: 3px;
      flex: 1;
      min-width: 0;
      overflow-x: auto;
      overflow-y: hidden;
      padding: 1px 0;
      scrollbar-width: thin;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 0;
      flex: none;
      max-width: 240px;
      padding: 0 1px;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--po-fg);
      font-size: 1em;
      line-height: 1.6;
      white-space: nowrap;
    }
    .bar.fg .chip {
      font-size: 1.02em;
    }
    .bar.bg .chip {
      font-size: 0.94em;
    }
    .chip:hover {
      background: transparent;
    }
    .chip-link {
      max-width: 200px;
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--po-fg);
      text-decoration: none;
    }
    .chip-link:hover {
      text-decoration: underline;
    }
    .brace {
      color: var(--po-brace);
      font-family: var(--po-mono);
      font-size: 0.9em;
      font-weight: bold;
      margin: 0 2px;
    }
    .chip-remove {
      display: none;
      align-items: center;
      justify-content: center;
      width: 14px;
      height: 14px;
      margin-left: 1px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--po-muted);
      font-size: 12px;
      line-height: 1;
      cursor: pointer;
    }
    .chip:hover .chip-remove,
    .chip:focus-within .chip-remove {
      display: inline-flex;
    }
    .chip-remove:hover {
      color: var(--po-remove);
      background: transparent;
    }
    .icon-btn {
      width: 24px;
      height: 24px;
      padding: 4px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--po-icon);
      cursor: pointer;
      flex: none;
    }
    .icon-btn:hover {
      color: var(--po-fg);
      background: transparent;
    }
    .icon-btn svg {
      width: 16px;
      height: 16px;
      display: block;
    }
    .are-btn {
      height: 22px;
      padding: 0 4px;
      border: 0;
      border-radius: 0;
      background: transparent;
      color: var(--po-muted);
      font-family: var(--po-font);
      font-size: 0.8em;
      cursor: pointer;
      flex: none;
    }
    .are-btn:hover {
      color: var(--po-accent);
      text-decoration: underline;
    }
    .icon-btn:disabled,
    .are-btn:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .field {
      display: flex;
      align-items: center;
      gap: 0;
      padding: 5px 10px 8px;
      border-top: 1px solid var(--po-border);
    }
    .field-input {
      flex: 1;
      min-width: 0;
      height: 30px;
      padding: 4px 10px;
      border: 1px solid var(--po-border);
      border-right: 0;
      border-radius: 16px 0 0 16px;
      background: var(--po-input-bg);
      color: var(--po-fg);
      font-family: var(--po-font);
      font-size: 0.95em;
      outline: none;
    }
    .field-input::placeholder {
      color: var(--po-muted);
    }
    .field-input:focus {
      border-color: var(--po-accent);
      box-shadow: none;
    }
    .submit-btn {
      height: 30px;
      padding: 0 11px;
      border: 1px solid var(--po-submit-border);
      border-left: 0;
      border-radius: 0 16px 16px 0;
      background: var(--po-submit-bg);
      color: var(--po-submit-fg);
      font-family: var(--po-font);
      font-size: 0.9em;
      font-weight: bold;
      cursor: pointer;
    }
    .submit-btn:hover {
      filter: brightness(0.97);
    }
    .submit-btn:disabled,
    .cancel-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }
    .cancel-btn {
      width: 26px;
      height: 26px;
      margin-left: 5px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--po-muted);
      font-size: 15px;
      line-height: 1;
      cursor: pointer;
    }
    .cancel-btn:hover {
      color: var(--po-fg);
      background: transparent;
    }
    .bar-status {
      padding: 0 12px 5px;
      color: var(--po-accent);
      font-size: 0.8em;
      line-height: 1.5;
    }
    .bar-status.is-error {
      color: var(--po-remove);
    }
    .preview {
      position: fixed;
      z-index: 4;
      width: min(380px, calc(100vw - 24px));
      max-height: 280px;
      overflow-y: auto;
      padding: 10px 12px;
      border: 1px solid var(--po-border);
      border-radius: 2px;
      background: var(--po-panel);
      color: var(--po-fg);
      box-shadow: 0 3px 12px var(--po-shadow);
      font-family: var(--po-font);
      font-size: 11px;
      line-height: 1.6;
      pointer-events: auto;
    }
    .preview-title {
      margin: 0 0 3px;
      color: var(--po-fg);
      font-size: 1.1em;
      font-weight: bold;
      line-height: 1.4;
      text-decoration: none;
    }
    .preview-title:hover {
      text-decoration: underline;
    }
    .preview-kno {
      color: var(--po-muted);
      font-family: var(--po-mono);
      font-size: 0.8em;
    }
    .preview-meta {
      margin-top: 3px;
      color: var(--po-muted);
      font-family: var(--po-mono);
      font-size: 0.8em;
    }
    .preview-desc {
      margin-top: 7px;
      padding-top: 7px;
      border-top: 1px solid var(--po-border);
      color: var(--po-fg);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .preview-empty {
      color: var(--po-muted);
    }
    .toast {
      position: fixed;
      left: 50%;
      bottom: 52px;
      z-index: 5;
      max-width: min(520px, calc(100vw - 28px));
      padding: 7px 12px;
      border: 1px solid var(--po-border);
      border-radius: 2px;
      background: var(--po-panel);
      color: var(--po-fg);
      box-shadow: 0 3px 12px var(--po-shadow);
      font-family: var(--po-font);
      font-size: 11px;
      line-height: 1.5;
      text-align: center;
      pointer-events: none;
      transform: translateX(-50%);
    }
    .toast.is-error {
      border-color: var(--po-remove);
      color: var(--po-remove);
    }
    @media (max-width: 620px) {
      .page-badge {
        max-width: 46vw;
      }
      .page-title {
        max-width: 22vw;
      }
      .zone-label {
        font-size: 0.75em;
      }
      .chip {
        max-width: 170px;
      }
      .chip-link {
        max-width: 135px;
      }
    }
    @media (hover: none) {
      .chip-remove {
        display: inline-flex;
      }
    }
  `;

  const BARS_TEMPLATE = `
    <div class="frame" aria-hidden="true"></div>
    <section class="bar fg" data-direction="fg" aria-label="前景">
      <div class="bar-main">
        <div class="page-badge">
          <span class="page-brace">{</span>
          <span class="page-title"></span>
          <a class="page-kno" target="_blank" rel="noopener" hidden></a>
          <span class="page-status">未描出</span>
          <span class="page-brace">}</span>
        </div>
        <div class="zone">
          <span class="zone-label">前景</span>
          <span class="count">0</span>
          <div class="chips"></div>
          <button class="are-btn" type="button" title="無名無描写輪郭を前景に引き入れる" hidden>あれ</button>
          <button class="icon-btn add" type="button" title="前景を引き入れる" aria-label="前景を引き入れる">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12.5 19.5l-1 1a4.5 4.5 0 0 1-6.4-6.4l3-3a4.5 4.5 0 0 1 6.4 0"/>
              <path d="M19.5 12.5l1-1a4.5 4.5 0 0 1 6.4 6.4l-3 3a4.5 4.5 0 0 1-6.4 0"/>
              <path d="M12 20l8-8"/>
            </svg>
          </button>
        </div>
      </div>
      <form class="field" hidden>
        <input class="field-input" type="text" placeholder="名前 / K#..." autocomplete="off" spellcheck="false">
        <button class="submit-btn" type="submit">引き入れる</button>
        <button class="cancel-btn" type="button" title="閉じる">×</button>
      </form>
      <div class="bar-status" hidden></div>
    </section>
    <section class="bar bg" data-direction="bg" aria-label="後景">
      <div class="bar-main">
        <div class="zone">
          <span class="zone-label">後景</span>
          <span class="count">0</span>
          <div class="chips"></div>
          <button class="are-btn" type="button" title="無名無描写輪郭を後景に引き入れる" hidden>あれ</button>
          <button class="icon-btn add" type="button" title="後景を引き入れる" aria-label="後景を引き入れる">
            <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12.5 19.5l-1 1a4.5 4.5 0 0 1-6.4-6.4l3-3a4.5 4.5 0 0 1 6.4 0"/>
              <path d="M19.5 12.5l1-1a4.5 4.5 0 0 1 6.4 6.4l-3 3a4.5 4.5 0 0 1-6.4 0"/>
              <path d="M12 20l8-8"/>
            </svg>
          </button>
        </div>
      </div>
      <form class="field" hidden>
        <input class="field-input" type="text" placeholder="名前 / K#..." autocomplete="off" spellcheck="false">
        <button class="submit-btn" type="submit">引き入れる</button>
        <button class="cancel-btn" type="button" title="閉じる">×</button>
      </form>
      <div class="bar-status" hidden></div>
    </section>
    <div class="preview" hidden></div>
    <div class="toast" hidden></div>
  `;

  function directionLabel(direction) {
    return direction === "fg" ? "前景" : "後景";
  }

  function createOverlay() {
    if (state.host) return;
    const host = document.createElement("div");
    host.id = HOST_ID;
    host.hidden = true;
    host.style.all = "initial";
    host.style.position = "fixed";
    host.style.inset = "0";
    host.style.zIndex = "2147483646";
    host.style.pointerEvents = "none";
    host.style.display = "none";
    const shadow = host.attachShadow({ mode: "open" });

    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      shadow.adoptedStyleSheets = [sheet];
    } catch (error) {
      const style = document.createElement("style");
      style.textContent = CSS;
      shadow.appendChild(style);
    }

    const wrapper = document.createElement("div");
    wrapper.innerHTML = BARS_TEMPLATE;
    while (wrapper.firstChild) shadow.appendChild(wrapper.firstChild);

    document.documentElement.appendChild(host);
    state.host = host;
    state.shadow = shadow;
    if (state.session && state.session.theme) {
      applyDeliteTheme(state.session.theme);
    }

    // サイト側のグローバルなクリック・キー操作へイベントを漏らさない。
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
    ]) {
      host.addEventListener(type, (event) => event.stopPropagation());
    }

    const els = {
      fg: setupBar("fg"),
      bg: setupBar("bg"),
      pageTitle: shadow.querySelector(".page-title"),
      pageKno: shadow.querySelector(".page-kno"),
      pageStatus: shadow.querySelector(".page-status"),
      preview: shadow.querySelector(".preview"),
      toast: shadow.querySelector(".toast"),
    };
    state.els = els;
    state.previewEl = els.preview;

    els.pageKno.addEventListener("mouseenter", () => {
      if (!state.pageKno) return;
      schedulePreview(
        els.pageKno,
        { kno: state.pageKno, name: state.pageName || currentPageName() },
        "fg"
      );
    });
    els.pageKno.addEventListener("mouseleave", () => {
      schedulePreviewHide();
    });

    render();
  }

  function setupBar(direction) {
    const shadow = state.shadow;
    const bar = shadow.querySelector(`.bar.${direction}`);
    const els = {
      bar,
      chips: bar.querySelector(".chips"),
      count: bar.querySelector(".count"),
      add: bar.querySelector(".add"),
      are: bar.querySelector(".are-btn"),
      field: bar.querySelector(".field"),
      input: bar.querySelector(".field-input"),
      submit: bar.querySelector(".submit-btn"),
      cancel: bar.querySelector(".cancel-btn"),
      status: bar.querySelector(".bar-status"),
    };
    els.composing = false;

    els.add.addEventListener("click", () => {
      if (state.busy) return;
      const next = !state.fieldOpen[direction];
      state.fieldOpen[direction] = next;
      render();
      if (next) {
        els.input.focus();
      } else {
        els.input.blur();
      }
    });

    els.are.addEventListener("click", () => {
      addNameless(direction);
    });

    els.field.addEventListener("submit", (event) => {
      event.preventDefault();
      if (els.composing) return;
      addRelation(direction, els.input.value);
    });

    els.cancel.addEventListener("click", () => {
      closeField(direction);
      render();
    });

    els.input.addEventListener("compositionstart", () => {
      els.composing = true;
    });
    els.input.addEventListener("compositionend", () => {
      els.composing = false;
    });
    els.input.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeField(direction);
        render();
      }
    });

    els.bar.addEventListener("dragover", (event) => {
      if (state.busy || !settings.enabled) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      els.bar.classList.add("dragover");
    });
    els.bar.addEventListener("dragleave", (event) => {
      if (
        !event.relatedTarget ||
        !(event.relatedTarget instanceof Node) ||
        !els.bar.contains(event.relatedTarget)
      ) {
        els.bar.classList.remove("dragover");
      }
    });
    els.bar.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      els.bar.classList.remove("dragover");
      if (state.busy || !settings.enabled) return;
      let text = "";
      try {
        text =
          event.dataTransfer.getData("text/plain") ||
          event.dataTransfer.getData("text/uri-list");
      } catch (error) {
        text = "";
      }
      if (text.trim()) {
        addRelation(direction, text);
      }
    });

    return els;
  }

  function closeField(direction) {
    state.fieldOpen[direction] = false;
    const els = state.els && state.els[direction];
    if (els) {
      els.input.value = "";
      els.input.blur();
    }
  }

  function setBusy(busy) {
    state.busy = !!busy;
    render();
  }

  function setPageStatus(message) {
    state.pageStatus = message || "";
    renderPageBadge();
  }

  function setBarStatus(direction, message, isError = false) {
    state.barStatus[direction] = message || "";
    state.barStatusError[direction] = !!isError;
    renderBarStatus(direction);
  }

  function render() {
    if (!state.visible || !state.els) return;
    renderPageBadge();
    renderBar("fg");
    renderBar("bg");
    if (state.previewKno) {
      const exists =
        state.previewKno === state.pageKno ||
        state.fg.some((item) => item.kno === state.previewKno) ||
        state.bg.some((item) => item.kno === state.previewKno);
      if (!exists) hidePreview();
    }
  }

  function renderPageBadge() {
    const els = state.els;
    if (!els) return;
    els.pageTitle.textContent = currentPageTitle() || location.hostname || "";
    els.pageTitle.title = currentPageTitle() || currentPageUrl();
    if (state.pageKno) {
      els.pageKno.hidden = false;
      els.pageKno.textContent = state.pageKno;
      els.pageKno.href = `${DLT_ORIGIN}/${knoToPath(state.pageKno)}`;
      els.pageStatus.textContent = "";
      els.pageStatus.hidden = true;
    } else {
      els.pageKno.hidden = true;
      els.pageKno.removeAttribute("href");
      els.pageStatus.hidden = false;
      els.pageStatus.textContent = state.pageStatus || "未描出";
    }
  }

  function renderBar(direction) {
    const els = state.els && state.els[direction];
    if (!els) return;
    const items = direction === "fg" ? state.fg : state.bg;
    els.count.textContent = String(items.length);
    els.chips.textContent = "";
    for (const item of items) {
      els.chips.appendChild(createChip(item, direction));
    }
    const areAvailable =
      settings.enabled &&
      settings.link_field &&
      settings.nameless &&
      settings.are_button;
    els.are.hidden = !areAvailable;
    els.are.disabled = state.busy;
    els.add.disabled = state.busy;
    els.submit.disabled = state.busy;
    els.cancel.disabled = state.busy;
    els.input.disabled = state.busy;
    els.input.placeholder = settings.link_field
      ? direction === "fg"
        ? "引き入れられたい輪郭 / K#..."
        : "引き入れたい輪郭 / K#..."
      : "K#...";
    els.field.hidden = !state.fieldOpen[direction];
    renderBarStatus(direction);
  }

  function renderBarStatus(direction) {
    const els = state.els && state.els[direction];
    if (!els) return;
    const message = state.barStatus[direction] || "";
    els.status.hidden = !message;
    els.status.textContent = message;
    els.status.classList.toggle(
      "is-error",
      !!state.barStatusError[direction]
    );
  }

  function createChip(item, direction) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.dataset.kno = item.kno;
    chip.dataset.name = item.name || "";

    const left = document.createElement("span");
    left.className = "brace";
    left.textContent = "{";
    const link = document.createElement("a");
    link.className = "chip-link";
    link.href = `${DLT_ORIGIN}/${knoToPath(item.kno)}`;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = item.name || "あれ";
    link.title = `${item.name || "あれ"} ${item.kno}`;
    const right = document.createElement("span");
    right.className = "brace";
    right.textContent = "}";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "chip-remove";
    remove.textContent = "×";
    remove.title = `${directionLabel(direction)}から引き外す`;
    remove.setAttribute(
      "aria-label",
      `${item.name || item.kno} を${directionLabel(direction)}から引き外す`
    );
    remove.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      unlinkRelation(direction, item.kno);
    });
    chip.append(left, link, right, remove);

    chip.addEventListener("mouseenter", () => {
      schedulePreview(chip, item, direction);
    });
    chip.addEventListener("mouseleave", () => {
      schedulePreviewHide();
    });
    return chip;
  }

  function showToast(message, isError = false) {
    const els = state.els;
    if (!els || !els.toast) return;
    els.toast.hidden = false;
    els.toast.textContent = message || "";
    els.toast.classList.toggle("is-error", !!isError);
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      state.toastTimer = null;
      if (els.toast) els.toast.hidden = true;
    }, isError ? 6000 : 4000);
  }

  // ---------------------------------------------------------------------
  // ホバー表示

  function schedulePreview(target, item, direction) {
    if (!state.visible || !settings.hover || !item || !item.kno) return;
    if (state.previewTimer) clearTimeout(state.previewTimer);
    if (state.previewHideTimer) {
      clearTimeout(state.previewHideTimer);
      state.previewHideTimer = null;
    }
    state.previewTimer = setTimeout(() => {
      state.previewTimer = null;
      showPreview(target, item, direction);
    }, 260);
  }

  function schedulePreviewHide() {
    if (state.previewTimer) {
      clearTimeout(state.previewTimer);
      state.previewTimer = null;
    }
    if (state.previewHideTimer) clearTimeout(state.previewHideTimer);
    state.previewHideTimer = setTimeout(() => {
      state.previewHideTimer = null;
      hidePreview();
    }, 220);
  }

  function hidePreview() {
    if (state.previewTimer) {
      clearTimeout(state.previewTimer);
      state.previewTimer = null;
    }
    if (state.previewHideTimer) {
      clearTimeout(state.previewHideTimer);
      state.previewHideTimer = null;
    }
    if (state.els && state.els.preview) {
      state.els.preview.hidden = true;
      state.els.preview.textContent = "";
    }
    state.previewKno = null;
  }

  function previewPosition(target, direction) {
    const preview = state.els.preview;
    const rect = target.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(380, window.innerWidth - 24);
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));
    preview.style.left = `${Math.round(left)}px`;
    preview.style.width = `${width}px`;
    if (direction === "fg") {
      preview.style.top = `${Math.round(rect.bottom + margin)}px`;
      preview.style.bottom = "auto";
    } else {
      preview.style.top = "auto";
      preview.style.bottom = `${Math.round(
        window.innerHeight - rect.top + margin
      )}px`;
    }
  }

  async function showPreview(target, item, direction) {
    const els = state.els;
    if (!state.visible || !els || !els.preview) return;
    if (state.previewKno === item.kno && !els.preview.hidden) return;
    state.previewKno = item.kno;
    previewPosition(target, direction);
    els.preview.hidden = false;
    els.preview.textContent = "";
    els.preview.append(createPreviewContent(item, null, null));
    els.preview.onmouseenter = () => {
      if (state.previewHideTimer) {
        clearTimeout(state.previewHideTimer);
        state.previewHideTimer = null;
      }
    };
    els.preview.onmouseleave = () => {
      schedulePreviewHide();
    };

    try {
      const data = await previewData(item.kno);
      if (state.previewKno !== item.kno) return;
      els.preview.textContent = "";
      els.preview.append(
        createPreviewContent(item, data.info, data.relations)
      );
    } catch (error) {
      if (state.previewKno !== item.kno) return;
      els.preview.textContent = "";
      const failed = createPreviewContent(item, null, null);
      els.preview.append(failed);
      const empty = els.preview.querySelector(".preview-desc");
      if (empty) {
        empty.textContent = "（取得できませんでした）";
        empty.classList.add("preview-empty");
      }
    }
  }

  async function previewData(kno) {
    const cached = state.previewCache.get(kno);
    if (cached && Date.now() - cached.ts < 30000) return cached;

    const [infoResult, fgResult, bgResult] = await Promise.allSettled([
      fetchOutlineInfo(kno),
      fetchRelations(kno, "fg"),
      fetchRelations(kno, "bg"),
    ]);
    const info =
      infoResult.status === "fulfilled" ? infoResult.value : null;
    const fg =
      fgResult.status === "fulfilled" ? fgResult.value : null;
    const bg =
      bgResult.status === "fulfilled" ? bgResult.value : null;
    const data = {
      ts: Date.now(),
      info,
      relations: {
        fg: fg ? Number(fg.cnt) || 0 : null,
        bg: bg ? Number(bg.cnt) || 0 : null,
      },
    };
    state.previewCache.set(kno, data);
    if (state.previewCache.size > 60) {
      const first = state.previewCache.keys().next().value;
      state.previewCache.delete(first);
    }
    return data;
  }

  function createPreviewContent(item, info, relations) {
    const fragment = document.createDocumentFragment();
    const title = document.createElement("a");
    title.className = "preview-title";
    title.href = `${DLT_ORIGIN}/${knoToPath(item.kno)}`;
    title.target = "_blank";
    title.rel = "noopener";
    title.textContent = (info && info.name) || item.name || "あれ";
    fragment.appendChild(title);

    const kno = document.createElement("div");
    kno.className = "preview-kno";
    kno.textContent = item.kno;
    fragment.appendChild(kno);

    const meta = document.createElement("div");
    meta.className = "preview-meta";
    const fgCount = relations && relations.fg != null ? relations.fg : "—";
    const bgCount = relations && relations.bg != null ? relations.bg : "—";
    meta.textContent = `前景 ${fgCount} / 後景 ${bgCount}`;
    fragment.appendChild(meta);

    const desc = document.createElement("div");
    desc.className = "preview-desc";
    if (info && info.dln) {
      desc.textContent = info.dln.slice(0, 1200);
    } else if (info) {
      desc.textContent = "（描写なし）";
      desc.classList.add("preview-empty");
    } else {
      desc.textContent = "読み込み中…";
      desc.classList.add("preview-empty");
    }
    fragment.appendChild(desc);
    return fragment;
  }

  // ---------------------------------------------------------------------
  // 表示・非表示

  async function showOverlay() {
    await loadSettings();
    if (!settings.enabled) {
      throw new Error("自動処理がオフです");
    }
    resetPageStateIfUrlChanged();
    createOverlay();
    state.visible = true;
    state.host.hidden = false;
    state.host.style.display = "block";
    state.pageLookupStarted = false;
    render();
    lookupExistingPageOutline();
  }

  function hideOverlay() {
    state.visible = false;
    if (state.host) {
      state.host.hidden = true;
      state.host.style.display = "none";
    }
    hidePreview();
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (state.els && state.els.toast) {
      state.els.toast.hidden = true;
      state.els.toast.textContent = "";
    }
    for (const direction of ["fg", "bg"]) {
      state.fieldOpen[direction] = false;
      state.barStatus[direction] = "";
      state.barStatusError[direction] = false;
    }
  }

  async function toggleOverlay() {
    if (state.visible) {
      hideOverlay();
      return;
    }
    await showOverlay();
  }

  function publicState() {
    return {
      visible: state.visible,
      pageKno: state.pageKno,
      pageName: state.pageName || currentPageName(),
      fgCount: state.fg.length,
      bgCount: state.bg.length,
      busy: state.busy,
      enabled: settings.enabled,
    };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "dlt-page-outline:state") {
      sendResponse(publicState());
      return;
    }
    if (message.type === "dlt-page-outline:toggle") {
      toggleOverlay()
        .then(() => sendResponse(publicState()))
        .catch((error) => {
          sendResponse({
            error: error && error.message ? error.message : String(error),
          });
        });
      return true;
    }
    if (message.type === "dlt-page-outline:show") {
      const alreadyVisible = state.visible;
      (alreadyVisible ? Promise.resolve() : showOverlay())
        .then(() => sendResponse(publicState()))
        .catch((error) => {
          sendResponse({
            error: error && error.message ? error.message : String(error),
          });
        });
      return true;
    }
    if (message.type === "dlt-page-outline:hide") {
      hideOverlay();
      sendResponse(publicState());
      return;
    }
    if (message.type === "dlt-page-outline:settings") {
      loadSettings().then(() => sendResponse(publicState()));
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

  // ページを離れる直前に吹き出しを片付ける。
  window.addEventListener("pagehide", () => {
    hidePreview();
  });
})();
