const DEFAULT_SETTINGS = {
  fontScale: 1,
  highContrast: false,
  largeButtons: false,
  focusMode: false,
  language: "English",
  simplifyText: false,
  lineSpacing: 1,
  dyslexiaFont: false
};

const TEXT_SELECTOR = [
  "p", "li", "a", "span", "td", "th", "label",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "button", "input", "select", "textarea"
].join(",");
const TRANSLATABLE_SELECTOR = "h1,h2,h3,h4,h5,h6,p,li,label,button,a,td,th,span";
const TRANSLATION_EXCLUDED_SELECTOR = "script,style,noscript,template,input,textarea,select,option,svg,[contenteditable]";
const MAX_TRANSLATIONS_PER_PAGE = 120;
const TRANSLATION_BATCH_SIZE = 40;
const FOCUS_HIDE_KEYWORDS = [
  "ad", "advert", "banner", "announcement", "promo", "popup", "modal",
  "newsletter", "cookie", "sidebar", "widget", "social", "share", "sticky-footer"
];
const FOCUS_PROTECTED_SELECTOR = [
  "main", "article", "[role='main']", "header", "[role='banner']",
  "nav", "[role='navigation']", "form", "input", "select", "textarea"
].join(",");

const ADAPTLYX_CSS = `
html.adaptlyx-high-contrast {
  color: var(--adaptlyx-text) !important;
  background-color: var(--adaptlyx-background) !important;
}

html.adaptlyx-high-contrast body,
html.adaptlyx-high-contrast body *:not(img):not(video) {
  color: var(--adaptlyx-text) !important;
  background-color: var(--adaptlyx-background) !important;
}

html.adaptlyx-high-contrast body a,
html.adaptlyx-high-contrast body a *:not(img):not(video) {
  color: var(--adaptlyx-link) !important;
}

html.adaptlyx-high-contrast body a:visited,
html.adaptlyx-high-contrast body a:visited *:not(img):not(video) {
  color: var(--adaptlyx-visited-link) !important;
}

html.adaptlyx-high-contrast body :focus,
html.adaptlyx-high-contrast body :focus-visible {
  outline: 3px solid var(--adaptlyx-focus) !important;
  outline-offset: 2px !important;
}

html.adaptlyx-large-buttons body button,
html.adaptlyx-large-buttons body a,
html.adaptlyx-large-buttons body input[type="submit"],
html.adaptlyx-large-buttons body select {
  min-height: 44px !important;
  padding: 0.6em 0.9em !important;
  font-size: 1.1em !important;
}

html.adaptlyx-large-buttons body a {
  display: inline-block !important;
}

html.adaptlyx-line-spacing body,
html.adaptlyx-line-spacing body * {
  line-height: var(--adaptlyx-line-spacing) !important;
}

html.adaptlyx-dyslexia-font body,
html.adaptlyx-dyslexia-font body *:not(img):not(video) {
  font-family: Arial, Verdana, Tahoma, sans-serif !important;
  letter-spacing: 0.06em !important;
}

html.adaptlyx-scaled-text body {
  overflow-wrap: anywhere !important;
}

html.adaptlyx-focus-mode body .adaptlyx-focus-main {
  display: block !important;
  width: calc(100% - 32px) !important;
  max-width: 800px !important;
  margin-left: auto !important;
  margin-right: auto !important;
}

html.adaptlyx-focus-mode body .adaptlyx-focus-layout {
  display: block !important;
}

html.adaptlyx-focus-mode body .adaptlyx-focus-muted {
  opacity: 0.28 !important;
  transition: opacity 180ms ease !important;
}

html.adaptlyx-focus-mode body .adaptlyx-focus-hidden {
  display: none !important;
}
`;

const ORIGINAL_INLINE_STYLES = new WeakMap();
const ORIGINAL_ROOT_VARIABLES = new Map();
const BASE_CLASSES = new Set(
  ["adaptlyx-high-contrast", "adaptlyx-large-buttons", "adaptlyx-line-spacing", "adaptlyx-dyslexia-font", "adaptlyx-scaled-text", "adaptlyx-focus-mode"]
    .filter((name) => document.documentElement.classList.contains(name))
);
const focusMainElements = new Set();
const focusLayoutElements = new Set();
const focusMutedElements = new Set();
const focusHiddenElements = new Set();

let settings = { ...DEFAULT_SETTINGS };
let isAdapted = false;
let fontObserver = null;
let observerTimer = 0;
const pendingMutationRoots = new Set();
let scaleFrame = 0;
let scalingVersion = 0;
let scalingStack = [];
let scalingNodes = [];
let scalingNodeIndex = -1;
let scalingMode = "scale";
let scalingBusy = false;
let scalingPendingRoots = [];
let adaptationStyle = null;
let controlHost = null;
let controlButton = null;
let translationIndicator = null;
const ORIGINAL_TEXT_NODES = new Map();
const TRANSLATED_TEXT_NODES = new Map();
let processedTextNodes = new WeakSet();
const pendingTextNodes = new Set();
const pendingTranslationRoots = new Set();
let translationObserver = null;
let translationObserverTimer = 0;
let translationIndicatorTimer = 0;
let translationGeneration = 0;
let translationSignature = "";
let translatedForSignature = 0;
let translationActive = false;
let isApplying = false;
let translationQueue = Promise.resolve({ success: true, translated: 0 });
let activeTranslationRun = translationQueue;

function normalizeSettings(input) {
  const next = { ...DEFAULT_SETTINGS, ...(input || {}) };

  if (!Number.isFinite(next.fontScale)) {
    next.fontScale = DEFAULT_SETTINGS.fontScale;
  }
  if (!Number.isFinite(next.lineSpacing)) {
    next.lineSpacing = DEFAULT_SETTINGS.lineSpacing;
  }

  next.fontScale = Math.min(2, Math.max(1, next.fontScale));
  next.lineSpacing = Math.min(2, Math.max(1, next.lineSpacing));
  next.highContrast = next.highContrast === true;
  next.largeButtons = next.largeButtons === true;
  next.focusMode = next.focusMode === true;
  next.simplifyText = next.simplifyText === true;
  next.dyslexiaFont = next.dyslexiaFont === true;

  return next;
}

function ensureAdaptationStyle() {
  if (!adaptationStyle || !adaptationStyle.isConnected) {
    adaptationStyle = document.createElement("style");
    adaptationStyle.id = "adaptlyx-style";
    adaptationStyle.textContent = ADAPTLYX_CSS;
    (document.head || document.documentElement).appendChild(adaptationStyle);
  }
}

function setRootVariable(name, value) {
  const rootStyle = document.documentElement.style;
  if (!ORIGINAL_ROOT_VARIABLES.has(name)) {
    ORIGINAL_ROOT_VARIABLES.set(name, {
      value: rootStyle.getPropertyValue(name),
      priority: rootStyle.getPropertyPriority(name)
    });
  }
  rootStyle.setProperty(name, value);
}

function restoreRootVariables() {
  const rootStyle = document.documentElement.style;
  ORIGINAL_ROOT_VARIABLES.forEach((original, name) => {
    if (original.value) {
      rootStyle.setProperty(name, original.value, original.priority);
    } else {
      rootStyle.removeProperty(name);
    }
  });
  ORIGINAL_ROOT_VARIABLES.clear();
}

function hasDirectText(element) {
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()) {
      return true;
    }
  }
  return false;
}

function isTextBearing(element) {
  return element.matches(TEXT_SELECTOR) || (element.tagName === "DIV" && hasDirectText(element));
}

function isAdaptlyxFontElement(element) {
  return element.hasAttribute("data-adaptlyx-orig");
}

function scaleFont(element) {
  if (!isTextBearing(element)) {
    return;
  }

  let original = ORIGINAL_INLINE_STYLES.get(element);
  if (!original) {
    const computedFontSize = getComputedStyle(element).fontSize;
    const size = Number.parseFloat(computedFontSize);
    if (!Number.isFinite(size)) {
      return;
    }

    original = {
      inlineValue: element.style.getPropertyValue("font-size"),
      inlinePriority: element.style.getPropertyPriority("font-size"),
      priorDataValue: element.getAttribute("data-adaptlyx-orig"),
      computedFontSize
    };
    ORIGINAL_INLINE_STYLES.set(element, original);
    element.setAttribute("data-adaptlyx-orig", computedFontSize);
  }

  const originalSize = Number.parseFloat(original.computedFontSize);
  element.style.setProperty("font-size", `${originalSize * settings.fontScale}px`, "important");
}

function restoreFont(element) {
  const original = ORIGINAL_INLINE_STYLES.get(element);
  if (!original) {
    return;
  }

  if (original.inlineValue) {
    element.style.setProperty("font-size", original.inlineValue, original.inlinePriority);
  } else {
    element.style.removeProperty("font-size");
  }

  if (original.priorDataValue === null) {
    element.removeAttribute("data-adaptlyx-orig");
  } else {
    element.setAttribute("data-adaptlyx-orig", original.priorDataValue);
  }
  ORIGINAL_INLINE_STYLES.delete(element);
}

function queueFontWork(roots, mode, append) {
  const validRoots = roots.filter((root) => root && root.nodeType === Node.ELEMENT_NODE);
  if (append && scalingBusy) {
    scalingPendingRoots.push(...validRoots);
    return;
  }

  scalingVersion += 1;
  if (scaleFrame) {
    cancelAnimationFrame(scaleFrame);
  }

  scalingBusy = true;
  scalingPendingRoots = [];
  scalingMode = mode;
  scalingStack = validRoots;
  scalingNodes = [];
  scalingNodeIndex = -1;
  const version = scalingVersion;

  function processFrame() {
    if (version !== scalingVersion) {
      return;
    }

    let remaining = 180;
    if (scalingMode === "scale") {
      while (remaining > 0 && scalingStack.length) {
        const element = scalingStack.pop();
        scalingNodes.push(element);
        for (let child = element.lastElementChild; child; child = child.previousElementSibling) {
          scalingStack.push(child);
        }
        remaining -= 1;
      }

      if (!scalingStack.length) {
        scalingNodes.reverse();
        scalingNodeIndex = 0;
        scalingMode = "apply";
      }
    }

    if (scalingMode === "restore") {
      while (remaining > 0 && scalingStack.length) {
        const element = scalingStack.pop();
        if (isAdaptlyxFontElement(element)) {
          restoreFont(element);
        }
        for (let child = element.lastElementChild; child; child = child.previousElementSibling) {
          scalingStack.push(child);
        }
        remaining -= 1;
      }
    } else if (scalingMode === "apply") {
      const end = Math.min(scalingNodes.length, scalingNodeIndex + remaining);
      while (scalingNodeIndex < end) {
        scaleFont(scalingNodes[scalingNodeIndex]);
        scalingNodeIndex += 1;
      }
    }

    const hasMore = scalingStack.length > 0 ||
      (scalingMode === "apply" && scalingNodeIndex < scalingNodes.length);
    if (hasMore) {
      scaleFrame = requestAnimationFrame(processFrame);
    } else {
      scaleFrame = 0;
      scalingBusy = false;
      scalingStack = [];
      scalingNodes = [];
      scalingNodeIndex = -1;
      if (scalingPendingRoots.length) {
        const pendingRoots = scalingPendingRoots;
        scalingPendingRoots = [];
        queueFontWork(pendingRoots, "scale");
      }
    }
  }

  scaleFrame = requestAnimationFrame(processFrame);
}

function queueFullFontScaling() {
  queueFontWork([document.documentElement], settings.fontScale === 1 ? "restore" : "scale");
}

function startFontObserver() {
  if (fontObserver) {
    return;
  }

  fontObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.target.nodeType === Node.TEXT_NODE && mutation.target.parentElement) {
        pendingMutationRoots.add(mutation.target.parentElement);
      }

      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          pendingMutationRoots.add(node);
        } else if (node.nodeType === Node.TEXT_NODE && node.parentElement) {
          pendingMutationRoots.add(node.parentElement);
        }
      });
    });

    if (!pendingMutationRoots.size) {
      return;
    }

    clearTimeout(observerTimer);
    observerTimer = setTimeout(() => {
      if (isAdapted && settings.fontScale !== 1) {
        queueFontWork(Array.from(pendingMutationRoots), "scale", true);
      }
      pendingMutationRoots.clear();
    }, 100);
  });

  fontObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function stopFontObserver() {
  if (fontObserver) {
    fontObserver.disconnect();
    fontObserver = null;
  }
  clearTimeout(observerTimer);
  observerTimer = 0;
  pendingMutationRoots.clear();
}

function addFocusClass(element, className, trackedElements) {
  if (!element.classList.contains(className)) {
    element.classList.add(className);
    trackedElements.add(element);
  }
}

function clearTrackedFocusClasses(className, trackedElements) {
  trackedElements.forEach((element) => {
    if (element.isConnected) {
      element.classList.remove(className);
    }
  });
  trackedElements.clear();
}

function clearFocusMode() {
  clearTrackedFocusClasses("adaptlyx-focus-main", focusMainElements);
  clearTrackedFocusClasses("adaptlyx-focus-layout", focusLayoutElements);
  clearTrackedFocusClasses("adaptlyx-focus-muted", focusMutedElements);
  clearTrackedFocusClasses("adaptlyx-focus-hidden", focusHiddenElements);
}

function isFocusVisible(element) {
  const style = getComputedStyle(element);
  const bounds = element.getBoundingClientRect();
  return style.display !== "none"
    && style.visibility !== "hidden"
    && bounds.width > 0
    && bounds.height > 0;
}

function findFocusMain() {
  const semanticMain = document.querySelectorAll("main,[role='main'],article");
  for (const element of semanticMain) {
    if (isFocusVisible(element)) {
      return element;
    }
  }

  let largestTextBlock = null;
  let largestTextLength = 0;
  document.querySelectorAll(
    "body div,body section,body p,body li,body h1,body h2,body h3,body h4,body h5,body h6,body blockquote,body pre"
  ).forEach((element) => {
    if (element.closest("#adaptlyx-control") || !isFocusVisible(element)) {
      return;
    }
    const textLength = (element.innerText || "").trim().length;
    if (textLength > largestTextLength) {
      largestTextBlock = element;
      largestTextLength = textLength;
    }
  });
  return largestTextBlock;
}

function isFocusProtected(element, mainElement) {
  return element.matches(FOCUS_PROTECTED_SELECTOR)
    || Boolean(element.closest("form,header,[role='banner'],nav,[role='navigation']"))
    || Boolean(element.querySelector("form"))
    || element === mainElement
    || Boolean(mainElement && element.contains(mainElement))
    || element === controlHost
    || Boolean(controlHost && element.contains(controlHost));
}

function hasFocusHideKeyword(element) {
  const rawNames = `${element.id} ${element.getAttribute("class") || ""}`
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  const nameParts = rawNames.split(/[^a-z0-9]+/).filter(Boolean);
  return nameParts.some((part) => FOCUS_HIDE_KEYWORDS.some((keyword) =>
    keyword === "ad" ? part === "ad" || part === "ads" : part === keyword || part.startsWith(keyword)
  ));
}

function configureFocusMode() {
  clearFocusMode();
  const mainElement = findFocusMain();
  if (!mainElement) {
    return;
  }

  addFocusClass(mainElement, "adaptlyx-focus-main", focusMainElements);
  const layout = mainElement.parentElement;
  if (layout && layout !== document.body && layout !== document.documentElement) {
    addFocusClass(layout, "adaptlyx-focus-layout", focusLayoutElements);
  }

  let current = mainElement;
  while (current.parentElement && current.parentElement !== document.documentElement) {
    const parent = current.parentElement;
    Array.from(parent.children).forEach((sibling) => {
      if (sibling !== current && !isFocusProtected(sibling, mainElement)) {
        addFocusClass(sibling, "adaptlyx-focus-muted", focusMutedElements);
      }
    });
    current = parent;
  }

  document.querySelectorAll("body [id],body [class]").forEach((element) => {
    if (hasFocusHideKeyword(element) && !isFocusProtected(element, mainElement)) {
      addFocusClass(element, "adaptlyx-focus-hidden", focusHiddenElements);
    }
  });
}

function setAdaptedClasses() {
  const root = document.documentElement;
  const classes = {
    "adaptlyx-high-contrast": settings.highContrast,
    "adaptlyx-large-buttons": settings.largeButtons,
    "adaptlyx-line-spacing": settings.lineSpacing !== 1,
    "adaptlyx-dyslexia-font": settings.dyslexiaFont,
    "adaptlyx-scaled-text": settings.fontScale !== 1,
    "adaptlyx-focus-mode": settings.focusMode
  };

  Object.entries(classes).forEach(([name, enabled]) => {
    if (enabled) {
      root.classList.add(name);
    } else {
      root.classList.remove(name);
    }
  });

  setRootVariable("--adaptlyx-text", "#f7f7f7");
  setRootVariable("--adaptlyx-background", "#111111");
  setRootVariable("--adaptlyx-link", "#70d7ff");
  setRootVariable("--adaptlyx-visited-link", "#e0aaff");
  setRootVariable("--adaptlyx-focus", "#ffd54a");
  setRootVariable("--adaptlyx-line-spacing", String(settings.lineSpacing));
}

function updateControlLabel() {
  if (!controlButton) {
    return;
  }

  controlButton.textContent = isAdapted
    ? "Adapted ✓ · Show original"
    : "Adapt page";
  controlButton.setAttribute("aria-pressed", String(isAdapted));
}

function showTranslationIndicator(message, temporary) {
  if (!translationIndicator) {
    return;
  }

  clearTimeout(translationIndicatorTimer);
  translationIndicator.textContent = message;
  translationIndicator.style.display = message ? "block" : "none";
  if (message && temporary) {
    translationIndicatorTimer = setTimeout(() => {
      if (translationIndicator && translationIndicator.textContent === message) {
        translationIndicator.textContent = "";
        translationIndicator.style.display = "none";
      }
    }, 7000);
  }
}

function isVisibleTextNode(node, visibilityCache) {
  const parent = node.parentElement;
  if (!parent || parent.closest(TRANSLATION_EXCLUDED_SELECTOR)) {
    return null;
  }

  const element = parent.closest(TRANSLATABLE_SELECTOR);
  if (!element || element.closest("[hidden], [aria-hidden='true'], [inert]")) {
    return null;
  }

  let visible = visibilityCache.get(element);
  if (visible === undefined) {
    visible = element.isConnected && element.getClientRects().length > 0;
    for (let current = element; visible && current; current = current.parentElement) {
      const style = getComputedStyle(current);
      visible = style.display !== "none"
        && style.visibility !== "hidden"
        && style.visibility !== "collapse"
        && Number.parseFloat(style.opacity) !== 0;
      if (current === document.body) {
        break;
      }
    }
    visibilityCache.set(element, visible);
  }
  if (!visible) {
    return null;
  }

  const source = ORIGINAL_TEXT_NODES.has(node)
    ? ORIGINAL_TEXT_NODES.get(node)
    : node.nodeValue;
  if (!source || source.trim().length < 3) {
    return null;
  }

  const rect = element.getBoundingClientRect();
  return {
    node,
    source,
    inViewport: rect.bottom > 0
      && rect.right > 0
      && rect.top < window.innerHeight
      && rect.left < window.innerWidth
  };
}

function collectTranslationCandidates(roots) {
  const viewportCandidates = [];
  const offscreenCandidates = [];
  const visited = new Set();
  const visibilityCache = new Map();

  roots.forEach((root) => {
    if (!root) {
      return;
    }
    if (root.nodeType === Node.TEXT_NODE) {
      const candidate = isVisibleTextNode(root, visibilityCache);
      if (candidate && !visited.has(root) && !processedTextNodes.has(root) && !pendingTextNodes.has(root)) {
        visited.add(root);
        (candidate.inViewport ? viewportCandidates : offscreenCandidates).push(candidate);
      }
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE) {
      return;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (visited.has(node) || processedTextNodes.has(node) || pendingTextNodes.has(node)) {
        continue;
      }
      const candidate = isVisibleTextNode(node, visibilityCache);
      if (!candidate) {
        continue;
      }
      visited.add(node);
      const target = candidate.inViewport ? viewportCandidates : offscreenCandidates;
      if (target.length < MAX_TRANSLATIONS_PER_PAGE) {
        target.push(candidate);
      }
    }
  });

  const available = Math.max(
    0,
    MAX_TRANSLATIONS_PER_PAGE - translatedForSignature - pendingTextNodes.size
  );
  return viewportCandidates.concat(offscreenCandidates).slice(0, available);
}

function writeTranslatedNodes(updates) {
  isApplying = true;
  try {
    updates.forEach(({ node, original, translated, signature }) => {
      if (!ORIGINAL_TEXT_NODES.has(node)) {
        ORIGINAL_TEXT_NODES.set(node, original);
      }
      TRANSLATED_TEXT_NODES.set(node, { signature, text: translated });
      node.nodeValue = translated;
      if (!processedTextNodes.has(node)) {
        translatedForSignature += 1;
      }
      processedTextNodes.add(node);
    });
  } finally {
    if (translationObserver) {
      translationObserver.takeRecords();
    }
    isApplying = false;
  }
}

function applyCachedTranslations(signature) {
  const updates = [];
  TRANSLATED_TEXT_NODES.forEach((translation, node) => {
    if (translation.signature === signature && node.isConnected && ORIGINAL_TEXT_NODES.has(node)) {
      updates.push({
        node,
        original: ORIGINAL_TEXT_NODES.get(node),
        translated: translation.text,
        signature
      });
    }
  });
  if (updates.length) {
    writeTranslatedNodes(updates);
  }
}

function restoreOriginalText() {
  isApplying = true;
  try {
    ORIGINAL_TEXT_NODES.forEach((original, node) => {
      if (node.isConnected) {
        node.nodeValue = original;
      }
    });
  } finally {
    if (translationObserver) {
      translationObserver.takeRecords();
    }
    isApplying = false;
  }
}

function stopTranslationObserver() {
  if (translationObserver) {
    translationObserver.disconnect();
    translationObserver = null;
  }
  clearTimeout(translationObserverTimer);
  translationObserverTimer = 0;
  pendingTranslationRoots.clear();
}

function startTranslationObserver() {
  if (translationObserver || !document.body) {
    return;
  }

  translationObserver = new MutationObserver((mutations) => {
    if (isApplying) {
      return;
    }
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          pendingTranslationRoots.add(node);
        } else if (node.nodeType === Node.TEXT_NODE && node.parentElement) {
          pendingTranslationRoots.add(node.parentElement);
        }
      });
    });
    if (!pendingTranslationRoots.size) {
      return;
    }

    clearTimeout(translationObserverTimer);
    translationObserverTimer = setTimeout(() => {
      const roots = Array.from(pendingTranslationRoots);
      pendingTranslationRoots.clear();
      if (translationActive) {
        enqueueTranslationRoots(roots, translationGeneration);
      }
    }, 250);
  });
  translationObserver.observe(document.body, { childList: true, subtree: true });
}

async function processTranslationRoots(roots, generation) {
  if (!translationActive || generation !== translationGeneration) {
    return { success: false, translated: translatedForSignature };
  }

  const candidates = collectTranslationCandidates(roots);
  if (!candidates.length) {
    showTranslationIndicator("");
    return { success: true, translated: translatedForSignature };
  }
  candidates.forEach(({ node, source }) => {
    pendingTextNodes.add(node);
    if (!ORIGINAL_TEXT_NODES.has(node)) {
      ORIGINAL_TEXT_NODES.set(node, source);
    }
  });

  showTranslationIndicator("Adapting…");
  const fallbackNotices = [];
  try {
    for (let offset = 0; offset < candidates.length; offset += TRANSLATION_BATCH_SIZE) {
      if (!translationActive || generation !== translationGeneration) {
        return { success: false, translated: translatedForSignature };
      }

      const batch = candidates.slice(offset, offset + TRANSLATION_BATCH_SIZE);
      const response = await chrome.runtime.sendMessage({
        type: "TRANSLATE_BATCH",
        url: location.href,
        language: settings.language,
        simplifyText: settings.simplifyText,
        items: batch.map(({ node }, index) => ({
          i: index,
          text: ORIGINAL_TEXT_NODES.get(node).trim()
        }))
      });

      if (!response || !response.success || !Array.isArray(response.items)) {
        const detail = response && response.message ? ` ${response.message}` : "";
        throw new Error(`Couldn't translate, try again.${detail}`);
      }

      const translatedByIndex = new Map();
      response.items.forEach((item) => {
        if (item && Number.isInteger(item.i) && typeof item.text === "string" && item.text.trim()) {
          translatedByIndex.set(item.i, item.text.trim());
        }
      });
      const updates = batch.map(({ node, source }, index) => {
        const translatedText = translatedByIndex.get(index);
        if (!translatedText) {
          throw new Error("Couldn't translate, try again. A translation was missing from the batch.");
        }
        const leadingWhitespace = source.match(/^\s*/)[0];
        const trailingWhitespace = source.match(/\s*$/)[0];
        return {
          node,
          original: source,
          translated: `${leadingWhitespace}${translatedText}${trailingWhitespace}`,
          signature: translationSignature
        };
      });

      if (!translationActive || generation !== translationGeneration) {
        return { success: false, translated: translatedForSignature };
      }

      writeTranslatedNodes(updates);
      if (response.fallbackNotice) {
        fallbackNotices.push(response.fallbackNotice);
      }
    }

    if (fallbackNotices.length) {
      showTranslationIndicator(`Fallback used: ${fallbackNotices[0]}`, true);
    } else {
      showTranslationIndicator("");
    }
    return { success: true, translated: translatedForSignature };
  } catch (error) {
    showTranslationIndicator(error.message || "Couldn't translate, try again.", true);
    return { success: false, translated: translatedForSignature, message: error.message };
  } finally {
    candidates.forEach(({ node }) => pendingTextNodes.delete(node));
  }
}

function enqueueTranslationRoots(roots, generation) {
  const run = translationQueue.then(() => processTranslationRoots(roots, generation));
  translationQueue = run.catch((error) => {
    showTranslationIndicator(error.message || "Couldn't translate, try again.", true);
    return { success: false, translated: translatedForSignature, message: error.message };
  });
  return translationQueue;
}

function deactivateTranslation(resetSignature) {
  translationGeneration += 1;
  translationActive = false;
  stopTranslationObserver();
  pendingTextNodes.clear();
  restoreOriginalText();
  showTranslationIndicator("");
  if (resetSignature) {
    translationSignature = "";
    translatedForSignature = 0;
    processedTextNodes = new WeakSet();
  }
}

function configureTranslation() {
  const shouldTranslate = settings.language !== "English" || settings.simplifyText;
  if (!shouldTranslate) {
    deactivateTranslation(true);
    return Promise.resolve({ success: true, translated: 0 });
  }

  const nextSignature = JSON.stringify([settings.language, settings.simplifyText]);
  const wasActive = translationActive;
  const configurationChanged = nextSignature !== translationSignature;
  if (configurationChanged) {
    if (translationSignature) {
      restoreOriginalText();
    }
    translationGeneration += 1;
    translationSignature = nextSignature;
    translatedForSignature = 0;
    processedTextNodes = new WeakSet();
    pendingTextNodes.clear();
  }
  translationActive = true;
  if (!wasActive || configurationChanged) {
    applyCachedTranslations(translationSignature);
  }
  startTranslationObserver();
  return enqueueTranslationRoots([document.body || document.documentElement], translationGeneration);
}

async function prewarmTranslations() {
  let stored;
  try {
    stored = await chrome.storage.sync.get("settings");
  } catch (error) {
    return { success: false, message: `Could not read saved settings: ${error.message}` };
  }

  if (!stored.settings) {
    return { success: false, message: "Save a language or simple-language setting before pre-warming." };
  }
  const savedSettings = normalizeSettings(stored.settings);
  if (savedSettings.language === "English" && !savedSettings.simplifyText) {
    return { success: false, message: "Choose a language or enable Simple language before pre-warming." };
  }

  applySettings(savedSettings);
  const result = await activeTranslationRun;
  if (!result.success) {
    return { success: false, message: result.message || "Translation pre-warming failed." };
  }
  return {
    success: true,
    translated: result.translated,
    message: `Pre-warm complete. ${result.translated} text items are ready.`
  };
}

function showOriginal(keepControl) {
  isAdapted = false;
  deactivateTranslation(false);
  stopFontObserver();
  if (scaleFrame) {
    cancelAnimationFrame(scaleFrame);
    scaleFrame = 0;
  }
  scalingVersion += 1;
  scalingBusy = false;
  scalingPendingRoots = [];
  scalingStack = [];
  scalingNodes = [];
  scalingNodeIndex = -1;

  if (adaptationStyle && adaptationStyle.isConnected) {
    adaptationStyle.remove();
  }
  adaptationStyle = null;
  clearFocusMode();

  ["adaptlyx-high-contrast", "adaptlyx-large-buttons", "adaptlyx-line-spacing", "adaptlyx-dyslexia-font", "adaptlyx-scaled-text", "adaptlyx-focus-mode"]
    .forEach((name) => {
      if (BASE_CLASSES.has(name)) {
        document.documentElement.classList.add(name);
      } else {
        document.documentElement.classList.remove(name);
      }
    });
  restoreRootVariables();
  queueFontWork([document.documentElement], "restore");

  if (!keepControl && controlHost) {
    controlHost.remove();
    controlHost = null;
    controlButton = null;
    translationIndicator = null;
  } else {
    updateControlLabel();
  }
}

function applySettings(input) {
  settings = normalizeSettings(input);
  isAdapted = true;
  ensureAdaptationStyle();
  setAdaptedClasses();
  if (settings.focusMode) {
    configureFocusMode();
  } else {
    clearFocusMode();
  }
  if (settings.fontScale !== 1) {
    queueFullFontScaling();
    startFontObserver();
  } else {
    stopFontObserver();
    queueFullFontScaling();
  }
  createFloatingControl();
  updateControlLabel();
  activeTranslationRun = configureTranslation();
}

function createFloatingControl() {
  if (controlHost || !document.documentElement) {
    return;
  }

  controlHost = document.createElement("div");
  controlHost.id = "adaptlyx-control";
  controlHost.style.setProperty("all", "initial", "important");
  controlHost.style.setProperty("position", "fixed", "important");
  controlHost.style.setProperty("right", "16px", "important");
  controlHost.style.setProperty("bottom", "16px", "important");
  controlHost.style.setProperty("z-index", "2147483647", "important");
  controlHost.style.setProperty("display", "flex", "important");
  controlHost.style.setProperty("flex-direction", "column", "important");
  controlHost.style.setProperty("align-items", "flex-end", "important");
  controlHost.style.setProperty("gap", "6px", "important");

  const shadow = controlHost.attachShadow({ mode: "closed" });
  translationIndicator = document.createElement("span");
  translationIndicator.style.cssText = [
    "display: none",
    "max-width: 380px",
    "padding: 7px 10px",
    "border: 1px solid #d5d9e2",
    "border-radius: 8px",
    "background: #fff",
    "color: #202735",
    "box-shadow: 0 2px 9px rgba(0,0,0,.18)",
    "font: 12px/1.4 Arial, sans-serif",
    "white-space: normal"
  ].join(";");
  controlButton = document.createElement("button");
  controlButton.type = "button";
  controlButton.style.cssText = [
    "all: initial",
    "display: block",
    "padding: 8px 12px",
    "border: 0",
    "border-radius: 999px",
    "background: #4038c9",
    "color: #fff",
    "box-shadow: 0 3px 14px rgba(0,0,0,.28)",
    "font: 600 12px/1.2 Arial, sans-serif",
    "cursor: pointer",
    "white-space: nowrap"
  ].join(";");
  controlButton.addEventListener("click", () => {
    if (isAdapted) {
      showOriginal(true);
    } else {
      applySettings(settings);
    }
  });
  shadow.appendChild(translationIndicator);
  shadow.appendChild(controlButton);
  document.documentElement.appendChild(controlHost);
  updateControlLabel();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = typeof message === "string" ? message : message && message.type;
  if (type === "APPLY_SETTINGS") {
    applySettings(message.settings);
  } else if (type === "RESET") {
    showOriginal(false);
  } else if (type === "PREWARM_TRANSLATION") {
    prewarmTranslations()
      .then(sendResponse)
      .catch((error) => {
        sendResponse({ success: false, message: error.message || "Translation pre-warming failed." });
      });
    return true;
  }
});

createFloatingControl();
chrome.storage.sync.get("settings").then(({ settings: savedSettings }) => {
  if (savedSettings) {
    applySettings(savedSettings);
  }
}).catch((error) => {
  console.error("Adaptlyx could not load saved settings:", error);
});
