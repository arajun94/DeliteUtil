// Dlite Util — デライト (dlt.kitetu.com) の描出時に輪括を自動で引き入れる
// このスクリプトはページの MAIN world で動作し、XMLHttpRequest をフックする。
(() => {
  "use strict";

  const DLT_ORIGIN = "https://dlt.kitetu.com";
  const ENABLED_STORAGE_KEY = "dlt_util_enabled";
  const KNM_STORAGE_KEY = "dlt_util_knm";
  const DLN_STORAGE_KEY = "dlt_util_dln";
  const NAMELESS_STORAGE_KEY = "dlt_util_nameless";
  const LINK_FIELD_STORAGE_KEY = "dlt_util_link_field";
  const DEFAULT_ENABLED = true;

  // 知名にこの名前を入れると、知名・描写とも空の輪郭として描出する。
  // デライト本体は両方空の投稿をUIでブロックするため、特殊名をトリガーにする。
  const NAMELESS_MARKER = "無名無描写";

  // 何らかの知番（EGO のみ・相対を含む）を含む輪符かどうか。
  // 描写内の知番付き輪括はデライト本体が処理するため、拡張機能では扱わない。
  const KNO_PATTERN =
    /K#(?:[0-9A-Z]{1,4}(?:\/[0-9A-Z]{4}(?:-[0-9A-Z]{4})?)?|\/[0-9A-Z]{4}(?:-[0-9A-Z]{4})?)/i;

  // 知名内の輪括から、引き入れ対象となる完全な知番を取り出す。
  // 相対知番 K#/XXXX も含む（EGO のみの参照は対象外）。
  const KNO_EXTRACT_PATTERN =
    /K#(?:[0-9A-Z]{1,4})?\/[0-9A-Z]{4}(?:-[0-9A-Z]{4})?/i;

  let enabled = load_flag(ENABLED_STORAGE_KEY);
  let enabled_knm = load_flag(KNM_STORAGE_KEY);
  let enabled_dln = load_flag(DLN_STORAGE_KEY);
  let enabled_nameless = load_flag(NAMELESS_STORAGE_KEY);
  let enabled_link_field = load_flag(LINK_FIELD_STORAGE_KEY);
  let delete_ui_started = false;
  let delete_ui_timer = null;
  let link_field_ui_started = false;
  let link_field_timer = null;
  const draw_form_links = { fg: [], bg: [] };

  function load_flag(key) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? DEFAULT_ENABLED : value === "1";
    } catch (error) {
      return DEFAULT_ENABLED;
    }
  }

  function persist_flag(key, value) {
    try {
      localStorage.setItem(key, value ? "1" : "0");
    } catch (error) {
      // localStorage が使えない環境ではメモリ上だけ保持する
    }
  }

  function set_state(data) {
    if (typeof data.enabled === "boolean") {
      enabled = data.enabled;
      persist_flag(ENABLED_STORAGE_KEY, enabled);
      if (!enabled) clear_draw_form_links();
      enhance_draw_form_ui();
    }
    if (typeof data.knm === "boolean") {
      enabled_knm = data.knm;
      persist_flag(KNM_STORAGE_KEY, enabled_knm);
    }
    if (typeof data.dln === "boolean") {
      enabled_dln = data.dln;
      persist_flag(DLN_STORAGE_KEY, enabled_dln);
    }
    if (typeof data.nameless === "boolean") {
      enabled_nameless = data.nameless;
      persist_flag(NAMELESS_STORAGE_KEY, enabled_nameless);
    }
    if (typeof data.link_field === "boolean") {
      enabled_link_field = data.link_field;
      persist_flag(LINK_FIELD_STORAGE_KEY, enabled_link_field);
      if (!enabled_link_field) clear_draw_form_links();
      enhance_draw_form_ui();
    }
  }

  // popup / bridge.js からの状態通知
  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== "dlt-util-bridge") return;

    if (data.type === "dlt-util-state") {
      set_state(data);
    }
  });

  // bridge の通知を取りこぼした場合に備えて、こちらからも状態を問い合わせる
  window.postMessage({ source: "dlt-util", type: "dlt-util-hello" }, "*");

  // 公式UIは知名・描写が両方空だと「何か書いて下さい」で止める。
  // 無名無描写機能が有効なときだけ、そのチェックを回避する。
  start_nameless_ui_patch();

  // 書き直し画面の「完了」ボタン横に、公式ボタンコンポーネントを複製した
  // 削除ボタンを追加する。
  start_delete_ui();

  // 前景・後景の「引き入れたい輪郭」「引き入れられたい輪郭」欄に
  // 名前を入力したとき、既存の輪郭を検索し、なければ作成して知番に置き換える。
  start_link_field_ui();

  const XHRProto = XMLHttpRequest.prototype;
  const originalOpen = XHRProto.open;
  const originalSend = XHRProto.send;

  XHRProto.open = function (method, url) {
    this._dltUtilMethod = String(method || "GET").toUpperCase();
    this._dltUtilUrl = String(url);
    return originalOpen.apply(this, arguments);
  };

  XHRProto.send = function (body) {
    // 全体オフ・内部通信・urlencoded 以外は一切触らない
    if (!enabled || this._dltUtilInternal || typeof body !== "string") {
      return originalSend.apply(this, arguments);
    }

    let param;
    try {
      param = new URLSearchParams(body);
    } catch (error) {
      return originalSend.apply(this, arguments);
    }

    const method = this._dltUtilMethod;
    const url = this._dltUtilUrl || "";
    if (!is_dlt_pst(url, method, param)) {
      return originalSend.apply(this, arguments);
    }

    // 無名無描写輪郭: 知名の特殊名、または知名・描写とも空の場合に、
    // 両方を空にして描出する。引き入れ対象の輪括はないため検索も行わない。
    const knm_value = param.get("knm");
    const dln_value = param.get("dln");
    const is_nameless =
      enabled_nameless &&
      (is_nameless_name(knm_value) ||
        (is_blank_string(knm_value) && is_blank_string(dln_value)));

    if (is_nameless && !has_draw_form_links()) {
      console.info("[Dlite Util] 無名無描写輪郭として描出します");
      // ページ本来の onloadend はそのまま残す（一覧の再読み込みを妨げない）
      return queue.enqueue(() => {
        if (!enabled || !enabled_nameless) {
          return originalSend.apply(this, [body]);
        }
        const new_param = new URLSearchParams(param);
        new_param.set("knm", "");
        new_param.set("dln", "");
        return originalSend.apply(this, [new_param.toString()]);
      });
    }

    // 知名・描写ともオフでも、描出フォームの引き入れが積まれていれば
    // 描出後の反映のためにフックを続ける。
    if (!enabled_knm && !enabled_dln && !has_draw_form_links()) {
      return originalSend.apply(this, arguments);
    }

    // 実際に送信する時点の設定を auto_drg にも渡す
    const options = {
      knm: enabled_knm,
      dln: enabled_dln,
      nameless: is_nameless,
    };
    // 投稿（queue の100ms待ちを含む）と並行して輪括の検索・作成を進める。
    // 先に検索を開始することで、投稿直後の一覧でも新しい投稿が埋もれにくくする。
    const kno_search_promise = search_knos(param, options).catch((error) => {
      console.warn("[Dlite Util] 輪括の検索に失敗しました", error);
      return [];
    });

    // 投稿完了後に自動処理を行い、その後でページ本来の onloadend を呼ぶ。
    // （デライト本体は onloadend で一覧を再読み込みするため、順序を保つ）
    let originalOnloadend = this.onloadend;
    // 同じ XMLHttpRequest が使い回された場合に、以前のフックを二重に呼ばない
    if (
      typeof originalOnloadend === "function" &&
      originalOnloadend._dltUtilWrapper
    ) {
      originalOnloadend = originalOnloadend._dltUtilOriginal;
    }

    const wrapper = function (event) {
      const finish = () => {
        if (typeof originalOnloadend === "function") {
          originalOnloadend.call(this, event);
        }
      };

      if (this.status < 200 || this.status >= 300) {
        console.warn(
          `[Dlite Util] 投稿が失敗したため自動処理を中止しました (HTTP ${this.status})`
        );
        finish();
        return;
      }

      auto_drg(param, options, kno_search_promise)
        .catch((error) => {
          console.warn("[Dlite Util] 自動処理に失敗しました", error);
        })
        .finally(finish);
    };
    wrapper._dltUtilWrapper = true;
    wrapper._dltUtilOriginal = originalOnloadend;
    this.onloadend = wrapper;

    return queue.enqueue(() => {
      // 送信待ちの間に切り替えられた場合は、その時点の設定で本文を組み立てる
      options.knm = enabled_knm;
      options.dln = enabled_dln;

      if (!enabled) {
        return originalSend.apply(this, [body]);
      }

      if (is_nameless) {
        if (!enabled_nameless) {
          return originalSend.apply(this, [body]);
        }
        // 描出フォームの引き入れが積まれていても、輪郭自体は空で作る。
        const new_param = new URLSearchParams(param);
        new_param.set("knm", "");
        new_param.set("dln", "");
        return originalSend.apply(this, [new_param.toString()]);
      }

      if (!options.knm && !options.dln) {
        return originalSend.apply(this, [body]);
      }

      const new_param = new URLSearchParams(param);
      if (options.knm) {
        new_param.set("knm", remove_links(param.get("knm")));
      }
      if (options.dln) {
        new_param.set("dln", force_links_layer1(param.get("dln")));
      }
      return originalSend.apply(this, [new_param.toString()]);
    });
  };

  async function auto_drg(param, options, search_promise) {
    if (!enabled) return;
    if (!options.knm && !options.dln && !has_draw_form_links()) return;

    const raw_knm = param.get("knm");
    const stripped_knm = remove_links(raw_knm);

    // 知名の自動処理がオフのときは、送信した知名（波括弧を残したまま）で
    // 投稿先を探し、見つからなければ波括弧を除いた名前でも試す。
    const lookup_names = (options.knm ? [stripped_knm] : [raw_knm, stripped_knm])
      .filter((name) => typeof name === "string" && name.length > 0);

    const bracket_names = extract_name_links(param.get("dln"));
    const queued_draw_form_links = has_draw_form_links();

    // 知名がなくても、描写内の輪括名や描出フォームの引き入れから
    // 投稿先を特定できる。手がかりが何もない場合だけ中止する。
    if (
      lookup_names.length === 0 &&
      bracket_names.length === 0 &&
      !queued_draw_form_links
    ) {
      console.warn(
        "[Dlite Util] 投稿先を特定できる知名・輪括がないため、自動処理を中止しました"
      );
      return;
    }

    const kno_search_promise =
      search_promise ||
      search_knos(param, options).catch((error) => {
        console.warn("[Dlite Util] 輪括の検索に失敗しました", error);
        return [];
      });

    // 投稿直後の記事から、投稿先の知番と、既にサーバー側で
    // 解釈されている輪括（知名・描写の両方）を取得する。
    // 無名・空の輪郭や、描出フォームの引き入れだけがある場合は、
    // 直前に作成された自分の最新輪郭を投稿先とする。
    const pstd_kno_and_link_promise = options.nameless
      ? get_pstd_kno_newest()
      : lookup_names.length > 0
        ? get_pstd_kno_and_link(lookup_names)
        : bracket_names.length > 0
          ? get_pstd_kno_by_content(param, bracket_names)
          : get_pstd_kno_newest();

    const [search_links, [kno, links_kno]] = await Promise.all([
      kno_search_promise,
      pstd_kno_and_link_promise,
    ]);

    const kno_ego = typeof kno === "string" ? kno.split("/")[0] : "";
    const post_ego = normalize_ego(param.get("ego"));

    // 同名の他人の輪郭を拾ってしまった場合は、書き込みを行わない
    if (kno_ego && kno_ego !== "K#" && normalize_ego(kno_ego) !== post_ego) {
      console.warn(
        "[Dlite Util] 投稿先の輪郭が自分のものではないため、自動処理を中止しました"
      );
      return;
    }

    // 相対知番 K#/XXXX は、その記事の持ち主の ego で補完する。
    // 他利用者の絶対知番 K#ABCD/XXXX を書き換えないこと。
    const article_ego =
      kno_ego && kno_ego !== "K#" ? normalize_ego(kno_ego) : post_ego;
    const pstd_links = links_kno.map((link) =>
      complete_relative_kno(link, article_ego)
    );

    // サーバー側で既に解釈されたリンクと、拡張機能が検索・作成したリンクの
    // 両方を引き入れる。これにより投稿直後の表示にも関係が反映される。
    const links = Array.from(new Set([...pstd_links, ...search_links]));

    if (!enabled) return;
    if (!enabled_knm && !enabled_dln && !has_draw_form_links()) return;

    const queued = take_draw_form_links();
    const fg_links = Array.from(new Set([...links, ...queued.fg]));
    if (fg_links.length > 0) await drg_in(kno, fg_links);
    if (queued.bg.length > 0) await drg_in_bg(kno, queued.bg);

    // 公式クライアントの一覧再読み込みが引き入れの反映より先に走ると、
    // 画面に前景リンクが現れないことがあるため、少し待ってから戻る。
    if (fg_links.length > 0 || queued.bg.length > 0) await delay(400);
  }

  async function search_knos(param, options) {
    const ego = normalize_ego(param.get("ego"));
    const name_links = [];
    const direct_links = [];

    // 知名の自動処理: 知名内の輪括を対象にする。
    // 知名は送信時に波括弧が除かれるため、知番付きの輪括も自分で引き入れる。
    if (options.knm) {
      for (const link of extract_links(param.get("knm"))) {
        const trimmed = link.trim();
        if (!trimmed) continue;

        const kno = extract_kno(trimmed);
        if (kno) {
          direct_links.push(complete_relative_kno(kno, ego));
        } else if (!KNO_PATTERN.test(trimmed)) {
          // 知番のない EGO 参照などは対象外
          name_links.push(trimmed);
        }
      }
    }

    // 描写の自動処理: 名前だけの輪括を検索・作成する。
    // 知番付きの輪括はデライト本体が処理するので対象外。
    if (options.dln) {
      for (const link of extract_links(param.get("dln"))) {
        const trimmed = link.trim();
        if (!trimmed) continue;
        if (KNO_PATTERN.test(trimmed)) continue;
        name_links.push(trimmed);
      }
    }

    const resolved = await search_knos_by_knms(
      Array.from(new Set(name_links)),
      param
    );

    return Array.from(new Set([...direct_links, ...resolved]));
  }

  function extract_kno(str) {
    const match = str.match(KNO_EXTRACT_PATTERN);
    return match ? match[0] : null;
  }

  function xhrPOST(url, body, retries = 3) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      // 拡張機能自身の通信をフック対象から外す
      xhr._dltUtilInternal = true;
      xhr.open("POST", url);

      xhr.onloadend = () => {
        if (xhr.status === 200) {
          resolve(xhr);
        } else if (xhr.status === 429 && retries > 0) {
          retry_later(retries, () => xhrPOST(url, body, retries - 1), resolve, reject);
        } else {
          reject(xhr);
        }
      };
      xhr.onerror = () => reject(xhr);
      xhr.ontimeout = () => reject(xhr);
      xhr.timeout = 15000;
      xhr.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
      xhr.send(body);
    });
  }

  function xhrGET(url, retries = 3) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr._dltUtilInternal = true;
      xhr.open("GET", url);

      xhr.onloadend = () => {
        if (xhr.status === 200) {
          resolve(xhr);
        } else if (xhr.status === 429 && retries > 0) {
          retry_later(retries, () => xhrGET(url, retries - 1), resolve, reject);
        } else {
          reject(xhr);
        }
      };
      xhr.onerror = () => reject(xhr);
      xhr.ontimeout = () => reject(xhr);
      xhr.timeout = 15000;
      xhr.send();
    });
  }

  function retry_later(retries, request, resolve, reject) {
    // 429 は即時再試行せず、1秒・2秒・3秒と間隔を空ける
    const wait = 1000 * (4 - retries);
    setTimeout(() => {
      queue.enqueue(request).then(resolve, reject);
    }, wait);
  }

  async function get_pstd_kno_and_link(knms) {
    const candidates = Array.from(
      new Set(knms.filter((knm) => typeof knm === "string" && knm.length > 0))
    );
    if (candidates.length === 0) {
      throw new Error("検索する知名がありません");
    }

    for (let attempt = 0; attempt < 4; attempt++) {
      for (const knm of candidates) {
        try {
          const xhr = await xhrGET(
            `${DLT_ORIGIN}/?kw=%26${encodeURIComponent(knm)}&ls&_=${Date.now()}`
          );
          const article = parse_article(xhr.responseText);
          if (!article) continue;

          const kno = article.dataset ? article.dataset.kno : null;
          if (!kno) continue;

          // 投稿本文（描写）内でサーバーが解釈したリンクだけを対象にする。
          // 前景・後景の関係は公式UIが既に設定しているため、記事全体の
          // .oln を集めると逆方向のリンクまで作ってしまう。
          const dln = article.querySelector(".dln");
          const links_kno = dln
            ? Array.from(dln.querySelectorAll(".oln"))
                .map((e) => e.dataset.kno)
                .filter(Boolean)
            : [];
          const links_unk = dln
            ? Array.from(dln.querySelectorAll(".oln_unk"))
                .map((e) => e.dataset.src)
                .filter(Boolean)
            : [];
          return [kno, links_kno, links_unk];
        } catch (error) {
          // 404 などは次の候補・再試行へ
        }
      }
      if (attempt < 3) await delay(300 * (attempt + 1));
    }

    throw new Error(`輪郭「${candidates[0]}」の取得に失敗しました`);
  }

  async function get_pstd_kno_by_content(param, names) {
    const candidates = Array.from(
      new Set(names.filter((name) => typeof name === "string" && name.length > 0))
    );
    if (candidates.length === 0) {
      throw new Error("検索する輪括名がありません");
    }

    const ego = normalize_ego(param.get("ego"));

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const xhr = await xhrGET(
          `${DLT_ORIGIN}/?kw=${encodeURIComponent(ego)}&ls&_=${Date.now()}`
        );
        const doc = new DOMParser().parseFromString(
          xhr.responseText,
          "text/html"
        );
        const articles = Array.from(
          doc.querySelectorAll("article.mg.oln[data-kno]")
        );

        // 新しく作成した輪括は描写が空なので、描写内に輪括名を含む
        // 記事だけを投稿先の候補にする。
        for (const article of articles.slice(0, 12)) {
          const dln = article.querySelector(".dln");
          if (!dln) continue;

          const text = dln.textContent || "";
          const srcs = Array.from(dln.querySelectorAll("[data-src]"))
            .map((el) => el.getAttribute("data-src"))
            .filter(Boolean);
          const matched = candidates.some(
            (name) => text.includes(name) || srcs.includes(name)
          );
          if (!matched) continue;

          const kno = article.dataset.kno;
          if (!kno) continue;

          const links_kno = Array.from(article.querySelectorAll(".oln"))
            .map((el) => el.dataset.kno)
            .filter(Boolean);
          const links_unk = Array.from(article.querySelectorAll(".oln_unk"))
            .map((el) => el.dataset.src)
            .filter(Boolean);
          return [kno, links_kno, links_unk];
        }
      } catch (error) {
        // 一覧の取得に失敗した場合は再試行する
      }
      if (attempt < 3) await delay(300 * (attempt + 1));
    }

    throw new Error(
      `輪括「${candidates[0]}」を含む投稿先を特定できませんでした`
    );
  }

  async function get_pstd_kno_newest() {
    const ego = normalize_ego(get_current_ego());
    if (!ego) throw new Error("ログイン状態を確認できません");

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const xhr = await xhrGET(
          `${DLT_ORIGIN}/?kw=${encodeURIComponent(ego)}&ls&_=${Date.now()}`
        );
        const doc = new DOMParser().parseFromString(
          xhr.responseText,
          "text/html"
        );
        const article = doc.querySelector("article.mg.oln[data-kno]");
        if (article) {
          const kno = article.dataset.kno;
          if (!kno) continue;
          const dln = article.querySelector(".dln");
          const links_kno = dln
            ? Array.from(dln.querySelectorAll(".oln"))
                .map((el) => el.dataset.kno)
                .filter(Boolean)
            : [];
          const links_unk = dln
            ? Array.from(dln.querySelectorAll(".oln_unk"))
                .map((el) => el.dataset.src)
                .filter(Boolean)
            : [];
          return [kno, links_kno, links_unk];
        }
      } catch (error) {
        // 一覧の取得に失敗した場合は再試行する
      }
      if (attempt < 3) await delay(300 * (attempt + 1));
    }

    throw new Error("投稿先の輪郭を特定できませんでした");
  }

  function parse_article(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    return doc.querySelector("article");
  }

  function knm_search_url(knm) {
    // 作成直後の検索がキャッシュや索引の遅れで 404 にならないよう、
    // 毎回タイムスタンプを付けて検索する。
    return `${DLT_ORIGIN}/?kw=%26${encodeURIComponent(
      remove_links(knm)
    )}&rdr&fmt=JSON&_=${Date.now()}`;
  }

  async function search_knos_by_knms(knms, param) {
    if (knms.length === 0) return [];

    // 既存の輪郭と、新規作成した輪郭の両方を引き入れ対象に残す。
    // （以前は1件でも未作成があると既存分の結果を捨ててしまっていた）
    const found = new Map();

    function collect(xhr, knm) {
      if (!xhr || xhr.status !== 200) return;
      try {
        const kno = JSON.parse(xhr.responseText).kno;
        if (kno) found.set(knm, kno);
      } catch (error) {
        console.warn("[Dlite Util] 輪括の応答を解析できませんでした", error);
      }
    }

    let xhr_promises = knms.map((knm) =>
      xhrGET(knm_search_url(knm)).catch((xhr) => xhr)
    );
    let xhrs = await Promise.all(xhr_promises);
    xhrs.forEach((xhr, i) => collect(xhr, knms[i]));

    const unexisted_knms = xhrs
      .map((xhr, i) => [xhr, knms[i]])
      .filter(([xhr]) => xhr && xhr.status === 404)
      .map(([, knm]) => knm);

    if (unexisted_knms.length > 0) {
      const ego = normalize_ego(param.get("ego"));
      const upub = resolve_upub(param);
      const create_unexisted_knms = unexisted_knms.map((knm) => {
        const body = new URLSearchParams({
          ego,
          knm: remove_links(knm),
          dln: "",
          upub,
        });
        return xhrPOST(`${DLT_ORIGIN}/?fmt=stt`, body.toString());
      });

      // 1件の作成失敗で他の輪郭まで巻き添えにしない
      await Promise.allSettled(create_unexisted_knms);

      // 作成直後は検索に反映されるまで時間がかかることがある。
      // すぐ 404 になっても諦めず、少し間隔を空けて再検索する。
      let remaining = unexisted_knms.filter((knm) => !found.has(knm));
      for (
        let attempt = 0;
        attempt < 4 && remaining.length > 0;
        attempt++
      ) {
        if (attempt > 0) await delay(300 * attempt);
        const retry_xhrs = await Promise.all(
          remaining.map((knm) =>
            xhrGET(knm_search_url(knm)).catch((xhr) => xhr)
          )
        );
        retry_xhrs.forEach((xhr, i) => collect(xhr, remaining[i]));
        remaining = remaining.filter((knm) => !found.has(knm));
      }

      if (remaining.length > 0) {
        console.warn(
          "[Dlite Util] 作成した輪郭を検索で確認できませんでした",
          remaining
        );
      }
    }

    return Array.from(found.values());
  }

  function resolve_upub(param) {
    // 投稿時の公開設定を新しい輪郭にも引き継ぐ（0 = 公開, 14 = 未公開）。
    // 不明な値は公開 (0) として扱う。
    let upub = param.get("upub");
    if (upub === null || upub === "") {
      try {
        upub = localStorage.getItem(`Aejs_DG_upub__${normalize_ego(param.get("ego"))}`);
      } catch (error) {
        upub = null;
      }
    }
    return upub === "14" ? "14" : "0";
  }

  async function drg_in(kno, links) {
    if (!kno || links.length === 0) return;

    const unique_links = Array.from(
      new Set(links.filter((link) => link && link !== kno))
    );
    if (unique_links.length === 0) return;

    for (let i = 0; i < unique_links.length; i += 10) {
      const body = new URLSearchParams();
      for (let j = i; j < i + 10 && j < unique_links.length; j++) {
        body.append("fg_drg_in", unique_links[j]);
      }
      body.append("bg_drg_in", kno);
      await xhrPOST(`${DLT_ORIGIN}/?fmt=stt`, body.toString());
    }
  }

  async function drg_in_bg(kno, links) {
    if (!kno || links.length === 0) return;

    const unique_links = Array.from(
      new Set(links.filter((link) => link && link !== kno))
    );
    if (unique_links.length === 0) return;

    // 後景は1件ずつ送る（fg_drg_in は新しい輪郭、bg_drg_in が後景）。
    for (const link of unique_links) {
      const body = new URLSearchParams();
      body.append("fg_drg_in", kno);
      body.append("bg_drg_in", link);
      await xhrPOST(`${DLT_ORIGIN}/?fmt=stt`, body.toString());
    }
  }

  function is_dlt_pst(url, method, param) {
    if (method !== "POST") return false;

    let parsed;
    try {
      parsed = new URL(url, location.href);
    } catch (error) {
      return false;
    }

    return (
      parsed.origin === location.origin &&
      parsed.searchParams.get("fmt") === "stt" &&
      param.get("ego") !== null &&
      param.get("knm") !== null &&
      param.get("dln") !== null
    );
  }

  function extract_name_links(str) {
    return extract_links(str)
      .map((link) => link.trim())
      .filter((name) => name && !KNO_PATTERN.test(name));
  }

  function extract_links(str) {
    if (typeof str !== "string") return [];

    let layer = 0;
    let links = [];
    let link = "";
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "}") {
        layer--;
        if (layer === 0) {
          if (link.length <= 500) links.push(link);
          link = "";
        }
      }
      if (layer > 0) {
        link += str[i];
      }
      if (str[i] === "{") {
        layer++;
      }
    }
    return links;
  }

  function remove_links(str) {
    if (typeof str !== "string") return "";
    return str.replace(/({|})/g, "");
  }

  function is_nameless_name(knm) {
    if (typeof knm !== "string") return false;
    const name = knm.trim();
    return name === NAMELESS_MARKER || remove_links(name).trim() === NAMELESS_MARKER;
  }

  function is_blank_string(value) {
    return typeof value === "string" && value.trim() === "";
  }

  function get_delite_ae() {
    try {
      if (typeof ae !== "undefined" && ae) return ae;
    } catch (error) {
      // ae の初期化前（TDZ）など
    }
    try {
      const from_eval = window.eval("typeof ae !== 'undefined' ? ae : null");
      if (from_eval) return from_eval;
    } catch (error) {
      // eval が使えない環境では window.ae にフォールバック
    }
    return window.ae || null;
  }

  function normalize_kno(kno) {
    if (typeof kno !== "string") return null;
    const match = kno.match(/^K#([0-9A-Z]+)\/([0-9A-Z-]+)$/i);
    if (!match) return null;
    return `K#${match[1].toUpperCase()}/${match[2].toUpperCase()}`;
  }

  function get_current_ego() {
    const delite = get_delite_ae();
    try {
      if (delite && delite.DG && delite.DG.main && delite.DG.main.ego) {
        const ego = delite.DG.main.ego();
        if (ego && ego.kno && typeof ego.kno.s === "function") {
          return ego.kno.s();
        }
        if (ego && typeof ego.s === "function") {
          return ego.s();
        }
      }
    } catch (error) {
      // #ego にフォールバック
    }

    const el = document.querySelector("#ego[data-kno]");
    return el && el.dataset.kno ? el.dataset.kno : null;
  }

  function is_blank_oln(oln) {
    try {
      const knm = typeof oln.knm === "function" ? oln.knm() : "";
      const dln = typeof oln.dln === "function" ? oln.dln() : "";
      return is_blank_string(knm) && is_blank_string(dln);
    } catch (error) {
      return false;
    }
  }

  function install_nameless_ui_patch() {
    const delite = get_delite_ae();
    if (!delite || !delite.DG || !delite.DG.main) return false;

    const main = delite.DG.main;
    if (typeof main.drw !== "function") return false;
    if (main._dltUtilNamelessPatched) return true;

    const original = main.drw;
    const wrapper = function (oln) {
      if (!oln && enabled && enabled_nameless) {
        const candidate = this.own_oln_new;
        if (candidate && is_blank_oln(candidate)) {
          // 引数付きで呼ぶと、公式UIの「何か書いて下さい」チェックを通らずに
          // 通常の描出フローへ進める。
          return original.call(this, candidate);
        }
      }
      return original.apply(this, arguments);
    };

    try {
      main.drw = wrapper;
      main._dltUtilNamelessPatched = true;
    } catch (error) {
      return false;
    }
    return true;
  }

  function start_nameless_ui_patch() {
    if (install_nameless_ui_patch()) return;

    const timer = setInterval(() => {
      if (install_nameless_ui_patch()) {
        clearInterval(timer);
      }
    }, 250);
    const timeout = setTimeout(() => clearInterval(timer), 30000);

    // テスト環境でタイマーがプロセスを止めないようにする
    if (typeof timer.unref === "function") timer.unref();
    if (typeof timeout.unref === "function") timeout.unref();
  }

  function start_delete_ui() {
    if (delete_ui_started) return;
    delete_ui_started = true;
    install_delete_buttons();

    const observer = new MutationObserver(() => {
      if (delete_ui_timer) return;
      delete_ui_timer = setTimeout(() => {
        delete_ui_timer = null;
        install_delete_buttons();
      }, 80);
    });

    const root = document.documentElement || document;
    observer.observe(root, { childList: true, subtree: true });
  }

  function start_link_field_ui() {
    if (link_field_ui_started) return;
    link_field_ui_started = true;

    document.addEventListener("keydown", handle_link_field_event, true);
    document.addEventListener("click", handle_link_field_event, true);
    document.addEventListener("click", handle_draw_form_clear_click, true);
    document.addEventListener("click", handle_draw_form_chip_click, true);
    document.addEventListener("click", handle_draw_form_add_click, true);

    enhance_draw_form_ui();

    const observer = new MutationObserver(() => {
      if (link_field_timer) return;
      link_field_timer = setTimeout(() => {
        link_field_timer = null;
        enhance_draw_form_ui();
      }, 80);
    });
    observer.observe(document.documentElement || document, {
      childList: true,
      subtree: true,
    });
  }

  function enhance_draw_form_ui() {
    const active = enabled && enabled_link_field;
    document.querySelectorAll("#drw input.drg_in").forEach((input) => {
      if (active) {
        ensure_draw_form_link_style();
        input.classList.add("dlt-util-drw-show");
        if (!input.dataset.dltUtilEnhanced) {
          input.dataset.dltUtilEnhanced = "1";
          const add = document.createElement("button");
          add.type = "button";
          add.className = "dlt-util-drw-add";
          add.textContent = "追加";
          const hint = document.createElement("span");
          hint.className = "dlt-util-drw-hint";
          hint.textContent = "名前 / K#... を入れて Enter";
          if (input.parentElement) {
            input.parentElement.insertBefore(add, input.nextSibling);
            input.parentElement.insertBefore(hint, add.nextSibling);
          }
        }
      } else {
        input.classList.remove("dlt-util-drw-show");
        if (input.dataset.dltUtilEnhanced) {
          delete input.dataset.dltUtilEnhanced;
          const parent = input.parentElement;
          if (parent) {
            parent
              .querySelectorAll(".dlt-util-drw-add, .dlt-util-drw-hint")
              .forEach((el) => el.remove());
          }
        }
      }
    });
  }

  function handle_draw_form_add_click(event) {
    const button = event.target.closest(".dlt-util-drw-add");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();

    const parent = button.parentElement;
    const input = parent ? parent.querySelector("input.drg_in") : null;
    if (!input) return;

    const value = input.value.trim();
    if (!value) {
      input.focus();
      return;
    }
    resolve_draw_form_link(input, value);
  }

  function handle_link_field_event(event) {
    if (event.__dltUtilResolved) return;
    if (!enabled || !enabled_link_field) return;

    const target = event.target;
    if (
      !target ||
      target.tagName !== "INPUT" ||
      !target.classList.contains("drg_in")
    ) {
      return;
    }

    if (event.type === "keydown") {
      if (event.key !== "Enter" || event.isComposing) return;
    }

    const value = target.value.trim();
    if (!value) return;

    // 描出フォーム内の欄は、まだ輪郭が存在しないため公式の引き入れ処理が
    // 使えない。ここでは知番を解決してキューに積み、描出後に反映する。
    if (target.closest("#drw")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      resolve_draw_form_link(target, value);
      return;
    }

    if (value.includes("K#")) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    resolve_link_field(target, event.type);
  }

  async function resolve_draw_form_link(input, value) {
    if (!enabled || !enabled_link_field) return;

    const direction = input.closest(".bg") ? "bg" : "fg";
    const original = input.value;
    const name = remove_links(value).trim();
    if (!name) return;

    input.readOnly = true;
    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    try {
      const ego = normalize_ego(get_current_ego());
      let kno = null;
      let label = name;

      const matched = extract_kno(value);
      if (matched) {
        kno = complete_relative_kno(matched, ego);
        label = "";
      } else {
        if (!ego) throw new Error("ログイン状態を確認できません");
        const param = new URLSearchParams({
          ego,
          knm: name,
          dln: "",
          upub: resolve_ui_upub(),
        });
        const knos = await search_knos_by_knms([name], param);
        kno = knos[0];
      }

      if (!kno) throw new Error(`輪郭「${name}」を取得できませんでした`);

      add_draw_form_link(direction, kno, label, input);
      input.value = "";
      input.readOnly = false;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
    } catch (error) {
      input.value = original;
      input.readOnly = false;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      notify_link_error(error);
    }
  }

  function add_draw_form_link(direction, kno, name, input) {
    const list = draw_form_links[direction];
    const existing = list.find((item) => item.kno === kno);
    if (existing) {
      if (existing.el) {
        existing.el.classList.remove("dlt-util-drw-link-flash");
        void existing.el.offsetWidth;
        existing.el.classList.add("dlt-util-drw-link-flash");
        setTimeout(() => {
          if (existing.el) existing.el.classList.remove("dlt-util-drw-link-flash");
        }, 600);
      }
      input.value = "";
      return;
    }

    ensure_draw_form_link_style();

    const chip = document.createElement("span");
    chip.className = "dlt-util-drw-link";
    chip.dataset.kno = kno;
    chip.dataset.direction = direction;

    if (name) {
      const label = document.createElement("span");
      label.className = "dlt-util-drw-link-label";
      label.textContent = name;
      chip.appendChild(label);
    }

    const kno_el = document.createElement("span");
    kno_el.className = "dlt-util-drw-link-kno";
    kno_el.textContent = kno;
    chip.appendChild(kno_el);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "dlt-util-drw-link-remove";
    remove.setAttribute("aria-label", "この引き入れを削除");
    remove.textContent = "×";
    chip.appendChild(remove);

    if (input.parentElement) input.parentElement.insertBefore(chip, input);
    list.push({ kno, name, el: chip });
    input.value = "";
  }

  function remove_draw_form_link(direction, kno) {
    const list = draw_form_links[direction];
    const index = list.findIndex((item) => item.kno === kno);
    if (index < 0) return;
    if (list[index].el) list[index].el.remove();
    list.splice(index, 1);
  }

  function clear_draw_form_links() {
    for (const direction of ["fg", "bg"]) {
      for (const item of draw_form_links[direction]) {
        if (item.el) item.el.remove();
      }
      draw_form_links[direction] = [];
    }
  }

  function take_draw_form_links() {
    const result = {
      fg: draw_form_links.fg.map((item) => item.kno),
      bg: draw_form_links.bg.map((item) => item.kno),
    };
    clear_draw_form_links();
    return result;
  }

  function has_draw_form_links() {
    return draw_form_links.fg.length > 0 || draw_form_links.bg.length > 0;
  }

  function handle_draw_form_clear_click(event) {
    if (event.target.closest("#sgn_drw")) {
      clear_draw_form_links();
    }
  }

  function handle_draw_form_chip_click(event) {
    const button = event.target.closest(".dlt-util-drw-link-remove");
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const chip = button.closest(".dlt-util-drw-link");
    if (!chip) return;
    remove_draw_form_link(chip.dataset.direction, chip.dataset.kno);
  }

  function ensure_draw_form_link_style() {
    if (document.getElementById("dlt-util-drw-link-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-drw-link-style";
    style.textContent = `
      .dlt-util-drw-link {
        display: inline-flex;
        align-items: baseline;
        gap: 4px;
        max-width: 22em;
        margin: 0 .3em .2em 0;
        padding: 1px 5px;
        border: 1px solid var(--bdr-col-in, #90eecc);
        border-radius: 4px;
        background: var(--bg-col-btn, #aed);
        color: #000;
        font-size: .85em;
        line-height: 1.5;
        vertical-align: middle;
      }
      .dlt-util-drw-link-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 14em;
      }
      .dlt-util-drw-link-kno {
        font-family: Consolas, Menlo, Monaco, monospace, sans-serif;
        font-size: .9em;
      }
      .dlt-util-drw-link-remove {
        padding: 0 2px;
        border: 0;
        background: transparent;
        color: #a92d36;
        font: inherit;
        line-height: 1;
        cursor: pointer;
      }
      .dlt-util-drw-link-remove:hover {
        color: #000;
      }
      .dlt-util-drw-link-flash {
        outline: 2px solid #ffefaa;
        outline-offset: 1px;
      }
      #drw input.drg_in.dlt-util-drw-show {
        display: inline-block !important;
        width: 15em;
        max-width: 100%;
        margin: .2em .4em .2em 0;
        padding: .4em .6em;
        border: 1px solid var(--bdr-col-in, #90eecc);
        border-radius: 4px;
        background: var(--bg-col-main, #f5f5f5);
        color: var(--col, #000);
        font: inherit;
        font-size: .85em;
      }
      #drw .dlt-util-drw-add {
        margin: 0 .4em .2em 0;
        padding: 2px 8px;
        border: 1px solid var(--bdr-col-btn, #40f0c0);
        border-radius: 4px;
        background: var(--bg-col-btn, #aed);
        color: #000;
        font: inherit;
        font-size: .85em;
        font-weight: bold;
        cursor: pointer;
      }
      #drw .dlt-util-drw-add:hover {
        background: var(--bg-col-btn-hl, #dff);
      }
      #drw .dlt-util-drw-hint {
        margin-left: .2em;
        color: var(--col-btn-ed, #666);
        font-size: .75em;
      }
    `;
    const parent = document.head || document.documentElement || document;
    if (parent) parent.appendChild(style);
  }

  async function resolve_link_field(input, trigger) {
    if (!enabled || !enabled_link_field) return;

    const original = input.value;
    const name = remove_links(original).trim();
    if (!name) return;

    input.readOnly = true;
    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    try {
      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");

      const param = new URLSearchParams({
        ego,
        knm: name,
        dln: "",
        upub: resolve_ui_upub(),
      });
      const knos = await search_knos_by_knms([name], param);
      const kno = knos[0];
      if (!kno) throw new Error(`輪郭「${name}」を取得できませんでした`);

      input.value = kno;
      input.readOnly = false;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";

      // 公式クライアントが知番を入力された場合と同じ処理を通す。
      const synthetic =
        trigger === "keydown"
          ? new KeyboardEvent("keydown", {
              key: "Enter",
              bubbles: true,
              cancelable: true,
            })
          : new MouseEvent("click", { bubbles: true, cancelable: true });
      synthetic.__dltUtilResolved = true;
      input.dispatchEvent(synthetic);
    } catch (error) {
      input.value = original;
      input.readOnly = false;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      notify_link_error(error);
    }
  }

  function resolve_ui_upub() {
    const selected =
      document.querySelector("#drw .upub .seld") ||
      document.querySelector(".hng article.mg.oln[data-kno] .upub .seld") ||
      document.querySelector(".hng .upub .seld") ||
      document.querySelector(".upub .seld");

    if (selected && (selected.value === "14" || selected.value === "0")) {
      return selected.value;
    }

    const ego = normalize_ego(get_current_ego());
    try {
      const value = localStorage.getItem(`Aejs_DG_upub__${ego}`);
      return value === "14" ? "14" : "0";
    } catch (error) {
      return "0";
    }
  }

  function notify_link_error(error) {
    const message =
      error && error.message ? error.message : "輪郭を取得できませんでした";
    console.warn("[Dlite Util]", message, error);
    alert(`引き入れできませんでした: ${message}`);
  }

  function install_delete_buttons() {
    const ego = normalize_ego(get_current_ego());
    if (!ego) return;

    document.querySelectorAll("article.mg.oln[data-kno]").forEach((article) => {
      const existing = article.querySelector(".dlt-util-delete");
      // 自前の削除ボタンも .sv を持つため、必ず除外する。
      const save = article.querySelector(
        "aside.etc button.sv:not(.dlt-util-delete), .etc button.sv:not(.dlt-util-delete)"
      );

      if (article.classList.contains("deld") || article.closest(".deld")) {
        if (existing) existing.remove();
        return;
      }

      if (!save) {
        if (existing) existing.remove();
        return;
      }

      if (existing) return;

      const kno = normalize_kno(article.dataset.kno);
      if (!kno || normalize_ego(kno.split("/")[0]) !== ego) return;

      const btn = create_delete_button(save, kno);
      if (btn && save.parentNode) save.parentNode.insertBefore(btn, save);
    });
  }

  function create_delete_button(save, kno) {
    ensure_delete_ui_style();

    // 公式の「完了」ボタン（btn.sv）を複製し、公式の削除状態（.udrw）にする。
    // .sv / .udrw を残すことで、公式CSSの
    // `.bln .mg button.sv.udrw { background:pink; --icn-col:#ff2f53 }`
    // がそのまま適用され、公式の削除ボタンと同じ見た目になる。
    const btn = save.cloneNode(true);
    btn.classList.remove("ed", "vw", "hid", "ldg");
    btn.classList.add("sv", "udrw", "dlt-util-delete");
    btn.removeAttribute("disabled");
    btn.setAttribute("type", "button");
    btn.setAttribute("aria-label", "この輪郭を削除");
    btn.setAttribute("title", "この輪郭を削除");
    btn.dataset.kno = kno;

    const label = Array.from(btn.querySelectorAll("span")).pop();
    if (label) label.textContent = "削除";

    let armed = false;
    let arm_timer = null;
    const reset = () => {
      armed = false;
      btn.classList.remove("dlt-util-armed");
      if (label) label.textContent = "削除";
    };

    btn.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (btn.disabled) return;

        if (!armed) {
          armed = true;
          btn.classList.add("dlt-util-armed");
          if (label) label.textContent = "本当に削除";
          clearTimeout(arm_timer);
          arm_timer = setTimeout(reset, 5000);
          return;
        }

        clearTimeout(arm_timer);
        btn.disabled = true;

        const article = btn.closest("article.mg.oln[data-kno]");
        const current_save = article
          ? article.querySelector(
              "aside.etc button.sv:not(.dlt-util-delete), .etc button.sv:not(.dlt-util-delete)"
            )
          : null;
        if (!article || !current_save) {
          alert(
            "削除ボタンを初期化できませんでした。ページを再読み込みしてください。"
          );
          btn.disabled = false;
          reset();
          return;
        }

        const ae = get_delite_ae();
        let oln = null;
        try {
          if (ae && ae.DG && typeof ae.DG.oln === "function") {
            // 単一輪郭ページでは main ではなく hng 側に oln がある。
            oln = ae.DG.oln(kno);
          } else if (
            ae &&
            ae.DG &&
            ae.DG.main &&
            typeof ae.DG.main.oln === "function"
          ) {
            oln = ae.DG.main.oln(kno);
          }
        } catch (error) {
          oln = null;
        }

        if (
          !oln ||
          typeof oln.set_knm !== "function" ||
          typeof oln.set_dln !== "function"
        ) {
          alert(
            "削除コンポーネントを初期化できませんでした。ページを再読み込みしてください。"
          );
          btn.disabled = false;
          reset();
          return;
        }

        // 知名エディタが閉じていてもモデル側を空にする。
        oln.set_knm("");
        oln.set_dln("");

        const clear_field = (el) => {
          if (!el) return;
          el.value = "";
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        };
        clear_field(article.querySelector(".ikon input.knm"));
        clear_field(article.querySelector(".dln textarea.src"));

        // 公式クライアントの削除フロー: 空の知名・描写で rdrw(true) を実行する。
        if (typeof oln.rdrw !== "function") {
          alert(
            "削除コンポーネントを初期化できませんでした。ページを再読み込みしてください。"
          );
          btn.disabled = false;
          reset();
          return;
        }
        oln.rdrw(true);
      },
      true
    );

    return btn;
  }

  function ensure_delete_ui_style() {
    if (document.getElementById("dlt-util-delete-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-delete-style";
    style.textContent = `
      /* 公式の .udrw（削除状態）と同じ配色。公式CSSが当たらない場合の保険。 */
      .dlt-util-delete.udrw {
        font-weight: bold;
        background-color: pink;
        --icn-col: #ff2f53;
      }
      .dlt-util-delete.udrw:hover {
        background-color: #ffb6c1;
        --icn-col: white;
        --icn-col-clp: #ff2f53;
      }
      .dlt-util-delete.dlt-util-armed {
        outline: 2px solid #ff2f53;
        outline-offset: 2px;
      }
    `;
    const parent = document.head || document.documentElement;
    if (parent) parent.appendChild(style);
  }

  function force_links_layer1(str) {
    if (typeof str !== "string") return "";

    let layer = 0;
    let new_str = "";
    for (let i = 0; i < str.length; i++) {
      if (str[i] === "{") {
        layer++;
        if (layer !== 1) {
          continue;
        }
      }
      if (str[i] === "}") {
        layer--;
        if (layer !== 0) {
          continue;
        }
      }
      new_str += str[i];
    }
    return new_str;
  }

  function normalize_ego(ego) {
    if (!ego) return "";
    return ego.startsWith("K#") ? ego : `K#${ego}`;
  }

  function complete_relative_kno(link, ego) {
    if (!ego) return link;
    return link.replace(/^K#\//, `${ego}/`);
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // リクエストを100ms間隔で実行するやつ
  class AsyncRateLimitedQueue {
    constructor(interval = 100) {
      this.queue = [];
      this.interval = interval;
      this.isRunning = false;
    }

    enqueue(fn) {
      return new Promise((resolve, reject) => {
        this.queue.push({ fn, resolve, reject });
        this.start();
      });
    }

    start() {
      if (this.isRunning) return;
      this.isRunning = true;

      const process = async () => {
        if (this.queue.length === 0) {
          this.isRunning = false;
          return;
        }

        const { fn, resolve, reject } = this.queue.shift();

        try {
          const result = await fn();
          resolve(result);
        } catch (e) {
          reject(e);
        }

        setTimeout(process, this.interval);
      };

      process();
    }
  }

  const queue = new AsyncRateLimitedQueue(100);
})();
