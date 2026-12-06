import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response } from "express";
import { GoogleGenAI, ThinkingLevel, Type, type Schema } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = "0.0.0.0";
const MODEL_NAME = "gemini-4-hydrogen";
const FALLBACK_MODEL_NAME = "gemini-3.1-flash-lite";
const ALLOWED_LANGUAGES = ["English", "Hindi", "Marathi"];
const MAX_TRANSLATION_BATCH_SIZE = 40;

interface AdaptlyxSettings {
  fontScale: number;
  highContrast: boolean;
  largeButtons: boolean;
  focusMode: boolean;
  language: string;
  simplifyText: boolean;
  lineSpacing: number;
  dyslexiaFont: boolean;
}

interface TranslationItem {
  i: number;
  text: string;
}

const DEFAULT_SETTINGS: AdaptlyxSettings = {
  fontScale: 1,
  highContrast: false,
  largeButtons: false,
  focusMode: false,
  language: "English",
  simplifyText: false,
  lineSpacing: 1,
  dyslexiaFont: false,
};

const SETTINGS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    fontScale: { type: Type.NUMBER },
    highContrast: { type: Type.BOOLEAN },
    largeButtons: { type: Type.BOOLEAN },
    focusMode: { type: Type.BOOLEAN },
    language: { type: Type.STRING, enum: ALLOWED_LANGUAGES },
    simplifyText: { type: Type.BOOLEAN },
    lineSpacing: { type: Type.NUMBER },
    dyslexiaFont: { type: Type.BOOLEAN },
  },
  required: [
    "fontScale",
    "highContrast",
    "largeButtons",
    "focusMode",
    "language",
    "simplifyText",
    "lineSpacing",
    "dyslexiaFont",
  ],
};

const TRANSLATION_SCHEMA: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      i: { type: Type.INTEGER },
      text: { type: Type.STRING },
    },
    required: ["i", "text"],
  },
};

const SYSTEM_INSTRUCTION =
  "You convert a user's description of their difficulties using websites into a JSON settings object. Only output JSON matching the schema. Be generous: if the user says they cannot read small text, set fontScale to at least 1.5. If they mention a language, set it. If they say they are confused or not comfortable, set simplifyText and focusMode to true. Merge with currentSettings; do not reset values the user did not mention.";

class AdaptlyxRequestError extends Error {
  code: string;
  status: number;
  model?: string;

  constructor(code: string, message: string, status = 500, model?: string) {
    super(message);
    this.code = code;
    this.status = status;
    this.model = model;
  }
}

function normalizeSettings(candidate: unknown, fallback: AdaptlyxSettings): AdaptlyxSettings {
  const input =
    candidate && typeof candidate === "object" && !Array.isArray(candidate)
      ? (candidate as Record<string, unknown>)
      : {};

  function numberSetting(name: "fontScale" | "lineSpacing", minimum: number, maximum: number): number {
    const value = input[name];
    if (typeof value !== "number" || !Number.isFinite(value)) {
      return fallback[name];
    }
    return Math.min(maximum, Math.max(minimum, value));
  }

  function booleanSetting(
    name: "highContrast" | "largeButtons" | "focusMode" | "simplifyText" | "dyslexiaFont"
  ): boolean {
    return typeof input[name] === "boolean" ? (input[name] as boolean) : fallback[name];
  }

  return {
    fontScale: numberSetting("fontScale", 1, 2),
    highContrast: booleanSetting("highContrast"),
    largeButtons: booleanSetting("largeButtons"),
    focusMode: booleanSetting("focusMode"),
    language:
      typeof input.language === "string" && ALLOWED_LANGUAGES.includes(input.language)
        ? input.language
        : fallback.language,
    simplifyText: booleanSetting("simplifyText"),
    lineSpacing: numberSetting("lineSpacing", 1, 2),
    dyslexiaFont: booleanSetting("dyslexiaFont"),
  };
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AdaptlyxRequestError(
      "MISSING_API_KEY",
      "Gemini API key is not configured on the server. Check Settings > Secrets.",
      500
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function requestJsonWithModel(
  ai: GoogleGenAI,
  modelName: string,
  systemInstruction: string,
  userText: string,
  responseSchema: Schema
): Promise<unknown> {
  let response;
  try {
    response = await ai.models.generateContent({
      model: modelName,
      contents: userText,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
      },
    });
  } catch (err) {
    const status =
      err && typeof err === "object" && "status" in err && typeof err.status === "number"
        ? err.status
        : 502;
    const message = err instanceof Error ? err.message : "Failed to reach Gemini.";
    throw new AdaptlyxRequestError("API_ERROR", `${modelName}: ${message}`, status, modelName);
  }

  const responseText = (response.text ?? "").trim();
  if (!responseText) {
    throw new AdaptlyxRequestError(
      "INVALID_RESPONSE",
      `Gemini did not return data from ${modelName}. Try rephrasing your request.`,
      502,
      modelName
    );
  }

  try {
    return JSON.parse(responseText);
  } catch {
    throw new AdaptlyxRequestError(
      "INVALID_JSON",
      `Gemini returned data in an unreadable format from ${modelName}. Please try again.`,
      502,
      modelName
    );
  }
}

async function requestWithFallback(
  systemInstruction: string,
  userText: string,
  responseSchema: Schema
): Promise<{ result: unknown; fallbackNotice: string }> {
  const ai = getAiClient();
  try {
    const result = await requestJsonWithModel(
      ai,
      MODEL_NAME,
      systemInstruction,
      userText,
      responseSchema
    );
    return { result, fallbackNotice: "" };
  } catch (primaryError) {
    if (!(primaryError instanceof AdaptlyxRequestError)) {
      throw primaryError;
    }

    try {
      const result = await requestJsonWithModel(
        ai,
        FALLBACK_MODEL_NAME,
        systemInstruction,
        userText,
        responseSchema
      );
      return {
        result,
        fallbackNotice: `${primaryError.message}; used fallback ${FALLBACK_MODEL_NAME}.`,
      };
    } catch (fallbackError) {
      if (!(fallbackError instanceof AdaptlyxRequestError)) {
        throw fallbackError;
      }
      throw new AdaptlyxRequestError(
        "MODEL_FALLBACK_FAILED",
        `Primary model failed: ${primaryError.message}. Fallback failed: ${fallbackError.message}.`,
        fallbackError.status || primaryError.status
      );
    }
  }
}

function validateTranslationResults(
  result: unknown,
  requestedItems: TranslationItem[]
): Map<number, string> {
  if (!Array.isArray(result)) {
    throw new AdaptlyxRequestError(
      "INVALID_TRANSLATION",
      "Gemini returned translations in an unreadable format.",
      502
    );
  }

  const byIndex = new Map<number, string>();
  result.forEach((item) => {
    if (
      item &&
      typeof item === "object" &&
      Number.isInteger((item as { i?: unknown }).i) &&
      typeof (item as { text?: unknown }).text === "string" &&
      ((item as { text: string }).text.trim().length > 0)
    ) {
      byIndex.set((item as { i: number }).i, (item as { text: string }).text);
    }
  });

  const translations = new Map<number, string>();
  requestedItems.forEach((item) => {
    const translation = byIndex.get(item.i);
    if (!translation) {
      throw new AdaptlyxRequestError(
        "INVALID_TRANSLATION",
        "Gemini did not return every translation in the batch.",
        502
      );
    }
    translations.set(item.i, translation);
  });

  return translations;
}

const app = express();
app.use(express.json({ limit: "1mb" }));

app.post("/api/nl-request", async (req: Request, res: Response) => {
  try {
    const body = req.body as { userText?: unknown; currentSettings?: unknown };
    const userText = typeof body?.userText === "string" ? body.userText.trim() : "";
    if (!userText) {
      throw new AdaptlyxRequestError(
        "EMPTY_REQUEST",
        "Describe what you would like changed first.",
        400
      );
    }

    const currentSettings = normalizeSettings(body?.currentSettings, DEFAULT_SETTINGS);
    const prompt = `currentSettings: ${JSON.stringify(currentSettings)}\n\nUser request: ${userText}`;
    const request = await requestWithFallback(SYSTEM_INSTRUCTION, prompt, SETTINGS_SCHEMA);

    if (!request.result || typeof request.result !== "object" || Array.isArray(request.result)) {
      throw new AdaptlyxRequestError(
        "INVALID_JSON",
        "Gemini returned settings in an unreadable format.",
        502
      );
    }

    res.json({
      success: true,
      settings: normalizeSettings(request.result, currentSettings),
      fallbackNotice: request.fallbackNotice,
    });
  } catch (error) {
    if (error instanceof AdaptlyxRequestError) {
      res.status(error.status).json({
        success: false,
        code: error.code,
        status: error.status,
        message: error.message,
      });
      return;
    }
    res.status(500).json({
      success: false,
      code: "UNKNOWN_ERROR",
      message: "Adaptlyx could not complete this request.",
    });
  }
});

app.post("/api/translate-batch", async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      language?: unknown;
      simplifyText?: unknown;
      items?: unknown;
    };

    if (typeof body?.language !== "string" || !ALLOWED_LANGUAGES.includes(body.language)) {
      throw new AdaptlyxRequestError(
        "INVALID_LANGUAGE",
        "Choose English, Hindi, or Marathi.",
        400
      );
    }

    if (!Array.isArray(body.items) || body.items.length > MAX_TRANSLATION_BATCH_SIZE) {
      throw new AdaptlyxRequestError(
        "INVALID_BATCH",
        `Translation batches must contain between 1 and ${MAX_TRANSLATION_BATCH_SIZE} items.`,
        400
      );
    }

    const items: TranslationItem[] = body.items
      .filter(
        (item): item is TranslationItem =>
          Boolean(item) &&
          typeof item === "object" &&
          Number.isInteger((item as { i?: unknown }).i) &&
          typeof (item as { text?: unknown }).text === "string" &&
          (item as { text: string }).text.trim().length >= 3
      )
      .map((item) => ({ i: item.i, text: item.text }));

    if (!items.length) {
      res.json({ success: true, items: [], fallbackNotice: "" });
      return;
    }

    if (new Set(items.map((item) => item.i)).size !== items.length) {
      throw new AdaptlyxRequestError(
        "INVALID_BATCH",
        "Translation batch item IDs must be unique.",
        400
      );
    }

    const language = body.language;
    const simplifyText = body.simplifyText === true;
    const systemInstruction = `Rewrite each item in simple, everyday ${language} that a person with low literacy can understand. Keep meaning, numbers, names, dates, and medical or legal facts exact. Return only a JSON array of objects with the same integer i and translated text. Do not add, remove, combine, or reorder items.`;
    const prompt = `language: ${language}\nsimplifyText: ${simplifyText}\nitems: ${JSON.stringify(items)}`;

    const request = await requestWithFallback(systemInstruction, prompt, TRANSLATION_SCHEMA);
    const batchTranslations = validateTranslationResults(request.result, items);

    res.json({
      success: true,
      items: items.map((item) => ({ i: item.i, text: batchTranslations.get(item.i) ?? item.text })),
      fallbackNotice: request.fallbackNotice,
    });
  } catch (error) {
    if (error instanceof AdaptlyxRequestError) {
      res.status(error.status).json({
        success: false,
        code: error.code,
        status: error.status,
        message: error.message,
      });
      return;
    }
    res.status(500).json({
      success: false,
      code: "UNKNOWN_ERROR",
      message: "Adaptlyx could not complete this translation request.",
    });
  }
});

const BLOCKED_STATIC_PATHS = new Set([
  "/server.ts",
  "/package.json",
  "/package-lock.json",
  "/tsconfig.json",
  "/metadata.json",
  "/.env",
  "/.env.example",
]);

app.use((req, res, next) => {
  if (BLOCKED_STATIC_PATHS.has(req.path)) {
    res.status(404).end();
    return;
  }
  next();
});

function serveHtmlWithInjection(
  filePath: string,
  targetPattern: string,
  replacement: string,
  res: Response
): void {
  const html = fs.readFileSync(filePath, "utf8");
  const modified = html.includes(targetPattern)
    ? html.replace(targetPattern, replacement)
    : html;
  res.type("html").send(modified);
}

app.get("/popup.html", (_req, res) => {
  serveHtmlWithInjection(
    path.join(__dirname, "popup.html"),
    '<script src="popup.js"></script>',
    '<script src="/chrome-shim.js"></script>\n    <script src="popup.js"></script>',
    res
  );
});

app.get("/voice.html", (_req, res) => {
  serveHtmlWithInjection(
    path.join(__dirname, "voice.html"),
    '<script src="voice.js" defer></script>',
    '<script src="/chrome-shim.js"></script>\n    <script src="voice.js" defer></script>',
    res
  );
});

app.get("/options.html", (_req, res) => {
  serveHtmlWithInjection(
    path.join(__dirname, "options.html"),
    '<script src="options.js"></script>',
    '<script src="/chrome-shim.js"></script>\n    <script src="options.js"></script>',
    res
  );
});

app.get("/demo/hospital.html", (_req, res) => {
  serveHtmlWithInjection(
    path.join(__dirname, "demo", "hospital.html"),
    "</body>",
    '    <link rel="stylesheet" href="/content.css">\n    <script src="/chrome-shim.js"></script>\n    <script src="/content.js"></script>\n  </body>',
    res
  );
});

app.use(express.static(__dirname, { dotfiles: "ignore" }));

app.listen(PORT, HOST, () => {
  console.log(`Adaptlyx preview server running at http://${HOST}:${PORT}`);
});
