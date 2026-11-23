// 任意サイトのページ輪郭からデライトへアクセスするための通信プロキシ。
// サイト側の CORS 制約を受けず、デライトのログイン Cookie を使って
// GET / POST を行う。取得結果は text のまま content script へ返す。
(() => {
  "use strict";

  const DLT_ORIGIN = "https://dlt.kitetu.com";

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

        const response = await fetch(url.href, init);
        const text = await response.text();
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
