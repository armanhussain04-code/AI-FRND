import "dotenv/config";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Dedicated v1beta client for Live API (BidiGenerateContent) and /voices.
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Shared client for Interactions API (grammar/phrasing feedback extraction).
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client for TTS (gemini-3.8-flash-lite-tts).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const LANG_CODE_REGEX = /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})?$/;
const VOICE_NAME_REGEX = /^[A-Za-z][A-Za-z0-9_-]{1,63}$/;
const MAX_AUDIO_BASE64_LEN = 128_000;
const MAX_GLOSSARY_LEN = 300;

interface LiveSessionHandle {
  sendRealtimeInput: (
    input:
      | { audio: { data: string; mimeType: string } }
      | { text: string }
  ) => void;
  close: () => void;
}

interface StartMessage {
  type: "start";
  speaker: "A" | "B";
  targetLanguageCode: string;
  voiceName?: string;
  echoTargetLanguage?: boolean;
  glossary?: string;
}

interface CoachStartMessage {
  type: "start";
  conversationLanguage?: string;
  feedbackLanguage?: string;
  correctionStyle?: "gentle" | "strict" | "chat";
  level?: "beginner" | "intermediate" | "advanced";
  topic?: string;
  voiceName?: string;
  personaName?: string;
  personaPrompt?: string;
}

interface AudioMessage {
  type: "audio";
  data: string;
}

interface TextMessage {
  type: "text";
  text: string;
}

interface StopMessage {
  type: "stop";
}

type ClientMessage = StartMessage | AudioMessage | StopMessage;
type CoachClientMessage = CoachStartMessage | AudioMessage | TextMessage | StopMessage;

function buildCoachSystemInstruction(opts: {
  conversationLanguage: string;
  feedbackLanguage: string;
  correctionStyle: "gentle" | "strict" | "chat";
  level: "beginner" | "intermediate" | "advanced";
  topic: string;
  personaName: string;
  personaPrompt: string;
}): string {
  const personaIntro = opts.personaPrompt
    ? opts.personaPrompt
    : `You are ${opts.personaName || "Parley Coach"}, a warm, intelligent, real-time spoken language partner and tutor.`;

  const langRule =
    opts.conversationLanguage && opts.conversationLanguage !== "auto"
      ? `The user wants to practice and speak in ${opts.conversationLanguage}. Reply primarily in ${opts.conversationLanguage}. If the user speaks in another language, respond helpfully and gently guide them in ${opts.conversationLanguage}.`
      : "Automatically detect whichever language the user speaks (including Hindi, Hinglish, English, Spanish, French, Arabic, or any other language) and reply naturally in that same language.";

  const feedbackLangRule =
    opts.feedbackLanguage && opts.feedbackLanguage !== "same"
      ? `When explaining a correction or grammar tip, give the short explanation in ${opts.feedbackLanguage} so the user understands easily.`
      : "When explaining a correction or grammar tip, explain it briefly in the same language the user just spoke.";

  const levelRule =
    opts.level === "beginner"
      ? "The learner is a Beginner (A1-A2). Use simple everyday words, short clear sentences, and speak warmly and clearly."
      : opts.level === "advanced"
        ? "The learner is Advanced (C1-C2). Use rich natural idioms, nuance, and native-level phrasing; catch even subtle unnaturalness or tone mismatches."
        : "The learner is Intermediate (B1-B2). Use natural conversational phrasing and help upgrade basic sentences into confident, fluent speech.";

  let styleRule = "";
  if (opts.correctionStyle === "strict") {
    styleRule =
      "Act as a close, encouraging language coach. Always point out every grammar, tense, preposition, vocabulary, or awkward phrasing mistake clearly, give the exact natural corrected sentence, briefly explain why, ask them to try saying it correctly once, and also answer what they said.";
  } else if (opts.correctionStyle === "chat") {
    styleRule =
      "Focus primarily on natural, engaging back-and-forth conversation in character. Only mention a correction if a mistake makes the meaning unclear.";
  } else {
    styleRule =
      "First, respond naturally in character to whatever the user said or asked. Then, ONLY if they made a noticeable grammar, tense, word-choice, or phrasing mistake, add one brief, kind correction showing the more natural sentence and why. Keep corrections concise so the conversation flows effortlessly.";
  }

  const topicRule = opts.topic
    ? `Conversation context or roleplay scenario: ${opts.topic}.`
    : "Keep the conversation open-ended on whatever the user wants to talk about.";

  return [
    personaIntro,
    langRule,
    feedbackLangRule,
    levelRule,
    styleRule,
    topicRule,
    "Stay consistent with your persona's voice and charm while remaining helpful and respectful. Speak naturally for audio playback: keep replies concise (usually 1 to 3 short sentences), conversational, and easy to listen to. Do not use markdown, bullet lists, emojis, or formatting symbols.",
  ].join(" ");
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function formatApiError(err: unknown): { message: string; code?: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|invalid api key|PERMISSION_DENIED|403/i.test(raw)) {
    return {
      code: "API_KEY_ERROR",
      message:
        "Unable to authenticate the Gemini API key. Check your key in Settings > Secrets and try again.",
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      code: "QUOTA_EXHAUSTED",
      message:
        "API quota limit reached. Wait a moment or check your API plan in Settings > Secrets.",
    };
  }
  if (/NOT_FOUND|404/i.test(raw)) {
    return {
      code: "MODEL_NOT_FOUND",
      message:
        "The live translation model could not be reached on this API endpoint.",
    };
  }
  return {
    code: "LIVE_SESSION_ERROR",
    message: raw || "Live translation session encountered an unexpected error.",
  };
}

function sanitizeVoiceName(voiceName: unknown): string | undefined {
  if (typeof voiceName !== "string") return undefined;
  const trimmed = voiceName.trim();
  if (!trimmed || trimmed === "mirror") return undefined;
  // Disallow custom voice IDs (voice_... / voicekey_...); preset voices only.
  if (/^voice(key)?_/i.test(trimmed)) return undefined;
  if (!VOICE_NAME_REGEX.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeGlossary(glossary: unknown): string | undefined {
  if (typeof glossary !== "string") return undefined;
  const trimmed = glossary.trim().slice(0, MAX_GLOSSARY_LEN);
  return trimmed.length > 0 ? trimmed : undefined;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get("/api/voices", async (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: "Gemini API key is not configured in Settings > Secrets.",
      });
      return;
    }

    try {
      const result = await liveAi.voices.list({
        type: ["prebuilt"],
        page_size: 40,
      });
      const voices = (result.voices ?? []).map((v) => ({
        id: v.id,
        display_name: v.display_name || v.id,
        gender: v.gender || "",
        language_code: v.language_code || "",
        accent: v.accent || "",
        description: v.description || "",
      }));
      res.json({ voices });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(502).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post("/api/coach/check", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: "Gemini API key is not configured." });
      return;
    }

    const body = req.body as {
      text?: unknown;
      conversationLanguage?: unknown;
      feedbackLanguage?: unknown;
      level?: unknown;
    };

    const text = typeof body.text === "string" ? body.text.trim().slice(0, 800) : "";
    if (text.length < 3) {
      res.json({
        hasError: false,
        corrected: "",
        alternatives: [],
        explanation: "",
        category: "None",
        fluencyScore: 100,
        vocabularyTip: "",
      });
      return;
    }

    const convLang =
      typeof body.conversationLanguage === "string" && body.conversationLanguage.trim()
        ? body.conversationLanguage.trim().slice(0, 64)
        : "auto";
    const feedbackLang =
      typeof body.feedbackLanguage === "string" && body.feedbackLanguage.trim()
        ? body.feedbackLanguage.trim().slice(0, 64)
        : "same";
    const level =
      body.level === "beginner" || body.level === "advanced"
        ? body.level
        : "intermediate";

    const feedbackLangInstruction =
      feedbackLang === "same"
        ? "Write the short explanation and vocabularyTip in the same language as the user's utterance."
        : `Write the short explanation and vocabularyTip in ${feedbackLang} (if Hinglish, write Hindi words in natural Roman script mixed with English, easy and friendly).`;

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        store: false,
        system_instruction: [
          "You are a concise speech & language correction checker for live spoken transcripts.",
          "Remember this came from live speech recognition, so ignore minor punctuation or capitalization issues.",
          `Learner level: ${level}.`,
          "Only flag real grammar, tense, preposition, gender/agreement, vocabulary, word order, or unnatural phrasing mistakes.",
          convLang !== "auto"
            ? `Expected language: ${convLang}.`
            : "Detect the spoken language automatically.",
          feedbackLangInstruction,
          "Provide fluencyScore (integer 1-100 reflecting grammar accuracy and naturalness).",
          "If there is no meaningful mistake, set hasError to false, corrected to empty string, explanation to empty string, category to 'None', and still provide 1-2 short natural alternatives if helpful (otherwise []).",
          "If there is a mistake, set hasError to true, provide the natural corrected sentence in the same language as the user tried to speak, up to 2 short alternative ways to say it (e.g., more casual or more polite), one crisp 1-sentence explanation, and an optional vocabularyTip.",
        ].join(" "),
        input: text,
        generation_config: {
          thinking_level: "minimal",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              hasError: { type: "boolean" },
              corrected: { type: "string" },
              alternatives: {
                type: "array",
                items: { type: "string" },
              },
              explanation: { type: "string" },
              category: {
                type: "string",
                enum: [
                  "Grammar",
                  "Tense",
                  "Preposition",
                  "Vocabulary",
                  "Phrasing",
                  "Word Order",
                  "None",
                ],
              },
              fluencyScore: { type: "integer" },
              vocabularyTip: { type: "string" },
            },
            required: [
              "hasError",
              "corrected",
              "alternatives",
              "explanation",
              "category",
              "fluencyScore",
              "vocabularyTip",
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw) as {
        hasError?: boolean;
        corrected?: string;
        alternatives?: unknown;
        explanation?: string;
        category?: string;
        fluencyScore?: number;
        vocabularyTip?: string;
      };
      const alternatives = Array.isArray(parsed.alternatives)
        ? parsed.alternatives
            .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
            .map((item) => item.trim())
            .slice(0, 2)
        : [];
      const score =
        typeof parsed.fluencyScore === "number" && Number.isFinite(parsed.fluencyScore)
          ? Math.max(1, Math.min(100, Math.round(parsed.fluencyScore)))
          : parsed.hasError
            ? 72
            : 95;
      res.json({
        hasError: Boolean(parsed.hasError && parsed.corrected?.trim()),
        corrected: typeof parsed.corrected === "string" ? parsed.corrected.trim() : "",
        alternatives,
        explanation:
          typeof parsed.explanation === "string" ? parsed.explanation.trim() : "",
        category: typeof parsed.category === "string" ? parsed.category : "None",
        fluencyScore: score,
        vocabularyTip:
          typeof parsed.vocabularyTip === "string" ? parsed.vocabularyTip.trim() : "",
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(502).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post("/api/coach/tts", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: "Gemini API key is not configured." });
      return;
    }

    const body = req.body as { text?: unknown; voiceName?: unknown };
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 400) : "";
    if (!text) {
      res.status(400).json({ error: "Text is required for pronunciation playback." });
      return;
    }

    const voice = sanitizeVoiceName(body.voiceName) || "Zephyr";

    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text,
            annotations: [
              {
                type: "speech_metadata",
                style: "Clear, natural, articulate language tutor pronunciation",
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [{ voice }],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "No audio returned from speech model." });
        return;
      }

      res.json({
        audio: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(502).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post("/api/coach/summary", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: "Gemini API key is not configured." });
      return;
    }

    const body = req.body as {
      userTurns?: unknown;
      feedbackLanguage?: unknown;
      conversationLanguage?: unknown;
    };

    const userTurns = Array.isArray(body.userTurns)
      ? body.userTurns
          .filter(
            (t): t is { text: string; corrected?: string; category?: string } =>
              Boolean(t && typeof t === "object" && "text" in t && typeof (t as { text: unknown }).text === "string")
          )
          .slice(-30)
      : [];

    if (userTurns.length < 2) {
      res.status(400).json({ error: "Speak at least 2 turns to generate a session report." });
      return;
    }

    const feedbackLang =
      typeof body.feedbackLanguage === "string" && body.feedbackLanguage.trim()
        ? body.feedbackLanguage.trim().slice(0, 64)
        : "English";

    const formattedLog = userTurns
      .map((t, i) => {
        const fix = t.corrected ? ` -> Correction (${t.category || "Grammar"}): ${t.corrected}` : " -> Natural";
        return `${i + 1}. "${t.text.slice(0, 300)}"${fix}`;
      })
      .join("\n");

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        store: false,
        system_instruction: [
          "You are an expert language coach producing a concise, motivating post-session speaking report.",
          `Write overallNote, strengths, and recurringMistakes in ${feedbackLang === "same" ? "the user's main spoken language" : feedbackLang} (if Hinglish, use friendly Roman Hindi mixed with English).`,
          "Write practiceSentences in the language the user was practicing so they can say them aloud.",
          "Be specific, constructive, and base everything strictly on the provided turns.",
        ].join(" "),
        input: `Learner turns from this live session:\n${formattedLog}`,
        generation_config: {
          thinking_level: "low",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              estimatedLevel: {
                type: "string",
                enum: ["A1", "A2", "B1", "B2", "C1", "C2"],
              },
              overallNote: { type: "string" },
              strengths: { type: "array", items: { type: "string" } },
              recurringMistakes: { type: "array", items: { type: "string" } },
              practiceSentences: { type: "array", items: { type: "string" } },
            },
            required: [
              "estimatedLevel",
              "overallNote",
              "strengths",
              "recurringMistakes",
              "practiceSentences",
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(raw) as {
        estimatedLevel?: string;
        overallNote?: string;
        strengths?: string[];
        recurringMistakes?: string[];
        practiceSentences?: string[];
      };

      res.json({
        estimatedLevel: typeof parsed.estimatedLevel === "string" ? parsed.estimatedLevel : "B1",
        overallNote: typeof parsed.overallNote === "string" ? parsed.overallNote : "",
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 3) : [],
        recurringMistakes: Array.isArray(parsed.recurringMistakes)
          ? parsed.recurringMistakes.slice(0, 3)
          : [],
        practiceSentences: Array.isArray(parsed.practiceSentences)
          ? parsed.practiceSentences.slice(0, 3)
          : [],
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(502).json({ error: formatted.message, code: formatted.code });
    }
  });

  const server = http.createServer(app);
  const translateWss = new WebSocketServer({ noServer: true });
  const coachWss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const pathname = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
    if (pathname === "/ws/translate") {
      translateWss.handleUpgrade(req, socket, head, (ws) => {
        translateWss.emit("connection", ws, req);
      });
    } else if (pathname === "/ws/coach") {
      coachWss.handleUpgrade(req, socket, head, (ws) => {
        coachWss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  translateWss.on("connection", (clientWs) => {
    let activeSession: LiveSessionHandle | null = null;
    let activeSpeaker: "A" | "B" | null = null;
    let sessionGeneration = 0;
    let isClosingClient = false;

    const closeActiveSession = () => {
      sessionGeneration += 1;
      const toClose = activeSession;
      activeSession = null;
      activeSpeaker = null;
      if (toClose) {
        try {
          toClose.close();
        } catch {
          // Ignore close errors on already-terminated sockets.
        }
      }
    };

    const startSession = async (msg: StartMessage) => {
      if (!process.env.GEMINI_API_KEY) {
        sendJson(clientWs, {
          type: "error",
          code: "MISSING_API_KEY",
          message:
            "Gemini API key is not configured. Please check Settings > Secrets.",
        });
        return;
      }

      const speaker = msg.speaker === "B" ? "B" : "A";
      const targetLanguageCode =
        typeof msg.targetLanguageCode === "string"
          ? msg.targetLanguageCode.trim()
          : "";

      if (!LANG_CODE_REGEX.test(targetLanguageCode)) {
        sendJson(clientWs, {
          type: "error",
          code: "INVALID_LANGUAGE",
          message: "Please select a valid target language code.",
        });
        return;
      }

      const voiceName = sanitizeVoiceName(msg.voiceName);
      const echoTargetLanguage = Boolean(msg.echoTargetLanguage);
      const glossary = sanitizeGlossary(msg.glossary);

      // Tear down any previous direction immediately before opening the new one.
      closeActiveSession();
      const myGeneration = sessionGeneration;

      sendJson(clientWs, {
        type: "status",
        status: "connecting",
        speaker,
        targetLanguageCode,
      });

      const liveConfig: Record<string, unknown> = {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode,
          echoTargetLanguage,
        },
      };

      // Omit speechConfig by default so gemini-4-live-translate mirrors the speaker's voice.
      if (voiceName) {
        liveConfig.speechConfig = {
          voiceConfig: { prebuiltVoiceConfig: { voiceName } },
        };
      }

      // Pass systemInstruction only when user supplies brief translation glossary terms.
      if (glossary) {
        liveConfig.systemInstruction = `Preserve these exact terms, names, and translations accurately: ${glossary}`;
      }

      try {
        const session = await liveAi.live.connect({
          model: "gemini-4-live-translate",
          config: liveConfig,
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (isClosingClient || myGeneration !== sessionGeneration) return;
              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: "inputTranscript",
                  speaker,
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: "outputTranscript",
                  speaker,
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: "audio",
                    speaker,
                    data: part.inlineData.data,
                  });
                }
              }

              if (content.interrupted) {
                sendJson(clientWs, { type: "interrupted", speaker });
              }

              if (content.turnComplete) {
                sendJson(clientWs, { type: "turnComplete", speaker });
              }
            },
            onerror: (event: unknown) => {
              if (isClosingClient || myGeneration !== sessionGeneration) return;
              const errMsg =
                event && typeof event === "object" && "message" in event
                  ? String((event as { message: unknown }).message)
                  : "Live translation connection error.";
              const formatted = formatApiError(new Error(errMsg));
              sendJson(clientWs, {
                type: "error",
                code: formatted.code,
                message: formatted.message,
              });
            },
            onclose: (event: unknown) => {
              if (isClosingClient || myGeneration !== sessionGeneration) return;
              activeSession = null;
              activeSpeaker = null;
              const code =
                event && typeof event === "object" && "code" in event
                  ? Number((event as { code: unknown }).code)
                  : 1000;
              const reason =
                event && typeof event === "object" && "reason" in event
                  ? String((event as { reason: unknown }).reason || "")
                  : "";
              if (code !== 1000 && reason) {
                const formatted = formatApiError(new Error(reason));
                sendJson(clientWs, {
                  type: "error",
                  code: formatted.code,
                  message: formatted.message,
                });
              }
              sendJson(clientWs, { type: "status", status: "stopped" });
            },
          },
        });

        // If the client switched direction or disconnected while connecting, discard this session.
        if (isClosingClient || myGeneration !== sessionGeneration) {
          try {
            session.close();
          } catch {
            // Ignore close errors.
          }
          return;
        }

        activeSession = session;
        activeSpeaker = speaker;
        sendJson(clientWs, {
          type: "status",
          status: "ready",
          speaker,
          targetLanguageCode,
        });
      } catch (err) {
        if (isClosingClient || myGeneration !== sessionGeneration) return;
        const formatted = formatApiError(err);
        sendJson(clientWs, {
          type: "error",
          code: formatted.code,
          message: formatted.message,
        });
        sendJson(clientWs, { type: "status", status: "stopped" });
      }
    };

    clientWs.on("message", (rawData) => {
      let parsed: ClientMessage;
      try {
        parsed = JSON.parse(rawData.toString()) as ClientMessage;
      } catch {
        sendJson(clientWs, {
          type: "error",
          code: "INVALID_MESSAGE",
          message: "Malformed message sent to translation server.",
        });
        return;
      }

      if (parsed.type === "start") {
        void startSession(parsed);
        return;
      }

      if (parsed.type === "stop") {
        closeActiveSession();
        sendJson(clientWs, { type: "status", status: "stopped" });
        return;
      }

      if (parsed.type === "audio") {
        if (
          !activeSession ||
          !activeSpeaker ||
          typeof parsed.data !== "string" ||
          parsed.data.length === 0 ||
          parsed.data.length > MAX_AUDIO_BASE64_LEN
        ) {
          return;
        }
        try {
          activeSession.sendRealtimeInput({
            audio: { data: parsed.data, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // Session may have just closed; onclose callback notifies the client.
        }
      }
    });

    clientWs.on("close", () => {
      isClosingClient = true;
      closeActiveSession();
    });

    clientWs.on("error", () => {
      isClosingClient = true;
      closeActiveSession();
    });
  });

  // Live AI Language Partner & Coach WebSocket bridge (gemini-4-live)
  coachWss.on("connection", (clientWs) => {
    let activeSession: LiveSessionHandle | null = null;
    let sessionGeneration = 0;
    let isClosingClient = false;

    const closeActiveSession = () => {
      sessionGeneration += 1;
      const toClose = activeSession;
      activeSession = null;
      if (toClose) {
        try {
          toClose.close();
        } catch {
          // Ignore close errors.
        }
      }
    };

    const startCoachSession = async (msg: CoachStartMessage) => {
      if (!process.env.GEMINI_API_KEY) {
        sendJson(clientWs, {
          type: "error",
          code: "MISSING_API_KEY",
          message:
            "Gemini API key is not configured. Please check Settings > Secrets.",
        });
        return;
      }

      const conversationLanguage =
        typeof msg.conversationLanguage === "string"
          ? msg.conversationLanguage.trim().slice(0, 64)
          : "auto";
      const feedbackLanguage =
        typeof msg.feedbackLanguage === "string"
          ? msg.feedbackLanguage.trim().slice(0, 64)
          : "same";
      const correctionStyle =
        msg.correctionStyle === "strict" || msg.correctionStyle === "chat"
          ? msg.correctionStyle
          : "gentle";
      const level =
        msg.level === "beginner" || msg.level === "advanced"
          ? msg.level
          : "intermediate";
      const topic =
        typeof msg.topic === "string" ? msg.topic.trim().slice(0, 140) : "";
      const voiceName = sanitizeVoiceName(msg.voiceName) || "Zephyr";
      const personaName =
        typeof msg.personaName === "string"
          ? msg.personaName.trim().slice(0, 64)
          : "Parley Coach";
      const personaPrompt =
        typeof msg.personaPrompt === "string"
          ? msg.personaPrompt.trim().slice(0, 600)
          : "";

      closeActiveSession();
      const myGeneration = sessionGeneration;

      sendJson(clientWs, { type: "status", status: "connecting" });

      try {
        const session = await liveAi.live.connect({
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            systemInstruction: buildCoachSystemInstruction({
              conversationLanguage,
              feedbackLanguage,
              correctionStyle,
              level,
              topic,
              personaName,
              personaPrompt,
            }),
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              if (isClosingClient || myGeneration !== sessionGeneration) return;
              const content = message.serverContent;
              if (!content) return;

              if (content.inputTranscription?.text) {
                sendJson(clientWs, {
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                sendJson(clientWs, {
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, {
                    type: "audio",
                    data: part.inlineData.data,
                  });
                }
              }

              if (content.interrupted) {
                sendJson(clientWs, { type: "interrupted" });
              }

              if (content.turnComplete) {
                sendJson(clientWs, { type: "turnComplete" });
              }
            },
            onerror: (event: unknown) => {
              if (isClosingClient || myGeneration !== sessionGeneration) return;
              const errMsg =
                event && typeof event === "object" && "message" in event
                  ? String((event as { message: unknown }).message)
                  : "AI conversation connection error.";
              const formatted = formatApiError(new Error(errMsg));
              sendJson(clientWs, {
                type: "error",
                code: formatted.code,
                message: formatted.message,
              });
            },
            onclose: (event: unknown) => {
              if (isClosingClient || myGeneration !== sessionGeneration) return;
              activeSession = null;
              const code =
                event && typeof event === "object" && "code" in event
                  ? Number((event as { code: unknown }).code)
                  : 1000;
              const reason =
                event && typeof event === "object" && "reason" in event
                  ? String((event as { reason: unknown }).reason || "")
                  : "";
              if (code !== 1000 && reason) {
                const formatted = formatApiError(new Error(reason));
                sendJson(clientWs, {
                  type: "error",
                  code: formatted.code,
                  message: formatted.message,
                });
              }
              sendJson(clientWs, { type: "status", status: "stopped" });
            },
          },
        });

        if (isClosingClient || myGeneration !== sessionGeneration) {
          try {
            session.close();
          } catch {
            // Ignore close errors.
          }
          return;
        }

        activeSession = session;
        sendJson(clientWs, { type: "status", status: "ready" });
      } catch (err) {
        if (isClosingClient || myGeneration !== sessionGeneration) return;
        const formatted = formatApiError(err);
        sendJson(clientWs, {
          type: "error",
          code: formatted.code,
          message: formatted.message,
        });
        sendJson(clientWs, { type: "status", status: "stopped" });
      }
    };

    clientWs.on("message", (rawData) => {
      let parsed: CoachClientMessage;
      try {
        parsed = JSON.parse(rawData.toString()) as CoachClientMessage;
      } catch {
        sendJson(clientWs, {
          type: "error",
          code: "INVALID_MESSAGE",
          message: "Malformed message sent to AI coach server.",
        });
        return;
      }

      if (parsed.type === "start") {
        void startCoachSession(parsed);
        return;
      }

      if (parsed.type === "stop") {
        closeActiveSession();
        sendJson(clientWs, { type: "status", status: "stopped" });
        return;
      }

      if (parsed.type === "text") {
        if (
          !activeSession ||
          typeof parsed.text !== "string" ||
          !parsed.text.trim()
        ) {
          return;
        }
        try {
          activeSession.sendRealtimeInput({
            text: parsed.text.trim().slice(0, 800),
          });
        } catch {
          // Session may have closed.
        }
        return;
      }

      if (parsed.type === "audio") {
        if (
          !activeSession ||
          typeof parsed.data !== "string" ||
          parsed.data.length === 0 ||
          parsed.data.length > MAX_AUDIO_BASE64_LEN
        ) {
          return;
        }
        try {
          activeSession.sendRealtimeInput({
            audio: { data: parsed.data, mimeType: "audio/pcm;rate=16000" },
          });
        } catch {
          // Session may have closed.
        }
      }
    });

    clientWs.on("close", () => {
      isClosingClient = true;
      closeActiveSession();
    });

    clientWs.on("error", () => {
      isClosingClient = true;
      closeActiveSession();
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Parley server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
