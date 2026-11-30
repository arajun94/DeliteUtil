// 任意サイトのページ輪郭からデライトへアクセスするための通信プロキシ。
// サイト側の CORS 制約を受けず、デライトのログイン Cookie を使って
// GET / POST を行う。取得結果は text のまま content script へ返す。
(() => {
  "use strict";

  const DLT_ORIGIN = "https://dlt.kitetu.com";
  const SETTINGS_URL = DLT_ORIGIN + "/who#dlt-util";
  const PAGE_OUTLINE_FILE = "page_outline.js";
  const PAGE_OUTLINE_STORAGE_KEY = "dltUtilPageOutline";
  const DELITE_URL_RE = /^https:\/\/dlt\.kitetu\.com(?:\/|$)/i;
  const HTTP_URL_RE = /^https?:\/\//i;

  let page_outline_enabled = false;

  function is_http_url(url) {
    return HTTP_URL_RE.test(String(url || ""));
  }

  function is_delite_url(url) {
    return DELITE_URL_RE.test(String(url || ""));
  }

  function set_action_title(tabId, title) {
    chrome.action.setTitle({ tabId, title }, () => {
      void chrome.runtime.lastError;
    });
  }

  function clear_action_popup(tabId) {
    // 以前のバージョンでタブごとに設定されたポップアップも確実に外す。
    chrome.action.setPopup({ tabId, popup: "" }, () => {
      void chrome.runtime.lastError;
    });
  }

  function sync_action_title(tabId, url) {
    clear_action_popup(tabId);
    if (
      is_delite_url(url) ||
      !page_outline_enabled ||
      !is_http_url(url)
    ) {
      set_action_title(tabId, "Delite Util の設定を開く");
      return;
    }
    send_to_tab(tabId, { type: "dlt-page-outline:state" })
      .then((response) => {
        set_action_title(
          tabId,
          response && response.visible
            ? "ページ輪郭を非表示"
            : "ページ輪郭を表示"
        );
      })
      .catch(() => {
        set_action_title(tabId, "ページ輪郭を表示");
      });
  }

  function sync_all_tabs() {
    chrome.tabs.query({}, (tabs) => {
      if (chrome.runtime.lastError) return;
      for (const tab of tabs) sync_action_title(tab.id, tab.url);
    });
  }

  function hide_page_outlines() {
    chrome.tabs.query({}, (tabs) => {
      if (chrome.runtime.lastError) return;
      for (const tab of tabs) {
        if (typeof tab.id !== "number") continue;
        chrome.tabs.sendMessage(
          tab.id,
          { type: "dlt-page-outline:hide" },
          () => {
            void chrome.runtime.lastError;
          }
        );
      }
    });
  }

  function refresh_page_outline_setting() {
    chrome.storage.local.get(
      { [PAGE_OUTLINE_STORAGE_KEY]: false },
      (values) => {
        if (!chrome.runtime.lastError) {
          page_outline_enabled =
            values[PAGE_OUTLINE_STORAGE_KEY] === true;
        }
        sync_all_tabs();
      }
    );
  }

  function send_to_tab(tabId, message) {
    return new Promise((resolve, reject) => {
      try {
        chrome.tabs.sendMessage(tabId, message, (response) => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve(response);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  function update_tab(tabId, props) {
    return new Promise((resolve, reject) => {
      chrome.tabs.update(tabId, props, (tab) => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve(tab);
      });
    });
  }

  function open_delite_settings(tab) {
    return update_tab(tab.id, { url: SETTINGS_URL });
  }

  async function ensure_page_outline(tabId) {
    try {
      await send_to_tab(tabId, { type: "dlt-page-outline:state" });
      return;
    } catch (error) {
      // ページ輪郭の content script が無い場合は注入する
    }
    if (
      !chrome.scripting ||
      typeof chrome.scripting.executeScript !== "function"
    ) {
      throw new Error(
        "拡張機能の権限が古いため、Delite Util を再読み込みしてください"
      );
    }
    await new Promise((resolve, reject) => {
      chrome.scripting.executeScript(
        {
          target: { tabId },
          files: [PAGE_OUTLINE_FILE],
        },
        () => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve();
        }
      );
    });
  }

  async function toggle_page_outline(tabId) {
    if (!page_outline_enabled) {
      throw new Error("ページ輪郭機能はオフです");
    }
    await ensure_page_outline(tabId);
    const response = await send_to_tab(tabId, {
      type: "dlt-page-outline:toggle",
    });
    if (response && response.error) {
      throw new Error(response.error);
    }
    chrome.action.setTitle(
      {
        tabId,
        title:
          response && response.visible
            ? "ページ輪郭を非表示"
            : "ページ輪郭を表示",
      },
      () => {
        void chrome.runtime.lastError;
      }
    );
    return response;
  }

  function flash_action_error(tabId, error) {
    if (typeof tabId !== "number") return;
    const message =
      error && error.message ? error.message : String(error || "");
    chrome.action.setBadgeBackgroundColor({
      tabId,
      color: "#a92d36",
    });
    chrome.action.setBadgeText({ tabId, text: "!" });
    chrome.action.setTitle({
      tabId,
      title: `Delite Util: ${message}`,
    });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: "" }, () => {
        void chrome.runtime.lastError;
      });
      chrome.tabs.get(tabId, (tab) => {
        if (chrome.runtime.lastError || !tab) {
          set_action_title(tabId, "Delite Util");
          return;
        }
        sync_action_title(tabId, tab.url);
      });
    }, 6000);
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (
      message &&
      message.type === "dlt-page-outline:visibility" &&
      sender &&
      sender.tab &&
      typeof sender.tab.id === "number"
    ) {
      set_action_title(
        sender.tab.id,
        page_outline_enabled
          ? message.visible
            ? "ページ輪郭を非表示"
            : "ページ輪郭を表示"
          : "Delite Util の設定を開く"
      );
      sendResponse({ ok: true });
      return;
    }
    if (!message || message.type !== "dlt-util-open-tab") return;
    let target;
    try {
      target = new URL(String(message.url || ""), DLT_ORIGIN);
    } catch (error) {
      sendResponse({ error: "URL を解釈できませんでした" });
      return;
    }
    if (target.origin !== DLT_ORIGIN) {
      sendResponse({ error: "デライト以外のURLは開けません" });
      return;
    }
    chrome.tabs.create({ url: target.href }, (tab) => {
      const error = chrome.runtime.lastError;
      if (error) {
        sendResponse({ error: error.message });
      } else {
        sendResponse({ ok: true, tabId: tab && tab.id });
      }
    });
    return true;
  });

  chrome.runtime.onInstalled.addListener(refresh_page_outline_setting);
  chrome.runtime.onStartup.addListener(refresh_page_outline_setting);
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const change = changes[PAGE_OUTLINE_STORAGE_KEY];
    if (!change) return;
    page_outline_enabled = change.newValue === true;
    if (!page_outline_enabled) hide_page_outlines();
    sync_all_tabs();
  });
  chrome.tabs.onActivated.addListener(({ tabId }) => {
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError) return;
      sync_action_title(tabId, tab.url);
    });
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url || changeInfo.status === "complete") {
      sync_action_title(tabId, tab.url);
    }
  });
  chrome.tabs.onCreated.addListener((tab) => {
    if (typeof tab.id !== "number") return;
    sync_action_title(tab.id, tab.url || tab.pendingUrl);
  });
  chrome.windows.onFocusChanged.addListener((windowId) => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) return;
    chrome.tabs.query({ active: true, windowId }, (tabs) => {
      if (chrome.runtime.lastError) return;
      const tab = tabs && tabs[0];
      if (tab) sync_action_title(tab.id, tab.url);
    });
  });

  function route_action(tab) {
    const url = tab.url || "";
    // ページ輪郭機能がオフのときは、どのサイトでも設定画面を開く。
    if (
      is_delite_url(url) ||
      !page_outline_enabled ||
      !is_http_url(url)
    ) {
      open_delite_settings(tab).catch((error) => {
        flash_action_error(tab.id, error);
      });
      return;
    }
    toggle_page_outline(tab.id).catch((error) => {
      flash_action_error(tab.id, error);
    });
  }

  chrome.action.onClicked.addListener((tab) => {
    if (!tab || typeof tab.id !== "number") return;
    // 設定変更直後でも確実に現在の値で分岐する。
    chrome.storage.local.get(
      { [PAGE_OUTLINE_STORAGE_KEY]: false },
      (values) => {
        if (!chrome.runtime.lastError) {
          page_outline_enabled =
            values[PAGE_OUTLINE_STORAGE_KEY] === true;
        }
        route_action(tab);
      }
    );
  });

  refresh_page_outline_setting();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== "dlt-util-fetch") return;

    (async () => {
      try {
        const url = new URL(String(message.url || ""), DLT_ORIGIN);
        if (url.origin !== DLT_ORIGIN) {
          sendResponse({
            error: "デライト以外への通信は許可されていません",
          });
          return;
        }

        const init = {
          method: message.method || "GET",
          credentials: "include",
          redirect: "follow",
          cache: "no-store",
          headers: Object.assign({}, message.headers || {}),
        };
        if (message.body != null) init.body = String(message.body);

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        init.signal = controller.signal;
        let response;
        let text;
        try {
          response = await fetch(url.href, init);
          text = await response.text();
        } finally {
          clearTimeout(timeout);
        }
        const headers = {};
        response.headers.forEach((value, key) => {
          headers[key] = value;
        });
        sendResponse({
          status: response.status,
          ok: response.ok,
          url: response.url,
          text,
          headers,
        });
      } catch (error) {
        sendResponse({
          error: error && error.message ? error.message : String(error),
        });
      }
    })();

    // 非同期で sendResponse を呼ぶため、チャンネルを開いたままにする。
    return true;
  });
})();
