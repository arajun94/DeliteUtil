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
  const DRAW_FORM_STORAGE_KEY = "dlt_util_draw_form";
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
  let enabled_draw_form = load_flag(DRAW_FORM_STORAGE_KEY);
  let delete_ui_started = false;
  let delete_ui_timer = null;
  let link_field_ui_started = false;
  let link_field_timer = null;
  const DRAW_FORM_LINKS_STORAGE_PREFIX = "dlt_util_draw_form_links__";
  let draw_form_restored = false;
  let restored_drw = null;
  let draw_form_links_cleared = false;
  let last_saved_draw_links = "";
  let draw_form_hover = null;
  const DRAW_BALL_ID = "dlt-util-draw-ball";
  const draw_ball_cache = new Map();
  let draw_ball_current = null;
  let draw_ball_close_timer = null;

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
      if (!enabled) close_draw_ball();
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
      enhance_draw_form_ui();
    }
    if (typeof data.draw_form === "boolean") {
      enabled_draw_form = data.draw_form;
      persist_flag(DRAW_FORM_STORAGE_KEY, enabled_draw_form);
      if (!enabled_draw_form) close_draw_ball();
      enhance_draw_form_ui();
      apply_draw_form_mini_actions();
    }

    sync_draw_form_links();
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
  start_official_draw_form_patch();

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

    if (is_nameless) {
      console.info("[Dlite Util] 無名無描写輪郭として描出します");
      attach_draw_form_clear_on_success(this);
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

    // 知名・描写ともオフなら、ここから先の自動処理は行わない
    if (!enabled_knm && !enabled_dln) {
      return originalSend.apply(this, arguments);
    }

    // 実際に送信する時点の設定を auto_drg にも渡す
    const options = { knm: enabled_knm, dln: enabled_dln };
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

      clear_saved_draw_form_links();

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

      if (!enabled || (!options.knm && !options.dln)) {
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
    if (!enabled || (!options.knm && !options.dln)) return;

    const raw_knm = param.get("knm");
    const stripped_knm = remove_links(raw_knm);

    // 知名の自動処理がオフのときは、送信した知名（波括弧を残したまま）で
    // 投稿先を探し、見つからなければ波括弧を除いた名前でも試す。
    const lookup_names = (options.knm ? [stripped_knm] : [raw_knm, stripped_knm])
      .filter((name) => typeof name === "string" && name.length > 0);

    const bracket_names = extract_name_links(param.get("dln"));

    // 知名がなくても、描写内の輪括名から投稿先を特定できる。
    // どちらも投稿先の手がかりがない場合だけ中止する。
    if (lookup_names.length === 0 && bracket_names.length === 0) {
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
    // 知名のない輪郭は、描写内の輪括名が一致する最新の記事から特定する。
    const pstd_kno_and_link_promise =
      lookup_names.length > 0
        ? get_pstd_kno_and_link(lookup_names)
        : get_pstd_kno_by_content(param, bracket_names);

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

    if (!enabled || (!enabled_knm && !enabled_dln)) return;
    await drg_in(kno, links);

    // 公式クライアントの一覧再読み込みが引き入れの反映より先に走ると、
    // 画面に前景リンクが現れないことがあるため、少し待ってから戻る。
    if (links.length > 0) await delay(400);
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
    document.addEventListener("click", handle_draw_form_sgn_click, true);
    document.addEventListener("dragover", handle_draw_form_drag_over, true);
    document.addEventListener("dragleave", handle_draw_form_drag_leave, true);
    document.addEventListener("drop", handle_draw_form_drop, true);
    document.addEventListener("mouseover", handle_draw_form_chip_hover, true);
    document.addEventListener("click", handle_draw_form_mini_action_click, true);
    window.addEventListener("scroll", handle_draw_ball_viewport_change, true);
    window.addEventListener("resize", handle_draw_ball_viewport_change);

    ensure_draw_ball_style();
    enhance_draw_form_ui();
    sync_draw_form_links();

    const observer = new MutationObserver(() => {
      if (link_field_timer) return;
      link_field_timer = setTimeout(() => {
        link_field_timer = null;
        enhance_draw_form_ui();
        sync_draw_form_links();
        apply_draw_form_mini_actions();
      }, 80);
    });
    observer.observe(document.documentElement || document, {
      childList: true,
      subtree: true,
    });
  }

  function enhance_draw_form_ui() {
    if (draw_ball_current && !draw_ball_current.el.isConnected) {
      close_draw_ball();
    }

    const active = enabled && enabled_draw_form && enabled_link_field;
    document.querySelectorAll("#drw .sgn_bg").forEach((sgn) => {
      if (!sgn.dataset.dltUtilOrigVisibility) {
        sgn.dataset.dltUtilOrigVisibility = sgn.style.visibility || "";
      }
      if (active) {
        sgn.style.visibility = "visible";
        sgn.title = "輪郭を引き入れ";
      } else {
        sgn.style.visibility = sgn.dataset.dltUtilOrigVisibility;
        sgn.removeAttribute("title");
      }
    });

    if (!active) {
      document.querySelectorAll("#drw input.drg_in").forEach((input) => {
        input.classList.remove("shw");
        input.style.display = "";
      });
    }
  }

  function handle_draw_form_sgn_click(event) {
    if (!enabled || !enabled_draw_form || !enabled_link_field) return;
    const sgn = event.target.closest("#drw .sgn_bg");
    if (!sgn) return;
    event.preventDefault();
    event.stopPropagation();

    draw_form_links_cleared = false;
    draw_form_restored = false;
    restored_drw = null;

    const parent = sgn.parentElement;
    const input = parent ? parent.querySelector("input.drg_in") : null;
    if (!input) return;
    input.style.display = "inline-block";
    input.classList.add("shw");
    input.focus();
  }

  function handle_draw_form_chip_hover(event) {
    if (!enabled || !enabled_draw_form) return;

    const target = event.target;
    if (!(target instanceof Element)) return;

    // 吹き描き内では公式ミニを出さず、そのまま操作を続ける。
    if (target.closest(`#${DRAW_BALL_ID}`)) {
      cancel_draw_ball_close();
      const inside_chip = target.closest(".oln.ikon");
      if (inside_chip) inside_chip.classList.add("lck_shw_mini");
      return;
    }

    const chip = target.closest(
      "#drw .fg > .oln.ikon[data-kno], #drw .bg > .oln.ikon[data-kno]"
    );
    if (chip) {
      cancel_draw_ball_close();
      chip.classList.add("lck_shw_mini");
      hide_official_mini();
      if (!draw_ball_current || draw_ball_current.el !== chip) {
        open_draw_form_ball(chip);
      }
      return;
    }

    if (draw_ball_current) {
      schedule_draw_ball_close();
    }
  }

  function has_draw_form_chip(direction, kno) {
    const drw = document.getElementById("drw");
    if (!drw) return false;
    const zone = drw.querySelector(`.${direction}`);
    if (!zone) return false;
    return Array.from(
      zone.querySelectorAll(":scope > .oln.ikon[data-kno]")
    ).some((chip) => chip.dataset.kno === kno);
  }

  function set_draw_form_mini_button(button, action, direction) {
    if (!button) return;

    button.dataset.dltUtilDirection = direction;
    button.disabled = false;
    button.removeAttribute("disabled");

    if (action === "remove") {
      button.classList.remove("in", "btn_pls", "dlt-util-draw-add");
      button.classList.add("out", "btn_mns", "dlt-util-draw-remove");
      button.title = "外す";
      set_draw_form_mini_button_icon(button, "btn_mns");
    } else {
      button.classList.remove("out", "btn_mns", "dlt-util-draw-remove");
      button.classList.add("in", "btn_pls", "dlt-util-draw-add");
      button.title = direction === "bg" ? "後景に追加" : "前景に追加";
      set_draw_form_mini_button_icon(button, "btn_pls");
    }
  }

  function set_draw_form_mini_button_icon(button, icon) {
    button.querySelectorAll("use").forEach((use) => {
      const href =
        use.getAttribute("xlink:href") || use.getAttribute("href") || "";
      if (!href.includes("#")) return;
      const next = href.replace(/#[^#]*$/, `#${icon}`);
      use.setAttribute("xlink:href", next);
      use.setAttribute("href", next);
    });
  }

  function apply_draw_form_mini_actions() {
    if (!enabled || !enabled_draw_form) {
      const root = document.querySelector(".bln.fg.mini, .bln.mini");
      if (root) {
        root
          .querySelectorAll(".dlt-util-draw-add, .dlt-util-draw-remove")
          .forEach((button) => {
            button.classList.remove(
              "dlt-util-draw-add",
              "dlt-util-draw-remove"
            );
            delete button.dataset.dltUtilDirection;
          });
      }
      return;
    }

    const root = document.querySelector(".bln.fg.mini, .bln.mini");
    if (!root) return;

    const target = draw_form_hover;
    const mg = root.querySelector(".mg.oln.mini");
    if (
      !target ||
      !target.el ||
      !target.el.isConnected ||
      !mg ||
      mg.dataset.kno !== target.kno
    ) {
      root
        .querySelectorAll(".dlt-util-draw-add, .dlt-util-draw-remove")
        .forEach((button) => {
          button.classList.remove(
            "dlt-util-draw-add",
            "dlt-util-draw-remove"
          );
          delete button.dataset.dltUtilDirection;
        });
      return;
    }

    const fg_button = root.querySelector(":scope > button");
    const bg_button = root.querySelector(".bg.mini > button");
    const fg_has = has_draw_form_chip("fg", target.kno);
    const bg_has = has_draw_form_chip("bg", target.kno);

    set_draw_form_mini_button(
      fg_button,
      fg_has ? "remove" : "add",
      "fg"
    );
    set_draw_form_mini_button(
      bg_button,
      bg_has ? "remove" : "add",
      "bg"
    );
  }

  function handle_draw_form_mini_action_click(event) {
    if (!enabled || !enabled_draw_form) return;
    const add_button = event.target.closest(".dlt-util-draw-add");
    const remove_button = event.target.closest(".dlt-util-draw-remove");
    if (!add_button && !remove_button) return;

    const button = add_button || remove_button;
    const kno = button.dataset.dltUtilKno || draw_form_hover?.kno;
    const direction =
      button.dataset.dltUtilDirection || draw_form_hover?.direction;
    if (!kno || !direction) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const label =
      button.dataset.dltUtilLabel ||
      (draw_form_hover?.el?.querySelector(".knm")?.textContent || "").trim();

    if (add_button) {
      try {
        add_official_draw_form_chip(direction, kno, label || kno);
      } catch (error) {
        notify_link_error(error);
        return;
      }
    } else {
      remove_draw_form_chip(direction, kno);
    }

    refresh_draw_ball_buttons();
    apply_draw_form_mini_actions();
  }

  function remove_draw_form_chip(direction, kno) {
    const drw = document.getElementById("drw");
    if (!drw) return;
    const zone = drw.querySelector(`.${direction}`);
    if (!zone) return;

    const chip = Array.from(
      zone.querySelectorAll(":scope > .oln.ikon[data-kno]")
    ).find((el) => el.dataset.kno === kno);
    if (!chip) return;

    chip.remove();

    const ae = get_delite_ae();
    const bln = ae?.DG?.main?.own_oln_new?.bln();
    if (bln) {
      bln.upd_cnt_fg(Object.keys(bln.fg()).length);
      bln.upd_cnt_bg(Object.keys(bln.bg()).length);
    }

    save_draw_form_links(drw);
    apply_draw_form_mini_actions();
  }

  function ensure_draw_ball_style() {
    if (document.getElementById("dlt-util-draw-ball-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-draw-ball-style";
    style.textContent = `
      #dlt-util-draw-ball {
        position: fixed;
        z-index: 9997;
        width: min(480px, calc(100vw - 20px));
        max-height: min(72vh, 720px);
        overflow: auto;
        padding: 10px 12px 12px;
        border: 1px solid var(--bdr-col-mini, rgba(128, 128, 128, 0.4));
        border-radius: 12px;
        background: var(--bg-col-bln-mg, #fff);
        color: var(--col, #000);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
        font-size: 0.92em;
        text-align: left;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-ldg {
        padding: 12px;
        color: gray;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 8px;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-action {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--bdr-col-mini, rgba(128, 128, 128, 0.4));
        background: var(--bg-col-btn, #aed);
        color: #000;
        cursor: pointer;
        font: inherit;
        font-size: 0.85em;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-action.out {
        background: #f3c9c9;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-action .icn_ {
        --icn-sz: 14px;
      }
      #dlt-util-draw-ball .bln {
        margin: 0;
        background: transparent;
      }
      #dlt-util-draw-ball .bln .mg {
        width: auto !important;
        margin: 0 !important;
        padding: 0 0 6px;
        border-radius: 8px;
      }
      #dlt-util-draw-ball .bln.top .mg {
        margin-top: 6px !important;
      }
      #dlt-util-draw-ball .bln.btm .mg {
        margin-bottom: 6px !important;
      }
      #dlt-util-draw-ball .mg > .ikon {
        width: auto !important;
        margin: 6px 10px 4px !important;
      }
      #dlt-util-draw-ball .mg > .ikon span.knm {
        max-width: 88%;
      }
      #dlt-util-draw-ball .dln {
        max-height: 9em;
        overflow: auto;
        margin: 0 12px !important;
        padding: 0 !important;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-zone {
        padding: 5px 8px;
        line-height: 1.8;
      }
      #dlt-util-draw-ball .bln.top .dlt-util-draw-ball-zone.fg,
      #dlt-util-draw-ball .bln.btm .dlt-util-draw-ball-zone.bg {
        border-bottom: 1px dashed var(--bdr-col-mini, rgba(128, 128, 128, 0.35));
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-zone-label {
        display: inline-block;
        margin-right: 6px;
        font-size: 0.78em;
        color: gray;
        vertical-align: middle;
      }
      #dlt-util-draw-ball .oln.ikon {
        cursor: pointer;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-chip {
        display: inline-flex;
        align-items: center;
        flex-wrap: nowrap;
        max-width: 100%;
        white-space: nowrap;
        margin: 0 3px;
        vertical-align: middle;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-chip > a.knm {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-chip-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        margin-left: 4px;
        padding: 0;
        border-radius: 50%;
        background: var(--bg-col-btn, #aed);
        cursor: pointer;
        vertical-align: middle;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-chip-btn.out {
        background: #f3c9c9;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-chip-btn svg {
        width: 12px;
        height: 12px;
      }
      #dlt-util-draw-ball .dlt-util-draw-ball-chip-btn .icn_ {
        --icn-sz: 12px;
      }
    `;
    (document.head || document.documentElement || document).appendChild(
      style
    );
  }

  function hide_official_mini() {
    try {
      const ae = get_delite_ae();
      if (ae && ae.bln && ae.bln.mini && ae.bln.mini.b_shw()) {
        ae.bln.mini.hid();
      }
    } catch (error) {
      // 公式ミニが無い状態でも処理を続ける
    }
  }

  function draw_ball_kno_path(kno) {
    if (typeof kno !== "string") return null;
    const match = /^K#(.+)$/.exec(kno);
    if (!match) return null;
    return `/KNo.${match[1]}`;
  }

  async function fetch_draw_ball_json(url) {
    const response = await fetch(`${DLT_ORIGIN}${url}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  async function load_draw_ball_data(kno) {
    const cached = draw_ball_cache.get(kno);
    if (cached && Date.now() - cached.ts < 30000) return cached.data;

    const path = draw_ball_kno_path(kno);
    if (!path) throw new Error("invalid kno");

    const [memo, fg, bg] = await Promise.all([
      fetch_draw_ball_json(`${path}?fmt=JSON&b_fg=F&b_bg=F`),
      fetch_draw_ball_json(`${path}?fg&fmt=JSON`),
      fetch_draw_ball_json(`${path}?bg&fmt=JSON`),
    ]);
    const data = { memo, fg, bg };
    draw_ball_cache.set(kno, { ts: Date.now(), data });
    return data;
  }

  function open_draw_form_ball(chip) {
    const kno = chip.dataset.kno;
    if (!kno) return;

    const direction = chip.closest("#drw .bg") ? "bg" : "fg";
    const label = (chip.querySelector(".knm")?.textContent || "").trim();
    const current = { kno, direction, label, el: chip };
    draw_ball_current = current;
    draw_form_hover = { kno, direction, el: chip };

    ensure_draw_ball_style();
    hide_official_mini();

    let layer = document.getElementById(DRAW_BALL_ID);
    if (!layer) {
      layer = document.createElement("div");
      layer.id = DRAW_BALL_ID;
      document.body.appendChild(layer);
    }
    layer.className = "dlt-util-draw-ball";
    layer.textContent = "";

    const loading = document.createElement("div");
    loading.className = "dlt-util-draw-ball-ldg";
    loading.textContent = "読み込み中…";
    layer.appendChild(loading);
    position_draw_ball(layer, chip);

    load_draw_ball_data(kno)
      .then((data) => {
        if (draw_ball_current !== current) return;
        if (!chip.isConnected) {
          close_draw_ball();
          return;
        }
        render_draw_ball(layer, data, current);
        position_draw_ball(layer, chip);
      })
      .catch(() => {
        if (draw_ball_current !== current) return;
        layer.textContent = "";
        const error = document.createElement("div");
        error.className = "dlt-util-draw-ball-ldg";
        error.textContent = "輪郭を読み込めませんでした";
        layer.appendChild(error);
        position_draw_ball(layer, chip);
      });
  }

  function schedule_draw_ball_close() {
    cancel_draw_ball_close();
    draw_ball_close_timer = setTimeout(() => {
      draw_ball_close_timer = null;
      const layer = document.getElementById(DRAW_BALL_ID);
      if (layer && layer.matches(":hover")) return;
      close_draw_ball();
    }, 220);
  }

  function cancel_draw_ball_close() {
    if (!draw_ball_close_timer) return;
    clearTimeout(draw_ball_close_timer);
    draw_ball_close_timer = null;
  }

  function close_draw_ball() {
    cancel_draw_ball_close();
    const layer = document.getElementById(DRAW_BALL_ID);
    if (layer) layer.remove();
    draw_ball_current = null;
    draw_form_hover = null;
  }

  function handle_draw_ball_viewport_change() {
    if (!draw_ball_current) return;
    const layer = document.getElementById(DRAW_BALL_ID);
    if (!layer) return;
    if (!draw_ball_current.el || !draw_ball_current.el.isConnected) {
      close_draw_ball();
      return;
    }
    position_draw_ball(layer, draw_ball_current.el);
  }

  function position_draw_ball(layer, chip) {
    if (!layer || !chip || !chip.isConnected) return;
    const rect = chip.getBoundingClientRect();
    const margin = 8;
    const width = layer.offsetWidth;
    const height = layer.offsetHeight;

    let left = rect.left;
    if (left + width > window.innerWidth - margin) {
      left = window.innerWidth - width - margin;
    }
    left = Math.max(margin, left);

    let top = rect.bottom + 6;
    if (top + height > window.innerHeight - margin) {
      const above = rect.top - height - 6;
      top = above >= margin ? above : window.innerHeight - height - margin;
    }
    top = Math.max(margin, top);

    layer.style.left = `${Math.round(left)}px`;
    layer.style.top = `${Math.round(top)}px`;
  }

  function render_draw_ball(layer, data, current) {
    const memo = data.memo || {};
    const fg_list = Array.isArray(data.fg?.oln) ? data.fg.oln : [];
    const bg_list = Array.isArray(data.bg?.oln) ? data.bg.oln : [];
    const fg_cnt = Number.isFinite(data.fg?.cnt) ? data.fg.cnt : fg_list.length;
    const bg_cnt = Number.isFinite(data.bg?.cnt) ? data.bg.cnt : bg_list.length;

    layer.textContent = "";
    layer.appendChild(
      build_draw_ball_actions(current.kno, current.label)
    );

    const bln = document.createElement("div");
    bln.className = `bln l ${current.direction === "bg" ? "top" : "btm"} I fg dlt-util-draw-ball-bln`;

    const article = document.createElement("article");
    article.className = "mg oln";
    article.dataset.kno = current.kno;

    const header = build_draw_ball_header(memo, current.kno, current.label);
    const dln = document.createElement("div");
    dln.className = "dln";
    dln.setAttribute("itemprop", "articleBody");
    dln.innerHTML = typeof memo.dln === "string" ? memo.dln : "";

    const fg_zone = build_draw_ball_zone("fg", fg_list, fg_cnt);
    const bg_zone = build_draw_ball_zone("bg", bg_list, bg_cnt);

    if (current.direction === "bg") {
      // ?fg= ページの表示に合わせる（前景が上、後景が下）
      bln.appendChild(fg_zone);
      article.append(header, dln, bg_zone);
      bln.appendChild(article);
    } else {
      // ?bg= ページの表示に合わせる（後景が上、前景が下）
      article.append(bg_zone, header, dln);
      bln.appendChild(article);
      bln.appendChild(fg_zone);
    }

    layer.appendChild(bln);
    refresh_draw_ball_buttons();
  }

  function build_draw_ball_actions(kno, label) {
    const row = document.createElement("div");
    row.className = "dlt-util-draw-ball-actions";
    row.append(
      build_draw_ball_action_button(kno, "fg", label),
      build_draw_ball_action_button(kno, "bg", label)
    );
    return row;
  }

  function build_draw_ball_action_button(kno, direction, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dlt-util-draw-ball-action";
    button.dataset.dltUtilKno = kno;
    button.dataset.dltUtilDirection = direction;
    button.dataset.dltUtilLabel = label || kno;
    button.dataset.dltUtilBallAction = "1";

    const icon = draw_ball_span("icn_ sz16");
    icon.appendChild(make_draw_ball_icon("btn_pls"));
    const text = draw_ball_span("dlt-util-draw-ball-action-label");
    button.append(icon, text);
    return button;
  }

  function build_draw_ball_header(memo, kno, fallback_label) {
    const knm = typeof memo.knm === "string" ? memo.knm.trim() : "";
    const label = knm || fallback_label || "";
    const knm_html =
      typeof memo.knm_HTML === "string" ? memo.knm_HTML : "";

    const header = document.createElement("h1");
    header.className = "ikon";

    const l = draw_ball_span("knob l", "{");

    const knm_span = draw_ball_span("knm" + (label ? "" : " unk"));
    knm_span.setAttribute("itemprop", "name headline");
    knm_span.dataset.src = label;
    const name = document.createElement("a");
    name.href = `/?kw=${encodeURIComponent(label || " ")}`;
    if (label) {
      name.innerHTML = knm_html || escape_html(label);
    } else {
      name.textContent = " ";
    }
    knm_span.appendChild(name);

    const spc = draw_ball_span("spc", " ");

    const r = draw_ball_span("r");
    const kno_span = draw_ball_span("kno");
    kno_span.appendChild(draw_ball_span("sgn", "K#"));
    const kno_link = document.createElement("a");
    kno_link.href = `/${kno.replace("K#", "KNo.")}`;
    kno_link.textContent = `/${kno.split("/")[1] || ""}`;
    kno_span.appendChild(kno_link);
    r.append(kno_span, draw_ball_span("knob r", "}"));

    header.append(l, knm_span, spc, r);
    return header;
  }

  function build_draw_ball_zone(direction, list, count) {
    const zone = document.createElement("div");
    zone.className = `dlt-util-draw-ball-zone ${direction}`;

    const label = draw_ball_span(
      "dlt-util-draw-ball-zone-label",
      direction === "fg" ? "前景" : "後景"
    );
    const cnt = draw_ball_span("cnt", `(${count})`);

    if (direction === "fg") {
      zone.append(label, cnt);
      list.forEach((item) =>
        zone.appendChild(build_draw_ball_chip(item, direction))
      );
    } else {
      zone.append(label, cnt);
      list.forEach((item) =>
        zone.appendChild(build_draw_ball_chip(item, direction))
      );
    }
    return zone;
  }

  function build_draw_ball_chip(item, direction) {
    const kno = item && typeof item.kno === "string" ? item.kno : "";
    if (!kno) return document.createTextNode("");

    const knm = typeof item.knm === "string" ? item.knm.trim() : "";
    const knm_html =
      typeof item.knm_HTML === "string" ? item.knm_HTML : "";

    const chip = document.createElement("span");
    chip.className = "oln ikon I lck_shw_mini dlt-util-draw-ball-chip";
    chip.dataset.kno = kno;

    const l = draw_ball_span("knob l", "{");
    const name = document.createElement("a");
    name.className = "knm";
    name.href = `/?fg=${kno.replace("K#", "KNo.")}`;
    name.dataset.src = knm;
    name.innerHTML = knm_html || escape_html(knm) || " ";
    const r = draw_ball_span("knob r", "}");

    name.title = knm || kno;
    chip.title = knm || kno;
    chip.append(l, name, r);
    chip.appendChild(build_draw_ball_chip_button(kno, direction, knm));
    return chip;
  }

  function build_draw_ball_chip_button(kno, direction, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dlt-util-draw-ball-chip-btn";
    button.dataset.dltUtilKno = kno;
    button.dataset.dltUtilDirection = direction;
    button.dataset.dltUtilLabel = label || kno;
    button.appendChild(make_draw_ball_icon("btn_pls"));
    return button;
  }

  function refresh_draw_ball_buttons() {
    const layer = document.getElementById(DRAW_BALL_ID);
    if (!layer) return;

    layer
      .querySelectorAll(
        "button[data-dlt-util-kno][data-dlt-util-direction]"
      )
      .forEach((button) => {
        const kno = button.dataset.dltUtilKno;
        const direction = button.dataset.dltUtilDirection;
        if (!kno || !direction) return;

        const has = has_draw_form_chip(direction, kno);
        set_draw_form_mini_button(
          button,
          has ? "remove" : "add",
          direction
        );

        const caption =
          direction === "fg"
            ? has
              ? "前景から外す"
              : "前景に引き入れ"
            : has
              ? "後景から外す"
              : "後景に引き入れ";
        button.title = caption;

        if (button.dataset.dltUtilBallAction === "1") {
          const text = button.querySelector(
            ".dlt-util-draw-ball-action-label"
          );
          if (text) text.textContent = caption;
        }
      });
  }

  function draw_ball_span(className, text) {
    const el = document.createElement("span");
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function make_draw_ball_icon(icon) {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const XLINK_NS = "http://www.w3.org/1999/xlink";
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 32 32");
    const use = document.createElementNS(SVG_NS, "use");
    let href = "/icn.svgz";
    const sample = document.querySelector("use");
    if (sample) {
      const sample_href =
        sample.getAttribute("xlink:href") || sample.getAttribute("href");
      if (sample_href && sample_href.includes("#")) {
        href = sample_href.slice(0, sample_href.indexOf("#"));
      }
    }
    const url = `${href}#${icon}`;
    use.setAttribute("href", url);
    use.setAttributeNS(XLINK_NS, "xlink:href", url);
    svg.appendChild(use);
    return svg;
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
    // 使えない。公式編集モードと同じ輪郭チップをフォームに追加し、
    // 描出時の fg / bg として送信されるようにする。
    if (target.closest("#drw")) {
      if (!enabled_draw_form || !enabled_link_field) return;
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
    if (!enabled || !enabled_draw_form || !enabled_link_field) return;

    const direction = input.closest(".bg") ? "bg" : "fg";
    const original = input.value;
    const name = remove_links(value).trim();
    if (!name) return;

    input.readOnly = true;
    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    try {
      const ae = get_delite_ae();
      if (!ae || !ae.DG || !ae.DG.main || !ae.DG.main.own_oln_new) {
        throw new Error("描出フォームを初期化できません");
      }

      const ego = normalize_ego(get_current_ego());
      let kno = null;
      let label = name;

      const matched = extract_kno(value);
      if (matched) {
        kno = complete_relative_kno(matched, ego);
        label = await get_kno_name(kno);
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

      add_official_draw_form_chip(direction, kno, label || kno);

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

  async function get_kno_name(kno) {
    try {
      const xhr = await xhrGET(
        `${DLT_ORIGIN}/${kno.replace(/^K#/, "KNo.")}?fmt=JSON`
      );
      const data = JSON.parse(xhr.responseText);
      return data.knm || kno;
    } catch (error) {
      return kno;
    }
  }

  function escape_html(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function add_official_draw_form_chip(direction, kno, label, b_save = true) {
    if (!enabled || !enabled_draw_form) return;
    const ae = get_delite_ae();
    if (!ae || !ae.DG || !ae.DG.main || !ae.DG.main.own_oln_new) {
      throw new Error("描出フォームを初期化できません");
    }

    const label_text = label || kno;
    const oln = ae.oln({
      kno,
      knm: label_text,
      knm_HTML: escape_html(label_text),
      dln: "",
    });
    const oln_new = ae.DG.main.own_oln_new;
    const bln = oln_new.bln();

    // 新しい輪郭はまだ知番を持たないため、公式の new_elm_ikon が
    // 自分の ego を参照できるよう、追加処理の間だけ仮の知番を置く。
    const ego = normalize_ego(get_current_ego());
    const previous_kno = oln_new.kno();
    if (!previous_kno && ego) {
      oln_new.own_kno = ae.kno(`${ego}/0000`);
    }
    try {
      if (direction === "bg") {
        bln.add_elm_bg(oln);
      } else {
        bln.add_elm_fg(oln);
      }
    } finally {
      if (!previous_kno) oln_new.own_kno = previous_kno;
    }
    bln.upd_cnt_fg(Object.keys(bln.fg()).length);
    bln.upd_cnt_bg(Object.keys(bln.bg()).length);
    if (b_save) save_draw_form_links(document.getElementById("drw"));
  }

  function draw_form_links_storage_key() {
    const ego = normalize_ego(get_current_ego());
    const context = `${location.pathname}${location.search}`;
    return `${DRAW_FORM_LINKS_STORAGE_PREFIX}${ego}__${context}`;
  }

  function collect_draw_form_chips(drw, direction) {
    if (!drw) return [];
    const zone = drw.querySelector(`.${direction}`);
    if (!zone) return [];
    return Array.from(
      zone.querySelectorAll(":scope > .oln.ikon[data-kno]")
    )
      .map((chip) => ({
        kno: chip.dataset.kno,
        name: (chip.querySelector(".knm")?.textContent || "").trim(),
      }))
      .filter((item) => item.kno);
  }

  function save_draw_form_links(drw) {
    if (!enabled || !enabled_draw_form || draw_form_links_cleared || !drw) {
      return;
    }
    const fg = collect_draw_form_chips(drw, "fg");
    const bg = collect_draw_form_chips(drw, "bg");
    const json = JSON.stringify({ fg, bg });
    if (json === last_saved_draw_links) return;
    last_saved_draw_links = json;
    try {
      localStorage.setItem(draw_form_links_storage_key(), json);
    } catch (error) {
      // 保存できなくても描出自体は続行する
    }
  }

  function restore_draw_form_links(drw) {
    if (!enabled || !enabled_draw_form || !drw) return false;

    const fg_zone = drw.querySelector(".fg");
    const bg_zone = drw.querySelector(".bg");
    if (!fg_zone || !bg_zone) return false;

    const ae = get_delite_ae();
    if (!ae || !ae.DG || !ae.DG.main || !ae.DG.main.own_oln_new) {
      return false;
    }

    let saved = null;
    try {
      saved = JSON.parse(
        localStorage.getItem(draw_form_links_storage_key()) || "null"
      );
    } catch (error) {
      saved = null;
    }

    if (!saved || (!saved.fg?.length && !saved.bg?.length)) {
      last_saved_draw_links = JSON.stringify({ fg: [], bg: [] });
      return true;
    }

    for (const item of saved.fg || []) {
      if (!item || !item.kno) continue;
      try {
        add_official_draw_form_chip(
          "fg",
          item.kno,
          item.name || item.kno,
          false
        );
      } catch (error) {
        console.warn("[Dlite Util] 前景リンクを復元できませんでした", error);
      }
    }
    for (const item of saved.bg || []) {
      if (!item || !item.kno) continue;
      try {
        add_official_draw_form_chip(
          "bg",
          item.kno,
          item.name || item.kno,
          false
        );
      } catch (error) {
        console.warn("[Dlite Util] 後景リンクを復元できませんでした", error);
      }
    }

    last_saved_draw_links = JSON.stringify({
      fg: saved.fg || [],
      bg: saved.bg || [],
    });
    return true;
  }

  function sync_draw_form_links() {
    if (!enabled || !enabled_draw_form) return;
    const drw = document.getElementById("drw");
    if (!drw) return;

    if (restored_drw !== drw) {
      restored_drw = drw;
      draw_form_restored = false;
    }

    if (!draw_form_restored) {
      draw_form_restored = restore_draw_form_links(drw);
    }
    if (draw_form_restored) save_draw_form_links(drw);
  }

  function clear_saved_draw_form_links() {
    draw_form_links_cleared = true;
    last_saved_draw_links = "";
    try {
      localStorage.removeItem(draw_form_links_storage_key());
    } catch (error) {
      // 保存領域が使えなくても続行
    }
  }

  function attach_draw_form_clear_on_success(xhr) {
    if (!xhr || xhr._dltUtilDrawFormClearWrapper) return;
    const original = xhr.onloadend;
    const wrapper = function (event) {
      if (this.status >= 200 && this.status < 300) {
        clear_saved_draw_form_links();
      }
      if (typeof original === "function") {
        original.call(this, event);
      }
    };
    wrapper._dltUtilDrawFormClearWrapper = true;
    wrapper._dltUtilOriginal = original;
    xhr.onloadend = wrapper;
  }

  function handle_draw_form_drag_over(event) {
    const zone = event.target.closest("#drw .fg, #drw .bg");
    if (!zone) return;
    if (!enabled || !enabled_draw_form) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    zone.classList.add("hl");
  }

  function handle_draw_form_drag_leave(event) {
    const zone = event.target.closest("#drw .fg, #drw .bg");
    if (!zone) return;
    if (!event.relatedTarget || !zone.contains(event.relatedTarget)) {
      zone.classList.remove("hl");
    }
  }

  function handle_draw_form_drop(event) {
    const zone = event.target.closest("#drw .fg, #drw .bg");
    if (!zone) return;
    if (!enabled || !enabled_draw_form) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    zone.classList.remove("hl");

    const data = read_draw_form_drag_data(event.dataTransfer);
    if (!data || !data.kno) return;

    const direction = zone.classList.contains("bg") ? "bg" : "fg";
    try {
      add_official_draw_form_chip(direction, data.kno, data.name);
    } catch (error) {
      notify_link_error(error);
    }
  }

  function read_draw_form_drag_data(dataTransfer) {
    if (!dataTransfer) return null;

    let raw = "";
    try {
      raw = dataTransfer.getData("application/json");
    } catch (error) {
      raw = "";
    }
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ikon) raw = parsed.ikon;
      } catch (error) {
        // JSON でない場合は text/plain を試す
      }
    }
    if (!raw) {
      try {
        raw = dataTransfer.getData("text/plain");
      } catch (error) {
        raw = "";
      }
    }
    if (!raw) return null;

    const kno_match = raw.match(
      /K#(?:[0-9A-Z]{1,4})?\/[0-9A-Z]{4}(?:-[0-9A-Z]{4})?/i
    );
    if (!kno_match) return null;

    const kno = complete_relative_kno(
      kno_match[0],
      normalize_ego(get_current_ego())
    );
    let name = "";
    const name_match = raw.match(/[{｛]\s*([^{}｝]*?)\s+K#[0-9A-Z/\-]+/i);
    if (name_match) name = name_match[1].trim();

    return { kno, name };
  }

  function start_official_draw_form_patch() {
    if (patch_official_new_elm_ikon()) return;
    const timer = setInterval(() => {
      if (patch_official_new_elm_ikon()) clearInterval(timer);
    }, 250);
    const timeout = setTimeout(() => clearInterval(timer), 30000);
    if (typeof timer.unref === "function") timer.unref();
    if (typeof timeout.unref === "function") timeout.unref();
  }

  function patch_official_new_elm_ikon() {
    const ae = get_delite_ae();
    if (!ae || !ae.DG || typeof ae.DG.new_elm_ikon !== "function") {
      return false;
    }
    if (ae.DG._dltUtilNewElmIkonPatched) return true;

    const original = ae.DG.new_elm_ikon;
    ae.DG.new_elm_ikon = function (oln) {
      const self = this;
      let current = null;
      try {
        current = self && typeof self.oln === "function" ? self.oln() : null;
      } catch (error) {
        current = null;
      }

      if (current && typeof current.kno === "function" && !current.kno()) {
        const ego = normalize_ego(get_current_ego());
        const previous_kno = current.own_kno;
        if (ego) current.own_kno = ae.kno(`${ego}/0000`);
        try {
          return original.call(self, oln);
        } finally {
          current.own_kno = previous_kno;
        }
      }
      return original.call(self, oln);
    };

    ae.DG._dltUtilNewElmIkonPatched = true;
    return true;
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
