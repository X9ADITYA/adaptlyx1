const DEFAULT_SETTINGS = {
  fontScale: 1.0,
  highContrast: false,
  largeButtons: false,
  focusMode: false,
  language: "English",
  simplifyText: false,
  lineSpacing: 1.0,
  dyslexiaFont: false
};

const QUICK_PROFILES = {
  elderly: {
    fontScale: 1.6,
    largeButtons: true,
    lineSpacing: 1.6,
    focusMode: true
  },
  lowVision: {
    fontScale: 1.8,
    highContrast: true,
    largeButtons: true
  },
  dyslexia: {
    dyslexiaFont: true,
    lineSpacing: 1.8,
    fontScale: 1.2
  },
  marathiSimple: {
    language: "Marathi",
    simplifyText: true,
    fontScale: 1.4,
    focusMode: true
  }
};

let settings = { ...DEFAULT_SETTINGS };
const status = document.getElementById("status");
const changesSection = document.getElementById("changes-section");
const changesList = document.getElementById("changes-list");
const adaptSummary = document.getElementById("adapt-summary");
const adaptButton = document.getElementById("adapt-button");
const adaptButtonLabel = adaptButton.querySelector(".button-label");
const requestInput = document.getElementById("request");
const micButton = document.getElementById("mic-button");
const micLabel = document.getElementById("mic-label");
const voiceLanguage = document.getElementById("voice-language");
const voiceStatus = document.getElementById("voice-status");
let adaptSuccessTimer = 0;
let voiceRecognition = null;
let voiceTranscript = "";
let voiceRecognitionFailed = false;
let voiceFallbackRequested = false;

function showStatus(message) {
  status.textContent = message;
}

function showVoiceStatus(message) {
  voiceStatus.textContent = message;
}

function setVoiceButtonState(listening) {
  micButton.classList.toggle("is-listening", listening);
  micLabel.textContent = listening ? "Stop" : "Speak";
  micButton.title = listening ? "Stop voice input" : "Start voice input";
  micButton.setAttribute("aria-label", micButton.title);
  micButton.setAttribute("aria-pressed", String(listening));
}

function voiceErrorMessage(error) {
  if (error === "not-allowed" || error === "permission-denied") {
    return "Microphone access was blocked. Allow microphone access in Chrome settings, then try again.";
  }
  if (error === "audio-capture") {
    return "No microphone was found. Connect a microphone or type your request.";
  }
  if (error === "no-speech") {
    return "No speech was detected. Try again or type your request.";
  }
  if (error === "network") {
    return "Voice recognition needs a network connection. You can type your request instead.";
  }
  if (error === "language-not-supported") {
    return "That voice language is unavailable here. Choose another language or type your request.";
  }
  return "Voice input could not start. You can type your request instead.";
}

async function openVoiceFallback() {
  setVoiceButtonState(false);
  showVoiceStatus("Opening the voice input page…");
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab && activeTab.id !== undefined) {
      await chrome.storage.session.set({ voiceReturnTabId: activeTab.id });
    } else {
      await chrome.storage.session.remove("voiceReturnTabId");
    }
    const url = `${chrome.runtime.getURL("voice.html")}?lang=${encodeURIComponent(voiceLanguage.value)}`;
    await chrome.tabs.create({ url });
  } catch (error) {
    showVoiceStatus(`Voice input could not open: ${error.message}. You can type your request instead.`);
  }
}

function startVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    void openVoiceFallback();
    return;
  }

  let recognition;
  try {
    recognition = new SpeechRecognition();
  } catch {
    void openVoiceFallback();
    return;
  }

  voiceRecognition = recognition;
  voiceTranscript = "";
  voiceRecognitionFailed = false;
  voiceFallbackRequested = false;
  recognition.lang = voiceLanguage.value;
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    setVoiceButtonState(true);
    showVoiceStatus("Listening… Speak your request.");
  };
  recognition.onresult = (event) => {
    voiceTranscript = Array.from(event.results)
      .map((result) => result[0].transcript)
      .join(" ")
      .trim();
    requestInput.value = voiceTranscript;
  };
  recognition.onerror = (event) => {
    voiceRecognitionFailed = true;
    const error = event.error || "unknown";
    if (error === "service-not-allowed" || error === "not-supported") {
      voiceFallbackRequested = true;
      void openVoiceFallback();
      return;
    }
    showVoiceStatus(voiceErrorMessage(error));
  };
  recognition.onend = () => {
    const transcript = voiceTranscript.trim();
    voiceRecognition = null;
    setVoiceButtonState(false);
    if (voiceFallbackRequested || voiceRecognitionFailed) {
      return;
    }
    if (!transcript) {
      showVoiceStatus("No speech was detected. Try again or type your request.");
      return;
    }
    requestInput.value = transcript;
    showVoiceStatus("Voice request captured.");
    void adaptFromDescription();
  };

  try {
    recognition.start();
  } catch (error) {
    voiceRecognition = null;
    setVoiceButtonState(false);
    if (error.name === "NotSupportedError") {
      void openVoiceFallback();
    } else {
      showVoiceStatus(voiceErrorMessage(error.name === "NotAllowedError" ? "not-allowed" : "unknown"));
    }
  }
}

async function restorePendingVoiceTranscript() {
  try {
    const stored = await chrome.storage.session.get("pendingVoiceTranscript");
    const transcript = typeof stored.pendingVoiceTranscript === "string"
      ? stored.pendingVoiceTranscript.trim()
      : "";
    if (!transcript) {
      return;
    }

    requestInput.value = transcript;
    await chrome.storage.session.remove(["pendingVoiceTranscript", "voiceReturnTabId"]);
    await settingsReady;
    showVoiceStatus("Voice request captured.");
    await adaptFromDescription();
  } catch (error) {
    showVoiceStatus(`Could not restore the voice request: ${error.message}`);
  }
}

function clearAdaptSummary() {
  adaptSummary.textContent = "";
  adaptSummary.hidden = true;
}

function setAdaptButtonState(state) {
  clearTimeout(adaptSuccessTimer);
  adaptButton.classList.remove("is-loading", "is-success");
  adaptButton.disabled = state === "loading";
  adaptButton.setAttribute("aria-busy", String(state === "loading"));

  if (state === "loading") {
    adaptButton.classList.add("is-loading");
    adaptButtonLabel.textContent = "Adapting…";
  } else if (state === "success") {
    adaptButton.classList.add("is-success");
    adaptButtonLabel.textContent = "Adapted ✓";
    adaptSuccessTimer = setTimeout(() => setAdaptButtonState("idle"), 1600);
  } else {
    adaptButtonLabel.textContent = "Adapt this website";
  }
}

function describeSettings(value) {
  const changes = [];
  if (value.fontScale > 1) {
    changes.push(`text size to ${Math.round(value.fontScale * 100)}%`);
  }
  if (value.highContrast) {
    changes.push("high contrast");
  }
  if (value.largeButtons) {
    changes.push("larger buttons");
  }
  if (value.lineSpacing > 1) {
    changes.push(`line spacing to ${Math.round(value.lineSpacing * 100)}%`);
  }
  if (value.dyslexiaFont) {
    changes.push("a dyslexia-friendly font");
  }
  if (value.focusMode) {
    changes.push("focus mode");
  }
  if (value.language !== DEFAULT_SETTINGS.language) {
    changes.push(`${value.language} language`);
  }
  if (value.simplifyText) {
    changes.push("simpler wording");
  }

  return changes.length
    ? `Your preferences now include ${changes.join(", ")}.`
    : "Your current settings already match that request.";
}

async function saveAndApplySettings() {
  try {
    await chrome.storage.sync.set({ settings });
  } catch (error) {
    showStatus(`Could not save settings: ${error.message}`);
    return;
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (tab && tab.id !== undefined) {
      await chrome.tabs.sendMessage(tab.id, {
        type: "APPLY_SETTINGS",
        settings
      });
    }

    showStatus("Profile saved, follows you across websites.");
  } catch (error) {
    showStatus(`Settings saved, but could not be applied to this page: ${error.message}`);
  }
}

function updateChip(button, enabled) {
  button.setAttribute("aria-pressed", String(enabled));
}

function updateControls() {
  document.querySelectorAll(".chip").forEach((button) => {
    const setting = button.dataset.setting;
    updateChip(
      button,
      setting === "fontScale"
        ? settings.fontScale > DEFAULT_SETTINGS.fontScale
        : settings[setting]
    );
  });
  document.getElementById("language").value = settings.language;
  updateWhatChanged();
}

function updateWhatChanged() {
  const changes = [];

  if (settings.fontScale > 1) {
    changes.push(`Text +${Math.round((settings.fontScale - 1) * 100)}%`);
  }
  if (settings.highContrast) {
    changes.push("High contrast");
  }
  if (settings.largeButtons) {
    changes.push("Large buttons");
  }
  if (settings.lineSpacing > 1) {
    changes.push(`Line spacing +${Math.round((settings.lineSpacing - 1) * 100)}%`);
  }
  if (settings.dyslexiaFont) {
    changes.push("Dyslexia-friendly font");
  }
  if (settings.focusMode) {
    changes.push("Focus mode");
  }
  if (settings.simplifyText) {
    changes.push("Simple words");
  }
  if (settings.language !== DEFAULT_SETTINGS.language) {
    changes.push(settings.language);
  }

  changesList.replaceChildren();
  changes.forEach((change) => {
    const chip = document.createElement("span");
    chip.className = "change-chip";
    chip.textContent = change;
    changesList.appendChild(chip);
  });
  changesSection.hidden = changes.length === 0;
}

async function restoreDefaults() {
  clearAdaptSummary();
  settings = { ...DEFAULT_SETTINGS };
  updateControls();
  await saveAndApplySettings();
}

async function adaptFromDescription() {
  const userText = requestInput.value.trim();
  if (!userText) {
    showStatus("Describe what you would like changed first.");
    return;
  }

  clearAdaptSummary();
  setAdaptButtonState("loading");
  showStatus("Sending your request to Gemini…");
  let succeeded = false;

  try {
    const response = await chrome.runtime.sendMessage({
      type: "NL_REQUEST",
      userText,
      currentSettings: settings
    });

    if (!response || !response.success || !response.settings) {
      const errorMessage = response && response.message
        ? response.message
        : "Adaptlyx could not complete this request.";
      showStatus(`${errorMessage} Quick profiles still work.`);
      return;
    }

    settings = { ...DEFAULT_SETTINGS, ...response.settings };
    updateControls();
    adaptSummary.textContent = describeSettings(settings);
    adaptSummary.hidden = false;

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id !== undefined) {
        await chrome.tabs.sendMessage(tab.id, {
          type: "APPLY_SETTINGS",
          settings
        });
      }
      showStatus(response.fallbackNotice
        ? `Adapted using the fallback model. ${response.fallbackNotice}`
        : "Adapted and saved.");
      succeeded = true;
    } catch (error) {
      showStatus(`Settings saved, but could not be applied to this page: ${error.message}`);
    }
  } catch (error) {
    showStatus(`Couldn't contact Adaptlyx: ${error.message}. Quick profiles still work.`);
  } finally {
    setAdaptButtonState(succeeded ? "success" : "idle");
  }
}

document.querySelectorAll(".example-chip").forEach((button) => {
  button.addEventListener("click", () => {
    document.getElementById("request").value = button.dataset.example;
    document.getElementById("request").focus();
    clearAdaptSummary();
    showStatus("");
    showVoiceStatus("");
    if (!adaptButton.disabled) {
      setAdaptButtonState("idle");
    }
  });
});

requestInput.addEventListener("input", () => showVoiceStatus(""));

document.querySelectorAll(".chip").forEach((button) => {
  button.addEventListener("click", async () => {
    clearAdaptSummary();
    const setting = button.dataset.setting;
    const enabled = button.getAttribute("aria-pressed") !== "true";

    if (setting === "fontScale") {
      settings.fontScale = enabled ? 1.25 : DEFAULT_SETTINGS.fontScale;
    } else {
      settings[setting] = enabled;
    }

    updateControls();
    await saveAndApplySettings();
  });
});

document.getElementById("language").addEventListener("change", async (event) => {
  clearAdaptSummary();
  settings.language = event.target.value;
  updateWhatChanged();
  await saveAndApplySettings();
});

document.querySelectorAll(".profile-button").forEach((button) => {
  button.addEventListener("click", async () => {
    clearAdaptSummary();
    const profile = QUICK_PROFILES[button.dataset.profile];
    if (!profile) {
      showStatus("This quick profile is not available.");
      return;
    }

    settings = { ...DEFAULT_SETTINGS, ...profile };
    updateControls();
    await saveAndApplySettings();
  });
});

document.getElementById("original-button").addEventListener("click", async () => {
  clearAdaptSummary();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id !== undefined) {
      await chrome.tabs.sendMessage(tab.id, { type: "RESET" });
    }
    showStatus("Original page restored.");
  } catch (error) {
    showStatus(`Could not restore this page: ${error.message}`);
  }
});

document.getElementById("reset-button").addEventListener("click", async () => {
  await restoreDefaults();
});

adaptButton.addEventListener("click", adaptFromDescription);

micButton.addEventListener("click", () => {
  if (voiceRecognition) {
    voiceRecognition.stop();
    showVoiceStatus("Finishing voice capture…");
    return;
  }
  startVoiceRecognition();
});

const settingsReady = chrome.storage.sync.get("settings").then(({ settings: savedSettings }) => {
  if (savedSettings) {
    settings = { ...DEFAULT_SETTINGS, ...savedSettings };
  }

  updateControls();
}).catch((error) => {
  showStatus(`Could not load settings: ${error.message}`);
});

void restorePendingVoiceTranscript();
