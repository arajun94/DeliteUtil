// Delite Util — デライト (dlt.kitetu.com) の描出時に輪括を自動で引き入れる
// このスクリプトはページの MAIN world で動作し、XMLHttpRequest をフックする。
(() => {
  "use strict";

  const DLT_ORIGIN = "https://dlt.kitetu.com";
  const ENABLED_STORAGE_KEY = "dlt_util_enabled";
  const KNM_STORAGE_KEY = "dlt_util_knm";
  const DLN_STORAGE_KEY = "dlt_util_dln";
  const NAMELESS_STORAGE_KEY = "dlt_util_nameless";
  const LINK_FIELD_STORAGE_KEY = "dlt_util_link_field";
  const ARE_BUTTON_STORAGE_KEY = "dlt_util_are_button";
  const DRAW_FORM_STORAGE_KEY = "dlt_util_draw_form";
  const DRAW_TOP_STORAGE_KEY = "dlt_util_draw_top";
  const COPY_DLN_STORAGE_KEY = "dlt_util_copy_dln";
  const HOVER_STORAGE_KEY = "dlt_util_hover";
  const WARN_DUPLICATE_STORAGE_KEY = "dlt_util_warn_duplicate";
  const FIELD_HOVER_FOCUS_STORAGE_KEY = "dlt_util_field_hover_focus";
  const PREVENT_SELF_STORAGE_KEY = "dlt_util_prevent_self";
  const DELETE_BUTTON_STORAGE_KEY = "dlt_util_delete_button";
  const BRACE_TAB_STORAGE_KEY = "dlt_util_brace_tab";
  const CHIP_COPY_STORAGE_KEY = "dlt_util_chip_copy";
  const RELATION_SYNC_STORAGE_KEY = "dlt_util_relation_sync";
  const DEFAULT_ENABLED = true;

  // 知名にこの名前を入れると、知名・描写とも空の輪郭として描出する。
  // デライト本体は両方空の投稿をUIでブロックするため、特殊名をトリガーにする。
  const NAMELESS_MARKER = "無名無描写";
  const NAMELESS_EDIT_MARKER = "\u200b";

  // 何らかの知番（EGO のみ・相対を含む）を含む輪符かどうか。
  // 描写内の知番付き輪括はデライト本体が処理するため、拡張機能では扱わない。
  const KNO_PATTERN =
    /K#(?:[0-9A-Z]+(?:-[0-9A-Z]+)*\/[0-9A-Z]+(?:-[0-9A-Z]+)*|[0-9A-Z]+(?:-[0-9A-Z]+)*|\/[0-9A-Z]+(?:-[0-9A-Z]+)*)/i;

  // 輪括から、引き入れ対象となる完全な知番を取り出す。
  // 相対知番 K#/XXXX も含む（EGO のみの参照は対象外）。
  const KNO_EXTRACT_PATTERN =
    /K#(?:[0-9A-Z]+(?:-[0-9A-Z]+)*)?\/[0-9A-Z]+(?:-[0-9A-Z]+)*/i;

  // 起動直後は bridge から届く保存済み設定を待つ。localStorage が古い
  // 状態で残っていても、一瞬だけ拡張UIが有効になるのを防ぐ。
  let enabled = false;
  const stored_enabled = load_flag(ENABLED_STORAGE_KEY);
  let bridge_state_ready = false;
  let enabled_fallback_timer = null;
  let enabled_knm = load_flag(KNM_STORAGE_KEY);
  let enabled_dln = load_flag(DLN_STORAGE_KEY, false);
  let enabled_nameless = load_flag(NAMELESS_STORAGE_KEY);
  let enabled_link_field = load_flag(LINK_FIELD_STORAGE_KEY);
  let enabled_are_button = load_flag(ARE_BUTTON_STORAGE_KEY);
  let enabled_draw_form = load_flag(DRAW_FORM_STORAGE_KEY);
  let enabled_draw_top = load_flag(DRAW_TOP_STORAGE_KEY, false);
  let enabled_copy_dln = load_flag(COPY_DLN_STORAGE_KEY);
  let enabled_hover = load_flag(HOVER_STORAGE_KEY);
  let enabled_warn_duplicate = load_flag(WARN_DUPLICATE_STORAGE_KEY);
  let enabled_field_hover_focus = load_flag(
    FIELD_HOVER_FOCUS_STORAGE_KEY,
    true
  );
  let enabled_prevent_self = load_flag(PREVENT_SELF_STORAGE_KEY, true);
  let enabled_delete_button = load_flag(DELETE_BUTTON_STORAGE_KEY);
  let enabled_brace_tab = load_flag(BRACE_TAB_STORAGE_KEY);
  let enabled_chip_copy = load_flag(CHIP_COPY_STORAGE_KEY);
  let enabled_relation_sync = load_flag(RELATION_SYNC_STORAGE_KEY);
  // 起動直後の bridge メッセージでも参照できるよう、UI状態は先に初期化する。
  let copy_tip_el = null;
  let copy_tip_hide_timer = null;
  let copy_tip_locked = false;
  let plain_status_tip_at = 0;
  let plain_status_tip_el = null;
  let plain_status_tip_message = "";
  let plain_status_unlock_timer = null;
  let plain_status_highlight_el = null;
  let plain_link_status_seen = new WeakSet();
  let touch_hover_target = null;
  let last_field_pointer_type = "";
  let touch_pending = null;
  let touch_pending_timer = null;
  let touch_gesture = null;
  let last_touch_scroll_at = 0;
  let last_touch_open_at = 0;
  let last_touch_open_el = null;
  let draw_warning_pending_button = null;
  let draw_warning_armed_button = null;
  let draw_warning_armed_name = "";
  let draw_warning_armed_label = "";
  let draw_warning_armed_style = null;
  let draw_warning_arm_timer = null;
  let field_status_unlock_timer = null;
  const search_create_locks = new Map();
  const edited_name_watchers = new Map();
  let are_resize_observer = null;
  let delite_ae_cache = null;
  enabled_fallback_timer = setTimeout(() => {
    enabled_fallback_timer = null;
    if (bridge_state_ready) return;
    bridge_state_ready = true;
    enabled = stored_enabled;
    if (enabled) {
      install_delete_buttons();
      sync_draw_form_links();
    }
    enhance_draw_form_ui();
    sync_copy_dln_buttons();
    sync_draw_form_position();
  }, 500);
  if (typeof enabled_fallback_timer.unref === "function") {
    enabled_fallback_timer.unref();
  }

  let delete_ui_started = false;
  let delete_ui_timer = null;
  let link_field_ui_started = false;
  let link_field_timer = null;
  const DRAW_FORM_LINKS_STORAGE_PREFIX = "dlt_util_draw_form_links__";
  let draw_form_restored = false;
  let restored_drw = null;
  let draw_form_links_cleared = false;
  let draw_form_moved_node = null;
  let draw_form_parent = null;
  let draw_form_next_sibling = null;
  let last_saved_draw_links = "";
  const DRAW_BALL_ID = "dlt-util-draw-ball";
  const draw_ball_cache = new Map();
  const draw_ball_page_cache = new Map();
  const draw_ball_panels = [];
  let draw_ball_close_timer = null;
  let hover_preload = null;
  const HOVER_OPEN_MIN_DELAY = 400;
  let draw_ball_child_close_timer = null;
  let draw_ball_child_close_depth = null;
  let draw_ball_mini_guard = null;
  let last_mouse_x = null;
  let last_mouse_y = null;
  let draw_ball_scroll_hold = false;
  let draw_ball_scroll_hold_until = 0;
  let drag_in_progress = false;

  function load_flag(key, default_value = DEFAULT_ENABLED) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? default_value : value === "1";
    } catch (error) {
      return default_value;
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
      bridge_state_ready = true;
      if (enabled_fallback_timer) {
        clearTimeout(enabled_fallback_timer);
        enabled_fallback_timer = null;
      }
      const was_enabled = enabled;
      enabled = data.enabled;
      persist_flag(ENABLED_STORAGE_KEY, enabled);
      if (!enabled) {
        try {
          close_draw_ball();
          release_hover_locks();
          remove_draw_ball_style();
          remove_copy_tip();
        } catch (error) {
          // 後片付けが一部失敗しても拡張UIを残さない
          const tip = document.getElementById("dlt-util-copy-tip");
          if (tip) tip.remove();
          const style = document.getElementById("dlt-util-draw-ball-style");
          if (style) style.remove();
        }
        remove_delete_ui();
        remove_extension_draw_form_chips();

        clear_touch_pending();
        touch_hover_target = null;
        last_touch_open_at = 0;
        last_touch_open_el = null;
        draw_warning_pending_button = null;
        plain_link_status_seen = new WeakSet();
        plain_status_tip_at = 0;
        plain_status_tip_el = null;
        plain_status_tip_message = "";
        if (plain_status_unlock_timer) {
          clearTimeout(plain_status_unlock_timer);
          plain_status_unlock_timer = null;
        }
        if (field_status_unlock_timer) {
          clearTimeout(field_status_unlock_timer);
          field_status_unlock_timer = null;
        }
        if (draw_warning_arm_timer) {
          clearTimeout(draw_warning_arm_timer);
          draw_warning_arm_timer = null;
        }
        reset_draw_save_warning_arm();
        if (delete_ui_timer) {
          clearTimeout(delete_ui_timer);
          delete_ui_timer = null;
        }
        if (link_field_timer) {
          clearTimeout(link_field_timer);
          link_field_timer = null;
        }
        if (list_refresh_timer) {
          clearTimeout(list_refresh_timer);
          list_refresh_timer = null;
        }
        list_sync_pending = false;
      } else if (!was_enabled) {
        install_delete_buttons();
      }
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
    if (typeof data.are_button === "boolean") {
      enabled_are_button = data.are_button;
      persist_flag(ARE_BUTTON_STORAGE_KEY, enabled_are_button);
    }
    if (typeof data.draw_form === "boolean") {
      enabled_draw_form = data.draw_form;
      persist_flag(DRAW_FORM_STORAGE_KEY, enabled_draw_form);
      enhance_draw_form_ui();
    }
    if (typeof data.draw_top === "boolean") {
      enabled_draw_top = data.draw_top;
      persist_flag(DRAW_TOP_STORAGE_KEY, enabled_draw_top);
    }
    if (typeof data.copy_dln === "boolean") {
      enabled_copy_dln = data.copy_dln;
      persist_flag(COPY_DLN_STORAGE_KEY, enabled_copy_dln);
    }
    if (typeof data.hover === "boolean") {
      enabled_hover = data.hover;
      persist_flag(HOVER_STORAGE_KEY, enabled_hover);
      if (!enabled_hover) {
        close_draw_ball();
        release_hover_locks();
        // 置き換え用のCSS・独自チップ・ステータス状態も片付ける。
        // 公式の #tip に残した pointer-events 等もここで戻す。
        remove_draw_ball_style();
        remove_copy_tip();
        plain_status_tip_at = 0;
        plain_status_tip_el = null;
        plain_status_tip_message = "";
        if (plain_status_unlock_timer) {
          clearTimeout(plain_status_unlock_timer);
          plain_status_unlock_timer = null;
        }
      }
    }
    if (typeof data.warn_duplicate === "boolean") {
      enabled_warn_duplicate = data.warn_duplicate;
      persist_flag(WARN_DUPLICATE_STORAGE_KEY, enabled_warn_duplicate);
      if (!enabled_warn_duplicate) reset_draw_save_warning_arm();
    }
    if (typeof data.field_hover_focus === "boolean") {
      enabled_field_hover_focus = data.field_hover_focus;
      persist_flag(
        FIELD_HOVER_FOCUS_STORAGE_KEY,
        enabled_field_hover_focus
      );
    }
    if (typeof data.prevent_self === "boolean") {
      enabled_prevent_self = data.prevent_self;
      persist_flag(PREVENT_SELF_STORAGE_KEY, enabled_prevent_self);
    }
    if (typeof data.delete_button === "boolean") {
      enabled_delete_button = data.delete_button;
      persist_flag(DELETE_BUTTON_STORAGE_KEY, enabled_delete_button);
      if (enabled_delete_button) {
        install_delete_buttons();
      } else {
        if (delete_ui_timer) {
          clearTimeout(delete_ui_timer);
          delete_ui_timer = null;
        }
        remove_delete_ui();
      }
    }
    if (typeof data.brace_tab === "boolean") {
      enabled_brace_tab = data.brace_tab;
      persist_flag(BRACE_TAB_STORAGE_KEY, enabled_brace_tab);
    }
    if (typeof data.chip_copy === "boolean") {
      enabled_chip_copy = data.chip_copy;
      persist_flag(CHIP_COPY_STORAGE_KEY, enabled_chip_copy);
      if (!enabled_chip_copy) remove_copy_tip();
    }
    if (typeof data.relation_sync === "boolean") {
      enabled_relation_sync = data.relation_sync;
      persist_flag(RELATION_SYNC_STORAGE_KEY, enabled_relation_sync);
    }

    sync_draw_form_links();
    sync_are_buttons();
    sync_copy_dln_buttons();
    sync_draw_form_position();
    strip_nameless_edit_markers();
    mark_invisible_nameless_dlns();
    snapshot_edit_articles();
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
  start_official_mini_patch();
  start_knest_relations_patch();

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
    const edit_write = parse_dlt_edit_write(url, method, param);
    if (edit_write) {
      if (handle_edit_save(this, edit_write.kno, param, body)) {
        return undefined;
      }
      return originalSend.apply(this, arguments);
    }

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
      console.info("[Delite Util] 無名無描写輪郭として描出します");
      attach_draw_form_clear_on_success(this);
      // ページ本来の onloadend はそのまま残す（一覧の再読み込みを妨げない）
      // send() の戻り値は通常の XHR と同じ undefined にする。
      queue
        .enqueue(() => {
          if (!enabled || !enabled_nameless) {
            return originalSend.apply(this, [body]);
          }
          const new_param = new URLSearchParams(param);
          new_param.set("knm", "");
          new_param.set("dln", "");
          return originalSend.apply(this, [new_param.toString()]);
        })
        .catch((error) => {
          console.warn("[Delite Util] 送信処理に失敗しました", error);
        });
      return undefined;
    }

    // 知名・描写の自動処理が両方オフでも、描出成功後のフォーム下書きは消す
    if (!enabled_knm && !enabled_dln) {
      attach_draw_form_clear_on_success(this);
      return originalSend.apply(this, arguments);
    }

    // 実際に送信する時点の設定を auto_drg にも渡す
    const options = { knm: enabled_knm, dln: enabled_dln };
    // 投稿（queue の100ms待ちを含む）と並行して輪括の検索・作成を進める。
    // 先に検索を開始することで、投稿直後の一覧でも新しい投稿が埋もれにくくする。
    const kno_search_promise = search_knos(param, options).catch((error) => {
      console.warn("[Delite Util] 輪括の検索に失敗しました", error);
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
      const finish = (preserve_position = false) => {
        if (preserve_position) preserve_list_position_after_draw();
        if (typeof originalOnloadend === "function") {
          originalOnloadend.call(this, event);
        }
      };

      if (this.status < 200 || this.status >= 300) {
        console.warn(
          `[Delite Util] 投稿が失敗したため自動処理を中止しました (HTTP ${this.status})`
        );
        finish();
        return;
      }

      clear_saved_draw_form_links();

      auto_drg(param, options, kno_search_promise)
        .catch((error) => {
          console.warn("[Delite Util] 自動処理に失敗しました", error);
        })
        .finally(() => finish(true));
    };
    wrapper._dltUtilWrapper = true;
    wrapper._dltUtilOriginal = originalOnloadend;
    this.onloadend = wrapper;

    queue
      .enqueue(() => {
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
      })
      .catch((error) => {
        console.warn("[Delite Util] 送信処理に失敗しました", error);
      });
    return undefined;
  };

  async function auto_drg(param, options, search_promise) {
    if (!enabled || (!options.knm && !options.dln)) return;

    const raw_knm = param.get("knm");
    const stripped_knm = remove_links(raw_knm);

    // 知名の自動処理がオンのときは、送信した知名（波括弧を除いた名前）で
    // 投稿先を探す。オフのときは送信した知名（波括弧を残したまま）で探し、
    // 見つからなければ波括弧を除いた名前でも試す。
    const lookup_names = (options.knm
      ? [stripped_knm]
      : [raw_knm, stripped_knm]
    ).filter((name) => typeof name === "string" && name.length > 0);

    const bracket_names = extract_name_links(param.get("dln"));

    // 知名がなくても、描写内の輪括名から投稿先を特定できる。
    // どちらも投稿先の手がかりがない場合だけ中止する。
    if (lookup_names.length === 0 && bracket_names.length === 0) {
      console.warn(
        "[Delite Util] 投稿先を特定できる知名・輪括がないため、自動処理を中止しました"
      );
      return;
    }

    const kno_search_promise =
      search_promise ||
      search_knos(param, options).catch((error) => {
        console.warn("[Delite Util] 輪括の検索に失敗しました", error);
        return [];
      });

    const post_ego = normalize_ego(param.get("ego"));

    // 投稿直後の記事から、投稿先の知番と、既にサーバー側で
    // 解釈されている輪括（知名・描写の両方）を取得する。
    // 知名のない輪郭は、描写内の輪括名が一致する最新の記事から特定する。
    const pstd_kno_and_link_promise =
      lookup_names.length > 0
        ? get_pstd_kno_and_link(lookup_names, post_ego)
        : get_pstd_kno_by_content(param, bracket_names);

    const [search_links, [kno, links_kno]] = await Promise.all([
      kno_search_promise,
      pstd_kno_and_link_promise,
    ]);

    const kno_ego = typeof kno === "string" ? kno.split("/")[0] : "";

    // 同名の他人の輪郭を拾ってしまった場合は、書き込みを行わない
    if (kno_ego && kno_ego !== "K#" && normalize_ego(kno_ego) !== post_ego) {
      console.warn(
        "[Delite Util] 投稿先の輪郭が自分のものではないため、自動処理を中止しました"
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

  function parse_dlt_edit_write(url, method, param) {
    if (method !== "POST" && method !== "PUT") return null;

    let parsed;
    try {
      parsed = new URL(url, location.href);
    } catch (error) {
      return null;
    }
    if (parsed.origin !== location.origin) return null;
    if (parsed.searchParams.get("fmt") !== "HTML") return null;
    if (
      !parsed.searchParams.has("knm") &&
      !parsed.searchParams.has("dln")
    ) {
      return null;
    }
    if (param.get("ego") === null || param.get("knm") === null) {
      return null;
    }

    const match = parsed.pathname.match(
      /^\/KNo\.([0-9A-Z-]+)\/([0-9A-Z-]+)(?:\/.*)?$/i
    );
    if (!match) return null;
    return {
      kno: `K#${match[1].toUpperCase()}/${match[2].toUpperCase()}`,
    };
  }

  function handle_edit_save(xhr, kno, param, body) {
    if (!enabled || !enabled_knm) return false;
    const raw_knm = param.get("knm");
    if (typeof raw_knm !== "string" || !/[{}]/.test(raw_knm)) {
      return false;
    }

    const stripped_knm = remove_links(raw_knm);
    let sent_stripped = false;

    // 知名の変更でも、知名内の輪括を検索・作成して引き入れる。
    // 描写の自動処理は従来どおり新規描出時だけに限定する。
    // 新しいリンク先の公開設定は、編集中の輪郭の設定を使う。
    const search_param = new URLSearchParams(param);
    search_param.set("upub", resolve_edit_upub(kno));
    const search_promise = search_knos(search_param, {
      knm: true,
      dln: false,
    }).catch((error) => {
      console.warn("[Delite Util] 輪括の検索に失敗しました", error);
      return [];
    });

    let originalOnloadend = xhr.onloadend;
    if (
      typeof originalOnloadend === "function" &&
      originalOnloadend._dltUtilWrapper
    ) {
      originalOnloadend = originalOnloadend._dltUtilOriginal;
    }

    const wrapper = function (event) {
      const finish = (preserve_position = false, saved = false) => {
        if (preserve_position) preserve_list_position_after_draw();
        try {
          if (typeof originalOnloadend === "function") {
            originalOnloadend.call(this, event);
          }
        } finally {
          if (saved && sent_stripped) {
            watch_edited_name_local(kno, stripped_knm);
            draw_ball_cache.clear();
            draw_ball_page_cache.clear();
          }
        }
      };

      if (this.status < 200 || this.status >= 300) {
        console.warn(
          `[Delite Util] 書き直しに失敗したため自動処理を中止しました (HTTP ${this.status})`
        );
        finish();
        return;
      }

      auto_drg_edit(kno, search_promise)
        .catch((error) => {
          console.warn("[Delite Util] 自動処理に失敗しました", error);
        })
        .finally(() => finish(true, true));
    };
    wrapper._dltUtilWrapper = true;
    wrapper._dltUtilOriginal = originalOnloadend;
    xhr.onloadend = wrapper;

    queue
      .enqueue(() => {
        // 送信待ちの間に切り替えられた場合は、その時点の設定で本文を組み立てる
        if (!enabled || !enabled_knm) {
          sent_stripped = false;
          return originalSend.apply(xhr, [body]);
        }
        sent_stripped = true;
        const new_param = new URLSearchParams(param);
        new_param.set("knm", stripped_knm);
        return originalSend.apply(xhr, [new_param.toString()]);
      })
      .catch((error) => {
        console.warn("[Delite Util] 送信処理に失敗しました", error);
      });
    return true;
  }

  async function auto_drg_edit(kno, search_promise) {
    if (!enabled || !enabled_knm || !kno) return;
    const links = await search_promise;
    if (!enabled || !enabled_knm) return;
    await drg_in(kno, links);
    if (links.length === 0) return;

    // 書き直し画面は知名・描写だけを更新するため、追加した前景が
    // ページ上の前景チップにも出るよう公式クライアントに同期させる。
    const delite = get_delite_ae();
    try {
      if (delite && delite.DG && typeof delite.DG.sync_g === "function") {
        delite.DG.sync_g(kno);
      }
    } catch (error) {
      // 同期できなくても関係は反映済み
    }
    await delay(400);
  }

  async function search_knos(param, options) {
    const ego = normalize_ego(param.get("ego"));
    const final_name = options.knm
      ? remove_links(param.get("knm")).trim()
      : "";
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
          // 知番のない EGO 参照などは対象外。
          // 知名そのものと同じ名前の輪括は、自分自身の前景リンクを
          // 新しく作らない（同名輪郭の重複防止）。
          if (final_name && trimmed === final_name) continue;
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

  function article_timestamp_key(article) {
    if (!article) return "";
    const values = Array.from(
      article.querySelectorAll(".etc time[datetime]")
    ).map((time) => time.getAttribute("datetime") || "");
    const meta = article.querySelector(
      '.etc meta[itemprop*="dateCreated"], meta[itemprop*="dateCreated"]'
    );
    if (meta) values.push(meta.getAttribute("content") || "");
    return values.filter(Boolean).sort().pop() || "";
  }

  async function get_pstd_kno_and_link(knms, ego) {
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
          const doc = new DOMParser().parseFromString(
            xhr.responseText,
            "text/html"
          );
          // 部分一致の検索結果から、投稿した知名と完全一致し、かつ
          // 自分の輪郭である記事だけを選ぶ。同名が複数ある場合は
          // 最新の描出日時のものを投稿直後の記事として扱う。
          let article = null;
          let best_key = "";
          for (const el of doc.querySelectorAll(
            "article.mg.oln[data-kno]"
          )) {
            if (article_name(el) !== knm) continue;
            const raw_kno = el.dataset ? el.dataset.kno : "";
            if (!raw_kno) continue;
            const full_kno = complete_relative_kno(raw_kno, ego);
            if (
              normalize_ego(full_kno.split("/")[0]) !==
              normalize_ego(ego)
            ) {
              continue;
            }
            const key = article_timestamp_key(el);
            if (!article || key > best_key) {
              article = el;
              best_key = key;
            }
          }
          if (!article) continue;

          const kno = complete_relative_kno(article.dataset.kno, ego);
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

        // 新しく作成した輪括は描写が空なので、描写内に輪括名を
        // 完全一致で含む記事だけを投稿先の候補にする。
        // 部分一致や先頭12件の制限で、別の記事を選ばないようにする。
        for (const article of articles) {
          const dln = article.querySelector(".dln");
          if (!dln) continue;

          const text = dln.textContent || "";
          const names = new Set(
            Array.from(dln.querySelectorAll("[data-src]"))
              .map((el) => (el.getAttribute("data-src") || "").trim())
              .filter(Boolean)
          );
          extract_links(text).forEach((link) => {
            const name = link.replace(KNO_PATTERN, "").trim();
            if (name) names.add(name);
          });
          if (text.trim()) names.add(text.trim());

          const matched = candidates.some((name) => names.has(name));
          if (!matched) continue;

          const kno = article.dataset.kno;
          if (!kno) continue;

          // 本文（描写）内の輪括だけを対象にする。前景・後景のリンクは
          // 公式UIが既に設定しているため、ここで逆方向のリンクを作らない。
          const links_kno = Array.from(dln.querySelectorAll(".oln"))
            .map((el) => el.dataset.kno)
            .filter(Boolean);
          const links_unk = Array.from(dln.querySelectorAll(".oln_unk"))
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

  function article_name(article) {
    if (!article) return "";
    const knm =
      article.querySelector("h1 .knm") ||
      article.querySelector(".ikon > .knm") ||
      article.querySelector(".knm");
    if (!knm) return "";
    return (knm.getAttribute("data-src") || knm.textContent || "").trim();
  }

  function knm_search_url(knm) {
    // 作成直後の検索がキャッシュや索引の遅れで 404 にならないよう、
    // 毎回タイムスタンプを付けて検索する。
    return `${DLT_ORIGIN}/?kw=%26${encodeURIComponent(
      remove_links(knm)
    )}&rdr&fmt=JSON&_=${Date.now()}`;
  }

  async function search_knos_by_knms(knms, param) {
    const result = await search_or_create_knos_by_knms(knms, param);
    return result.knos;
  }

  function shared_search_task(name, ego, param) {
    const lock_key = `${ego}\u0000${name}`;
    const pending = search_create_locks.get(lock_key);
    if (pending) return pending;

    const task = search_or_create_knos_by_knms_inner([name], param);
    search_create_locks.set(lock_key, task);
    task.then(
      () => {
        if (search_create_locks.get(lock_key) === task) {
          search_create_locks.delete(lock_key);
        }
      },
      () => {
        if (search_create_locks.get(lock_key) === task) {
          search_create_locks.delete(lock_key);
        }
      }
    );
    return task;
  }

  async function search_or_create_knos_by_knms(knms, param) {
    const names = Array.from(
      new Set(
        knms.filter(
          (name) => typeof name === "string" && name.length > 0
        )
      )
    );
    if (names.length === 0) {
      return { knos: [], created: [], multiple: [] };
    }

    // 名前ごとに進行中の検索・作成を共有する。複数名の一括処理でも
    // 同じ名前を同時に作成して重複しないようにする。
    const ego = normalize_ego(param.get("ego"));
    const results = await Promise.all(
      names.map((name) => shared_search_task(name, ego, param))
    );

    const knos = [];
    const created = [];
    const multiple = [];
    const seen = new Set();
    for (const result of results) {
      for (const kno of (result && result.knos) || []) {
        if (!kno || seen.has(kno)) continue;
        seen.add(kno);
        knos.push(kno);
      }
      for (const name of (result && result.created) || []) {
        if (!created.includes(name)) created.push(name);
      }
      for (const name of (result && result.multiple) || []) {
        if (!multiple.includes(name)) multiple.push(name);
      }
    }
    return { knos, created, multiple };
  }

  async function search_or_create_knos_by_knms_inner(knms, param) {
    // 既存の輪郭と、新規作成した輪郭の両方を引き入れ対象に残す。
    // （以前は1件でも未作成があると既存分の結果を捨ててしまっていた）
    const found = new Map();

    function collect(xhr, knm) {
      if (!xhr || xhr.status !== 200) return;
      try {
        const kno = JSON.parse(xhr.responseText).kno;
        if (kno) found.set(knm, kno);
      } catch (error) {
        console.warn("[Delite Util] 輪括の応答を解析できませんでした", error);
      }
    }

    let xhr_promises = knms.map((knm) =>
      xhrGET(knm_search_url(knm)).catch((xhr) => xhr)
    );
    let xhrs = await Promise.all(xhr_promises);
    xhrs.forEach((xhr, i) => collect(xhr, knms[i]));

    // 300 は同名の輪郭が複数ある状態。作成せず、呼び出し側で
    // 「複数描出あり」チップを出せるようにする。
    const multiple_knms = xhrs
      .map((xhr, i) => [xhr, knms[i]])
      .filter(([xhr]) => xhr && xhr.status === 300)
      .map(([, knm]) => knm);

    const unexisted_knms = xhrs
      .map((xhr, i) => [xhr, knms[i]])
      .filter(([xhr]) => xhr && xhr.status === 404)
      .map(([, knm]) => knm);
    const created_knms = [];

    if (unexisted_knms.length > 0) {
      // 検索中に全体オフへ切り替えられた場合は、新しい輪郭を作らない。
      if (!enabled) {
        return {
          knos: Array.from(found.values()),
          created: [],
          multiple: multiple_knms,
        };
      }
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
        attempt < 6 && remaining.length > 0;
        attempt++
      ) {
        if (!enabled) break;
        if (attempt > 0) await delay(500 * attempt);
        const retry_xhrs = await Promise.all(
          remaining.map((knm) =>
            xhrGET(knm_search_url(knm)).catch((xhr) => xhr)
          )
        );
        retry_xhrs.forEach((xhr, i) => collect(xhr, remaining[i]));
        remaining = remaining.filter((knm) => !found.has(knm));
      }

      if (remaining.length > 0 && enabled) {
        // 最後に、作成者の EGO を明示した検索でも確認する。
        await delay(1000);
        const fallback_xhrs = await Promise.all(
          remaining.map((knm) => {
            const kw = ego
              ? `${ego} & ${remove_links(knm)}`
              : `&${remove_links(knm)}`;
            return xhrGET(
              `${DLT_ORIGIN}/?kw=${encodeURIComponent(
                kw
              )}&rdr&fmt=JSON&_=${Date.now()}`
            ).catch((xhr) => xhr);
          })
        );
        fallback_xhrs.forEach((xhr, i) => collect(xhr, remaining[i]));
        remaining = remaining.filter((knm) => !found.has(knm));
      }

      if (remaining.length > 0) {
        console.warn(
          "[Delite Util] 作成した輪郭を検索で確認できませんでした",
          remaining
        );
      }
    }

    for (const knm of unexisted_knms) {
      if (found.has(knm)) created_knms.push(knm);
    }

    return {
      knos: Array.from(found.values()),
      created: created_knms,
      multiple: multiple_knms,
    };
  }

  function resolve_upub(param) {
    // 投稿時の公開設定を新しい輪郭にも引き継ぐ（0 = 公開, 14 = 未公開）。
    // 設定を取得できない場合は、誤って公開しないよう未公開 (14) にする。
    let upub = param.get("upub");
    if (upub === null || upub === "") {
      try {
        upub = localStorage.getItem(`Aejs_DG_upub__${normalize_ego(param.get("ego"))}`);
      } catch (error) {
        upub = null;
      }
    }
    return upub === "0" ? "0" : "14";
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
    if (delite_ae_cache) return delite_ae_cache;
    try {
      if (typeof ae !== "undefined" && ae) {
        delite_ae_cache = ae;
        return ae;
      }
    } catch (error) {
      // ae の初期化前（TDZ）など
    }
    try {
      const from_eval = window.eval("typeof ae !== 'undefined' ? ae : null");
      if (from_eval) {
        delite_ae_cache = from_eval;
        return from_eval;
      }
    } catch (error) {
      // eval が使えない環境では window.ae にフォールバック
    }
    if (window.ae) delite_ae_cache = window.ae;
    return delite_ae_cache;
  }

  function normalize_kno(kno) {
    if (typeof kno !== "string") return null;
    const match = kno.match(
      /^K#([0-9A-Z]+(?:-[0-9A-Z]+)*)\/([0-9A-Z]+(?:-[0-9A-Z]+)*)$/i
    );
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
      if (!enabled || !enabled_delete_button) return;
      if (delete_ui_timer) return;
      delete_ui_timer = setTimeout(() => {
        delete_ui_timer = null;
        if (!enabled || !enabled_delete_button) return;
        install_delete_buttons();
      }, 80);
    });

    const root = document.documentElement || document;
    observer.observe(root, { childList: true, subtree: true });
  }

  function are_button_available() {
    // 「あれ」ボタンは無名無描写輪郭を作る機能なので、前提は
    // 無名無描写だけにする（前景・後景の欄の自動引き入れとは独立）。
    return !!(enabled && enabled_nameless && enabled_are_button);
  }

  function handle_are_button_visibility(event) {
    if (!are_button_available()) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest(".sgn_bg, input.drg_in, .dlt-util-are-btn")) {
      return;
    }
    for (const delay of [0, 50, 200, 500]) {
      setTimeout(sync_are_buttons, delay);
    }
  }

  function start_link_field_ui() {
    if (link_field_ui_started) return;
    link_field_ui_started = true;

    document.addEventListener("keydown", handle_link_field_event, true);
    document.addEventListener("keydown", handle_brace_tab_key, true);
    document.addEventListener("click", handle_link_field_event, true);
    document.addEventListener(
      "pointerdown",
      (event) => {
        last_field_pointer_type = event.pointerType || "";
        const target = event.target;
        if (!(target instanceof Element)) return;
        const input = target.closest("input.drg_in");
        if (input) {
          input._dltUtilWasFocusedAtTouch =
            document.activeElement === input;
        }
      },
      true
    );
    document.addEventListener("click", handle_draw_form_sgn_click, true);
    document.addEventListener(
      "mouseover",
      handle_field_hover_focus_in,
      true
    );
    document.addEventListener(
      "mouseout",
      handle_field_hover_focus_out,
      true
    );
    document.addEventListener("dragover", handle_draw_form_drag_over, true);
    document.addEventListener("dragleave", handle_draw_form_drag_leave, true);
    document.addEventListener("drop", handle_draw_form_drop, true);
    document.addEventListener("mousedown", handle_name_drag_mousedown, true);
    document.addEventListener("mouseup", handle_name_drag_end, true);
    document.addEventListener("dragstart", handle_drag_state_start, true);
    document.addEventListener("dragstart", handle_name_drag_start, true);
    document.addEventListener("dragend", handle_drag_state_end, true);
    document.addEventListener("dragend", handle_name_drag_end, true);
    document.addEventListener("drop", handle_drag_state_end, true);
    document.addEventListener("mouseover", handle_ball_chip_hover, true);
    document.addEventListener("mouseout", handle_ball_hover_out, true);
    document.addEventListener(
      "mousemove",
      (event) => {
        const moved =
          last_mouse_x == null ||
          last_mouse_y == null ||
          Math.abs(event.clientX - last_mouse_x) > 2 ||
          Math.abs(event.clientY - last_mouse_y) > 2;
        last_mouse_x = event.clientX;
        last_mouse_y = event.clientY;
        if (
          draw_ball_scroll_hold &&
          moved &&
          Date.now() >= draw_ball_scroll_hold_until
        ) {
          draw_ball_scroll_hold = false;
          if (
            draw_ball_panels.length &&
            !pointer_is_over_draw_ball()
          ) {
            schedule_draw_ball_close();
          }
        }
      },
      { capture: true, passive: true }
    );
    document.addEventListener("click", cancel_hover_open, true);
    document.addEventListener("touchstart", handle_touch_start, {
      capture: true,
      passive: true,
    });
    document.addEventListener("touchmove", handle_touch_move, {
      capture: true,
      passive: true,
    });
    document.addEventListener("touchend", handle_touch_end, true);
    document.addEventListener("touchcancel", handle_touch_cancel, true);
    document.addEventListener("click", handle_touch_click, true);
    document.addEventListener("touchstart", handle_copy_knob_touch_start, {
      capture: true,
      passive: true,
    });
    document.addEventListener("click", handle_copy_knob_click, true);
    document.addEventListener("click", prepare_official_preview_action, true);
    document.addEventListener("click", handle_ball_preview_action_click, true);
    document.addEventListener("click", handle_draw_save_warning, true);
    document.addEventListener("click", handle_edit_name_snapshot, true);
    document.addEventListener("click", handle_nameless_edit_save, true);
    document.addEventListener("click", handle_nameless_edit_open, true);
    document.addEventListener("input", handle_nameless_edit_input, true);
    document.addEventListener("change", handle_nameless_edit_input, true);
    document.addEventListener("click", handle_are_button_visibility, true);
    document.addEventListener("focusin", handle_are_button_visibility, true);
    window.addEventListener("resize", sync_are_buttons);
    window.addEventListener("keydown", handle_draw_save_warning_key, true);
    window.addEventListener("scroll", handle_draw_ball_viewport_change, true);
    window.addEventListener("resize", handle_draw_ball_viewport_change);
    document.documentElement.addEventListener("mouseleave", () => {
      cancel_hover_open();
      if (draw_ball_panels.length) close_draw_ball();
    });

    enhance_draw_form_ui();
    sync_draw_form_links();
    sync_are_buttons();
    sync_copy_dln_buttons();
    sync_draw_form_position();
    mark_invisible_nameless_dlns();

    const observer = new MutationObserver(() => {
      if (!enabled) return;
      if (link_field_timer) return;
      link_field_timer = setTimeout(() => {
        link_field_timer = null;
        if (!enabled) return;
        enhance_draw_form_ui();
        sync_draw_form_links();
        sync_are_buttons();
        sync_copy_dln_buttons();
                sync_draw_form_position();
        strip_nameless_edit_markers();
        mark_invisible_nameless_dlns();
        snapshot_edit_articles();
      }, 80);
    });
    observer.observe(document.documentElement || document, {
      childList: true,
      subtree: true,
    });

    // ホバー内のリンクアイコンに触れると公式UIが欄を表示する。
    // その style / class 変更を拾って「あれ」ボタンを追従させる。
    const are_visibility_observer = new MutationObserver((mutations) => {
      if (!are_button_available()) return;
      const changed = mutations.some(
        (mutation) =>
          mutation.target instanceof Element &&
          mutation.target.matches("input.drg_in")
      );
      if (!changed) return;
      setTimeout(sync_are_buttons, 0);
      setTimeout(sync_are_buttons, 60);
    });
    are_visibility_observer.observe(document.documentElement || document, {
      attributes: true,
      subtree: true,
      attributeFilter: ["style", "class"],
    });
  }

  function sync_draw_form_position() {
    if (!enabled || !enabled_draw_top) {
      if (draw_form_moved_node && draw_form_moved_node.isConnected) {
        const parent = draw_form_moved_node.parentElement;
        const sgn = document.getElementById("sgn_drw");
        const next =
          draw_form_parent === parent ? draw_form_next_sibling : null;
        const has_next =
          next && next.isConnected && next.parentElement === parent;
        if (parent) {
          if (has_next) {
            if (sgn && sgn.parentElement === parent && sgn !== next) {
              parent.insertBefore(sgn, next);
            }
            parent.insertBefore(draw_form_moved_node, next);
          } else if (sgn && sgn.parentElement === parent) {
            parent.append(sgn, draw_form_moved_node);
          } else {
            parent.append(draw_form_moved_node);
          }
        }
      }
      draw_form_moved_node = null;
      draw_form_parent = null;
      draw_form_next_sibling = null;
      return;
    }

    const drw = document.getElementById("drw");
    if (!drw || !drw.parentElement) {
      draw_form_moved_node = null;
      draw_form_parent = null;
      draw_form_next_sibling = null;
      return;
    }
    const parent = drw.parentElement;
    const sgn = document.getElementById("sgn_drw");
    const has_sgn = sgn && sgn.parentElement === parent;
    if (
      !draw_form_parent ||
      draw_form_parent !== parent ||
      draw_form_moved_node !== drw
    ) {
      draw_form_parent = parent;
      draw_form_next_sibling = drw.nextSibling;
    }
    const first = parent.firstElementChild;
    if (first !== drw && (!has_sgn || first !== sgn)) {
      if (has_sgn) {
        parent.prepend(sgn, drw);
      } else {
        parent.prepend(drw);
      }
    }
    draw_form_moved_node = drw;
  }

  function enhance_draw_form_ui() {

    const active = enabled && enabled_draw_form;
    document.querySelectorAll("#drw .sgn_bg").forEach((sgn) => {
      if (!sgn.dataset.dltUtilOrigVisibility) {
        sgn.dataset.dltUtilOrigVisibility = sgn.style.visibility || "";
      }
      if (!sgn.dataset.dltUtilOrigTitleSet) {
        sgn.dataset.dltUtilOrigTitleSet = "1";
        sgn.dataset.dltUtilOrigTitle = sgn.getAttribute("title") || "";
      }
      if (active) {
        sgn.style.visibility = "visible";
        sgn.title = "輪郭を引き入れ";
      } else {
        sgn.style.visibility = sgn.dataset.dltUtilOrigVisibility;
        // 初回オフ時に公式クライアントが title をまだ付けていない場合が
        // あるため、公式の既定文言へ戻す。
        sgn.title = sgn.dataset.dltUtilOrigTitle || "輪郭を引き入れ";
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
    if (!enabled || !enabled_draw_form) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    // 描出フォームでは、リンクアイコンを押すと欄を開いて入力する。
    // ホバー内のリンクアイコンは公式のリンク（?fg= / ?bg=）へ
    // そのまま遷移させる。欄はアイコンへのホバーで公式UIが開く。
    const sgn = target.closest("#drw .sgn_bg");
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
    try {
      input.focus({ preventScroll: true });
    } catch (error) {
      input.focus();
    }
    sync_are_buttons();
  }

  function is_touch_mode() {
    const ae = get_delite_ae();
    try {
      if (ae && typeof ae.b_tch === "function" && ae.b_tch()) {
        return true;
      }
    } catch (error) {
      // 公式判定が使えなくてもフォールバックする
    }
    return "ontouchstart" in window || navigator.maxTouchPoints > 0;
  }

  function find_hover_element(target) {
    if (!(target instanceof Element)) return null;
    const chip = target.closest(".oln.ikon[data-kno]");
    if (chip && !chip.closest(".bln.mini")) {
      return { type: "chip", el: chip };
    }
    const plain = resolve_plain_preview_target(target);
    if (plain) {
      return { type: "plain", el: plain.el || target, plain };
    }
    return null;
  }

  function is_chip_brace_target(target) {
    if (!(target instanceof Element)) return false;
    const knob = target.closest(".knob");
    if (!knob) return false;
    return !!knob.closest(".oln.ikon[data-kno]");
  }

  function open_hover_for_target(target, from_touch = false) {
    if (!enabled || !enabled_hover) return false;
    if (!(target instanceof Element)) return false;

    if (plain_status_highlight_el) {
      const link = target.closest("a.oln_unk, a.oln");
      if (link !== plain_status_highlight_el) {
        clear_plain_status_highlight();
      }
    }

    const chip = target.closest(".oln.ikon[data-kno]");
    if (chip && !chip.closest(".bln.mini")) {
      cancel_draw_ball_close();
      cancel_draw_ball_child_close();
      target.classList.add("lck_shw_mini", "dlt-util-hl");
      chip.classList.add("lck_shw_mini", "dlt-util-hl");
      hide_official_mini();
      if (from_touch) {
        touch_hover_target = chip;
        last_touch_open_at = Date.now();
        last_touch_open_el = chip;
      }
      open_ball_preview_for_chip(chip);
      return true;
    }

    const plain = resolve_plain_preview_target(target);
    if (!plain) return false;

    cancel_draw_ball_close();
    cancel_draw_ball_child_close();
    target.classList.add("lck_shw_mini", "dlt-util-hl", "mini_b");
    if (plain.el) {
      plain.el.classList.add("lck_shw_mini", "dlt-util-hl", "mini_b");
    }
    hide_official_mini();
    if (from_touch) {
      touch_hover_target = plain.el || target;
      last_touch_open_at = Date.now();
      last_touch_open_el = plain.el || target;
    }

    const clear_pending_plain = () => {
      const status_link = plain_status_highlight_el;
      const keep_highlight =
        status_link &&
        (status_link === target || status_link === plain.el);
      if (!keep_highlight) {
        if (target instanceof Element) {
          target.classList.remove(
            "lck_shw_mini",
            "dlt-util-hl",
            "mini_b"
          );
        }
        if (plain.el) {
          plain.el.classList.remove(
            "lck_shw_mini",
            "dlt-util-hl",
            "mini_b"
          );
        }
      }
      if (touch_hover_target === (plain.el || target)) {
        touch_hover_target = null;
      }
    };

    if (plain.item) {
      open_plain_preview(
        plain.el || target,
        plain_preview_context(plain, plain.item)
      );
    } else if (plain.name) {
      resolve_plain_link_kno(plain).then((kno) => {
        if (!enabled || !enabled_hover) {
          clear_pending_plain();
          return;
        }
        if (!kno) {
          clear_pending_plain();
          return;
        }
        if (!plain.el || !plain.el.isConnected) {
          clear_pending_plain();
          return;
        }
        if (
          plain.el !== touch_hover_target &&
          !plain.el.matches(":hover")
        ) {
          clear_pending_plain();
          return;
        }
        const panel = plain.el.closest(".dlt-util-draw-ball");
        if (panel && panel.dataset.dltUtilItem === kno) return;
        open_plain_preview(
          plain.el,
          plain_preview_context(plain, kno)
        );
      });
    }
    return true;
  }

  function cancel_hover_open() {
    if (!hover_preload) return;
    hover_preload.cancelled = true;
    if (hover_preload.open_timer) {
      clearTimeout(hover_preload.open_timer);
      hover_preload.open_timer = null;
    }
    hover_preload = null;
  }

  function hover_target_depth(target) {
    const parent = target.closest(".dlt-util-draw-ball");
    return parent
      ? Number(parent.dataset.dltUtilDepth || 0) + 1
      : 0;
  }

  function start_hover_preload(target, found) {
    if (drag_in_progress) return;
    if (!(target instanceof Element)) return;
    const el = found.el || target;
    if (!(el instanceof Element)) return;
    const depth = hover_target_depth(el);
    if (depth > 0 && !panel_by_depth(depth - 1)) return;

    if (
      hover_preload &&
      hover_preload.el === el &&
      !hover_preload.cancelled
    ) {
      return;
    }

    const existing = panel_by_depth(depth);
    if (existing && existing.el === el) return;

    cancel_hover_open();
    hide_official_mini();
    cancel_draw_ball_close();
    cancel_draw_ball_child_close();

    // 別の対象へ移ったら、同じ深さの古い吹き描きを閉じる。
    if (
      draw_ball_panels.some(
        (panel) => panel.depth >= depth && panel.el !== el
      )
    ) {
      if (depth > 0) {
        schedule_draw_ball_child_close(depth - 1);
      } else {
        schedule_draw_ball_close();
      }
    }

    const session = {
      target,
      el,
      found,
      depth,
      started: Date.now(),
      open_timer: null,
      cancelled: false,
    };
    hover_preload = session;

    let context_promise;
    if (found.type === "chip") {
      const context = resolve_ball_preview_context(el);
      if (!context) {
        cancel_hover_open();
        return;
      }
      context_promise = Promise.resolve(context);
    } else if (found.type === "plain" && found.plain) {
      const plain = found.plain;
      if (plain.item) {
        context_promise = Promise.resolve(
          plain_preview_context(plain, plain.item)
        );
      } else if (plain.name) {
        context_promise = resolve_plain_link_kno(plain).then((kno) => {
          if (!kno) {
            const error = new Error("link not resolved");
            // 「描出なし」などの状態チップ表示済みなら重ねない。
            error.dltUtilSilent = is_status_link(plain.el);
            throw error;
          }
          return plain_preview_context(plain, kno);
        });
      } else {
        cancel_hover_open();
        return;
      }
    } else {
      cancel_hover_open();
      return;
    }

    context_promise
      .then((context) => {
        if (session.cancelled || hover_preload !== session) return null;
        session.context = context;
        return load_ball_preview_markup(context).then((markup) => ({
          context,
          markup,
        }));
      })
      .then((result) => {
        if (!result || session.cancelled || hover_preload !== session) {
          return;
        }
        open_preloaded_hover_when_ready(
          session,
          result.context,
          result.markup
        );
      })
      .catch((error) => {
        if (session.cancelled || hover_preload !== session) return;
        show_hover_failure_when_ready(session, error);
      });
  }

  function hover_preload_remaining(session) {
    return Math.max(
      0,
      HOVER_OPEN_MIN_DELAY - (Date.now() - session.started)
    );
  }

  function hover_preload_still_valid(session) {
    if (session.cancelled || hover_preload !== session) return false;
    if (!enabled || !enabled_hover) return false;
    const target = session.target;
    const el = session.el;
    if (!(target instanceof Element) || !target.isConnected) return false;
    if (!(el instanceof Element) || !el.isConnected) return false;
    return el.matches(":hover");
  }

  function open_preloaded_hover_when_ready(session, context, markup) {
    if (!hover_preload_still_valid(session)) {
      cancel_hover_open();
      return;
    }

    // ホバーは少なくとも400ms待ってから表示する。
    const remaining = hover_preload_remaining(session);
    if (remaining > 0) {
      session.open_timer = setTimeout(() => {
        session.open_timer = null;
        open_preloaded_hover_when_ready(session, context, markup);
      }, remaining);
      return;
    }

    hover_preload = null;
    open_preloaded_hover(session, context, markup);
  }

  function show_hover_failure_when_ready(session, error) {
    if (session.cancelled || hover_preload !== session) return;
    if (error && error.dltUtilSilent) {
      cancel_hover_open();
      return;
    }
    if (!hover_preload_still_valid(session)) {
      cancel_hover_open();
      return;
    }

    const remaining = hover_preload_remaining(session);
    if (remaining > 0) {
      session.open_timer = setTimeout(() => {
        session.open_timer = null;
        show_hover_failure_when_ready(session, error);
      }, remaining);
      return;
    }

    hover_preload = null;
    console.warn(
      "[Delite Util] 吹き描きを読み込めませんでした",
      error
    );
    show_copy_tip(session.el, "読み込めませんでした", true, 2500);
  }

  function open_preloaded_hover(session, context, markup) {
    const target = session.target;
    const el = session.el;
    const found = session.found;
    const depth = session.depth;
    if (!enabled || !enabled_hover) return;
    if (!(target instanceof Element) || !target.isConnected) return;
    if (!(el instanceof Element) || !el.isConnected) return;
    if (!el.matches(":hover")) return;
    if (depth > 0 && !panel_by_depth(depth - 1)) return;

    if (found.type === "chip") {
      if (!el.closest(".oln.ikon[data-kno]")) return;
      const existing = panel_by_depth(depth);
      if (existing && existing.el === el) return;
      cancel_draw_ball_close();
      cancel_draw_ball_child_close();
      target.classList.add("lck_shw_mini", "dlt-util-hl");
      el.classList.add("lck_shw_mini", "dlt-util-hl");
      hide_official_mini();
      if (
        !open_ball_preview_with_markup(
          el,
          depth,
          context,
          markup
        )
      ) {
        show_copy_tip(el, "読み込めませんでした", true, 2500);
      }
      return;
    }

    const plain = found.plain;
    if (!plain) return;
    const origin = plain.el || target;
    if (!(origin instanceof Element) || !origin.isConnected) return;
    const existing = panel_by_depth(depth);
    if (existing && existing.el === origin) return;
    cancel_draw_ball_close();
    cancel_draw_ball_child_close();
    target.classList.add("lck_shw_mini", "dlt-util-hl", "mini_b");
    if (plain.el) {
      plain.el.classList.add(
        "lck_shw_mini",
        "dlt-util-hl",
        "mini_b"
      );
    }
    hide_official_mini();
    if (
      !open_ball_preview_with_markup(
        origin,
        depth,
        context,
        markup
      )
    ) {
      show_copy_tip(origin, "読み込めませんでした", true, 2500);
    }
  }

  function handle_ball_hover_out(event) {
    if (!hover_preload) return;
    const to = event.relatedTarget;
    if (to instanceof Node) {
      if (hover_preload.el && hover_preload.el.contains(to)) return;
      if (event.target instanceof Node && event.target.contains(to)) {
        return;
      }
      // 別のホバー対象へ移ったときは、mouseover 側で置き換える。
      if (to instanceof Element && find_hover_element(to)) return;
    }
    cancel_hover_open();
  }

  function preview_target_below_panel(event, panel) {
    if (!(event instanceof MouseEvent)) return null;
    if (typeof document.elementsFromPoint !== "function") return null;
    const stack = document.elementsFromPoint(event.clientX, event.clientY);
    let below_panel = false;
    for (const el of stack) {
      if (!(el instanceof Element)) continue;
      if (el === panel || el.closest(".dlt-util-draw-ball")) {
        below_panel = true;
        continue;
      }
      if (!below_panel) continue;
      const found = find_hover_element(el);
      if (found) return found;
    }
    return null;
  }

  function handle_ball_chip_hover(event) {
    if (!enabled || !enabled_hover) return;
    // ドラッグ中は吹き描きを開かない。開くとドロップ先を覆ってしまう。
    if (drag_in_progress) return;
    // タッチ端末では公式UIと同じくタップ／クリックで開く。
    if (is_touch_mode()) return;

    const target = event.target;
    if (!(target instanceof Element)) return;

    if (plain_status_highlight_el) {
      const link = target.closest("a.oln_unk, a.oln");
      if (link !== plain_status_highlight_el) {
        clear_plain_status_highlight();
      }
    }

    const panel = target.closest(".dlt-util-draw-ball");
    const found = find_hover_element(target);
    if (found) {
      start_hover_preload(target, found);
      return;
    }

    cancel_hover_open();
    if (panel) {
      cancel_draw_ball_close();
      cancel_draw_ball_child_close();
      // 子の吹き描きから離れたら、少し待ってからその子以下を閉じる。
      const depth = Number(panel.dataset.dltUtilDepth || 0);
      if (draw_ball_panels.some((item) => item.depth > depth)) {
        schedule_draw_ball_child_close(depth);
        return;
      }

      // 描写内リンクの吹き描きが別のリンクを覆っている場合、
      // そのリンクを操作できるように吹き描きを閉じる。
      const top_panel = panel_by_depth(0);
      if (
        depth === 0 &&
        top_panel &&
        top_panel.layer === panel &&
        top_panel.context &&
        top_panel.context.plain &&
        !target.closest(
          "a, button, input, textarea, select, label, [role='button']"
        )
      ) {
        const below = preview_target_below_panel(event, panel);
        if (below) schedule_draw_ball_close(true);
      }
      return;
    }

    if (draw_ball_panels.length) {
      cancel_draw_ball_child_close();
      schedule_draw_ball_close();
    }
  }

  function panel_for_hover_element(found, target) {
    const parent = target.closest(".dlt-util-draw-ball");
    const depth = parent
      ? Number(parent.dataset.dltUtilDepth || 0) + 1
      : 0;
    const panel = panel_by_depth(depth);
    if (!panel) return null;
    const origin = found.el || target;
    if (
      panel.el === origin ||
      panel.el === target ||
      (panel.el && panel.el.contains(target))
    ) {
      return panel;
    }
    return null;
  }

  function touch_hover_destination(found, target) {
    if (found.type === "chip") {
      const anchor = found.el.querySelector(
        "a.knm[href], a[href]"
      );
      if (anchor) return anchor.getAttribute("href");
    }

    const panel = panel_for_hover_element(found, target);
    const item =
      panel &&
      ((panel.layer && panel.layer.dataset.dltUtilItem) ||
        (panel.context && panel.context.item));
    if (item) return `/?fg=${kno_to_page(item)}`;

    const anchor =
      found.el.closest && found.el.closest("a[href]");
    return anchor ? anchor.getAttribute("href") : null;
  }

  function clear_touch_pending() {
    if (touch_pending_timer) {
      clearTimeout(touch_pending_timer);
      touch_pending_timer = null;
    }
    touch_pending = null;
  }

  function handle_touch_start(event) {
    if (!is_touch_mode() || !enabled || !enabled_hover) return;
    cancel_hover_open();
    const target = event.target;
    if (!(target instanceof Element)) return;

    const touch =
      (event.touches && event.touches[0]) ||
      (event.changedTouches && event.changedTouches[0]);
    touch_gesture = touch
      ? { x: touch.clientX, y: touch.clientY, moved: false }
      : null;

    // スクロール操作中に、マウス用の遅延クローズで吹き描きが
    // 消えないようにする。
    cancel_draw_ball_close();
    cancel_draw_ball_child_close();

    touch_hover_target = null;
    // 直前のタップで開いた吹き描きの合成 click だけを抑止する。
    // 新しいタップでは解除し、2回目の { } タップを公式コピーへ渡す。
    last_touch_open_at = 0;
    last_touch_open_el = null;

    if (plain_status_highlight_el) {
      const link = target.closest("a.oln_unk, a.oln");
      if (link !== plain_status_highlight_el) {
        clear_plain_status_highlight();
      }
    }

    // 「描出なし」と分かっているリンクは、タップ開始時には hover 用の
    // pending を作らない。移動は handle_touch_end で行う。
    if (is_status_link(target)) {
      clear_touch_pending();
      return;
    }

    const found = find_hover_element(target);
    if (!found) {
      clear_touch_pending();
      return;
    }

    if (!touch) return;

    touch_pending = {
      target,
      found,
      x: touch.clientX,
      y: touch.clientY,
      started: Date.now(),
    };
    if (touch_pending_timer) clearTimeout(touch_pending_timer);
    touch_pending_timer = setTimeout(() => {
      touch_pending_timer = null;
      touch_pending = null;
    }, 1000);
  }

  function handle_touch_move(event) {
    const touch = event.touches && event.touches[0];
    if (!touch) return;

    if (
      touch_gesture &&
      (Math.abs(touch.clientX - touch_gesture.x) > 10 ||
        Math.abs(touch.clientY - touch_gesture.y) > 10)
    ) {
      touch_gesture.moved = true;
      last_touch_scroll_at = Date.now();
      cancel_draw_ball_close();
      cancel_draw_ball_child_close();
    }

    if (!touch_pending) return;
    if (
      Math.abs(touch.clientX - touch_pending.x) > 10 ||
      Math.abs(touch.clientY - touch_pending.y) > 10
    ) {
      clear_touch_pending();
    }
  }

  function handle_touch_end(event) {
    if (!is_touch_mode() || !enabled || !enabled_hover) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    // 画面をスクロールした場合は、外側に触れても吹き描きを
    // 閉じず、タップ操作としても扱わない。
    const moved = !!(touch_gesture && touch_gesture.moved);
    touch_gesture = null;
    if (moved) {
      clear_touch_pending();
      last_touch_scroll_at = Date.now();
      return;
    }

    // 一度「描出なし」と判定したリンクは、公式UIと同じく2回目の
    // タップで検索・新規描出画面へ移動する。
    if (is_status_link(target)) {
      const link = target.closest("a.oln_unk, a.oln");
      const href = link && link.getAttribute("href");
      if (href) {
        event.preventDefault();
        event.stopPropagation();
        location.assign(href);
      }
      return;
    }

    const pending = touch_pending;
    clear_touch_pending();

    if (pending && pending.target && pending.target.isConnected) {
      // 公式UIと同じく、1回目は吹き描きを開き、2回目はリンク先へ移動する。
      const existing = panel_for_hover_element(
        pending.found,
        pending.target
      );
      if (existing && is_chip_brace_target(pending.target)) {
        // 前景・後景チップの { } は、公式UIと同じく2回目のタップで
        // 公式の .knob クリック処理（輪符コピー）に任せる。
        return;
      }
      if (existing) {
        const destination = touch_hover_destination(
          pending.found,
          pending.target
        );
        if (destination) {
          event.preventDefault();
          event.stopPropagation();
          location.assign(destination);
          return;
        }
      }
      if (open_hover_for_target(pending.target, true)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }

    // 吹き描き（親）をタップしたら、その子以下だけを閉じて親は残す。
    const panel = target.closest(".dlt-util-draw-ball");
    if (panel) {
      const depth = Number(panel.dataset.dltUtilDepth || 0);
      if (draw_ball_panels.some((item) => item.depth > depth)) {
        close_panels_from_depth(depth + 1);
      }
      return;
    }

    // 吹き描きの外側をタップしたら閉じる。
    if (find_hover_element(target)) return;
    if (draw_ball_panels.length) {
      touch_hover_target = null;
      close_draw_ball();
    }
  }

  function handle_touch_cancel() {
    touch_gesture = null;
    clear_touch_pending();
  }

  function handle_touch_click(event) {
    if (!is_touch_mode() || !enabled || !enabled_hover) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    // スクロール直後に発生する合成 click では閉じない。
    if (Date.now() - last_touch_scroll_at < 600) return;

    if (is_status_link(target)) return;

    // click が後から発生するブラウザでも、タップと同じ動作にする。
    const hover = find_hover_element(target);
    if (hover) {
      // 同じタップで開いた直後に発生する合成 click では遷移しない。
      if (
        Date.now() - last_touch_open_at < 500 &&
        last_touch_open_el &&
        (last_touch_open_el === hover.el ||
          last_touch_open_el.contains(target))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }

      const existing = panel_for_hover_element(hover, target);
      if (existing && is_chip_brace_target(target)) {
        // 公式の .knob クリック処理（輪符コピー）へ渡す。
        return;
      }
      if (existing) {
        const destination = touch_hover_destination(hover, target);
        if (destination) {
          event.preventDefault();
          event.stopImmediatePropagation();
          location.assign(destination);
          return;
        }
      }

      if (open_hover_for_target(target, true)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      return;
    }

    // 親の吹き描き内をタップした場合は、子以下だけを閉じる。
    const panel = target.closest(".dlt-util-draw-ball");
    if (panel) {
      const depth = Number(panel.dataset.dltUtilDepth || 0);
      if (draw_ball_panels.some((item) => item.depth > depth)) {
        close_panels_from_depth(depth + 1);
      }
      return;
    }

    // 外側のクリック（タッチ由来）でも閉じる。
    if (draw_ball_panels.length) {
      touch_hover_target = null;
      close_draw_ball();
    }
  }

  function open_ball_preview_for_chip(chip) {
    cancel_draw_ball_child_close();

    // ブラウザ標準のツールチップが吹き描きに重ならないようにする。
    if (chip.hasAttribute("title")) chip.removeAttribute("title");
    chip
      .querySelectorAll("[title]")
      .forEach((el) => el.removeAttribute("title"));

    const parent = chip.closest(".dlt-util-draw-ball");
    const depth = parent
      ? Number(parent.dataset.dltUtilDepth || 0) + 1
      : 0;
    const existing = panel_by_depth(depth);
    if (existing && existing.el === chip) return;
    open_ball_preview(chip, depth);
  }

  function open_plain_preview(target, context) {
    cancel_draw_ball_child_close();

    // ブラウザ標準のツールチップが吹き描きに重ならないようにする。
    if (target.hasAttribute("title")) target.removeAttribute("title");
    target
      .querySelectorAll("[title]")
      .forEach((el) => el.removeAttribute("title"));

    const parent = target.closest(".dlt-util-draw-ball");
    const depth = parent
      ? Number(parent.dataset.dltUtilDepth || 0) + 1
      : 0;
    const existing = panel_by_depth(depth);
    if (existing && existing.el === target) return;
    open_ball_preview(target, depth, context);
  }

  function is_touch_click(event) {
    try {
      if (event && event.sourceCapabilities) {
        return event.sourceCapabilities.firesTouchEvents === true;
      }
      if (event && event.pointerType) {
        return event.pointerType === "touch";
      }
    } catch (error) {
      // 判定できなければタッチ端末判定へフォールバックする
    }
    return is_touch_mode();
  }

  function find_copy_target(target, allow_chip = false) {
    if (!(target instanceof Element)) return null;
    const knob = target.closest(".knob");
    if (!knob) return null;

    // スマホでは、吹き描きを開いた後の2回目の { } タップを拡張機能側で
    // コピーする。PCは公式の .knob 処理に任せる。
    const chip = knob.closest(".oln.ikon[data-kno]");
    if (chip && !chip.closest(".bln.mini")) {
      if (!allow_chip) return null;
      if (!draw_ball_panels.some((panel) => panel.el === chip)) return null;
      return {
        kind: "chip",
        knob,
        chip,
        ikon: chip,
        article: chip.closest("article.mg.oln[data-kno]"),
      };
    }

    // ページ本来の見出しは公式UIがコピーを処理するため、拡張機能の
    // 吹き描き内（複製したボール）の見出しだけを扱う。
    if (!knob.closest(".dlt-util-draw-ball")) return null;
    const ikon = knob.closest(".ikon");
    if (!ikon) return null;
    if (ikon.closest(".bln.mini")) return null;
    const article = ikon.closest("article.mg.oln[data-kno]");
    if (!article) return null;
    // 描写内の輪括ではなく、記事の知名見出しだけを対象にする。
    if (article.querySelector(":scope > .ikon") !== ikon) return null;
    return { kind: "heading", knob, ikon, article };
  }

  function copy_ikon_text(found) {
    let name = "";
    const knm = found.ikon.querySelector(".knm");
    if (knm) {
      if (knm.tagName === "INPUT" || knm.tagName === "TEXTAREA") {
        name = knm.value;
      } else {
        name = knm.dataset.src || knm.textContent || "";
      }
    }
    name = name.trim();
    if (!name || name === "あれ" || found.ikon.querySelector(".knm.unk")) {
      name = "あれ";
    }

    // 公式の「クリックでコピー」と同じく、知番は省略せず全体をコピーする。
    let kno =
      found.kind === "chip"
        ? found.chip.dataset.kno || ""
        : found.article.dataset.kno || "";
    if (kno.startsWith("K#/") && found.article) {
      const ego = found.article.dataset.kno.match(/^K#([^/]+)\//);
      if (ego) kno = `K#${ego[1]}/${kno.slice(3)}`;
    }

    const target = found.kind === "chip" ? found.chip : found.article;
    const read_only =
      document.body.classList.contains("ro") ||
      !!target.closest(".ro");
    const open = read_only ? "[" : "{";
    const close = read_only ? "]" : "}";
    return `${open}${name}${kno ? ` ${kno}` : ""}${close}`;
  }

  function copy_text_to_clipboard(text, done) {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      done(ok);
    };

    // スマホでは公式の #kw 入力経由のコピーが不安定なことがあるため、
    // 画面内に一時 textarea を置いて execCommand を先に試す。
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
      document.body.appendChild(textarea);
      try {
        textarea.focus({ preventScroll: true });
      } catch (error) {
        textarea.focus();
      }
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      textarea.remove();
      textarea = null;
      if (ok) {
        finish(true);
        // execCommand が true でも実際にはコピーされない環境があるため、
        // Clipboard API でも同じ内容を書き込んでおく。
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).catch(() => {});
          }
        } catch (error) {
          // 失敗しても execCommand の結果を優先する
        }
        return;
      }
    } catch (error) {
      if (textarea) textarea.remove();
    }

    // クリップボードAPIが使える場合は、ユーザー操作中の同期的な呼び出しを
    // 優先する。許可されない環境では公式コピーへフォールバックする。
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => finish(true))
        .catch(() => {
          const ae = get_delite_ae();
          if (ae && ae.cbd && typeof ae.cbd.cp === "function") {
            try {
              ae.cbd.cp(text);
              finish(true);
              return;
            } catch (error) {
              // コピー失敗として扱う
            }
          }
          finish(false);
        });
      return;
    }

    const ae = get_delite_ae();
    if (ae && ae.cbd && typeof ae.cbd.cp === "function") {
      try {
        ae.cbd.cp(text);
        finish(true);
        return;
      } catch (error) {
        // コピー失敗として扱う
      }
    }
    finish(false);
  }

  function ensure_copy_tip() {
    ensure_draw_ball_style();
    if (copy_tip_el && copy_tip_el.isConnected) return copy_tip_el;
    copy_tip_el = document.createElement("div");
    copy_tip_el.id = "dlt-util-copy-tip";
    copy_tip_el.className = "dlt-util-copy-tip";
    copy_tip_el.style.display = "none";
    document.body.appendChild(copy_tip_el);
    return copy_tip_el;
  }

  function hide_copy_tip(force = false) {
    if (copy_tip_locked && !force) return;
    copy_tip_locked = false;
    if (copy_tip_hide_timer) {
      clearTimeout(copy_tip_hide_timer);
      copy_tip_hide_timer = null;
    }
    if (copy_tip_el) copy_tip_el.style.display = "none";
  }

  function show_copy_tip(target, message, lock = false, duration = 1000) {
    if (!enabled) return;
    copy_tip_locked = lock;
    if (copy_tip_hide_timer) {
      clearTimeout(copy_tip_hide_timer);
      copy_tip_hide_timer = null;
    }

    const el = ensure_copy_tip();
    el.textContent = message;
    el.style.display = "block";
    const rect = target.getBoundingClientRect();
    const left = Math.max(
      4,
      Math.min(window.innerWidth - el.offsetWidth - 4, rect.left)
    );
    let top = rect.bottom + 4;
    if (top + el.offsetHeight > window.innerHeight - 4) {
      top = rect.top - el.offsetHeight - 4;
    }
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(Math.max(4, top))}px`;

    if (lock) {
      copy_tip_hide_timer = setTimeout(() => {
        copy_tip_hide_timer = null;
        hide_copy_tip(true);
      }, duration);
    }
  }

  function handle_copy_knob_touch_start(event) {
    if (!enabled || !enabled_chip_copy) return;
    const found = find_copy_target(event.target, true);
    if (!found) return;
    show_copy_tip(found.knob, "クリックでコピー");
    copy_tip_hide_timer = setTimeout(() => {
      copy_tip_hide_timer = null;
      hide_copy_tip();
    }, 1200);
  }

  function handle_copy_knob_click(event) {
    if (!enabled || !enabled_chip_copy) return;
    const from_touch = is_touch_click(event);
    const found = find_copy_target(event.target, from_touch);
    if (!found) return;
    const text = copy_ikon_text(found);
    if (!text) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    copy_text_to_clipboard(text, (ok) => {
      if (!enabled || !enabled_chip_copy) return;
      show_copy_tip(
        found.knob,
        ok ? "コピー完了" : "コピーできませんでした",
        true
      );
      try {
        found.ikon.classList.add("hl");
        setTimeout(() => found.ikon.classList.remove("hl"), 500);
      } catch (error) {
        // 強調表示ができなくてもコピーは完了している
      }
      // 公式スマホ版と同じく、コピー後に選択状態を解除する。
      if (ok && found.kind === "chip" && from_touch) {
        try {
          const ae = get_delite_ae();
          if (ae && ae.DG && typeof ae.DG.usel === "function") {
            ae.DG.usel();
          }
        } catch (error) {
          // 選択解除できなくてもコピーは完了している
        }
      }
    });
  }

  function ensure_copy_dln_style() {
    if (document.getElementById("dlt-util-copy-dln-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-copy-dln-style";
    style.textContent = `
      .dlt-util-copy-dln {
        position: absolute;
        top: 26px;
        right: -18px;
        width: 24px;
        height: 24px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: #8ccbbb;
        color: #000;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        pointer-events: auto !important;
        z-index: 13;
      }
      .dlt-util-copy-dln:hover {
        background: #90ee90;
      }
      .dlt-util-copy-dln:focus-visible {
        outline: 2px solid #ffefaa;
        outline-offset: 2px;
      }
      .dlt-util-copy-dln svg {
        width: 15px;
        height: 15px;
        display: block;
        fill: none;
        stroke: currentColor;
        stroke-width: 2.2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
    `;
    (document.head || document.documentElement || document).appendChild(
      style
    );
  }

  function remove_copy_dln_style() {
    const style = document.getElementById("dlt-util-copy-dln-style");
    if (style) style.remove();
  }

  function remove_copy_dln_buttons() {
    document
      .querySelectorAll(".dlt-util-copy-dln")
      .forEach((button) => button.remove());
  }

  function select_dln_text(dln, textarea) {
    if (!textarea || !textarea.isConnected) return;
    try {
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      textarea.scrollTop = 0;
    } catch (error) {
      // 選択できなくてもコピーは完了している
    }
  }

  function create_copy_dln_button() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "dlt-util-copy-dln";
    button.title = "描写を全選択してコピー";
    button.setAttribute("aria-label", "描写を全選択してコピー");
    button.style.setProperty("pointer-events", "auto", "important");

    const svg = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg"
    );
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.innerHTML =
      '<rect x="9" y="9" width="11" height="11" rx="2"></rect>' +
      '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>';
    button.appendChild(svg);

    button._dltUtilCopyDln = true;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const dln = button.closest(".dln");
      const textarea = dln && dln.querySelector("textarea.src");
      const text = textarea ? textarea.value : "";
      if (!text) {
        show_copy_tip(button, "描写がありません", true);
        return;
      }
      copy_text_to_clipboard(text, (ok) => {
        if (!enabled || !enabled_copy_dln) return;
        select_dln_text(dln, textarea);
        show_copy_tip(
          button,
          ok ? "コピー完了" : "コピーできませんでした",
          true
        );
      });
    });

    return button;
  }

  function sync_copy_dln_buttons() {
    if (!enabled || !enabled_copy_dln) {
      remove_copy_dln_buttons();
      if (!enabled_copy_dln) remove_copy_dln_style();
      return;
    }

    ensure_copy_dln_style();
    const targets = document.querySelectorAll(".dln.ed, #drw .dln");
    targets.forEach((dln) => {
      const existing = dln.querySelector(":scope > .dlt-util-copy-dln");
      if (existing && existing._dltUtilCopyDln) return;
      if (existing) existing.remove();
      const cnc = dln.querySelector(":scope > button.cnc");
      const button = create_copy_dln_button();
      if (cnc) cnc.after(button);
      else dln.appendChild(button);
    });

    document.querySelectorAll(".dlt-util-copy-dln").forEach((button) => {
      const dln = button.closest(".dln");
      if (!dln) {
        button.remove();
        return;
      }
      if (!dln.classList.contains("ed") && !dln.closest("#drw")) {
        button.remove();
      }
    });
  }

  function toggle_brace_selection(textarea) {
    if (!textarea) return;
    const value = textarea.value;
    let start = textarea.selectionStart;
    let end = textarea.selectionEnd;
    if (!Number.isInteger(start) || start < 0) start = value.length;
    if (!Number.isInteger(end) || end < start) end = start;
    start = Math.min(start, value.length);
    end = Math.min(end, value.length);

    const scroll_top = textarea.scrollTop;
    if (end > start) {
      const selected = value.slice(start, end);
      const first = selected.charAt(0);
      const last = selected.charAt(selected.length - 1);
      const wrapped =
        (first === "{" || first === "｛") &&
        (last === "}" || last === "｝");
      if (wrapped) {
        const inner = selected.slice(1, -1);
        textarea.value =
          value.slice(0, start) + inner + value.slice(end);
        textarea.focus();
        textarea.setSelectionRange(start, start + inner.length);
      } else {
        textarea.value =
          value.slice(0, start) +
          "{" +
          selected +
          "}" +
          value.slice(end);
        textarea.focus();
        textarea.setSelectionRange(
          start,
          start + selected.length + 2
        );
      }
    } else {
      textarea.value =
        value.slice(0, start) + "{}" + value.slice(end);
      textarea.focus();
      textarea.setSelectionRange(start + 1, start + 1);
    }
    textarea.scrollTop = scroll_top;
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function handle_brace_tab_key(event) {
    if (!enabled || !enabled_brace_tab) return;
    if (
      event.key !== "Tab" ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    const textarea = event.target;
    if (!(textarea instanceof HTMLTextAreaElement)) return;
    if (!textarea.matches("textarea.src") || !textarea.closest(".dln")) {
      return;
    }
    if (textarea.readOnly || textarea.disabled) return;
    if (textarea.selectionStart === textarea.selectionEnd) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    toggle_brace_selection(textarea);
  }

  function ensure_draw_ball_style() {
    if (document.getElementById("dlt-util-draw-ball-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-draw-ball-style";
    style.textContent = `
      .dlt-util-draw-ball {
        position: fixed;
        z-index: 10000;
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
      }
      .dlt-util-draw-ball .dlt-util-draw-ball-ldg {
        padding: 12px;
        color: gray;
      }
      .dlt-util-draw-ball .bln {
        margin: 0 !important;
      }
      .dlt-util-draw-ball .dln {
        max-height: 12em;
        overflow-y: auto;
        overflow-x: hidden;
      }
      .dlt-util-draw-ball .dln textarea,
      .dlt-util-draw-ball .dln input {
        max-width: 100%;
        box-sizing: border-box;
      }
      /* 編集中のファイル追加・×ボタンは .dln の外側へはみ出すため、
         編集モードでは切り取らない。 */
      .dlt-util-draw-ball .dln.ed {
        max-height: none;
        overflow: visible;
      }
      .dlt-util-draw-ball .dln.ed textarea.src {
        overflow-x: hidden;
      }
      /* ファイル追加ボタンは .dln.ed の下端からはみ出すため、
         下に固定した削除・完了ボタンの背景に隠れないよう前面に出す。 */
      .dlt-util-draw-ball .dln.ed .atc {
        z-index: 13;
      }
      /* スマホの低い吹き描きでも、編集中の削除・完了ボタンを
         スクロールせずに押せるようにする。 */
      .dlt-util-draw-ball article.mg.oln:has(.dln.ed) > .etc {
        position: sticky;
        bottom: 0;
        z-index: 12;
        background: var(--bg-col-bln-mg, #fff);
        box-shadow: 0 -4px 8px rgba(0, 0, 0, 0.18);
      }
      #tip {
        z-index: 100000 !important;
        pointer-events: none !important;
      }
      .oln.ikon.dlt-util-hl .knm,
      .oln.ikon.dlt-util-hl .knm *,
      a.dlt-util-hl {
        background-color: rgba(255, 239, 170, 0.5) !important;
        color: #333 !important;
      }
      .dlt-util-copy-tip {
        position: fixed;
        z-index: 100000;
        box-sizing: border-box;
        max-width: min(240px, calc(100vw - 16px));
        padding: 6.4px;
        border-radius: 8px;
        background: #ccbb77;
        color: #000;
        font-family: Verdana, Arial, "ヒラギノ角ゴ Pro W3",
          "Hiragino Kaku Gothic Pro", メイリオ, Meiryo,
          "ＭＳ Ｐゴシック", "MS PGothic", sans-serif;
        font-size: 12.8px;
        font-weight: 400;
        line-height: normal;
        text-align: start;
        white-space: normal;
        pointer-events: none;
        box-shadow: 2px 2px 5px 2px rgba(255, 255, 255, 0.2);
      }
    `;
    (document.head || document.documentElement || document).appendChild(
      style
    );
  }

  function remove_draw_ball_style() {
    const style = document.getElementById("dlt-util-draw-ball-style");
    if (style) style.remove();

    // 拡張機能が出した「複数描出あり」などのチップだけを閉じる。
    // 公式UIが出した無関係なチップはそのまま残す。
    if (!plain_status_tip_el) return;
    const tip = document.getElementById("tip");
    const text = ((tip && tip.textContent) || "").trim();
    if (!["複数描出あり", "権限なし", "描出なし"].includes(text)) {
      return;
    }
    const ae = get_delite_ae();
    if (!ae || !ae.tip) return;
    try {
      if (typeof ae.tip.ulck === "function") ae.tip.ulck();
      if (typeof ae.tip.hid === "function") ae.tip.hid();
    } catch (error) {
      // 公式チップを閉じられなくても続ける
    }
  }

  function remove_copy_tip() {
    hide_copy_tip(true);
    if (copy_tip_el) {
      copy_tip_el.remove();
      copy_tip_el = null;
    }
  }

  function release_hover_locks() {
    clear_plain_status_highlight();
    document
      .querySelectorAll(".lck_shw_mini, .dlt-util-hl")
      .forEach((el) => el.classList.remove("lck_shw_mini", "dlt-util-hl"));
  }

  function hide_official_mini() {
    try {
      const ae = get_delite_ae();
      if (ae && ae.bln && ae.bln.mini && ae.bln.mini.b_shw()) {
        ae.bln.mini.hid();
      }
      // 公式チップ（ツールチップ）は消さず、公式の輪郭ホバー表示だけを
      // 抑止する。コピー案内や一覧案内も公式UIの表示に任せる。
    } catch (error) {
      // 公式ミニが無い状態でも処理を続ける
    }
  }

  function start_draw_ball_mini_guard() {
    if (draw_ball_mini_guard) return;
    draw_ball_mini_guard = setInterval(() => {
      if (!draw_ball_panels.length) return;
      hide_official_mini();
    }, 150);
    if (typeof draw_ball_mini_guard.unref === "function") {
      draw_ball_mini_guard.unref();
    }
  }

  function stop_draw_ball_mini_guard() {
    if (!draw_ball_mini_guard) return;
    clearInterval(draw_ball_mini_guard);
    draw_ball_mini_guard = null;
  }

  function kno_to_page(kno) {
    return kno.replace("K#", "KNo.");
  }

  function get_page_hng_kno() {
    const hng = document.querySelector(".bln.hng article.mg.oln[data-kno]");
    return (hng && hng.dataset.kno) || null;
  }

  // メモページの描写内リンクやチップは K#/XXXX の相対知番で描画される
  // ことがある。プレビューURLを作る前に、包含記事の EGO で補完する。
  function complete_preview_kno(kno, base) {
    if (typeof kno !== "string" || !kno.startsWith("K#/")) return kno;
    const matched = String(base || "").match(/^K#([^/]+)\//);
    const ego = matched ? `K#${matched[1]}` : normalize_ego(get_current_ego());
    if (!ego) return kno;
    return complete_relative_kno(kno, ego);
  }

  // 描写内の知番リンク（/KNo.EGO/ID や ?fg=KNo.EGO/ID）から知番を得る。
  function preview_kno_from_href(href) {
    if (!href) return null;
    try {
      const url = new URL(href, location.href);
      if (url.origin !== location.origin) return null;
      const matched = url.pathname.match(
        /^\/KNo\.([A-Za-z0-9-]+)\/([A-Za-z0-9-]+)\/?$/
      );
      if (matched) {
        return `K#${matched[1].toUpperCase()}/${matched[2].toUpperCase()}`;
      }
      for (const key of ["fg", "bg"]) {
        const value = url.searchParams.get(key) || "";
        const query = value.match(
          /^KNo\.([0-9A-Z-]+)\/([0-9A-Z-]+)/i
        );
        if (query) {
          return `K#${query[1].toUpperCase()}/${query[2].toUpperCase()}`;
        }
      }
    } catch (error) {
      // 解釈できないURLは対象外
    }
    return null;
  }

  function preview_ego_from_href(href) {
    if (!href) return null;
    try {
      const url = new URL(href, location.href);
      if (url.origin !== location.origin) return null;
      const keyword = url.searchParams.get("kw") || "";
      const matched = keyword.match(/K#([0-9A-Z]+(?:-[0-9A-Z]+)*)/i);
      return matched ? `K#${matched[1].toUpperCase()}` : null;
    } catch (error) {
      // 解釈できないURLは対象外
    }
    return null;
  }

  function preview_orientation(ball) {
    if (ball) {
      if (ball.classList.contains("btm")) return "btm";
      if (ball.classList.contains("top")) return "top";
    }
    return "top";
  }

  function preview_placement(orientation, direction) {
    const top_zone = orientation === "btm" ? "bg" : "fg";
    return direction === top_zone ? "above" : "below";
  }

  function resolve_ball_preview_context(chip) {
    const raw_item = chip.dataset.kno;
    if (!raw_item) return null;

    const ball = chip.closest(".bln");
    const direction = chip.closest(".bg") ? "bg" : "fg";

    const hng = get_page_hng_kno();

    // 描出フォーム内には基準になる輪郭がないため、ページの輪郭を使う。
    if (ball && ball.closest("#drw")) {
      const base = hng;
      const item = complete_preview_kno(raw_item, base);
      const page_ball =
        document.querySelector(".bln.hng") ||
        document.querySelector("#ls .bln");
      const orientation = preview_orientation(page_ball || ball);
      return {
        item,
        base: base || item,
        direction,
        orientation,
        placement: preview_placement(orientation, direction),
        draw_form: true,
        plain: false,
      };
    }

    if (ball) {
      const article = ball.querySelector("article.mg.oln[data-kno]");
      const base = (article && article.dataset.kno) || hng || null;
      const item = complete_preview_kno(raw_item, base);
      const orientation = preview_orientation(ball);
      return {
        item,
        base: base || item,
        direction,
        orientation,
        placement: preview_placement(orientation, direction),
        draw_form: false,
        plain: false,
      };
    }

    const item = complete_preview_kno(raw_item, hng);
    return {
      item,
      base: item,
      direction: "fg",
      orientation: "top",
      placement: "above",
      draw_form: false,
      plain: false,
    };
  }

  // 描写内リンク・ページ見出し用の、引き入れ／解除ボタンを伴わない
  // 通常ボールのコンテキスト。名前だけの未解決リンクは後で検索する。
  function resolve_plain_preview_target(target) {
    let item = null;
    let name = null;
    let ball = null;
    let elm = null;

    // 知名（記事見出し）は対象外。描写内リンクだけを吹き描きにする。
    // 輪括リンクに加え、描写内の知番リンク（data-kno / /KNo. / K#...）も
    // 対象にして、ホバー内の説明からでも次の吹き描きを開けるようにする。
    let link = target.closest("a.oln:not(.ikon), a.oln_unk:not(.ikon)");
    if (!link) {
      link = target.closest(".dln a[href], .dln a[data-kno]");
    }
    if (!link) return null;
    if (link.closest(".bln.mini")) return null;
    elm = link;
    name = link.dataset.src || null;
    ball = link.closest(".bln");

    const base_article =
      ball && ball.querySelector("article.mg.oln[data-kno]");
    const base =
      (base_article && base_article.dataset.kno) || get_page_hng_kno();
    const href = link.getAttribute("href") || "";
    const hrefKno = preview_kno_from_href(href);
    const hrefEgo = preview_ego_from_href(href);
    const rawKno = link.dataset.kno || "";
    const rawHasId = /\/[0-9A-Z]{4}(?:-[0-9A-Z]{4})?/i.test(rawKno);
    const textMatched = (link.textContent || "").match(
      KNO_EXTRACT_PATTERN
    );
    const textKno = textMatched ? textMatched[0] : "";

    // href の明示的な知番を最優先し、相対 data-kno は href の EGO で
    // 補完する。本文に完全な K# があれば、それを相対 data-kno より優先する。
    item = hrefKno;
    if (!item) {
      if (rawKno && rawHasId && !rawKno.startsWith("K#/")) {
        item = complete_preview_kno(rawKno, base);
      } else if (textKno && !textKno.startsWith("K#/")) {
        item = complete_preview_kno(textKno, base);
      } else if (rawKno && rawHasId && hrefEgo) {
        item = `${hrefEgo}${rawKno.slice(2)}`;
      } else if (rawKno && rawHasId) {
        item = complete_preview_kno(rawKno, base);
      } else if (textKno) {
        item = complete_preview_kno(textKno, base);
      }
    }
    if (!item && !name) return null;

    // 同じ輪郭自身へのリンクも、ホバーのたびに子の吹き描きを重ねる。
    const orientation = preview_orientation(ball);
    return {
      el: elm,
      item,
      name,
      base: base || null,
      orientation,
      // 描写内リンクはリンクの下に出す。
      placement: "below",
    };
  }

  function plain_preview_context(target, item) {
    return {
      item,
      base: item,
      direction: "fg",
      orientation: target.orientation,
      placement: target.placement,
      draw_form: false,
      plain: true,
      el: target.el,
    };
  }

  function clear_plain_status_highlight() {
    const el = plain_status_highlight_el;
    plain_status_highlight_el = null;
    if (!el || !el.isConnected) return;
    // 吹き描きが同じリンクを使っている場合は、その管理に任せる。
    if (draw_ball_panels.some((panel) => panel.el === el)) return;
    el.classList.remove("mini_b", "lck_shw_mini", "dlt-util-hl");
  }

  function mark_plain_status_highlight(target) {
    if (!enabled || !enabled_hover) return;
    if (!(target instanceof Element)) return;
    const link = target.closest("a.oln_unk, a.oln") || target;
    if (plain_status_highlight_el &&
        plain_status_highlight_el !== link) {
      clear_plain_status_highlight();
    }
    plain_status_highlight_el = link;
    link.classList.add("lck_shw_mini", "dlt-util-hl", "mini_b");
  }

  function mark_plain_link_status_seen(target) {
    if (!(target instanceof Element)) return;
    const link = target.closest("a.oln_unk, a.oln");
    if (link) plain_link_status_seen.add(link);
  }

  function is_status_link(target) {
    if (!(target instanceof Element)) return false;
    const link = target.closest("a.oln_unk, a.oln");
    return !!(link && plain_link_status_seen.has(link));
  }

  function show_plain_link_status(target, message) {
    if (!enabled || !enabled_hover) return;
    if (!(target instanceof Element) || !target.isConnected) return;

    const hovered = target.matches(":hover");
    if (is_touch_mode() && touch_hover_target) {
      const active =
        target === touch_hover_target ||
        target.contains(touch_hover_target) ||
        touch_hover_target.contains(target);
      // タッチ端末の :hover は直前のタップ位置に残ることがあるため、
      // 現在のタップ対象と一致する場合だけチップを出す。
      if (!active) return;
    } else if (!hovered) {
      return;
    }

    ensure_draw_ball_style();

    // 公式ミニと同じく、エラー表示中は対象リンクをハイライトする。
    // 実際に表示できたリンクだけを、2回目タップで移動する対象にする。
    mark_plain_link_status_seen(target);
    mark_plain_status_highlight(target);

    // 同じリンク・同じ文言の連続ホバーで検索が重なっても、
    // チップを出し直さない。
    const now = Date.now();
    if (
      plain_status_tip_el === target &&
      plain_status_tip_message === message &&
      now - plain_status_tip_at < 900
    ) {
      return;
    }
    plain_status_tip_el = target;
    plain_status_tip_message = message;
    plain_status_tip_at = now;
    if (plain_status_unlock_timer) {
      clearTimeout(plain_status_unlock_timer);
      plain_status_unlock_timer = null;
    }

    const ae = get_delite_ae();
    if (
      ae &&
      ae.tip &&
      typeof ae.tip.shw_lck === "function"
    ) {
      try {
        if (typeof ae.tip.ulck === "function") ae.tip.ulck();
        ae.tip.shw_lck(ae(target), message);
        plain_status_unlock_timer = setTimeout(() => {
          plain_status_unlock_timer = null;
          try {
            if (ae.tip && typeof ae.tip.ulck === "function") {
              ae.tip.ulck();
            }
          } catch (error) {
            // 公式チップを解除できなくても表示は続ける
          }
        }, 1000);
        return;
      } catch (error) {
        // 独自チップへフォールバックする
      }
    }

    show_copy_tip(target, message, true);
  }

  // 名前だけの描写内リンクを、公式ミニと同じ検索APIで知番に解決する。
  function resolve_plain_link_kno(target) {
    return new Promise((resolve) => {
      const ae = get_delite_ae();
      if (!ae || !ae.KNEST || !target.name) {
        resolve(null);
        return;
      }

      let kw = `&${target.name}`;
      try {
        if (target.base) {
          const base_ego = ae.kno(target.base).ego().s();
          const current_ego = normalize_ego(get_current_ego());
          if (base_ego && base_ego !== current_ego) {
            kw = `${base_ego} & ${target.name}`;
          }
        }
      } catch (error) {
        // 接頭辞を決められなくても検索する
      }

      try {
        const kno_lkl = target.base ? ae.kno(target.base) : undefined;
        ae.KNEST.get_rdr_w_lkl(
          kw,
          kno_lkl,
          undefined,
          undefined,
          (res, stt) => {
            if (!enabled || !enabled_hover) {
              resolve(null);
              return;
            }
            // 公式ミニの fn_shw と同じエラー表示にする。
            const status_messages = {
              300: "複数描出あり",
              403: "権限なし",
              404: "描出なし",
            };
            if (status_messages[stt]) {
              show_plain_link_status(target.el, status_messages[stt]);
              resolve(null);
              return;
            }
            if (stt !== 200) {
              resolve(null);
              return;
            }
            try {
              const data =
                typeof res === "string" ? JSON.parse(res) : res;
              const kno = data && data.kno;
              if (!kno) {
                resolve(null);
                return;
              }
              // 相対知番なら、基準輪郭の EGO で補う。
              let full = kno;
              if (kno.startsWith("K#/") && target.base) {
                const base_ego = target.base.match(/^K#([^/]+)\//);
                if (base_ego) full = `K#${base_ego[1]}/${kno.slice(3)}`;
              }
              resolve(full);
            } catch (error) {
              resolve(null);
            }
          }
        );
      } catch (error) {
        resolve(null);
      }
    });
  }

  async function fetch_ball_page(url) {
    const cached = draw_ball_page_cache.get(url);
    if (cached && Date.now() - cached.ts < 30000) return cached.html;

    const response = await fetch(`${DLT_ORIGIN}${url}`, {
      credentials: "include",
      headers: { Accept: "text/html" },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    draw_ball_page_cache.set(url, { ts: Date.now(), html });
    return html;
  }

  function extract_ball_from_html(html, kno) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const article = Array.from(
      doc.querySelectorAll("article.mg.oln[data-kno]")
    ).find((el) => el.dataset.kno === kno);
    return article ? article.closest(".bln") : null;
  }

  // ホバー中のチップが属する輪郭（base）の一覧ページから、
  // そのチップ自身の公式ボール（div.bln）をそのまま取り出す。
  async function load_ball_preview_markup(context) {
    const mode = context.plain
      ? "plain"
      : context.draw_form
      ? "draw"
      : "chip";
    const key = `${mode}:${context.direction}:${context.base}:${context.item}`;
    const cached = draw_ball_cache.get(key);
    if (cached && Date.now() - cached.ts < 30000) {
      context.fallback = !!cached.fallback;
      return cached.html;
    }

    let ball = null;
    let fallback = false;

    if (context.draw_form || context.plain) {
      // 描出フォームのチップや描写内リンク・見出しには、基準になる
      // 輪郭が無い（または関係の向きが無い）ため、自身の前景ビューを使う。
      const own_url = `/?fg=${kno_to_page(context.item)}`;
      const html = await fetch_ball_page(own_url);
      ball = extract_ball_from_html(html, context.item);
    } else {
      const view = context.direction === "bg" ? "fg" : "bg";
      const base_url = `/?${view}=${kno_to_page(context.base)}`;
      const html = await fetch_ball_page(base_url);
      ball = extract_ball_from_html(html, context.item);

      // 一覧の1ページ目に無い場合は、続きのページも探す。
      for (let pn = 2; pn <= 5 && !ball; pn++) {
        try {
          const page_html = await fetch_ball_page(
            `${base_url}&pn=${pn}`
          );
          ball = extract_ball_from_html(page_html, context.item);
        } catch (error) {
          break;
        }
      }

      if (!ball) {
        // それでも見つからない場合は、その輪郭自身のビューを使う。
        const own_url = `/?${view}=${kno_to_page(context.item)}`;
        if (own_url !== base_url) {
          const own_html = await fetch_ball_page(own_url);
          ball = extract_ball_from_html(own_html, context.item);
          fallback = !!ball;
        }
      }
    }
    if (!ball) throw new Error("ball not found");

    context.fallback = fallback;
    const clone = ball.cloneNode(true);
    if (context.draw_form || context.plain || fallback) {
      // ページの注目輪郭としての見た目（ホバー状態・公開設定・上部の
      // メニュー）は外す。nav.misc は知名の上に余白を作るため取り除く。
      clone.classList.remove("hng", "xpd");
      clone.querySelectorAll("nav.misc").forEach((el) => el.remove());
    }
    sanitize_ball_preview(clone);
    const markup = clone.outerHTML;
    draw_ball_cache.set(key, {
      ts: Date.now(),
      html: markup,
      fallback,
    });
    return markup;
  }

  // ホバーの上下を、基準になったボールと同じ向きに揃える。
  // top: 前景が上・後景が下 / btm: 後景が上・前景が下
  function normalize_preview_ball_layout(ball, orientation) {
    const target = orientation === "btm" ? "btm" : "top";
    ball.classList.remove("top", "btm");
    ball.classList.add(target);

    const article = ball.querySelector(":scope > article.mg.oln");
    if (!article) return;

    const bg = article.querySelector(":scope > .bg");
    const outer = [...ball.childNodes].filter((node) => node !== article);

    if (target === "top") {
      // 記事の外側（前景チップ・リンク・入力・件数・ボタン）を記事の前へ。
      for (const node of outer) {
        ball.insertBefore(node, article);
      }
      // 後景側を記事の末尾へ。
      if (bg) article.appendChild(bg);
    } else {
      // 記事の外側を記事の後ろへ。
      for (const node of outer) {
        ball.appendChild(node);
      }
      // 後景側を記事の先頭へ。
      if (bg) article.insertBefore(bg, article.firstChild);
    }
  }

  function sanitize_ball_preview(ball) {
    ball.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    ball
      .querySelectorAll(".fixbl, script, style, iframe, object, embed")
      .forEach((el) => el.remove());
    ball.querySelectorAll("*").forEach((el) => {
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
    // ホバー内からは「描き直す」ボタンを出さない。
    ball
      .querySelectorAll("article.mg.oln > .etc button.ed")
      .forEach((el) => el.remove());
  }

  function hydrate_ball_preview(ball) {
    const ae = get_delite_ae();
    if (!ae) return;
    try {
      const wrapper = ae(ball);
      if (ae.img && typeof ae.img.init === "function") ae.img.init(wrapper);
      if (ae.icn && typeof ae.icn.init === "function") ae.icn.init(wrapper);
    } catch (error) {
      // アイコンが補完できなくても表示は続ける
    }
  }

  function panel_by_depth(depth) {
    return draw_ball_panels.find((panel) => panel.depth === depth) || null;
  }

  function release_panel_highlight(panel) {
    if (!panel || !(panel.el instanceof Element)) return;
    if (
      draw_ball_panels.some(
        (other) => other !== panel && other.el === panel.el
      )
    ) {
      return;
    }
    panel.el.classList.remove(
      "mini_b",
      "lck_shw_mini",
      "dlt-util-hl"
    );
    panel.el
      .querySelectorAll(".lck_shw_mini, .dlt-util-hl")
      .forEach((el) => el.classList.remove("lck_shw_mini", "dlt-util-hl"));
  }

  function close_panels_from_depth(depth) {
    cancel_draw_ball_child_close();

    for (let i = draw_ball_panels.length - 1; i >= 0; i--) {
      const panel = draw_ball_panels[i];
      if (panel.depth < depth) continue;
      release_panel_highlight(panel);
      if (panel.layer) panel.layer.remove();
      draw_ball_panels.splice(i, 1);
    }

    if (draw_ball_panels.length === 0) {
      draw_ball_scroll_hold = false;
      stop_draw_ball_mini_guard();
      document.body.classList.remove("dlt-util-preview-open");
    }
  }

  function create_draw_ball_layer(chip, depth, context) {
    ensure_draw_ball_style();
    hide_official_mini();

    // 同じ深さの古い吹き描きと、その下の吹き描きを閉じる。
    close_panels_from_depth(depth);

    start_draw_ball_mini_guard();
    document.body.classList.add("dlt-util-preview-open");

    const layer = document.createElement("div");
    layer.className = "dlt-util-draw-ball";
    layer.id = depth === 0 ? DRAW_BALL_ID : `${DRAW_BALL_ID}-${depth}`;
    layer.dataset.dltUtilDepth = String(depth);
    layer.dataset.dltUtilBase = context.base;
    layer.dataset.dltUtilItem = context.item;
    layer.dataset.dltUtilDrawForm = context.draw_form ? "1" : "0";
    layer.style.zIndex = String(10000 + depth);

    document.body.appendChild(layer);

    const record = { depth, el: chip, layer, context };
    draw_ball_panels.push(record);
    if (chip instanceof Element) {
      chip.classList.add("mini_b", "dlt-util-hl");
    }
    position_panel(layer, chip.getBoundingClientRect(), context.placement);
    return record;
  }

  function open_ball_preview(chip, depth, context) {
    if (!enabled || !enabled_hover) return;
    context = context || resolve_ball_preview_context(chip);
    if (!context) return;
    if (depth > 0 && !panel_by_depth(depth - 1)) return;

    const record = create_draw_ball_layer(chip, depth, context);

    const loading = document.createElement("div");
    loading.className = "dlt-util-draw-ball-ldg";
    loading.textContent = "読み込み中…";
    record.layer.appendChild(loading);
    position_panel(
      record.layer,
      chip.getBoundingClientRect(),
      context.placement
    );

    load_ball_preview_markup(context)
      .then((markup) => {
        if (!draw_ball_panels.includes(record)) return;
        if (!chip.isConnected) {
          close_draw_ball();
          return;
        }
        render_ball_preview(record.layer, markup, context);
        reposition_draw_ball_stack();
      })
      .catch((error) => {
        console.warn("[Delite Util] 吹き描きを読み込めませんでした", error);
        if (!draw_ball_panels.includes(record)) return;
        // 失敗した吹き描きは残さず、チップだけを表示する。
        close_panels_from_depth(record.depth);
        if (!(chip instanceof Element) || !chip.isConnected) return;
        if (!is_touch_mode() && !chip.matches(":hover")) return;
        show_copy_tip(chip, "読み込めませんでした", true, 2500);
      });
  }

  function open_ball_preview_with_markup(chip, depth, context, markup) {
    if (!enabled || !enabled_hover) return false;
    if (!(chip instanceof Element) || !chip.isConnected) return false;
    context = context || resolve_ball_preview_context(chip);
    if (!context) return false;
    if (depth > 0 && !panel_by_depth(depth - 1)) return false;

    const record = create_draw_ball_layer(chip, depth, context);
    try {
      render_ball_preview(record.layer, markup, context);
    } catch (error) {
      console.warn("[Delite Util] 吹き描きを表示できませんでした", error);
      close_panels_from_depth(depth);
      return false;
    }
    reposition_draw_ball_stack();
    return true;
  }

  function schedule_draw_ball_close(force = false) {
    if (draw_ball_scroll_hold && !force) return;
    cancel_draw_ball_close();
    draw_ball_close_timer = setTimeout(() => {
      draw_ball_close_timer = null;
      // 次のホバーの読み込み中なら、古い吹き描きだけを閉じる。
      // ここで close_draw_ball すると、新しいホバーの待機も
      // 取り消されて表示されなくなる。
      if (
        !force &&
        hover_preload &&
        !hover_preload.cancelled
      ) {
        close_panels_from_depth(hover_preload.depth);
        return;
      }
      if (
        !force &&
        pointer_is_over_draw_ball()
      ) {
        return;
      }
      close_draw_ball();
    }, 400);
  }

  function cancel_draw_ball_child_close() {
    if (draw_ball_child_close_timer) {
      clearTimeout(draw_ball_child_close_timer);
      draw_ball_child_close_timer = null;
    }
    draw_ball_child_close_depth = null;
  }

  function schedule_draw_ball_child_close(depth) {
    if (draw_ball_scroll_hold) return;
    cancel_draw_ball_child_close();
    draw_ball_child_close_depth = depth;

    draw_ball_child_close_timer = setTimeout(() => {
      const target_depth = draw_ball_child_close_depth;
      draw_ball_child_close_timer = null;
      draw_ball_child_close_depth = null;
      if (target_depth == null) return;

      // 子の吹き描き（またはその下）にマウスが入っていれば閉じない。
      if (
        draw_ball_panels.some(
          (panel) =>
            panel.depth > target_depth &&
            panel.layer &&
            panel.layer.matches(":hover")
        )
      ) {
        return;
      }

      // 子を開いた元のチップ上に戻っている場合も閉じない。
      const child = panel_by_depth(target_depth + 1);
      if (
        child &&
        child.el &&
        child.el.isConnected &&
        child.el.matches(":hover")
      ) {
        return;
      }

      close_panels_from_depth(target_depth + 1);
    }, 200);
  }

  function cancel_draw_ball_close() {
    if (!draw_ball_close_timer) return;
    clearTimeout(draw_ball_close_timer);
    draw_ball_close_timer = null;
  }

  function close_draw_ball() {
    cancel_hover_open();
    cancel_draw_ball_close();
    stop_draw_ball_mini_guard();
    close_panels_from_depth(0);
  }

  function pointer_is_over_draw_ball() {
    if (last_mouse_x == null || last_mouse_y == null) {
      return !!document.querySelector(".dlt-util-draw-ball:hover");
    }
    // スクロール中は elementsFromPoint が吹き描きを返さないことがあるため、
    // 最後に確認したカーソル位置と吹き描きの矩形で判定する。
    return draw_ball_panels.some((panel) => {
      if (!panel.layer || !panel.layer.isConnected) return false;
      const rect = panel.layer.getBoundingClientRect();
      return (
        last_mouse_x >= rect.left &&
        last_mouse_x <= rect.right &&
        last_mouse_y >= rect.top &&
        last_mouse_y <= rect.bottom
      );
    });
  }

  function handle_draw_ball_viewport_change(event) {
    if (event && (event.type === "scroll" || event.type === "resize")) {
      cancel_hover_open();
    }
    if (!draw_ball_panels.length) return;

    // 吹き描き内部のスクロールでは位置を再計算しない。
    if (event && event.type === "scroll") {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(".dlt-util-draw-ball")
      ) {
        return;
      }
    }

    // 吹き描きの上でスクロールした場合は、リンクに追従させる。
    // 吹き描きがカーソルから離れても、スクロール中は閉じない。
    if (
      event &&
      event.type === "scroll" &&
      (draw_ball_scroll_hold || pointer_is_over_draw_ball())
    ) {
      draw_ball_scroll_hold = true;
      draw_ball_scroll_hold_until = Date.now() + 200;
      cancel_draw_ball_close();
      cancel_draw_ball_child_close();
    }

    reposition_draw_ball_stack();
  }

  // 基準ボールの上のゾーンのチップは上に、下のゾーンのチップは下に出す。
  function position_panel(layer, rect, placement) {
    if (!layer || !rect) return;
    const margin = 8;
    const width = layer.offsetWidth || 660;

    // 前回の max-height を外して、内容の本来の高さを測る。
    layer.style.maxHeight = "none";
    const natural_height = layer.offsetHeight;

    let left = rect.left;
    if (left + width > window.innerWidth - margin) {
      left = window.innerWidth - width - margin;
    }
    left = Math.max(margin, left);

    const above_avail = rect.top - margin - 6;
    const below_top = rect.bottom + 6;
    const below_avail = window.innerHeight - below_top - margin;

    const use_above = () => {
      const max_height = Math.min(860, above_avail);
      layer.style.maxHeight = `${max_height}px`;
      const height = Math.min(natural_height, max_height);
      return rect.top - height - 6;
    };
    const use_below = () => {
      layer.style.maxHeight = `${Math.min(860, below_avail)}px`;
      return below_top;
    };

    let top;
    if (placement === "above" && above_avail >= 120) {
      top = use_above();
    } else if (placement === "below" && below_avail >= 120) {
      top = use_below();
    } else if (above_avail >= 120) {
      top = use_above();
    } else if (below_avail >= 120) {
      top = use_below();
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
  }

  function reposition_draw_ball_stack() {
    for (const panel of draw_ball_panels) {
      if (!panel.layer || !panel.layer.isConnected) continue;
      if (!panel.el || !panel.el.isConnected) {
        // 公式の sync_g で元のチップが差し替わっても、吹き描きは維持する。
        continue;
      }
      position_panel(
        panel.layer,
        panel.el.getBoundingClientRect(),
        panel.context && panel.context.placement
      );
    }

    // 積んだ結果が画面外へはみ出す場合は、積み全体を上へずらす。
    let deepest = 0;
    for (const panel of draw_ball_panels) {
      if (!panel.layer) continue;
      deepest = Math.max(
        deepest,
        panel.layer.getBoundingClientRect().bottom
      );
    }
    const overflow = deepest - (window.innerHeight - 8);
    if (overflow <= 0) return;

    const root = draw_ball_panels[0];
    const root_top = parseFloat(root.layer.style.top) || 0;
    const shift = Math.min(overflow, Math.max(0, root_top - 8));
    if (shift <= 0) return;

    for (const panel of draw_ball_panels) {
      const top = (parseFloat(panel.layer.style.top) || 0) - shift;
      panel.layer.style.top = `${Math.round(top)}px`;
    }
  }

  function render_ball_preview(layer, markup, current) {
    const template = document.createElement("template");
    template.innerHTML = markup;
    const ball = template.content.firstElementChild;
    if (!ball) throw new Error("empty ball");

    layer.textContent = "";
    layer.appendChild(ball);
    // 事前読み込みなど、サニタイズ前のマークアップもここで揃える。
    ball
      .querySelectorAll("article.mg.oln > .etc button.ed")
      .forEach((el) => el.remove());
    normalize_preview_ball_layout(
      ball,
      current && current.orientation ? current.orientation : "top"
    );
    if (current && current.plain) {
      // 描写内リンクのホバーには引き入れ／解除ボタンを置かない。
      ball.querySelectorAll("button.drg").forEach((button) => button.remove());
    }
    if (current && current.draw_form && !enabled_draw_form) {
      // 描出フォーム関連がオフのときは、下書きを操作するボタンを置かない。
      ball.querySelectorAll("button.drg").forEach((button) => button.remove());
    }
    if (current && current.draw_form && enabled_draw_form) {
      ensure_draw_form_preview_button(ball, current);
    }
    if (
      current &&
      current.fallback &&
      !current.draw_form &&
      !current.plain
    ) {
      ensure_normal_fallback_button(ball, current);
    }
    hydrate_ball_preview(ball);
    init_official_preview(layer, ball);

    if (current && current.draw_form && enabled_draw_form) {
      update_draw_form_preview_button_state(ball, current);
    }
    if (
      current &&
      current.fallback &&
      !current.draw_form &&
      !current.plain
    ) {
      mark_normal_fallback_button(ball);
    }
    mark_invisible_nameless_dlns();
  }

  // 描出フォームの吹き描きでは、公式の注目輪郭ボールに引き入れ／解除の
  // ボタンが無いため、公式と同じボタンを反対側のゾーンへ補う。
  function ensure_draw_form_preview_button(ball, current) {
    if (!enabled_draw_form) return null;
    const target_zone = current.direction === "bg" ? "fg" : "bg";
    let button = ball.querySelector("button.drg");
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "drg in icn_ btn_pls";
      const article = ball.querySelector(":scope > article.mg.oln");
      if (target_zone === "fg") {
        if (article) article.before(button);
        else ball.appendChild(button);
      } else {
        let zone = article && article.querySelector(":scope > .bg");
        if (!zone) {
          zone = document.createElement("div");
          zone.className = "bg";
          if (article) article.appendChild(zone);
          else ball.appendChild(zone);
        }
        zone.appendChild(button);
      }
    }
    button.dataset.dltUtilZone = target_zone;
    // ボタンは反対側に置くが、押したときはホバー中のチップ自身の
    // ゾーン（前景なら前景、後景なら後景）を追加・解除する。
    button.dataset.dltUtilToggleZone = current.direction;
    return button;
  }

  function update_draw_form_preview_button_state(ball, current) {
    const button = ball.querySelector("button.drg");
    if (!button) return;
    const toggle_zone =
      button.dataset.dltUtilToggleZone ||
      (button.dataset.dltUtilZone === "fg" ? "bg" : "fg");
    const has = has_draw_form_chip(toggle_zone, current.item);
    const ae = get_delite_ae();
    if (ae && ae.bln && typeof ae.bln.ch_btn_lkl === "function") {
      ae.bln.ch_btn_lkl(ae(button), has);
    } else {
      button.classList.toggle("out", has);
      button.classList.toggle("in", !has);
    }
  }

  // 通常ホバーのフォールバック（注目輪郭ボール）でも、公式一覧と
  // 同じ位置に引き入れ／解除ボタンを補う。
  function ensure_normal_fallback_button(ball, current) {
    ball.querySelectorAll("button.drg").forEach((button) => button.remove());
    const target_zone = current.direction === "bg" ? "fg" : "bg";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "drg in icn_ btn_pls";
    const article = ball.querySelector(":scope > article.mg.oln");
    if (target_zone === "fg") {
      if (article) article.before(button);
      else ball.appendChild(button);
    } else {
      let zone = article && article.querySelector(":scope > .bg");
      if (!zone) {
        zone = document.createElement("div");
        zone.className = "bg";
        if (article) article.appendChild(zone);
        else ball.appendChild(zone);
      }
      zone.appendChild(button);
    }
    return button;
  }

  function mark_normal_fallback_button(ball) {
    const button = ball.querySelector("button.drg");
    if (!button) return;
    const ae = get_delite_ae();
    if (ae && ae.bln && typeof ae.bln.ch_btn_lkl === "function") {
      ae.bln.ch_btn_lkl(ae(button), true);
    } else {
      button.classList.remove("in");
      button.classList.add("out");
    }
  }

  function init_official_preview(layer, ball) {
    const ae = get_delite_ae();
    if (!ae || !ae.oln) return;
    const article = ball.querySelector("article.mg.oln[data-kno]");
    if (!article) return;

    try {
      const oln = ae.oln(ae(article));
      if (typeof oln.set_DG === "function") {
        oln.set_DG(ae.DG.main || ae.DG.hng || null);
      }
      article._dltUtilOln = oln;
      layer._dltUtilOln = oln;
      layer.dataset.dltUtilOfficial = "1";

      // 公式ミニ・チップが重ならないようにする。
      ball
        .querySelectorAll(
          ".ikon, .ikon *, .oln.ikon, .oln.ikon *, a.oln, a.oln *"
        )
        .forEach((el) => el.classList.add("lck_shw_mini"));
    } catch (error) {
      layer.dataset.dltUtilOfficial = "0";
    }
  }

  function panel_article_oln(ae, article) {
    if (!ae || !article) return null;
    if (article._dltUtilOln) return article._dltUtilOln;
    try {
      const oln = ae.oln(ae(article));
      if (typeof oln.set_DG === "function") {
        oln.set_DG(ae.DG.main || ae.DG.hng || null);
      }
      article._dltUtilOln = oln;
      return oln;
    } catch (error) {
      return null;
    }
  }

  function get_preview_base_oln(ae, base, scope) {
    if (!ae || !base) return null;

    // 子の吹き描きでは、親の吹き描きに表示中の輪郭を基準にする。
    // 親のボールを直接更新できるよう、スコープ内の記事を優先する。
    if (scope) {
      const scoped = scope.querySelector(
        `article.mg.oln[data-kno="${base}"]`
      );
      const scoped_oln = panel_article_oln(ae, scoped);
      if (scoped_oln) return scoped_oln;
    }

    for (const dg of [ae.DG.hng, ae.DG.main]) {
      if (dg && dg.own_oln && dg.own_oln[base]) {
        return dg.oln(base);
      }
    }
    const article = document.querySelector(
      `article.mg.oln[data-kno="${base}"]`
    );
    return panel_article_oln(ae, article);
  }

  function prepare_official_preview_action(event) {
    if (!enabled || !enabled_hover) return;
    const button = event.target.closest(
      ".dlt-util-draw-ball[data-dlt-util-official='1'] .bln button.drg"
    );
    if (!button) return;

    const panel = button.closest(".dlt-util-draw-ball");
    if (!panel || panel.dataset.dltUtilDrawForm === "1") return;
    const ae = get_delite_ae();
    if (!ae) return;

    const base = panel.dataset.dltUtilBase;
    const item = panel.dataset.dltUtilItem;
    const depth = Number(panel.dataset.dltUtilDepth || 0);
    const parent = depth > 0 ? panel_by_depth(depth - 1) : null;
    const parent_article =
      parent && parent.layer
        ? parent.layer.querySelector(
            `article.mg.oln[data-kno="${base}"]`
          )
        : null;
    const parent_oln = panel_article_oln(ae, parent_article);

    // 子の吹き描きでは、親の吹き描きに表示中の輪郭を基準にし、
    // 公式ボタン操作後の同期で親ホバーも即時更新する。
    const base_oln = parent_oln || get_preview_base_oln(ae, base);
    panel.dataset.dltUtilForceFallback = base_oln ? "0" : "1";

    // 単一輪郭ページでは ae.loc.qst() が null になるため、公式処理用に補う。
    try {
      if (
        ae.loc &&
        typeof ae.loc.qst === "function" &&
        ae.loc.qst() == null
      ) {
        const original = ae.loc.qst;
        ae.loc.qst = () => ({});
        setTimeout(() => {
          ae.loc.qst = original;
        }, 300);
      }
    } catch (error) {
      // 補えなくても公式処理を試す
    }

    // 公式ボタンはページの注目輪郭を相手側にするため、
    // 吹き描きの基準輪郭を一時的に注目輪郭として渡す。
    const hng = get_page_hng_kno();
    if (base && (base !== hng || parent) && base_oln) {
      // タイムラインなど div.hng が無いページでは、公式ボタンが
      // ae('div.hng .mg').d('kno') の読み取りで失敗する。
      // クリック処理の間だけ、基準輪郭を持つ div.hng を補う。
      let temp_hng = null;
      if (!document.querySelector("div.hng .mg")) {
        try {
          temp_hng = document.createElement("div");
          temp_hng.className = "hng";
          temp_hng.style.display = "none";
          const mg = document.createElement("div");
          mg.className = "mg";
          mg.dataset.kno = base;
          temp_hng.appendChild(mg);
          document.body.appendChild(temp_hng);
        } catch (error) {
          temp_hng = null;
        }
      }

      const original_hng = ae.DG.hng;
      ae.DG.hng = { oln: () => base_oln };
      setTimeout(() => {
        ae.DG.hng = original_hng;
        if (temp_hng) temp_hng.remove();
      }, 400);
    }

    // 公式処理のあと、ページ上の該当輪郭も同期する。
    setTimeout(() => {
      try {
        // 子ホバーの場合、公式同期は親ホバーのボールを更新するため、
        // ページ上の基準輪郭も別途同期する。
        if (parent_oln) sync_ball_oln(ae, base);
        sync_ball_oln(ae, item);
        draw_ball_cache.clear();
        draw_ball_page_cache.clear();

        // クリックした吹き描き自身のチップ・件数も更新する。
        const article = panel.querySelector(
          "article.mg.oln[data-kno]"
        );
        const oln = panel_article_oln(ae, article);
        if (oln && typeof oln.sync_g === "function") oln.sync_g();

        // 親ホバーが公式同期の対象にならなかった場合も更新する。
        if (parent && !parent_oln) {
          const parent_art = parent.layer
            ? parent.layer.querySelector(
                `article.mg.oln[data-kno="${base}"]`
              )
            : null;
          const parent_sync = panel_article_oln(ae, parent_art);
          if (
            parent_sync &&
            typeof parent_sync.sync_g === "function"
          ) {
            parent_sync.sync_g();
          }
        }

        reposition_draw_ball_stack();
      } catch (error) {
        // 同期できなくても表示は維持する
      }
    }, 900);
  }

  function sync_ball_oln(ae, kno) {
    if (!ae || !kno || !ae.DG) return;
    const seen = new Set();
    for (const dg of [ae.DG.hng, ae.DG.main]) {
      if (!dg || !dg.own_oln || !dg.own_oln[kno]) continue;
      if (typeof dg.oln !== "function") continue;
      const oln = dg.oln(kno);
      if (!oln || seen.has(oln)) continue;
      seen.add(oln);
      if (typeof oln.sync_g === "function") oln.sync_g();
    }
  }

  function toggle_draw_form_chip_from_preview(button, panel) {
    if (!enabled_draw_form) return;
    const item = panel.dataset.dltUtilItem;
    if (!item) return;

    const target_zone =
      button.dataset.dltUtilToggleZone ||
      button.dataset.dltUtilZone ||
      (button.closest(".bg") ? "bg" : "fg");
    const article = panel.querySelector("article.mg.oln[data-kno]");
    const label = (
      article?.querySelector(".ikon .knm")?.textContent || ""
    ).trim();

    try {
      if (has_draw_form_chip(target_zone, item)) {
        remove_draw_form_chip(target_zone, item);
      } else {
        add_official_draw_form_chip(
          target_zone,
          item,
          label || item
        );
      }
    } catch (error) {
      notify_link_error(error);
      return;
    }

    const ball = button.closest(".bln");
    if (ball) {
      update_draw_form_preview_button_state(ball, { item });
    }
  }

  function handle_ball_preview_action_click(event) {
    if (!enabled || !enabled_hover) return;

    const button = event.target.closest(
      ".dlt-util-draw-ball .bln button.drg"
    );
    if (!button) return;

    const panel = button.closest(".dlt-util-draw-ball");
    if (panel && panel.dataset.dltUtilDrawForm === "1") {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggle_draw_form_chip_from_preview(button, panel);
      return;
    }
    if (
      panel &&
      panel.dataset.dltUtilOfficial === "1" &&
      panel.dataset.dltUtilForceFallback !== "1"
    ) {
      return;
    }
    const base = panel && panel.dataset.dltUtilBase;
    const item = panel && panel.dataset.dltUtilItem;
    if (!base || !item || base === item) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const ae = get_delite_ae();
    if (!ae || !ae.KNEST) return;

    const in_bg = !!button.closest(".bg");
    const fg = in_bg ? item : base;
    const bg = in_bg ? base : item;
    const is_out = button.classList.contains("out");
    const depth = Number(panel.dataset.dltUtilDepth || 0);

    const done = (res, stt) => {
      if (stt !== 200) {
        try {
          ae.bln.ch_btn_lkl(ae(button), is_out);
        } catch (error) {
          // 表示を戻せなくても処理は続ける
        }
        notify_link_error(new Error(`HTTP ${stt}`));
        return;
      }

      // 次回ホバー時に最新の一覧を取り直す。
      draw_ball_cache.clear();
      draw_ball_page_cache.clear();

      // 公式一覧ページと同じように、基準輪郭の前景・後景を即時更新する。
      try {
        sync_ball_oln(ae, base);
        sync_ball_oln(ae, item);
      } catch (error) {
        // 同期できなくてもページ表示は維持する
      }

      // 子の吹き描きから操作した場合は、親ホバーの輪郭も更新する。
      const parent = depth > 0 ? panel_by_depth(depth - 1) : null;
      const parent_art =
        parent && parent.layer
          ? parent.layer.querySelector(
              `article.mg.oln[data-kno="${base}"]`
            )
          : null;
      const parent_oln = panel_article_oln(ae, parent_art);
      if (parent_oln && typeof parent_oln.sync_g === "function") {
        parent_oln.sync_g();
      }

      close_panels_from_depth(depth);
    };

    try {
      if (is_out) {
        ae.KNEST.drg_out(fg, bg, done);
      } else {
        ae.KNEST.drg_in(fg, bg, done);
      }
      ae.bln.ch_btn_lkl(ae(button), !is_out);
    } catch (error) {
      notify_link_error(error);
    }
  }

  function handle_field_hover_focus_in(event) {
    if (!enabled || !enabled_field_hover_focus) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const input = target.closest("input.drg_in");
    if (!(input instanceof HTMLInputElement)) return;
    if (input.disabled) return;
    if (getComputedStyle(input).display === "none") return;
    if (document.activeElement === input) return;
    try {
      input.focus({ preventScroll: true });
    } catch (error) {
      // フォーカスできなくても入力欄の表示は続ける
    }
  }

  function handle_field_hover_focus_out(event) {
    if (!enabled || !enabled_field_hover_focus) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const related = event.relatedTarget;

    const input = target.closest("input.drg_in");
    if (input instanceof HTMLInputElement) {
      const parent = input.parentElement;
      const icon = parent
        ? parent.querySelector(".sgn_bg")
        : null;
      if (
        related instanceof Node &&
        (input.contains(related) ||
          (icon && icon.contains(related)))
      ) {
        return;
      }
      if (document.activeElement === input) {
        input.blur();
      }
      return;
    }

    // リンクアイコン経由でフォーカスされた欄も、アイコンから
    // 離れた時点で黄色い枠を解除する。
    const sgn = target.closest(".sgn_bg");
    if (!sgn) return;
    const parent = sgn.parentElement;
    const field_input = parent
      ? parent.querySelector("input.drg_in")
      : null;
    if (!(field_input instanceof HTMLInputElement)) return;
    if (
      related instanceof Node &&
      (sgn.contains(related) ||
        field_input.contains(related))
    ) {
      return;
    }
    if (document.activeElement === field_input) {
      field_input.blur();
    }
  }

  function handle_link_field_event(event) {
    if (event.__dltUtilResolved) return;
    if (!enabled) return;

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

    const preview_panel = target.closest(".dlt-util-draw-ball");
    const in_draw_form = !!target.closest("#drw");
    // 各画面の欄は、その画面の機能だけで動作させる。
    // 通常の輪郭は link_field、描出フォームは draw_form、
    // 吹き描き内は hover がそれぞれ担当する。
    const should_handle =
      preview_panel
        ? enabled_hover
        : in_draw_form
        ? enabled_draw_form
        : enabled_link_field;
    if (!should_handle) return;

    // スマホでは、既に文字が入っている欄が黄色（フォーカス）になって
    // いない場合、最初のタップはフォーカスだけにする。もう一度
    // タップしたときだけ引き入れ処理へ進む。
    if (event.type === "click" && should_handle) {
      const from_touch =
        last_field_pointer_type === "touch" ||
        (last_field_pointer_type === "" && is_touch_mode());
      if (from_touch && !target._dltUtilWasFocusedAtTouch) {
        event.stopImmediatePropagation();
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          target.focus();
        }
        return;
      }
    }

    // 解決中に連続Enter・クリックされても、同じ名前を二重に
    // 検索・作成しない。
    if (target.getAttribute("aria-busy") === "true") {
      // 2回目のEnterを公式の送信処理へ渡すと、解決中でも別の
      // 記事遷移・送信が走るため、ここで止める。
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    // ホバー内の引き入れ欄は、前景・後景の欄の自動処理を使う。
    if (preview_panel) {
      if (!enabled_hover) return;
      if (target.getAttribute("aria-busy") === "true") {
        return;
      }
      if (event.type === "keydown") {
        if (event.key !== "Enter" || event.isComposing) return;
      } else if (event.type === "click") {
        if (event.isComposing) return;
      } else {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      resolve_ball_preview_link(target, value);
      return;
    }

    // 描出フォーム内の欄は、まだ輪郭が存在しないため公式の引き入れ処理が
    // 使えない。公式編集モードと同じ輪郭チップをフォームに追加し、
    // 描出時の fg / bg として送信されるようにする。
    if (target.closest("#drw")) {
      if (!enabled_draw_form) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      resolve_draw_form_link(target, value);
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    resolve_link_field(target, event.type);
  }

  // 前景・後景欄の入力を、輪符ごとの要素に分解する。
  // 例: "{name1}{name2 K#/XXXX}" -> 2件
  // 括弧の外にある K#... や名前も、前後の並びを保ったまま扱う。
  function split_field_links(value) {
    const segments = [];
    let layer = 0;
    let link = "";
    let last = 0;
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      if (ch === "{") {
        if (layer === 0) {
          if (i > last) {
            segments.push({ type: "text", text: value.slice(last, i) });
          }
        } else {
          link += ch;
        }
        layer++;
      } else if (ch === "}") {
        layer--;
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

  function push_field_text_entries(entries, text, has_braced) {
    const trimmed = text.trim();
    if (!trimmed) return;

    const matches = Array.from(
      trimmed.matchAll(new RegExp(KNO_EXTRACT_PATTERN.source, "gi"))
    );
    if (matches.length > 0) {
      for (const match of matches) {
        entries.push({
          raw: match[0],
          kno: match[0],
          name: null,
          braced: false,
        });
      }
      return;
    }

    // 括弧付きのリンクがあるときは、その外側の自由文を輪郭名として
    // 扱わない。描写をそのまま貼り付けた場合の「z」などを防ぐ。
    if (has_braced) return;

    const raw = remove_links(trimmed).trim();
    if (raw) entries.push({ raw, kno: null, name: raw, braced: false });
  }

  function parse_field_links(value) {
    const entries = [];
    const segments = split_field_links(value);
    const has_braced = segments.some((segment) => segment.type === "braced");
    for (const segment of segments) {
      if (segment.type === "text") {
        push_field_text_entries(entries, segment.text, has_braced);
        continue;
      }

      const raw = segment.raw.trim();
      if (!raw) continue;
      const kno = extract_kno(raw);
      const name = kno
        ? remove_links(raw).replace(KNO_EXTRACT_PATTERN, "").trim() || null
        : remove_links(raw).trim() || null;
      if (!kno && !name) continue;
      entries.push({ raw, kno, name, braced: true });
    }
    return entries;
  }

  function format_remaining_field_entries(value, entries, remaining) {
    if (remaining.length === 0) return "";
    const remaining_set = new Set(remaining);
    return entries
      .filter((entry) => remaining_set.has(entry))
      .map((entry) => (entry.braced ? `{${entry.raw}}` : entry.raw))
      .join(" ");
  }

  function outline_item_kno(ball) {
    const article =
      ball && ball.querySelector("article.mg.oln[data-kno]");
    return (article && article.dataset.kno) || null;
  }

  function filter_self_entries(entries, item) {
    if (!enabled_prevent_self || !item) return entries;
    return entries.filter(
      (entry) => !same_outline_kno(entry.kno, item)
    );
  }

  async function resolve_field_entries(entries, ego) {
    const resolved = [];
    const ambiguous = [];
    const failed = [];
    const seen = new Set();

    for (const entry of entries) {
      let kno = null;
      let name = entry.name || null;
      let created = false;

      if (entry.kno) {
        kno = complete_relative_kno(entry.kno, ego);
        if (!name) name = await get_kno_name(kno);
      } else if (entry.name) {
        const param = new URLSearchParams({
          ego,
          knm: entry.name,
          dln: "",
          upub: resolve_ui_upub(),
        });
        const result = await search_or_create_knos_by_knms(
          [entry.name],
          param
        );
        if ((result.multiple || []).includes(entry.name)) {
          ambiguous.push(entry);
          continue;
        }
        kno = result.knos && result.knos[0];
        created = !!(result.created && result.created.includes(entry.name));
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

  function show_field_status(target, message) {
    if (!enabled || !(target instanceof Element)) return;
    if (field_status_unlock_timer) {
      clearTimeout(field_status_unlock_timer);
      field_status_unlock_timer = null;
    }

    const ae = get_delite_ae();
    if (ae && ae.tip && typeof ae.tip.shw_lck === "function") {
      try {
        if (typeof ae.tip.ulck === "function") ae.tip.ulck();
        ae.tip.shw_lck(ae(target), message);
        field_status_unlock_timer = setTimeout(() => {
          field_status_unlock_timer = null;
          try {
            if (ae.tip && typeof ae.tip.ulck === "function") {
              ae.tip.ulck();
            }
          } catch (error) {
            // 公式チップを解除できなくても表示は続ける
          }
        }, 1500);
        return;
      } catch (error) {
        // 独自チップへフォールバックする
      }
    }

    show_copy_tip(target, message, true);
  }

  function focus_link_field(input) {
    if (!(input instanceof HTMLInputElement)) return;
    const apply = () => {
      if (!enabled || !input.isConnected || input.disabled) return;
      if (getComputedStyle(input).display === "none") return;
      try {
        input.focus({ preventScroll: true });
      } catch (error) {
        input.focus();
      }
    };
    apply();
    setTimeout(apply, 0);
    setTimeout(apply, 80);
  }

  function is_nameless_article(article) {
    if (!article) return false;
    const knm = article.querySelector(".ikon .knm");
    const name = (knm?.getAttribute("data-src") || knm?.textContent || "").trim();
    const unk =
      !knm ||
      knm.classList.contains("unk") ||
      (!knm.getAttribute("data-src") && name === "あれ");
    const dln = (article.querySelector(".dln")?.textContent || "").trim();
    return unk && dln === "";
  }

  async function find_nameless_knos(ego) {
    const found = new Set();
    for (const query of ["%26%20", "%20"]) {
      try {
        const xhr = await xhrGET(
          `${DLT_ORIGIN}/?kw=${query}&ls&_=${Date.now()}`
        );
        const doc = new DOMParser().parseFromString(
          xhr.responseText,
          "text/html"
        );
        const articles = Array.from(
          doc.querySelectorAll("article.mg.oln[data-kno]")
        );
        for (const article of articles) {
          const raw_kno = article.dataset.kno;
          if (!raw_kno) continue;
          const kno = complete_relative_kno(raw_kno, ego);
          if (normalize_ego(kno.split("/")[0]) !== ego) continue;
          if (is_nameless_article(article)) found.add(kno);
        }
      } catch (error) {
        // 次の検索方法へ
      }
    }
    return found;
  }

  async function find_nameless_outline(ego, exclude) {
    const knos = await find_nameless_knos(ego);
    for (const kno of knos) {
      if (exclude && exclude.has(kno)) continue;
      return kno;
    }
    return null;
  }

  async function create_nameless_outline(ego) {
    // 既存の無名輪郭を再利用せず、必ず新しい輪郭を作る。
    // 応答から知番を特定できない場合に備え、作成前の一覧を控えておく。
    const baseline = await find_nameless_knos(ego);
    const body = new URLSearchParams({
      ego,
      knm: "",
      dln: "",
      upub: resolve_ui_upub(),
    });
    const xhr = await xhrPOST(
      `${DLT_ORIGIN}/?fmt=stt`,
      body.toString()
    );

    try {
      const data = JSON.parse(xhr.responseText);
      if (data && data.kno) {
        const kno = complete_relative_kno(data.kno, ego);
        if (!baseline.has(kno)) return kno;
      }
    } catch (error) {
      // HTML 応答として解析する
    }

    const doc = new DOMParser().parseFromString(
      xhr.responseText || "",
      "text/html"
    );
    const article = Array.from(
      doc.querySelectorAll("article.mg.oln[data-kno]")
    ).find((el) => {
      const kno = complete_relative_kno(el.dataset.kno || "", ego);
      return (
        normalize_ego(kno.split("/")[0]) === ego &&
        !baseline.has(kno) &&
        is_nameless_article(el)
      );
    });
    if (article?.dataset.kno) {
      return complete_relative_kno(article.dataset.kno, ego);
    }

    const matches = (xhr.responseText || "").match(
      new RegExp(KNO_EXTRACT_PATTERN.source, "gi")
    );
    if (matches) {
      for (const raw_kno of matches) {
        const kno = complete_relative_kno(raw_kno, ego);
        if (!baseline.has(kno)) return kno;
      }
    }

    await delay(700);
    const found = await find_nameless_outline(ego, baseline);
    if (found) return found;
    throw new Error("無名無描出輪郭を作成できませんでした");
  }

  function get_nameless_outline(ego) {
    return create_nameless_outline(ego);
  }

  function ensure_are_button_style() {
    if (document.getElementById("dlt-util-are-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-are-style";
    style.textContent = `
      .dlt-util-are-btn {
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
        font-family: Verdana, Arial, "ヒラギノ角ゴ Pro W3",
          "Hiragino Kaku Gothic Pro", メイリオ, Meiryo,
          "ＭＳ Ｐゴシック", "MS PGothic", sans-serif;
        font-size: 11px;
        font-weight: 400;
        line-height: 24px;
        text-align: center;
        white-space: nowrap;
        cursor: pointer;
        opacity: 0.92;
      }
      .dlt-util-are-btn:hover {
        background: var(--sel, #ffefaa);
        color: #000;
      }
      .dlt-util-are-btn:disabled {
        opacity: 0.5;
        cursor: default;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function remove_are_button(input) {
    const button = input && input._dltUtilAreButton;
    if (button) button.remove();
    if (are_resize_observer && input) {
      try {
        are_resize_observer.unobserve(input);
      } catch (error) {
        // 監視解除できなくても続ける
      }
    }
    if (input) input._dltUtilAreButton = null;
    const parent = input && input.parentElement;
    if (!parent) return;
    if (
      !parent.querySelector(":scope > .dlt-util-are-btn") &&
      parent.dataset.dltUtilAreOrigPosition !== undefined
    ) {
      parent.style.position = parent.dataset.dltUtilAreOrigPosition;
      delete parent.dataset.dltUtilAreOrigPosition;
    }
  }

  function remove_are_buttons() {
    if (are_resize_observer) {
      are_resize_observer.disconnect();
      are_resize_observer = null;
    }
    document.querySelectorAll(".dlt-util-are-btn").forEach((button) => {
      button.remove();
    });
    document.querySelectorAll("input.drg_in").forEach((input) => {
      if (input._dltUtilAreButton) remove_are_button(input);
    });
    document.querySelectorAll("[data-dlt-util-are-orig-position]").forEach(
      (parent) => {
        parent.style.position = parent.dataset.dltUtilAreOrigPosition;
        delete parent.dataset.dltUtilAreOrigPosition;
      }
    );
    const style = document.getElementById("dlt-util-are-style");
    if (style) style.remove();
  }

  function sync_are_buttons() {
    if (!document.body || !are_button_available()) {
      remove_are_buttons();
      return;
    }
    ensure_are_button_style();

    document.querySelectorAll("input.drg_in").forEach((input) => {
      if (
        input.closest(".bln.mini") ||
        (input.closest("#drw") && !enabled_draw_form)
      ) {
        remove_are_button(input);
        return;
      }
      const parent = input.parentElement;
      if (!parent) return;

      const visible =
        getComputedStyle(input).display !== "none" &&
        input.getClientRects().length > 0;
      if (!visible) {
        remove_are_button(input);
        return;
      }

      let button = input._dltUtilAreButton;
      if (!button || !button.isConnected || button.parentElement !== parent) {
        if (button) button.remove();
        button = document.createElement("button");
        button.type = "button";
        button.className = "dlt-util-are-btn";
        button.textContent = "あれ";
        button.setAttribute("aria-label", "無名無描出輪郭を引き入れる");
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          handle_are_button_click(button, input);
        });
        if (getComputedStyle(parent).position === "static") {
          parent.dataset.dltUtilAreOrigPosition = parent.style.position || "";
          parent.style.position = "relative";
        }
        parent.appendChild(button);
        input._dltUtilAreButton = button;
        if (
          !are_resize_observer &&
          typeof ResizeObserver !== "undefined"
        ) {
          are_resize_observer = new ResizeObserver(() => {
            sync_are_buttons();
          });
        }
        if (are_resize_observer) are_resize_observer.observe(input);
      }

      button.style.display = "block";
      const button_rect = button.getBoundingClientRect();
      const bw = button_rect.width || 38;
      const bh = button_rect.height || 26;
      const input_rect = input.getBoundingClientRect();
      const parent_rect = parent.getBoundingClientRect();
      const parent_style = getComputedStyle(parent);
      const border_left = parseFloat(parent_style.borderLeftWidth) || 0;
      const border_top = parseFloat(parent_style.borderTopWidth) || 0;
      const gap = Math.max(0, (input_rect.height - bh) / 2);
      button.style.left = `${Math.max(
        0,
        input_rect.right -
          parent_rect.left -
          border_left -
          bw -
          gap
      )}px`;
      button.style.top = `${
        input_rect.top - parent_rect.top - border_top + gap
      }px`;
    });
  }

  function schedule_are_list_refresh() {
    draw_ball_cache.clear();
    draw_ball_page_cache.clear();
    schedule_current_list_refresh();
    for (const delay of [700, 1300, 2200]) {
      setTimeout(() => {
        if (!are_button_available()) return;
        schedule_current_list_refresh();
      }, delay);
    }
  }

  async function handle_are_button_click(button, input) {
    if (!are_button_available() || button.disabled) return;
    if (input.closest("#drw") && !enabled_draw_form) return;

    button.disabled = true;
    button.textContent = "…";
    try {
      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");
      const kno = await get_nameless_outline(ego);
      if (!are_button_available()) return;

      if (input.closest("#drw")) {
        const direction = input.closest(".bg") ? "bg" : "fg";
        add_official_draw_form_chip(direction, kno, "あれ");
        input.value = "";
        focus_link_field(input);
        schedule_are_list_refresh();
        return;
      }

      const ae = get_delite_ae();
      if (!ae || !ae.KNEST) throw new Error("引き入れを初期化できません");
      const ball = input.closest(".bln");
      const article = ball && ball.querySelector("article.mg.oln[data-kno]");
      const item = article && article.dataset.kno;
      if (!item) throw new Error("引き入れ先の輪郭を特定できません");

      const in_bg = !!input.closest(".bg");
      const fg = in_bg ? item : kno;
      const bg = in_bg ? kno : item;
      await new Promise((resolve, reject) => {
        ae.KNEST.drg_in(fg, bg, (res, stt) => {
          if (stt === 200) resolve();
          else reject(new Error(`HTTP ${stt}`));
        });
      });

      draw_ball_cache.clear();
      draw_ball_page_cache.clear();
      try {
        sync_ball_oln(ae, item);
        sync_ball_oln(ae, kno);
      } catch (error) {
        // 同期できなくても入力欄はクリアする
      }
      try {
        const oln = article._dltUtilOln;
        if (oln && typeof oln.sync_g === "function") oln.sync_g();
      } catch (error) {
        // 更新できなくても処理は続ける
      }
      input.value = "";
      focus_link_field(input);
      schedule_are_list_refresh();
    } catch (error) {
      if (are_button_available()) notify_link_error(error);
    } finally {
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = "あれ";
      }
      sync_are_buttons();
    }
  }

  async function resolve_draw_form_link(input, value) {
    if (!enabled || !enabled_draw_form) return;

    const direction = input.closest(".bg") ? "bg" : "fg";
    const original = input.value;
    const entries = parse_field_links(value);
    if (entries.length === 0) return;

    remember_list_refresh_anchor(input.closest("#drw"));
    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    try {
      const ae = get_delite_ae();
      if (!ae || !ae.DG || !ae.DG.main || !ae.DG.main.own_oln_new) {
        throw new Error("描出フォームを初期化できません");
      }

      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");

      const { resolved, ambiguous, failed } = await resolve_field_entries(
        entries,
        ego
      );

      if (!enabled || !enabled_draw_form) {
        input.value = original;
        input.removeAttribute("aria-busy");
        input.style.opacity = "";
        return;
      }

      let created = false;
      const drw = document.getElementById("drw");
      const linked = new Set(
        drw
          ? Array.from(
              drw.querySelectorAll(".oln.ikon[data-kno]")
            ).map((chip) => chip.dataset.kno)
          : []
      );
      for (const item of resolved) {
        if (linked.has(item.kno)) continue;
        add_official_draw_form_chip(direction, item.kno, item.name);
        linked.add(item.kno);
        created = created || item.created;
      }
      if (created) schedule_current_list_refresh();

      if (ambiguous.length > 0) {
        show_field_status(input, "複数描出あり");
      }
      if (failed.length > 0) {
        notify_link_error(
          new Error(
            ambiguous.length > 0
              ? "一部の輪郭を取得できませんでした"
              : failed
                  .map((entry) => `「${entry.name || entry.raw}」`)
                  .join("、") + "を取得できませんでした"
          )
        );
      }

      const remaining = ambiguous.concat(failed);
      input.value = format_remaining_field_entries(
        value,
        entries,
        remaining
      );
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      focus_link_field(input);
    } catch (error) {
      input.value = original;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      focus_link_field(input);
      if (enabled && enabled_draw_form) notify_link_error(error);
    }
  }

  async function resolve_ball_preview_link(input, value) {
    if (!enabled || !enabled_hover) return;

    const ball = input.closest(".dlt-util-draw-ball .bln");
    const article = ball && ball.querySelector("article.mg.oln[data-kno]");
    const item = article && article.dataset.kno;
    if (!item) return;

    const in_bg = !!input.closest(".bg");
    const original = input.value;
    const entries = parse_field_links(value);
    if (entries.length === 0) return;

    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    try {
      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");

      let { resolved, ambiguous, failed } = await resolve_field_entries(
        entries,
        ego
      );

      if (!enabled || !enabled_hover) {
        input.value = original;
        input.removeAttribute("aria-busy");
        input.style.opacity = "";
        return;
      }
      resolved = filter_self_entries(resolved, item);

      const ae = get_delite_ae();
      if (!ae || !ae.KNEST) throw new Error("引き入れを初期化できません");

      let created = false;
      const errors = [];
      for (const entry of resolved) {
        const fg = in_bg ? item : entry.kno;
        const bg = in_bg ? entry.kno : item;
        try {
          await new Promise((resolve, reject) => {
            ae.KNEST.drg_in(fg, bg, (res, stt) => {
              if (stt === 200) resolve();
              else reject(new Error(`HTTP ${stt}`));
            });
          });
          created = created || entry.created;
        } catch (error) {
          errors.push(error);
        }
      }

      if (!enabled || !enabled_hover) {
        input.value = original;
        input.removeAttribute("aria-busy");
        input.style.opacity = "";
        return;
      }

      draw_ball_cache.clear();
      draw_ball_page_cache.clear();
      try {
        sync_ball_oln(ae, item);
        for (const entry of resolved) sync_ball_oln(ae, entry.kno);
      } catch (error) {
        // 同期できなくても処理は続ける
      }

      // ホバーは閉じず、公式ボタンと同じように表示中の輪郭の
      // 前景・後景チップと件数（(n +m) 表示）を即時更新する。
      try {
        const oln = article && article._dltUtilOln;
        if (oln && typeof oln.sync_g === "function") oln.sync_g();
      } catch (error) {
        // 更新できなくても入力欄はクリアする
      }

      input.value = format_remaining_field_entries(
        value,
        entries,
        [...ambiguous, ...failed]
      );
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      focus_link_field(input);

      if (ambiguous.length > 0) {
        show_field_status(input, "複数描出あり");
      }
      if (failed.length > 0 || errors.length > 0) {
        notify_link_error(
          failed[0]
            ? new Error(`輪郭「${failed[0].name || failed[0].raw}」を取得できませんでした`)
            : errors[0]
        );
      }

      // 新しく描出した輪郭は、開いている一覧（待欄・後景一覧・
      // 前景一覧など）にも即時反映する。
      if (created) {
        schedule_current_list_refresh();
      }
    } catch (error) {
      input.value = original;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      focus_link_field(input);
      if (enabled && enabled_hover) notify_link_error(error);
    }
  }

  // 現在開いている一覧（待欄・前景一覧・後景一覧）の輪郭を知る。
  function current_view_outline() {
    // 知番は A52F-2B11 のようにハイフンを含むことがある。
    const matched = location.pathname.match(
      /^\/KNo\.([A-Za-z0-9-]+)\/([A-Za-z0-9-]+)\/?$/
    );
    if (matched) {
      return { type: "memo", kno: `K#${matched[1]}/${matched[2]}` };
    }

    const params = new URLSearchParams(location.search);

    // 待欄（?kw=...）も関係変更で件数・並びが変わるため同期対象にする。
    const kw = params.get("kw");
    if (kw !== null) {
      return { type: "kw", knm: kw };
    }

    const fg = params.get("fg");
    const bg = params.get("bg");
    // ?fg=%26 / ?bg=%26 は全体の前景・後景一覧。
    if (fg) {
      if (fg === "&" || fg === "%26") return { type: "fg_all" };
      return { type: "fg", kno: hash_kno(fg) };
    }
    if (bg) {
      if (bg === "&" || bg === "%26") return { type: "bg_all" };
      return { type: "bg", kno: hash_kno(bg) };
    }
    return null;
  }

  function is_list_view() {
    const params = new URLSearchParams(location.search);
    return params.has("kw") || params.has("fg") || params.has("bg");
  }

  function hash_kno(value) {
    return String(value).replace(/^KNo\./, "K#");
  }

  function relation_kno(ae, value) {
    if (value == null) return null;
    try {
      return ae.kno(value).s();
    } catch (error) {
      return hash_kno(value);
    }
  }

  let list_refresh_timer = null;
  let list_sync_running = false;
  let list_sync_pending = false;
  let list_refresh_anchor_el = null;
  let list_refresh_anchor_timer = null;

  function clear_list_refresh_anchor() {
    if (list_refresh_anchor_timer) {
      clearTimeout(list_refresh_anchor_timer);
      list_refresh_anchor_timer = null;
    }
    list_refresh_anchor_el = null;
  }

  function remember_list_refresh_anchor(el) {
    if (!(el instanceof Element) || !el.isConnected) return;
    if (!el.closest("#ls") && !el.closest("#drw")) return;
    list_refresh_anchor_el = el;
    if (list_refresh_anchor_timer) {
      clearTimeout(list_refresh_anchor_timer);
    }
    list_refresh_anchor_timer = setTimeout(() => {
      list_refresh_anchor_timer = null;
      list_refresh_anchor_el = null;
    }, 5000);
    if (typeof list_refresh_anchor_timer.unref === "function") {
      list_refresh_anchor_timer.unref();
    }
  }

  function scroll_list_anchor_instantly(delta) {
    if (!delta) return;
    if (list_anchor_hold) {
      list_anchor_hold.adjusting_until = performance.now() + 120;
    }
    const html = document.documentElement;
    const body = document.body;
    const html_behavior = html ? html.style.scrollBehavior : "";
    const body_behavior = body ? body.style.scrollBehavior : "";
    try {
      if (html) html.style.scrollBehavior = "auto";
      if (body) body.style.scrollBehavior = "auto";
      window.scrollBy(0, delta);
    } finally {
      if (html) html.style.scrollBehavior = html_behavior;
      if (body) body.style.scrollBehavior = body_behavior;
    }
  }

  function capture_list_scroll_anchor(options = {}) {
    if (!is_list_view()) return null;
    let el = options.ignore_saved ? null : list_refresh_anchor_el;
    if (
      !(el instanceof Element) ||
      !el.isConnected ||
      (!el.closest("#ls") && !el.closest("#drw"))
    ) {
      el = null;
    }
    if (!el && options.prefer_draw_form) {
      const drw = document.getElementById("drw");
      if (drw instanceof Element) {
        const rect = drw.getBoundingClientRect();
        // 描出フォームの上端が見えているときは、フォーム自体を基準に
        // して、描出後も同じ画面位置に留まるようにする。
        if (rect.top >= 0 && rect.top < window.innerHeight - 80) {
          el = drw;
        }
      }
    }
    if (!el) {
      const balls = [
        ...document.querySelectorAll("#ls > div.pg > .bln"),
      ];
      el =
        balls.find((ball) => {
          const rect = ball.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < window.innerHeight;
        }) || null;
    }
    if (!el) return null;
    return {
      el,
      kno: list_ball_kno(el),
      top: el.getBoundingClientRect().top,
    };
  }

  function restore_list_scroll_anchor(anchor) {
    if (!anchor) return;
    let el =
      anchor.el && anchor.el.isConnected ? anchor.el : null;
    if (!el && anchor.kno) {
      const article = document.querySelector(
        `#ls .bln article.mg.oln[data-kno="${anchor.kno}"]`
      );
      el = article ? article.closest(".bln") : null;
    }
    if (!el) return;
    const delta = el.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) >= 1) {
      scroll_list_anchor_instantly(delta);
    }
  }

  let list_anchor_hold = null;

  function stop_list_anchor_hold() {
    const hold = list_anchor_hold;
    if (!hold) return;
    list_anchor_hold = null;
    hold.active = false;
    if (hold.raf) cancelAnimationFrame(hold.raf);
    if (hold.observer) hold.observer.disconnect();
    if (hold.mutation) hold.mutation.disconnect();
    for (const [type, handler, capture] of hold.listeners || []) {
      try {
        window.removeEventListener(type, handler, capture);
      } catch (error) {
        // 解除できなくても処理を続ける
      }
    }
  }

  // 一覧同期直後は、広告の読み込みや画像の高さ変化で位置がずれる。
  // 8秒間は基準の輪郭の画面位置を監視して、ずれた分を即座に戻す。
  function start_list_anchor_hold(anchor, options = {}) {
    stop_list_anchor_hold();
    if (!anchor || !(anchor.el instanceof Element)) return;

    const now = performance.now();
    const hold = {
      anchor,
      active: true,
      raf: null,
      observer: null,
      mutation: null,
      listeners: [],
      adjusting_until: 0,
      // 公式の一覧再読み込みは、最後に #ls へスクロールする。
      // 新規描出の直後はそのスクロールをプログラム由来として無視する。
      ignore_scroll_until:
        now + Math.max(0, Number(options.ignore_scroll_ms) || 0),
      // 一覧の置き換え中は、基準の輪郭が一時的に消えることがある。
      missing_until:
        now + Math.max(0, Number(options.missing_grace_ms) || 0),
      end_at: now + 8000,
    };
    list_anchor_hold = hold;

    const resolve_anchor = () => {
      if (anchor.el && anchor.el.isConnected) return anchor.el;
      // 描出フォームは一覧の再読み込みで作り直されることがある。
      // id が分かる要素は、作り直された同じ id の要素を探す。
      if (anchor.el instanceof Element && anchor.el.id) {
        const by_id = document.getElementById(anchor.el.id);
        if (by_id) return by_id;
      }
      if (!anchor.kno) return null;
      const article = document.querySelector(
        `#ls .bln article.mg.oln[data-kno="${anchor.kno}"]`
      );
      return article ? article.closest(".bln") : null;
    };

    const apply = () => {
      if (!hold.active) return;
      if (performance.now() >= hold.end_at) {
        stop_list_anchor_hold();
        return;
      }
      const el = resolve_anchor();
      if (!el) {
        if (performance.now() < hold.missing_until) return;
        stop_list_anchor_hold();
        return;
      }
      const delta = el.getBoundingClientRect().top - anchor.top;
      if (Math.abs(delta) >= 1) {
        hold.adjusting_until = performance.now() + 120;
        scroll_list_anchor_instantly(delta);
      }
    };

    const on_scroll = () => {
      if (!hold.active) return;
      if (performance.now() < hold.ignore_scroll_until) return;
      if (performance.now() > hold.adjusting_until) {
        stop_list_anchor_hold();
      }
    };
    const on_interact = () => stop_list_anchor_hold();

    const listeners = [
      ["scroll", on_scroll, true],
      ["wheel", on_interact, { capture: true, passive: true }],
      ["touchstart", on_interact, { capture: true, passive: true }],
      ["keydown", on_interact, true],
      ["mousedown", on_interact, true],
    ];
    for (const [type, handler, capture] of listeners) {
      window.addEventListener(type, handler, capture);
      hold.listeners.push([
        type,
        handler,
        capture && typeof capture === "object"
          ? { capture: true, passive: capture.passive }
          : capture,
      ]);
    }

    const observe_targets = () => {
      if (!hold.observer) return;
      const targets = [
        document.body,
        document.documentElement,
        document.getElementById("ls"),
        ...document.querySelectorAll(
          "#ls > div.pg, #ls .ad, #ls ins.adsbygoogle"
        ),
      ];
      for (const target of targets) {
        if (!(target instanceof Element)) continue;
        try {
          hold.observer.observe(target);
        } catch (error) {
          // 監視できなくてもタイマーで補正する
        }
      }
    };

    if (typeof ResizeObserver === "function") {
      hold.observer = new ResizeObserver(() => apply());
      observe_targets();
    }
    if (typeof MutationObserver === "function") {
      const root = document.getElementById("ls") || document.body;
      if (root) {
        hold.mutation = new MutationObserver(() => {
          observe_targets();
          apply();
        });
        hold.mutation.observe(root, {
          childList: true,
          subtree: true,
        });
      }
    }

    const tick = () => {
      if (!hold.active) return;
      apply();
      if (hold.active) {
        hold.raf = requestAnimationFrame(tick);
      }
    };
    hold.raf = requestAnimationFrame(tick);
    apply();
  }

  function schedule_current_list_refresh() {
    if (!enabled) return;
    if (list_refresh_timer) clearTimeout(list_refresh_timer);
    list_refresh_timer = setTimeout(() => {
      list_refresh_timer = null;
      run_current_list_sync().catch(() => {});
    }, 350);
    if (typeof list_refresh_timer.unref === "function") {
      list_refresh_timer.unref();
    }
  }

  // 同期中に次の変更が入っても並行実行せず、終わってから1回だけ追いつく。
  async function run_current_list_sync() {
    if (!enabled) return;
    if (list_sync_running) {
      list_sync_pending = true;
      return;
    }

    list_sync_running = true;
    try {
      do {
        list_sync_pending = false;
        const anchor = capture_list_scroll_anchor();
        start_list_anchor_hold(anchor);
        await sync_current_list_from_server(anchor);
        restore_list_scroll_anchor(anchor);
        start_list_anchor_hold(anchor);
        clear_list_refresh_anchor();
      } while (list_sync_pending && enabled);
    } finally {
      list_sync_running = false;
    }
  }

  // 前景・後景の関係が変わったとき、現在の一覧に関係する場合だけ更新する。
  function note_relation_change(ae, fg, bg) {
    if (!enabled || !enabled_relation_sync) return;
    const view = current_view_outline();
    if (!view) return;

    const fg_kno = relation_kno(ae, fg);
    const bg_kno = relation_kno(ae, bg);
    let hit = false;
    if (view.type === "memo") {
      hit = fg_kno === view.kno || bg_kno === view.kno;
    } else if (view.type === "fg") {
      hit = fg_kno === view.kno;
    } else if (view.type === "bg") {
      hit = bg_kno === view.kno;
    } else if (view.type === "fg_all") {
      hit = !!fg_kno;
    } else if (view.type === "bg_all") {
      hit = !!bg_kno;
    } else if (view.type === "kw") {
      // 検索一覧は前景・後景の件数表示も変わるため、関係変更で更新する。
      hit = true;
    }
    if (hit) schedule_current_list_refresh();
  }

  function note_relation_change_pl(ae, fgs, bgs) {
    if (!enabled || !enabled_relation_sync) return;
    const view = current_view_outline();
    if (!view) return;

    const fg_set = as_relation_list(fgs).map((one) =>
      relation_kno(ae, one)
    );
    const bg_set = as_relation_list(bgs).map((one) =>
      relation_kno(ae, one)
    );
    let hit = false;
    if (view.type === "memo") {
      hit = fg_set.includes(view.kno) || bg_set.includes(view.kno);
    } else if (view.type === "fg") {
      hit = fg_set.includes(view.kno);
    } else if (view.type === "bg") {
      hit = bg_set.includes(view.kno);
    } else if (view.type === "fg_all") {
      hit = fg_set.length > 0;
    } else if (view.type === "bg_all") {
      hit = bg_set.length > 0;
    } else if (view.type === "kw") {
      hit = true;
    }
    if (hit) schedule_current_list_refresh();
  }

  function as_relation_list(value) {
    if (value == null) return [];
    if (Array.isArray(value)) return value;
    if (
      typeof value !== "string" &&
      typeof value[Symbol.iterator] === "function"
    ) {
      return [...value];
    }
    return [value];
  }

  // サーバーの一覧フラグメント（&ls）と現在の一覧を突き合わせ、
  // 増えた輪郭を追加し、減った輪郭を取り除く。
  async function sync_current_list_from_server(anchor) {
    if (!enabled) return;
    if (!is_list_view()) return;

    const ls = document.querySelector("#ls");
    if (!ls) return;
    const pages = [...ls.querySelectorAll(":scope > div.pg")];
    if (pages.length === 0) return;

    const base_params = new URLSearchParams(location.search);
    const base_pn = Math.max(
      1,
      Number(base_params.get("pn") || 1) || 1
    );
    const ae = get_delite_ae();

    // 追加読み込み済みのページも、それぞれのサーバーページと同期する。
    for (let i = 0; i < pages.length; i++) {
      if (!enabled) return;
      const pg = pages[i];
      if (!pg.isConnected) continue;

      const params = new URLSearchParams(location.search);
      params.set("pn", String(base_pn + i));
      params.set("ls", "");
      params.set("_", String(Date.now()));
      const url = `${location.pathname}?${params.toString()}`;

      let doc = null;
      try {
        const response = await fetch(url, {
          credentials: "include",
          cache: "no-store",
          headers: { Accept: "text/html" },
        });
        if (!response.ok) continue;
        const html = await response.text();
        if (!enabled) return;
        doc = new DOMParser().parseFromString(html, "text/html");
      } catch (error) {
        continue;
      }

      if (!enabled) return;

      // 一覧フラグメントの構造がない応答では、一覧を変更しない。
      // （空の200応答で一覧を消してしまうのを防ぐ）
      if (!doc.querySelector("nav.pgr.top, #pgr_top")) continue;

      // 範囲外のページ。追加読み込み分は取り除く。
      // 1ページ目が空の場合は、古いボールだけを取り除いて枠を残す。
      if (doc.querySelector(".msg")) {
        if (i > 0) remove_list_page(ae, pg);
        else clear_list_page(ae, pg);
        restore_list_scroll_anchor(anchor);
        continue;
      }

      reconcile_list_page(ae, pg, doc);
      update_list_pager(ae, pg, doc);
      // 次のページの取得で描画が挟まる前に、位置を合わせておく。
      restore_list_scroll_anchor(anchor);
    }
  }

  function list_ball_kno(ball) {
    return (
      ball.querySelector(":scope > article.mg.oln[data-kno]")?.dataset
        .kno || null
    );
  }

  function unregister_list_ball(ae, ball) {
    const kno = list_ball_kno(ball);
    if (!kno) return;

    const dg = ae && ae.DG && ae.DG.main;
    const oln = dg && dg.own_oln && dg.own_oln[kno];
    if (oln) {
      try {
        const bln = typeof oln.bln === "function" ? oln.bln() : null;
        if (bln) {
          for (const name of ["elm_mg", "elm_fg", "elm_bg"]) {
            try {
              const elm =
                typeof bln[name] === "function" ? bln[name]() : null;
              if (elm && typeof elm.clr_lsnr === "function") {
                elm.clr_lsnr();
              }
            } catch (error) {
              // 要素が無くても登録解除は続ける
            }
          }
        }
      } catch (error) {
        // 公式オブジェクトが壊れていても登録解除は続ける
      }
      try {
        delete dg.own_oln[kno];
      } catch (error) {
        // 削除できなくても表示は続ける
      }
    }

    const article = ball.querySelector(
      ":scope > article.mg.oln[data-kno]"
    );
    if (article) article._dltUtilOln = null;
  }

  function remove_list_page(ae, pg) {
    for (const ball of [...pg.querySelectorAll(":scope > .bln")]) {
      if (!list_ball_kno(ball)) continue;
      unregister_list_ball(ae, ball);
    }
    pg.remove();
  }

  function clear_list_page(ae, pg) {
    for (const ball of [...pg.querySelectorAll(":scope > .bln")]) {
      if (!list_ball_kno(ball)) continue;
      unregister_list_ball(ae, ball);
      ball.remove();
    }
  }

  function create_list_ball_clone(server_ball) {
    const clone = server_ball.cloneNode(true);
    clone
      .querySelectorAll("[id]")
      .forEach((el) => el.removeAttribute("id"));
    clone
      .querySelectorAll("script, style")
      .forEach((el) => el.remove());
    return clone;
  }

  function update_list_ball(live_ball, server_ball) {
    // 件数表示（(n +m)）と公開設定の選択状態をサーバーに合わせる。
    const server_counts = [...server_ball.querySelectorAll(".cnt")];
    const live_counts = [...live_ball.querySelectorAll(".cnt")];
    if (server_counts.length === live_counts.length) {
      server_counts.forEach((cnt, i) => {
        if (live_counts[i].innerHTML !== cnt.innerHTML) {
          live_counts[i].innerHTML = cnt.innerHTML;
        }
      });
    }

    const server_upubs = [...server_ball.querySelectorAll(".upub button")];
    const live_upubs = [...live_ball.querySelectorAll(".upub button")];
    if (server_upubs.length === live_upubs.length) {
      server_upubs.forEach((button, i) => {
        if (live_upubs[i].className !== button.className) {
          live_upubs[i].className = button.className;
        }
      });
    }
  }

  function reconcile_list_page(ae, pg, doc) {
    const server_balls = [...doc.querySelectorAll(".bln")].filter(
      (ball) =>
        !ball.classList.contains("drw") && list_ball_kno(ball)
    );
    const server_knos = server_balls.map(list_ball_kno).filter(Boolean);

    // サーバーから消えた輪郭のボールを取り除く。
    for (const ball of [...pg.querySelectorAll(":scope > .bln")]) {
      const kno = list_ball_kno(ball);
      if (!kno) continue;
      if (!server_knos.includes(kno)) {
        unregister_list_ball(ae, ball);
        ball.remove();
      }
    }

    // サーバーと同じ順序になるよう、既存ボールを更新・移動し、
    // 足りないボールだけを追加する。
    let cursor = pg.querySelector(":scope > nav.pgr.top");
    let previous = null;
    for (let index = 0; index < server_balls.length; index++) {
      const kno = server_knos[index];
      if (!kno) continue;

      const live_article = pg.querySelector(
        `:scope > .bln article.mg.oln[data-kno="${kno}"]`
      );
      const live_ball = live_article ? live_article.closest(".bln") : null;
      let ball = live_ball;
      if (ball) {
        update_list_ball(ball, server_balls[index]);
      } else {
        ball = create_list_ball_clone(server_balls[index]);
      }

      const expected = previous
        ? previous.nextElementSibling
        : cursor
        ? cursor.nextElementSibling
        : pg.firstElementChild;
      if (ball !== expected) {
        if (previous) previous.after(ball);
        else if (cursor) cursor.after(ball);
        else pg.prepend(ball);
      }

      if (!live_ball) init_current_list_ball(ball);
      previous = ball;
    }
  }

  function update_list_pager(ae, pg, doc) {
    const server_pagers = [...doc.querySelectorAll("nav.pgr")];
    const live_pagers = [...pg.querySelectorAll(":scope > nav.pgr")];
    for (const server_pager of server_pagers) {
      const is_top = server_pager.classList.contains("top");
      const live_pager = live_pagers.find((pager) =>
        pager.classList.contains(is_top ? "top" : "btm")
      );
      if (!live_pager) continue;

      const server_cnt = server_pager.querySelector(".cnt");
      const live_cnt = live_pager.querySelector(".cnt");
      if (server_cnt && live_cnt) {
        live_cnt.textContent = server_cnt.textContent;
      }

      for (const cls of ["upd", "prv", "nxt", "lst", "fst", "pn", "drw"]) {
        const server_link = server_pager.querySelector(`a.${cls}`);
        const live_link = live_pager.querySelector(`a.${cls}`);
        if (server_link && live_link) {
          if (server_link.hasAttribute("href")) {
            live_link.setAttribute("href", server_link.getAttribute("href"));
          } else {
            live_link.removeAttribute("href");
          }
        } else if (!server_link && live_link) {
          // サーバー側に存在しないページャーリンクは残さない。
          live_link.remove();
        }
      }
    }

    // サーバー応答に無いページャーは取り除く。
    for (const live_pager of live_pagers) {
      const is_top = live_pager.classList.contains("top");
      const exists = server_pagers.some((pager) =>
        pager.classList.contains(is_top ? "top" : "btm")
      );
      if (!exists) live_pager.remove();
    }

    const cnt = doc.querySelector(".pgr .cnt");
    if (cnt && ae && ae.DG && ae.DG.main) {
      const total = Number(
        cnt.textContent
          .trim()
          .replace(/^\(([^)]*)\)$/, "$1")
          .replace(/^.*\//, "")
          .replace(/,/g, "")
      );
      if (Number.isFinite(total) && total >= 0) {
        ae.DG.main.own_cnt = total;
      }
    }

    try {
      if (ae && ae.DG && typeof ae.DG.init_pgr === "function") {
        ae.DG.init_pgr(ae(pg));
      }
    } catch (error) {
      // ページャーの時刻補正ができなくても表示は続ける
    }
  }

  function init_current_list_ball(ball) {
    const ae = get_delite_ae();
    if (!ae) return;
    try {
      if (
        ae.DG &&
        ae.DG.main &&
        typeof ae.DG.main.init_oln === "function"
      ) {
        ae.DG.main.init_oln(ae(ball));
      }
    } catch (error) {
      // 公式の初期化ができなくても表示は続ける
    }
    try {
      if (ae.img && typeof ae.img.init === "function") {
        ae.img.init(ae(ball));
      }
    } catch (error) {
      // アイコンが補完できなくても表示は続ける
    }
    try {
      if (ae.icn && typeof ae.icn.init === "function") {
        ae.icn.init(ae(ball));
      }
    } catch (error) {
      // アイコンが補完できなくても表示は続ける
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
    // 描出成功後のクリア状態を解除し、追加したチップを保存対象に戻す。
    draw_form_links_cleared = false;
    const ae = get_delite_ae();
    if (!ae || !ae.DG || !ae.DG.main || !ae.DG.main.own_oln_new) {
      throw new Error("描出フォームを初期化できません");
    }

    const drw = document.getElementById("drw");
    const zone =
      drw && drw.querySelector(direction === "bg" ? ".bg" : ".fg");
    const before = zone
      ? new Set(zone.querySelectorAll(".oln.ikon[data-kno]"))
      : null;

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
    if (zone && before) {
      const added = Array.from(
        zone.querySelectorAll(".oln.ikon[data-kno]")
      ).find((el) => !before.has(el) && el.dataset.kno === kno);
      if (added) added.classList.add("dlt-util-draw-chip");
    }
    bln.upd_cnt_fg(Object.keys(bln.fg()).length);
    bln.upd_cnt_bg(Object.keys(bln.bg()).length);
    if (b_save) save_draw_form_links(document.getElementById("drw"));
  }

  function has_draw_form_chip(direction, kno) {
    const drw = document.getElementById("drw");
    if (!drw) return false;
    const zone = drw.querySelector(`.${direction}`);
    if (!zone) return false;
    return Array.from(
      zone.querySelectorAll(".oln.ikon[data-kno]")
    ).some((chip) => chip.dataset.kno === kno);
  }

  function remove_draw_form_chip(direction, kno) {
    const drw = document.getElementById("drw");
    if (!drw) return;
    const zone = drw.querySelector(`.${direction}`);
    if (!zone) return;
    const chip = Array.from(
      zone.querySelectorAll(".oln.ikon[data-kno]")
    ).find((el) => el.dataset.kno === kno);
    if (!chip) return;

    // チップを消したら、クリア済みでも次の保存を有効に戻す。
    draw_form_links_cleared = false;
    chip.remove();
    const ae = get_delite_ae();
    const bln = ae?.DG?.main?.own_oln_new?.bln();
    if (bln) {
      bln.upd_cnt_fg(Object.keys(bln.fg()).length);
      bln.upd_cnt_bg(Object.keys(bln.bg()).length);
    }
    save_draw_form_links(drw);
  }

  function remove_extension_draw_form_chips() {
    const drw = document.getElementById("drw");
    if (!drw) return;
    const chips = drw.querySelectorAll(".dlt-util-draw-chip");
    if (!chips.length) return;
    chips.forEach((chip) => chip.remove());
    const ae = get_delite_ae();
    const bln = ae?.DG?.main?.own_oln_new?.bln();
    if (bln) {
      bln.upd_cnt_fg(Object.keys(bln.fg()).length);
      bln.upd_cnt_bg(Object.keys(bln.bg()).length);
    }
    draw_form_restored = false;
    restored_drw = null;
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
      zone.querySelectorAll(".oln.ikon[data-kno]")
    )
      // 前景の欄は後景の欄を内側に含むため、後景チップを前景として
      // 二重に保存しない。
      .filter((chip) => direction !== "fg" || !chip.closest(".bg"))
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
        console.warn("[Delite Util] 前景リンクを復元できませんでした", error);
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
        console.warn("[Delite Util] 後景リンクを復元できませんでした", error);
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
      draw_form_links_cleared = false;
      last_saved_draw_links = "";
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

  // 描出フォームからの新規描出では、公式クライアントが一覧を読み直した
  // 最後に #ls へスクロールする。描出前の画面位置を基準に戻す。
  function preserve_list_position_after_draw() {
    if (!enabled || !is_list_view()) return;
    const anchor = capture_list_scroll_anchor({
      ignore_saved: true,
      prefer_draw_form: true,
    });
    if (!anchor) return;
    start_list_anchor_hold(anchor, {
      ignore_scroll_ms: 3000,
      missing_grace_ms: 3000,
    });
  }

  function attach_draw_form_clear_on_success(xhr) {
    if (!xhr || xhr._dltUtilDrawFormClearWrapper) return;
    const original = xhr.onloadend;
    const wrapper = function (event) {
      if (this.status >= 200 && this.status < 300) {
        clear_saved_draw_form_links();
        preserve_list_position_after_draw();
      }
      if (typeof original === "function") {
        original.call(this, event);
      }
    };
    wrapper._dltUtilDrawFormClearWrapper = true;
    wrapper._dltUtilOriginal = original;
    xhr.onloadend = wrapper;
  }

  function name_drag_source(target) {
    if (!(target instanceof Element)) return null;
    if (
      !enabled ||
      (!enabled_link_field && !enabled_draw_form && !enabled_hover)
    ) {
      return null;
    }
    const link = target.closest("a.oln_unk, a.oln");
    if (!link) return null;
    if (link.closest(".ikon, .bln.mini")) return null;
    if (link.dataset.kno) return null;
    const name = (link.dataset.src || link.textContent || "").trim();
    if (!name) return null;
    return { link, name };
  }

  function handle_drag_state_start(event) {
    drag_in_progress = true;
    const target = event.target;
    // 吹き描き内からドラッグした場合は、その吹き描きを残す。
    if (
      target instanceof Element &&
      target.closest(".dlt-util-draw-ball")
    ) {
      return;
    }
    cancel_hover_open();
    if (draw_ball_panels.length) close_draw_ball();
  }

  function handle_drag_state_end() {
    drag_in_progress = false;
  }

  function handle_name_drag_mousedown(event) {
    if (event.button !== 0) return;
    const source = name_drag_source(event.target);
    if (!source) return;
    source.link.setAttribute("draggable", "true");
    source.link.dataset.dltUtilNameDrag = "1";
  }

  function handle_name_drag_start(event) {
    const source = name_drag_source(event.target);
    if (!source) return;
    // 公式のドラッグ処理が知番の無いリンクへ空のデータを
    // 上書きしないよう、ここで止める。
    event.stopPropagation();
    const ikon = `{${source.name}}`;
    if (!event.dataTransfer) return;
    try {
      event.dataTransfer.setData(
        "application/json",
        JSON.stringify({ ikon })
      );
      event.dataTransfer.setData("text/plain", ikon);
      event.dataTransfer.effectAllowed = "copyLink";
    } catch (error) {
      // ドラッグデータを作れなくても既定の動作を妨げない
    }
  }

  function handle_name_drag_end(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const link = target.closest("[data-dlt-util-name-drag]");
    if (!link) return;
    link.removeAttribute("draggable");
    delete link.dataset.dltUtilNameDrag;
  }

  function drag_drop_zone(target) {
    if (!(target instanceof Element)) return null;
    // 描写欄・知名欄へのドロップは公式の貼り付け処理へ任せる。
    if (target.closest("textarea, .dln, .knm")) return null;
    if (target.closest("[contenteditable='true']")) return null;
    const input = target.closest("input");
    if (input && !input.classList.contains("drg_in")) return null;
    const zone = target.closest(".fg, .bg");
    if (!zone) return null;
    if (zone.closest(".dlt-util-draw-ball")) return null;
    if (!zone.closest(".bln") && !zone.closest("#drw")) return null;
    if (!zone.querySelector("input.drg_in")) return null;
    return zone;
  }

  function handle_draw_form_drag_over(event) {
    const zone = drag_drop_zone(event.target);
    if (!zone) return;
    if (!enabled) return;
    const in_drw = !!zone.closest("#drw");
    if (in_drw && !enabled_draw_form) return;
    event.preventDefault();
    if (in_drw) event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    zone.classList.add("hl");
  }

  function handle_draw_form_drag_leave(event) {
    const zone = drag_drop_zone(event.target);
    if (!zone) return;
    if (!event.relatedTarget || !zone.contains(event.relatedTarget)) {
      zone.classList.remove("hl");
    }
  }

  function handle_draw_form_drop(event) {
    const zone = drag_drop_zone(event.target);
    if (!zone) return;
    if (!enabled) return;
    const in_drw = !!zone.closest("#drw");
    if (in_drw && !enabled_draw_form) return;

    // 拡張機能が解釈できるデータだけを処理し、未知のデータは
    // 公式のドロップ処理へそのまま渡す。
    const data = read_draw_form_drag_data(event.dataTransfer);
    if (!data || !data.entries || data.entries.length === 0) return;

    // 名前のドロップは、その画面の引き入れ機能がオンのときだけ扱う。
    const names_allowed =
      in_drw ||
      !!zone.closest(".dlt-util-draw-ball") ||
      enabled_link_field;
    const entries = names_allowed
      ? data.entries
      : data.entries.filter((entry) => entry.kno);
    if (entries.length === 0) return;

    event.preventDefault();
    event.stopPropagation();
    zone.classList.remove("hl");

    const direction = zone.classList.contains("bg") ? "bg" : "fg";
    if (in_drw) {
      resolve_draw_form_drop_entries(direction, entries, zone);
    } else {
      resolve_outline_drop_entries(direction, entries, zone);
    }
  }

  async function resolve_draw_form_drop_entries(
    direction,
    entries,
    zone
  ) {
    if (!enabled || !enabled_draw_form) return;
    remember_list_refresh_anchor(zone.closest("#drw"));
    try {
      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");

      const { resolved, ambiguous, failed } = await resolve_field_entries(
        entries,
        ego
      );
      if (!enabled || !enabled_draw_form) {
        return;
      }

      let created = false;
      for (const item of resolved) {
        if (has_draw_form_chip(direction, item.kno)) continue;
        add_official_draw_form_chip(
          direction,
          item.kno,
          item.name
        );
        created = created || item.created;
      }
      if (created) schedule_current_list_refresh();

      if (ambiguous.length > 0) {
        show_field_status(zone, "複数描出あり");
      }
      if (failed.length > 0) {
        notify_link_error(
          new Error(
            failed
              .map((entry) => `「${entry.name || entry.raw}」`)
              .join("、") + "を取得できませんでした"
          )
        );
      }
    } catch (error) {
      if (enabled && enabled_draw_form) notify_link_error(error);
    }
  }

  async function resolve_outline_drop_entries(
    direction,
    entries,
    zone
  ) {
    if (!enabled) return;
    try {
      const ball = zone.closest(".bln");
      remember_list_refresh_anchor(ball);
      const article =
        ball && ball.querySelector("article.mg.oln[data-kno]");
      const item = article && article.dataset.kno;
      const ae = get_delite_ae();
      if (!item || !ae || !ae.KNEST) {
        throw new Error("引き入れを初期化できません");
      }
      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");

      let { resolved, ambiguous, failed } = await resolve_field_entries(
        entries,
        ego
      );
      if (!enabled) return;
      resolved = filter_self_entries(resolved, item);

      const in_bg = direction === "bg";
      const errors = [];
      let created = false;
      for (const entry of resolved) {
        const fg = in_bg ? item : entry.kno;
        const bg = in_bg ? entry.kno : item;
        try {
          await new Promise((resolve, reject) => {
            ae.KNEST.drg_in(fg, bg, (res, stt) => {
              if (stt === 200) resolve();
              else reject(new Error(`HTTP ${stt}`));
            });
          });
          created = created || entry.created;
        } catch (error) {
          errors.push(error);
        }
      }

      draw_ball_cache.clear();
      draw_ball_page_cache.clear();
      try {
        sync_ball_oln(ae, item);
        for (const entry of resolved) {
          sync_ball_oln(ae, entry.kno);
        }
      } catch (error) {
        // 同期できなくても処理は続ける
      }

      if (created) schedule_current_list_refresh();
      if (ambiguous.length > 0) {
        show_field_status(zone, "複数描出あり");
      }
      if (failed.length > 0 || errors.length > 0) {
        notify_link_error(
          new Error(
            failed[0]
              ? `輪郭「${failed[0].name || failed[0].raw}」を取得できませんでした`
              : errors[0]
          )
        );
      }
    } catch (error) {
      if (enabled) notify_link_error(error);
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
        else if (parsed && parsed.name) raw = parsed.name;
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

    const parsed = parse_field_links(raw).filter(
      (entry) => entry.name || entry.kno
    );
    if (parsed.length === 0) return null;

    // 描出フォームは draw_form 単独で名前の引き入れを扱う。
    const entries = parsed;
    if (entries.length === 0) return null;

    // 括弧付きリンクや複数リンクを含む文字列は、入力欄と同じように
    // そのまま解析する。単なる自由文だけ長さ・改行を制限する。
    const structured =
      entries.length > 1 ||
      entries.some((entry) => entry.kno) ||
      /[{｛]/.test(raw);
    if (!structured) {
      const text = raw.trim();
      if (
        !text ||
        text.length > 200 ||
        /[\r\n]/.test(text) ||
        /^(?:https?:\/\/|\/)/i.test(text)
      ) {
        return null;
      }
    }
    return { entries };
  }

  function start_official_mini_patch() {
    if (patch_official_mini()) return;

    const timer = setInterval(() => {
      if (patch_official_mini()) clearInterval(timer);
    }, 250);
    const timeout = setTimeout(() => clearInterval(timer), 30000);
    if (typeof timer.unref === "function") timer.unref();
    if (typeof timeout.unref === "function") timeout.unref();
  }

  function patch_official_mini() {
    const ae = get_delite_ae();
    if (!ae || !ae.bln || !ae.bln.mini) return false;
    if (ae.bln.mini._dltUtilPatched) return true;

    const original = ae.bln.mini.shw;
    if (typeof original !== "function") return false;

    ae.bln.mini.shw = function (elm_tgt, ...args) {
      try {
        if (enabled && enabled_hover) {
          const raw =
            elm_tgt && typeof elm_tgt.raw === "function"
              ? elm_tgt.raw(0)
              : elm_tgt;
          if (
            raw instanceof Element &&
            raw.closest(
              "a.oln, .ikon, .oln.ikon, .oln_unk, .bln.mini, .dlt-util-draw-ball"
            )
          ) {
            return this;
          }
        }
      } catch (error) {
        // 判定できなくても公式処理へ進む
      }
      return original.apply(this, [elm_tgt, ...args]);
    };

    ae.bln.mini._dltUtilPatched = true;
    return true;
  }

  function start_knest_relations_patch() {
    if (patch_knest_relations()) return;

    const timer = setInterval(() => {
      if (patch_knest_relations()) clearInterval(timer);
    }, 250);
    const timeout = setTimeout(() => clearInterval(timer), 30000);
    if (typeof timer.unref === "function") timer.unref();
    if (typeof timeout.unref === "function") timeout.unref();
  }

  // 公式の引き入れ・引き外しを包み、現在の一覧に関係する変更なら
  // 一覧をサーバーの内容と突き合わせて更新する。
  function patch_knest_relations() {
    const ae = get_delite_ae();
    if (!ae || !ae.KNEST) return false;
    if (ae.KNEST._dltUtilRelationPatched) return true;

    for (const name of ["drg_in", "drg_out"]) {
      const original = ae.KNEST[name];
      if (typeof original !== "function") continue;
      ae.KNEST[name] = function (fg, bg, cb) {
        return original.call(this, fg, bg, (res, stt) => {
          try {
            if (enabled && stt === 200) {
              note_relation_change(ae, fg, bg);
            }
          } catch (error) {
            // 一覧を更新できなくても公式処理は続ける
          }
          if (typeof cb === "function") cb(res, stt);
        });
      };
    }

    const original_pl = ae.KNEST.drg_in_pl;
    if (typeof original_pl === "function") {
      ae.KNEST.drg_in_pl = function (fgs, bgs, cb) {
        return original_pl.call(this, fgs, bgs, (res, stt) => {
          try {
            if (enabled && stt === 200) {
              note_relation_change_pl(ae, fgs, bgs);
            }
          } catch (error) {
            // 一覧を更新できなくても公式処理は続ける
          }
          if (typeof cb === "function") cb(res, stt);
        });
      };
    }

    ae.KNEST._dltUtilRelationPatched = true;
    return true;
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
      if (!enabled || !enabled_draw_form) return original.call(this, oln);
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
    const entries = parse_field_links(original);
    if (entries.length === 0) return;
    remember_list_refresh_anchor(input.closest(".bln"));

    input.setAttribute("aria-busy", "true");
    input.style.opacity = "0.6";

    try {
      const ego = normalize_ego(get_current_ego());
      if (!ego) throw new Error("ログイン状態を確認できません");

      let { resolved, ambiguous, failed } = await resolve_field_entries(
        entries,
        ego
      );
      if (!enabled || !enabled_link_field) {
        input.value = original;
        input.removeAttribute("aria-busy");
        input.style.opacity = "";
        return;
      }
      resolved = filter_self_entries(
        resolved,
        outline_item_kno(input.closest(".bln"))
      );

      let created = false;
      if (entries.length === 1 && resolved.length === 1) {
        const item = resolved[0];
        input.value = item.kno;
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
        focus_link_field(input);
        created = item.created;
      } else if (resolved.length > 0) {
        const ball = input.closest(".bln");
        const article = ball && ball.querySelector("article.mg.oln[data-kno]");
        const item = article && article.dataset.kno;
        const ae = get_delite_ae();
        if (!item || !ae || !ae.KNEST) {
          throw new Error("引き入れを初期化できません");
        }

        const in_bg = !!input.closest(".bg");
        const errors = [];
        for (const entry of resolved) {
          const fg = in_bg ? item : entry.kno;
          const bg = in_bg ? entry.kno : item;
          try {
            await new Promise((resolve, reject) => {
              ae.KNEST.drg_in(fg, bg, (res, stt) => {
                if (stt === 200) resolve();
                else reject(new Error(`HTTP ${stt}`));
              });
            });
            created = created || entry.created;
          } catch (error) {
            errors.push(error);
          }
        }

        draw_ball_cache.clear();
        draw_ball_page_cache.clear();
        try {
          sync_ball_oln(ae, item);
          for (const entry of resolved) sync_ball_oln(ae, entry.kno);
        } catch (error) {
          // 同期できなくても入力欄はクリアする
        }

        input.value = format_remaining_field_entries(
          original,
          entries,
          [...ambiguous, ...failed]
        );
        input.removeAttribute("aria-busy");
        input.style.opacity = "";
        focus_link_field(input);

        if (failed.length > 0 || errors.length > 0) {
          notify_link_error(
            failed[0]
              ? new Error(`輪郭「${failed[0].name || failed[0].raw}」を取得できませんでした`)
              : errors[0]
          );
        }
      } else {
        input.value = format_remaining_field_entries(
          original,
          entries,
          [...ambiguous, ...failed]
        );
        input.removeAttribute("aria-busy");
        input.style.opacity = "";
        focus_link_field(input);
        if (failed.length > 0) {
          notify_link_error(
            new Error(
              failed
                .map((entry) => `「${entry.name || entry.raw}」`)
                .join("、") + "を取得できませんでした"
            )
          );
        }
      }

      if (ambiguous.length > 0) {
        show_field_status(input, "複数描出あり");
      }
      if (created) schedule_current_list_refresh();
    } catch (error) {
      input.value = original;
      input.removeAttribute("aria-busy");
      input.style.opacity = "";
      focus_link_field(input);
      if (enabled && enabled_link_field) notify_link_error(error);
    }
  }

  async function has_same_name_outline(name) {
    try {
      const xhr = await xhrGET(knm_search_url(name));
      try {
        const data = JSON.parse(xhr.responseText);
        return !data.knm || data.knm === name;
      } catch (error) {
        return true;
      }
    } catch (xhr) {
      // 300 は同名の輪郭が複数ある場合。
      return !!xhr && xhr.status === 300;
    }
  }

  async function has_other_same_name_outline(name, current_kno) {
    try {
      const xhr = await xhrGET(knm_search_url(name));
      try {
        const data = JSON.parse(xhr.responseText);
        if (!data || !data.knm || data.knm !== name) return false;
        return !data.kno || !same_outline_kno(data.kno, current_kno);
      } catch (error) {
        return true;
      }
    } catch (xhr) {
      // 300 は同名の輪郭が複数ある場合。編集中の自分以外にも存在する。
      return !!xhr && xhr.status === 300;
    }
  }

  function snapshot_edit_name(article) {
    if (!article || !article.dataset.kno) return;
    const knm = article.querySelector(":scope > .ikon .knm");
    if (!knm || knm.tagName === "INPUT") return;
    article.dataset.dltUtilOrigName = (
      knm.getAttribute("data-src") || knm.textContent || ""
    ).trim();
  }

  function snapshot_edit_form(article) {
    if (!article || !article.dataset.kno) return;
    if (article.dataset.dltUtilOrigName !== undefined) return;
    const knm = article.querySelector(":scope > .ikon .knm");
    if (!knm || knm.tagName !== "INPUT") return;
    article.dataset.dltUtilOrigName = (knm.value || "").trim();
  }

  function snapshot_edit_articles() {
    if (!enabled) return;
    document
      .querySelectorAll("article.mg.oln[data-kno] .dln.ed")
      .forEach((dln) => {
        snapshot_edit_form(dln.closest("article.mg.oln[data-kno]"));
      });
  }

  function handle_edit_name_snapshot(event) {
    if (!enabled) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const edit = target.closest("article.mg.oln[data-kno] .etc button.ed");
    if (!edit) return;
    const article = edit.closest("article.mg.oln[data-kno]");
    snapshot_edit_name(article);
    setTimeout(() => snapshot_edit_form(article), 0);
    setTimeout(() => snapshot_edit_form(article), 80);
  }

  function set_draw_save_button_label(button, text) {
    const spans = button.querySelectorAll("span");
    const label = spans.length > 0 ? spans[spans.length - 1] : null;
    if (label) label.textContent = text;
    else button.textContent = text;
  }

  function reset_draw_save_warning_arm() {
    if (draw_warning_arm_timer) {
      clearTimeout(draw_warning_arm_timer);
      draw_warning_arm_timer = null;
    }
    const button = draw_warning_armed_button;
    const label = draw_warning_armed_label;
    const style = draw_warning_armed_style;
    draw_warning_armed_button = null;
    draw_warning_armed_name = "";
    draw_warning_armed_label = "";
    draw_warning_armed_style = null;
    if (!button || !button.isConnected) return;

    button.classList.remove("dlt-util-warn-armed");
    delete button.__dltUtilWarnSubmitting;
    set_draw_save_button_label(button, label || "完了");
    if (style === null) button.removeAttribute("style");
    else button.setAttribute("style", style);
  }

  function arm_draw_save_warning(button, name) {
    reset_draw_save_warning_arm();
    const spans = button.querySelectorAll("span");
    const label = spans.length > 0 ? spans[spans.length - 1] : null;
    draw_warning_armed_button = button;
    draw_warning_armed_name = name;
    draw_warning_armed_label = label ? label.textContent : "";
    draw_warning_armed_style = button.getAttribute("style");
    button.classList.add("dlt-util-warn-armed");
    button.style.background = "var(--sel, #ffefaa)";
    button.style.setProperty("--icn-col", "#a92d36");
    set_draw_save_button_label(button, "同名描出あり");
    draw_warning_arm_timer = setTimeout(() => {
      draw_warning_arm_timer = null;
      reset_draw_save_warning_arm();
    }, 5000);
  }

  function nameless_edit_fields(article) {
    if (!article || !article.dataset.kno) return null;
    const knm = article.querySelector(":scope > .ikon input.knm");
    const dln = article.querySelector(":scope > .dln textarea.src");
    const save = article.querySelector(
      ":scope > .etc button.sv:not(.dlt-util-delete)"
    );
    if (!knm || !dln || !save) return null;
    return { knm, dln, save };
  }

  function sync_nameless_edit_button(article) {
    if (!enabled || !enabled_nameless) return;
    const fields = nameless_edit_fields(article);
    if (!fields) return;
    if (fields.knm.value.trim() === "" && fields.dln.value.trim() === "") {
      fields.save.classList.remove("udrw");
      set_draw_save_button_label(fields.save, "完了");
    }
  }

  function strip_nameless_edit_marker(article) {
    if (!enabled || !enabled_nameless) return;
    const fields = nameless_edit_fields(article);
    if (!fields) return;
    // 知名が空の無名輪郭だけを対象にする。
    if (fields.knm.value.trim() !== "") return;
    const value = fields.dln.value;
    if (!value.startsWith(NAMELESS_EDIT_MARKER)) return;

    const rest = value.replace(/^\u200b+/, "");
    fields.dln.value = rest.trim() === "" ? "" : rest;
    fields.dln.dispatchEvent(new Event("input", { bubbles: true }));
    fields.dln.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function ensure_invisible_dln_style() {
    if (document.getElementById("dlt-util-invisible-dln-style")) return;
    const style = document.createElement("style");
    style.id = "dlt-util-invisible-dln-style";
    style.textContent = `
      article.mg.oln > .dln.dlt-util-invisible-dln {
        display: none !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function mark_invisible_nameless_dlns() {
    let found = false;
    document
      .querySelectorAll("article.mg.oln[data-kno] > .dln:not(.ed)")
      .forEach((dln) => {
        const text = dln.textContent || "";
        const onlyMarker =
          text.includes(NAMELESS_EDIT_MARKER) &&
          text.replace(/\u200b/g, "").trim() === "";
        if (onlyMarker) {
          found = true;
          dln.classList.add("dlt-util-invisible-dln");
        } else {
          dln.classList.remove("dlt-util-invisible-dln");
        }
      });
    if (found) ensure_invisible_dln_style();
  }

  function strip_nameless_edit_markers() {
    if (!enabled || !enabled_nameless) return;
    document
      .querySelectorAll("article.mg.oln[data-kno] .dln.ed textarea.src")
      .forEach((textarea) => {
        strip_nameless_edit_marker(
          textarea.closest("article.mg.oln[data-kno]")
        );
      });
  }

  function handle_nameless_edit_input(event) {
    if (!enabled || !enabled_nameless) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.matches("input.knm, textarea.src")) return;
    const article = target.closest("article.mg.oln[data-kno]");
    if (!article) return;
    setTimeout(() => sync_nameless_edit_button(article), 0);
    setTimeout(() => sync_nameless_edit_button(article), 40);
  }

  function handle_nameless_edit_open(event) {
    if (!enabled || !enabled_nameless) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const edit = target.closest("article.mg.oln[data-kno] .etc button.ed");
    if (!edit) return;
    const article = edit.closest("article.mg.oln[data-kno]");
    const prepare = () => {
      strip_nameless_edit_marker(article);
      sync_nameless_edit_button(article);
    };
    setTimeout(prepare, 0);
    setTimeout(prepare, 80);
    setTimeout(prepare, 200);
  }

  function handle_nameless_edit_save(event) {
    if (!enabled || !enabled_nameless) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const save = target.closest(
      "article.mg.oln[data-kno] .etc button.sv:not(.dlt-util-delete)"
    );
    if (!save) return;
    if (save.__dltUtilNamelessBypass) {
      delete save.__dltUtilNamelessBypass;
      return;
    }

    const article = save.closest("article.mg.oln[data-kno]");
    const fields = nameless_edit_fields(article);
    if (!fields) return;
    if (
      fields.knm.value.trim() !== "" ||
      fields.dln.value.trim() !== ""
    ) {
      return;
    }

    // 公式の空欄編集は輪郭の削除になる。無名無描写機能が有効なときは、
    // 不可視のゼロ幅空白を描写に入れて輪郭を残す。
    event.preventDefault();
    event.stopImmediatePropagation();
    fields.dln.value = NAMELESS_EDIT_MARKER;
    fields.save.classList.remove("udrw");
    set_draw_save_button_label(fields.save, "完了");
    fields.save.__dltUtilNamelessBypass = true;
    fields.save.click();
  }

  function handle_draw_save_warning(event) {
    if (!enabled || !enabled_warn_duplicate) return;

    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest("button.sv");
    if (!button || button.classList.contains("dlt-util-delete")) return;

    // 警告後に再実行する合成クリックは、そのまま公式の保存処理へ渡す。
    if (button.__dltUtilWarnBypass) {
      delete button.__dltUtilWarnBypass;
      return;
    }

    const edit_article = button.closest("article.mg.oln[data-kno]");
    const draw_form = button.closest("#drw");
    let input = null;
    let name = "";
    let is_edit = false;
    let current_kno = null;

    if (edit_article) {
      is_edit = true;
      current_kno = edit_article.dataset.kno;
      input = edit_article.querySelector(":scope > .ikon input.knm");
      if (!input) {
        reset_draw_save_warning_arm();
        return;
      }
      name = remove_links(input.value).trim();
      if (!name || is_nameless_name(name) || KNO_PATTERN.test(name)) {
        reset_draw_save_warning_arm();
        return;
      }
      const original = (edit_article.dataset.dltUtilOrigName || "").trim();
      if (name === original) {
        reset_draw_save_warning_arm();
        return;
      }
    } else if (draw_form) {
      const article = draw_form.querySelector(".mg.oln[data-kno]");
      // 新規描出のみ。既存の知番がある書き直しでは警告しない。
      if (!article || article.dataset.kno) {
        reset_draw_save_warning_arm();
        return;
      }
      input =
        draw_form.querySelector('input.knm[type="text"]') ||
        draw_form.querySelector("input.knm");
      const raw_name = input ? input.value : "";
      name = remove_links(raw_name).trim();
      if (!name || is_nameless_name(name) || KNO_PATTERN.test(name)) {
        reset_draw_save_warning_arm();
        return;
      }
    } else {
      reset_draw_save_warning_arm();
      return;
    }

    if (draw_warning_armed_button === button) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const current = input ? remove_links(input.value).trim() : "";
      if (current !== draw_warning_armed_name) {
        // 名前が変わったら警告を解除し、新しい名前で再判定する。
        reset_draw_save_warning_arm();
      } else {
        // 二段階目も一段階目と同じ色・表示のまま保存する。
        if (button.__dltUtilWarnSubmitting) return;
        button.__dltUtilWarnSubmitting = true;
        button.__dltUtilWarnBypass = true;
        button.click();
        return;
      }
    }

    if (draw_warning_armed_button) reset_draw_save_warning_arm();

    if (draw_warning_pending_button) {
      // 検索中の再クリックは止める。
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    draw_warning_pending_button = button;

    const submit = () => {
      draw_warning_pending_button = null;
      if (!enabled) return;
      if (!button.isConnected) return;
      button.__dltUtilWarnBypass = true;
      button.click();
    };

    const check = is_edit
      ? has_other_same_name_outline(name, current_kno)
      : has_same_name_outline(name);

    check
      .then((exists) => {
        draw_warning_pending_button = null;
        if (!enabled) return;
        if (!enabled_warn_duplicate) {
          submit();
          return;
        }
        const current = input ? remove_links(input.value).trim() : "";
        if (!exists || current !== name) {
          submit();
          return;
        }
        if (!button.isConnected) return;
        arm_draw_save_warning(button, name);
      })
      .catch(() => {
        // 検索に失敗した場合は、保存を妨げない。
        draw_warning_pending_button = null;
        if (enabled) submit();
      })
      .finally(() => {
        draw_warning_pending_button = null;
      });
  }

  function handle_draw_save_warning_key(event) {
    if (!enabled || !enabled_warn_duplicate) return;
    if (event.key !== "Enter" || (!event.ctrlKey && !event.metaKey)) {
      return;
    }
    if (event.isComposing) return;
    const target = event.target;
    if (!(target instanceof Element)) return;

    // 既存輪郭の書き直しでも、Ctrl+Enter を通常の「完了」クリックと
    // 同じ警告フローへ通す。公式クライアントは Ctrl+Enter で
    // rdrw / rdrw_knm を直接呼ぶため、クリック監視だけでは警告を
    // 迂回できてしまう。
    const article = target.closest("article.mg.oln[data-kno]");
    if (article) {
      if (!target.closest(".ikon.ed, .dln.ed")) return;
      const article_save = article.querySelector(
        ":scope > .etc button.sv:not(.dlt-util-delete)"
      );
      if (!article_save) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      article_save.click();
      return;
    }

    if (!target.closest("#drw")) return;

    // Ctrl+Enter の公式保存を止め、通常の「描き出す」クリックと同じ
    // 警告フローへ通す。
    const button = document.querySelector(
      "#drw button.sv:not(.dlt-util-delete)"
    );
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();

    // 二段階警告の2回目は、クリックイベントの入れ子を作らず
    // 直接公式の保存処理へ渡す。
    if (draw_warning_armed_button === button) {
      const form = button.closest("#drw");
      const input =
        form &&
        (form.querySelector('input.knm[type="text"]') ||
          form.querySelector("input.knm"));
      const current = input ? remove_links(input.value).trim() : "";
      if (current !== draw_warning_armed_name) {
        // 名前が変わったら、新しい名前で通常の警告判定へ進む。
        reset_draw_save_warning_arm();
      } else {
        // 二段階目も一段階目と同じ色・表示のまま保存する。
        if (button.__dltUtilWarnSubmitting) return;
        button.__dltUtilWarnSubmitting = true;
        button.__dltUtilWarnBypass = true;
        button.click();
        return;
      }
    }

    if (draw_warning_armed_button) reset_draw_save_warning_arm();
    button.click();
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
      return value === "0" ? "0" : "14";
    } catch (error) {
      return "14";
    }
  }

  function resolve_edit_upub(kno) {
    const target = normalize_kno(kno);
    if (!target) return "14";

    try {
      const ae = get_delite_ae();
      if (ae && ae.DG && typeof ae.DG.oln === "function") {
        const oln = ae.DG.oln(target);
        if (oln && typeof oln.upub === "function") {
          const value = String(oln.upub());
          if (value === "0" || value === "14") return value;
        }
      }
    } catch (error) {
      // DOM から読む
    }

    const article = Array.from(
      document.querySelectorAll("article.mg.oln[data-kno]")
    ).find((el) => normalize_kno(el.getAttribute("data-kno")) === target);
    const selected =
      article &&
      article.querySelector(
        ":scope > .upub button.seld, :scope > .upub .seld, .upub button.seld"
      );
    if (selected && (selected.value === "0" || selected.value === "14")) {
      return selected.value;
    }
    // 取得できない場合は、誤って公開しない側に倒す。
    return "14";
  }

  function update_edited_name_local(kno, name) {
    const target = normalize_kno(kno);
    if (!target || typeof name !== "string") return;

    try {
      const ae = get_delite_ae();
      for (const dg of [ae && ae.DG && ae.DG.hng, ae && ae.DG && ae.DG.main]) {
        if (!dg || !dg.own_oln || !dg.own_oln[target]) continue;
        if (typeof dg.oln !== "function") continue;
        const oln = dg.oln(target);
        if (!oln) continue;
        try {
          oln.own_knm = name;
        } catch (error) {
          // DOM 側だけ更新する
        }
      }
    } catch (error) {
      // 公式モデルを更新できなくても表示は直す
    }

    document.querySelectorAll("article.mg.oln[data-kno]").forEach((article) => {
      if (normalize_kno(article.getAttribute("data-kno")) !== target) return;
      const knm = article.querySelector(":scope > .ikon .knm");
      if (!knm || knm.tagName === "INPUT") return;
      if (knm.getAttribute("data-src") !== name) {
        knm.setAttribute("data-src", name);
      }
      article.dataset.dltUtilOrigName = name;
    });
  }

  function watch_edited_name_local(kno, name) {
    const target = normalize_kno(kno);
    if (!target) return;
    const previous = edited_name_watchers.get(target);
    if (previous) {
      if (previous.observer) previous.observer.disconnect();
      for (const timer of previous.timers) clearTimeout(timer);
    }

    const record = { observer: null, timers: [] };
    edited_name_watchers.set(target, record);
    const update = () => update_edited_name_local(target, name);
    update();
    for (const delay of [0, 100, 300, 1000, 2500]) {
      record.timers.push(setTimeout(update, delay));
    }
    if (typeof MutationObserver !== "function") {
      setTimeout(() => {
        if (edited_name_watchers.get(target) === record) {
          edited_name_watchers.delete(target);
        }
      }, 3000);
      return;
    }
    const observer = new MutationObserver(update);
    record.observer = observer;
    try {
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-src"],
      });
    } catch (error) {
      observer.disconnect();
      record.observer = null;
    }
    setTimeout(() => {
      observer.disconnect();
      if (edited_name_watchers.get(target) === record) {
        edited_name_watchers.delete(target);
      }
    }, 3000);
  }

  function notify_link_error(error) {
    const message =
      error && error.message ? error.message : "輪郭を取得できませんでした";
    console.warn("[Delite Util]", message, error);
    alert(`引き入れできませんでした: ${message}`);
  }

  function remove_delete_ui() {
    document
      .querySelectorAll(".dlt-util-delete")
      .forEach((button) => button.remove());
    const style = document.getElementById("dlt-util-delete-style");
    if (style) style.remove();
  }

  function install_delete_buttons() {
    if (!enabled || !enabled_delete_button) {
      remove_delete_ui();
      return;
    }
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

  function same_outline_kno(raw, kno) {
    if (!raw || !kno) return false;
    try {
      return complete_relative_kno(raw, get_current_ego()) === kno;
    } catch (error) {
      return raw === kno;
    }
  }

  function remove_deleted_outline_from_page(kno, ae) {
    if (!enabled || !kno) return;
    const bases = new Set();
    document
      .querySelectorAll(".oln[data-kno], article.mg.oln[data-kno]")
      .forEach((el) => {
        if (el.closest(".dlt-util-draw-ball")) return;
        if (!same_outline_kno(el.dataset.kno, kno)) return;

        if (el.matches("article.mg.oln[data-kno]")) {
          const ball = el.closest(".bln");
          if (ball) {
            if (ae) unregister_list_ball(ae, ball);
            ball.remove();
          }
          return;
        }

        const ball = el.closest(".bln");
        const article = ball && ball.querySelector(
          "article.mg.oln[data-kno]"
        );
        if (article && article.dataset.kno) bases.add(article.dataset.kno);
        el.remove();
      });

    for (const base of bases) {
      try {
        sync_ball_oln(ae, base);
      } catch (error) {
        // 件数を更新できなくても削除表示は続ける
      }
    }
    draw_ball_cache.clear();
    draw_ball_page_cache.clear();
  }

  async function verify_deleted_outline(kno, ae) {
    if (!enabled || !kno) return;
    try {
      await xhrGET(
        `${DLT_ORIGIN}/${kno.replace(/^K#/, "KNo.")}?fmt=JSON&_=${Date.now()}`
      );
      return;
    } catch (xhr) {
      if (!xhr || xhr.status !== 404) return;
    }
    remove_deleted_outline_from_page(kno, ae);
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
        // 吹き描き内のボタンは、複製されたボール自身の公式 oln を使う。
        // ページ側の oln を使うと、欄を空にしても複製側の知名が残り、
        // 削除ではなく描写のクリアになってしまう。
        let oln = article._dltUtilOln || null;
        try {
          if (!oln && ae && ae.DG && typeof ae.DG.oln === "function") {
            // 単一輪郭ページでは main ではなく hng 側に oln がある。
            oln = ae.DG.oln(kno);
          } else if (
            !oln &&
            ae &&
            ae.DG &&
            ae.DG.main &&
            typeof ae.DG.main.oln === "function"
          ) {
            oln = ae.DG.main.oln(kno);
          }
        } catch (error) {
          oln = oln || null;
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

        // 吹き描き内の削除は複製ボールだけを更新するため、
        // サーバー側の削除を確認してページ上のチップ・ボールも片付ける。
        if (btn.closest(".dlt-util-draw-ball")) {
          setTimeout(() => verify_deleted_outline(kno, ae), 1200);
          setTimeout(() => verify_deleted_outline(kno, ae), 2800);
        }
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
      /* 公式の .sv:focus が完了ボタンの青い背景を当てるため、
         削除ボタンはフォーカス中も赤系の配色を保つ。 */
      button.dlt-util-delete.sv.udrw:focus {
        background-color: pink !important;
        color: #000 !important;
        --icn-col: #ff2f53;
      }
      button.dlt-util-delete.sv.udrw:focus:hover {
        background-color: #ffb6c1 !important;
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
