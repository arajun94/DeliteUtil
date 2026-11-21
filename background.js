// AI 描写生成のバックグラウンド処理。
// API キーは chrome.storage.local から読み、ページ側へは渡さない。
(() => {
  "use strict";

  const AI_STORAGE_KEYS = {
    provider: "dltUtilAiProvider",
    model: "dltUtilAiModel",
    api_key: "dltUtilAiApiKey",
  };

  const SYSTEM_PROMPT =
    "あなたはデライトの輪郭の描写を書く日本語のアシスタントです。" +
    "与えられた知名について、簡潔かつ論理的な日本語の描写を書いてください。" +
    "必要に応じて改行や段落分けを使い、重要な用語は{}で囲んでください。" +
    "出力は描写本文のみとし、前置き・見出し・箇条書き・引用符は付けないでください。";

  function get_ai_settings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        {
          [AI_STORAGE_KEYS.provider]: "openai",
          [AI_STORAGE_KEYS.model]: "",
          [AI_STORAGE_KEYS.api_key]: "",
        },
        (values) => {
          if (chrome.runtime.lastError) {
            resolve({
              provider: "openai",
              model: "",
              apiKey: "",
            });
            return;
          }
          resolve({
            provider: String(values[AI_STORAGE_KEYS.provider] || "openai")
              .trim()
              .toLowerCase(),
            model: String(values[AI_STORAGE_KEYS.model] || "").trim(),
            apiKey: String(values[AI_STORAGE_KEYS.api_key] || "").trim(),
          });
        }
      );
    });
  }

  function clean_text(text) {
    let out = String(text || "").trim();
    out = out
      .replace(/^```[a-zA-Z0-9_-]*\s*\n?/, "")
      .replace(/\n?```$/, "")
      .trim();
    return out;
  }

  async function read_error(response) {
    try {
      const data = await response.json();
      const message =
        data?.error?.message ||
        data?.error ||
        data?.message ||
        `HTTP ${response.status}`;
      return String(message).slice(0, 500);
    } catch (error) {
      return `HTTP ${response.status}`;
    }
  }

  async function fetch_json(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function call_openai(apiKey, model, prompt) {
    const response = await fetch_json(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: model || default_model("openai"),
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
          max_tokens: 600,
        }),
      }
    );
    if (!response.ok) {
      throw new Error(await read_error(response));
    }
    const data = await response.json();
    return clean_text(data?.choices?.[0]?.message?.content);
  }

  function default_model(provider) {
    if (provider === "gemini") return "gemini-2.0-flash";
    if (provider === "opencode") return "kimi-k3";
    if (provider === "opencode-go") return "deepseek-v4.1-flash";
    if (provider === "anthropic") return "claude-sonnet-4-5";
    return "gpt-4o-mini";
  }

  async function call_opencode(apiKey, model, prompt, go = false) {
    const model_id = (
      model || default_model(go ? "opencode-go" : "opencode")
    ).replace(/^opencode-go\//, "");
    const base_url = go
      ? "https://opencode.ai/inference/go"
      : "https://opencode.ai/inference";
    const response = await fetch_json(
      `${base_url}/openai/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "x-opencode-session":
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : `dlt-util-${Date.now()}`,
        },
        body: JSON.stringify({
          model: model_id,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
          max_tokens: 4000,
        }),
      }
    );
    if (!response.ok) {
      throw new Error(await read_error(response));
    }
    const data = await response.json();
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    if ((!content || !String(content).trim()) && choice?.finish_reason === "length") {
      throw new Error(
        "AIの思考が長すぎて描写を取得できませんでした。もう一度お試しください。"
      );
    }
    return clean_text(content);
  }

  async function call_anthropic(apiKey, model, prompt) {
    const response = await fetch_json(
      "https://api.anthropic.com/v1/messages",
      {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: model || default_model("anthropic"),
          max_tokens: 600,
          temperature: 0.3,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: prompt }],
        }),
      }
    );
    if (!response.ok) {
      throw new Error(await read_error(response));
    }
    const data = await response.json();
    const parts = Array.isArray(data?.content) ? data.content : [];
    return clean_text(
      parts
        .filter((part) => part?.type === "text")
        .map((part) => part.text || "")
        .join("")
    );
  }

  async function call_gemini(apiKey, model, prompt) {
    const model_id = (model || default_model("gemini")).replace(
      /^models\//,
      ""
    );
    const response = await fetch_json(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model_id
      )}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 600,
          },
        }),
      }
    );
    if (!response.ok) {
      throw new Error(await read_error(response));
    }
    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return "";
    return clean_text(parts.map((part) => part?.text || "").join(""));
  }

  async function generate_description(prompt) {
    if (typeof prompt !== "string" || !prompt.trim()) {
      throw new Error("AIへの指示が空です。");
    }
    const settings = await get_ai_settings();
    if (!settings.apiKey) {
      throw new Error(
        "APIキーが設定されていません。拡張機能のAI設定で入力してください。"
      );
    }

    let text = "";
    if (settings.provider === "gemini") {
      text = await call_gemini(settings.apiKey, settings.model, prompt);
    } else if (settings.provider === "opencode") {
      text = await call_opencode(settings.apiKey, settings.model, prompt);
    } else if (settings.provider === "opencode-go") {
      text = await call_opencode(
        settings.apiKey,
        settings.model,
        prompt,
        true
      );
    } else if (settings.provider === "anthropic") {
      text = await call_anthropic(settings.apiKey, settings.model, prompt);
    } else if (settings.provider === "openai") {
      text = await call_openai(settings.apiKey, settings.model, prompt);
    } else {
      throw new Error("未対応のAIサービスです。");
    }

    if (!text) {
      throw new Error("AIから描写を取得できませんでした。");
    }
    return text;
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== "dlt-util-ai") return;
    generate_description(message.prompt)
      .then((text) => {
        sendResponse({ ok: true, text });
      })
      .catch((error) => {
        sendResponse({
          ok: false,
          error:
            error && error.name === "AbortError"
              ? "AIの応答がタイムアウトしました。"
              : String(error?.message || error || "AIの処理に失敗しました。"),
        });
      });
    return true;
  });
})();
