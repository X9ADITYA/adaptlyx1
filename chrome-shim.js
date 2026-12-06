(function () {
  if (
    typeof window.chrome !== "undefined" &&
    window.chrome.runtime &&
    window.chrome.storage &&
    window.chrome.tabs
  ) {
    return;
  }

  const STORAGE_PREFIX = "adaptlyx:";
  const TRANSLATION_CACHE_PREFIX = "adaptlyx-translation-";
  const PENDING_VOICE_TRANSCRIPT_KEY = "pendingVoiceTranscript";
  const tabsChannel = new BroadcastChannel("adaptlyx-tabs");
  const messageListeners = new Set();
  const pendingTabRequests = new Map();

  function getStorageBackend(area) {
    if (area === "session") {
      try {
        return window.sessionStorage;
      } catch {
        return window.localStorage;
      }
    }
    return window.localStorage;
  }

  function createStorageArea(area) {
    const prefix = `${STORAGE_PREFIX}${area}:`;

    function readKey(key) {
      const storage = getStorageBackend(area);
      const raw = storage.getItem(prefix + key);
      if (raw === null) {
        return undefined;
      }
      try {
        return JSON.parse(raw);
      } catch {
        return raw;
      }
    }

    return {
      async get(keys) {
        const result = {};
        if (keys === null || keys === undefined) {
          const storage = getStorageBackend(area);
          for (let i = 0; i < storage.length; i += 1) {
            const fullKey = storage.key(i);
            if (fullKey && fullKey.startsWith(prefix)) {
              const shortKey = fullKey.slice(prefix.length);
              result[shortKey] = readKey(shortKey);
            }
          }
          return result;
        }

        const keyList = Array.isArray(keys)
          ? keys
          : typeof keys === "string"
            ? [keys]
            : Object.keys(keys);

        keyList.forEach((key) => {
          const val = readKey(key);
          if (val !== undefined) {
            result[key] = val;
          } else if (keys && typeof keys === "object" && !Array.isArray(keys) && key in keys) {
            result[key] = keys[key];
          }
        });
        return result;
      },

      async set(items) {
        const storage = getStorageBackend(area);
        Object.entries(items || {}).forEach(([key, value]) => {
          storage.setItem(prefix + key, JSON.stringify(value));
        });
      },

      async remove(keys) {
        const storage = getStorageBackend(area);
        const keyList = Array.isArray(keys) ? keys : [keys];
        keyList.forEach((key) => {
          storage.removeItem(prefix + key);
        });
      },
    };
  }

  const syncStorage = createStorageArea("sync");
  const localStorageArea = createStorageArea("local");
  const sessionStorageArea = createStorageArea("session");

  async function hashTranslation(url, text, language, simplifyText) {
    const value = JSON.stringify([url, text, language, simplifyText]);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    const hash = Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return `${TRANSLATION_CACHE_PREFIX}${hash}`;
  }

  async function handleTranslationBatch(message) {
    const items = Array.isArray(message.items)
      ? message.items.filter(
          (item) =>
            item &&
            Number.isInteger(item.i) &&
            typeof item.text === "string" &&
            item.text.trim().length >= 3
        )
      : [];

    if (!items.length) {
      return { success: true, items: [], fallbackNotice: "" };
    }

    const url = typeof message.url === "string" ? message.url : "";
    const language = message.language;
    const simplifyText = message.simplifyText === true;
    const cacheKeys = await Promise.all(
      items.map((item) => hashTranslation(url, item.text, language, simplifyText))
    );

    const cached = await localStorageArea.get(cacheKeys);
    const translations = new Map();
    const cacheMisses = [];

    items.forEach((item, index) => {
      const value = cached[cacheKeys[index]];
      if (typeof value === "string" && value.trim()) {
        translations.set(item.i, value);
      } else {
        cacheMisses.push({ i: item.i, text: item.text });
      }
    });

    let fallbackNotice = "";
    if (cacheMisses.length) {
      const res = await fetch("/api/translate-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          simplifyText,
          items: cacheMisses,
        }),
      });
      const data = await res.json();
      if (!data || !data.success || !Array.isArray(data.items)) {
        return data || { success: false, message: "Could not translate this page." };
      }

      const cacheValues = {};
      data.items.forEach((translatedItem) => {
        if (translatedItem && Number.isInteger(translatedItem.i) && typeof translatedItem.text === "string") {
          translations.set(translatedItem.i, translatedItem.text);
          const itemIndex = items.findIndex((entry) => entry.i === translatedItem.i);
          if (itemIndex !== -1) {
            cacheValues[cacheKeys[itemIndex]] = translatedItem.text;
          }
        }
      });

      try {
        await localStorageArea.set(cacheValues);
      } catch {
        // Ignore storage quota errors for optional translation cache.
      }
      fallbackNotice = data.fallbackNotice || "";
    }

    return {
      success: true,
      items: items.map((item) => ({ i: item.i, text: translations.get(item.i) })),
      fallbackNotice,
    };
  }

  async function handleNaturalLanguageRequest(message) {
    const res = await fetch("/api/nl-request", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userText: message.userText,
        currentSettings: message.currentSettings,
      }),
    });
    const data = await res.json();
    if (data && data.success && data.settings) {
      await syncStorage.set({ settings: data.settings });
    }
    return data;
  }

  async function handleVoiceTranscript(message) {
    const transcript = typeof message.transcript === "string" ? message.transcript.trim() : "";
    if (!transcript) {
      return {
        success: false,
        code: "EMPTY_TRANSCRIPT",
        message: "No speech was captured. Try again or type your request.",
      };
    }
    if (transcript.length > 1200) {
      return {
        success: false,
        code: "TRANSCRIPT_TOO_LONG",
        message: "The voice request is too long. Please try a shorter request.",
      };
    }

    await sessionStorageArea.set({ [PENDING_VOICE_TRANSCRIPT_KEY]: transcript });
    await sessionStorageArea.remove("voiceReturnTabId");

    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "ADAPTLYX_VOICE_DONE" }, window.location.origin);
    }

    return {
      success: true,
      message: "Voice request received. Returning to Adaptlyx…",
    };
  }

  tabsChannel.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") {
      return;
    }

    if (data.type === "TABS_RESPONSE" && data.requestId && pendingTabRequests.has(data.requestId)) {
      const { resolve, timer } = pendingTabRequests.get(data.requestId);
      clearTimeout(timer);
      pendingTabRequests.delete(data.requestId);
      resolve(data.response);
      return;
    }

    if (data.type === "TABS_MESSAGE" && messageListeners.size > 0) {
      let responded = false;
      let expectsAsync = false;

      const sendResponse = (response) => {
        if (responded) {
          return;
        }
        responded = true;
        tabsChannel.postMessage({
          type: "TABS_RESPONSE",
          requestId: data.requestId,
          response,
        });
      };

      messageListeners.forEach((listener) => {
        try {
          const result = listener(data.message, { id: "adaptlyx-popup" }, sendResponse);
          if (result === true) {
            expectsAsync = true;
          }
        } catch (err) {
          console.error("Adaptlyx listener error:", err);
        }
      });

      if (!expectsAsync && !responded) {
        sendResponse(undefined);
      }
    }
  });

  window.chrome = {
    runtime: {
      getURL(resourcePath) {
        const clean = String(resourcePath || "").replace(/^\/+/, "");
        return new URL(clean, window.location.origin + "/").href;
      },

      onMessage: {
        addListener(fn) {
          if (typeof fn === "function") {
            messageListeners.add(fn);
          }
        },
        removeListener(fn) {
          messageListeners.delete(fn);
        },
      },

      async sendMessage(message) {
        if (!message || typeof message !== "object") {
          return { success: false, message: "Invalid message." };
        }
        if (message.type === "NL_REQUEST") {
          return handleNaturalLanguageRequest(message);
        }
        if (message.type === "TRANSLATE_BATCH") {
          return handleTranslationBatch(message);
        }
        if (message.type === "VOICE_TRANSCRIPT") {
          return handleVoiceTranscript(message);
        }
        return { success: false, message: "Unsupported request type." };
      },
    },

    storage: {
      sync: syncStorage,
      local: localStorageArea,
      session: sessionStorageArea,
    },

    tabs: {
      async query() {
        return [
          {
            id: 1,
            url: `${window.location.origin}/demo/hospital.html`,
            active: true,
            lastAccessed: Date.now(),
          },
        ];
      },

      async sendMessage(_tabId, message) {
        const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve) => {
          const timer = setTimeout(() => {
            pendingTabRequests.delete(requestId);
            resolve(undefined);
          }, 30000);
          pendingTabRequests.set(requestId, { resolve, timer });
          tabsChannel.postMessage({
            type: "TABS_MESSAGE",
            requestId,
            message,
          });
        });
      },

      async create(createProperties) {
        const url = createProperties && createProperties.url ? createProperties.url : "";
        if (window.parent && window.parent !== window && url) {
          window.parent.postMessage({ type: "ADAPTLYX_OPEN_MODAL", url }, window.location.origin);
        }
        return { id: 2, url };
      },

      async update(tabId) {
        return { id: tabId };
      },
    },
  };
})();
