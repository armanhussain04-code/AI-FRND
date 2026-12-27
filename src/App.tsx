import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  Bot,
  History,
  Languages,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { getLanguageByCode } from "./data/languages";
import { MicrophoneCapture, PcmAudioPlayer } from "./lib/audioEngine";
import {
  DEFAULT_COACH_SETTINGS,
  DEFAULT_SETTINGS,
  type ActiveView,
  type CoachMessage,
  type CoachSettings,
  type ConversationTurn,
  type SavedMistake,
  type SessionPhase,
  type SessionSummary,
  type SpeakerSide,
  type TranslatorSettings,
} from "./types/translator";
import { CoachView } from "./components/CoachView";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { PracticeView } from "./components/PracticeView";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { SettingsView } from "./components/SettingsView";
import { SpeakerPanel } from "./components/SpeakerPanel";
import { TranscriptView } from "./components/TranscriptView";

const STORAGE_KEYS = {
  langA: "parley.langA",
  langB: "parley.langB",
  turns: "parley.turns",
  settings: "parley.settings",
  mistakes: "parley.coach.mistakes",
  summary: "parley.coach.summary",
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function appendChunk(prev: string, chunk: string): string {
  if (!chunk) return prev;
  if (!prev) return chunk.trimStart();
  if (prev.endsWith(" ") && chunk.startsWith(" ")) {
    return prev + chunk.trimStart();
  }
  return prev + chunk;
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>("coach");
  const [isCoachActive, setIsCoachActive] = useState(false);
  const [langA, setLangA] = useState<string>(() => readStorage(STORAGE_KEYS.langA, "en"));
  const [langB, setLangB] = useState<string>(() => readStorage(STORAGE_KEYS.langB, "es"));
  const [settings, setSettings] = useState<TranslatorSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readStorage<Partial<TranslatorSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [turns, setTurns] = useState<ConversationTurn[]>(() =>
    readStorage<ConversationTurn[]>(STORAGE_KEYS.turns, [])
  );
  const [mistakes, setMistakes] = useState<SavedMistake[]>(() =>
    readStorage<SavedMistake[]>(STORAGE_KEYS.mistakes, [])
  );
  const [sessionSummary, setSessionSummary] = useState<SessionSummary | null>(() =>
    readStorage<SessionSummary | null>(STORAGE_KEYS.summary, null)
  );
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>(() =>
    readStorage<CoachMessage[]>("parley.coach.messages", [])
  );
  const [coachSettingsSnapshot, setCoachSettingsSnapshot] =
    useState<CoachSettings>(() => ({
      ...DEFAULT_COACH_SETTINGS,
      ...readStorage<Partial<CoachSettings>>("parley.coach.settings", {}),
    }));
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.mistakes,
        JSON.stringify(mistakes.slice(0, 150))
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [mistakes]);

  useEffect(() => {
    try {
      if (sessionSummary) {
        window.localStorage.setItem(
          STORAGE_KEYS.summary,
          JSON.stringify(sessionSummary)
        );
      } else {
        window.localStorage.removeItem(STORAGE_KEYS.summary);
      }
    } catch {
      // Ignore storage quota errors.
    }
  }, [sessionSummary]);

  const handleSaveMistake = useCallback((mistake: SavedMistake) => {
    setMistakes((prev) => {
      const normalized = mistake.original.trim().toLowerCase();
      if (prev.some((m) => m.original.trim().toLowerCase() === normalized)) {
        return prev;
      }
      return [mistake, ...prev].slice(0, 150);
    });
  }, []);

  const handleCoachMessagesChange = useCallback(
    (msgs: CoachMessage[], cfg: CoachSettings) => {
      setCoachMessages(msgs);
      setCoachSettingsSnapshot(cfg);
    },
    []
  );

  const handleGenerateSummary = useCallback(async () => {
    const userTurns = coachMessages
      .filter((m) => m.role === "user")
      .map((m) => ({
        text: m.text,
        corrected: m.correction?.hasError ? m.correction.corrected : undefined,
        category: m.correction?.hasError ? m.correction.category : undefined,
      }));

    if (userTurns.length < 2) {
      setSummaryError("Speak at least 2 turns in AI Coach to generate a report.");
      return;
    }

    setGeneratingSummary(true);
    setSummaryError(null);
    try {
      const res = await fetch("/api/coach/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userTurns,
          feedbackLanguage: coachSettingsSnapshot.feedbackLanguage,
          conversationLanguage: coachSettingsSnapshot.conversationLanguage,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Could not generate session report.");
      }
      const data = (await res.json()) as Omit<SessionSummary, "generatedAt">;
      setSessionSummary({
        ...data,
        generatedAt: Date.now(),
      });
    } catch (err) {
      setSummaryError(
        err instanceof Error ? err.message : "Could not generate session report."
      );
    } finally {
      setGeneratingSummary(false);
    }
  }, [coachMessages, coachSettingsSnapshot]);

  const [phase, setPhase] = useState<SessionPhase>("idle");
  const [activeSpeaker, setActiveSpeaker] = useState<SpeakerSide | null>(null);
  const [lastTurnSpeaker, setLastTurnSpeaker] = useState<SpeakerSide | null>(null);
  const [liveOriginal, setLiveOriginal] = useState("");
  const [liveTranslated, setLiveTranslated] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [playbackLevel, setPlaybackLevel] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Refs prevent stale closures inside WebSocket & onaudioprocess callbacks.
  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicrophoneCapture | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const isLiveReadyRef = useRef(false);
  const activeSpeakerRef = useRef<SpeakerSide | null>(null);
  const liveOriginalRef = useRef("");
  const liveTranslatedRef = useRef("");
  const langARef = useRef(langA);
  const langBRef = useRef(langB);
  const settingsRef = useRef(settings);
  const lastLevelPaintRef = useRef(0);

  langARef.current = langA;
  langBRef.current = langB;
  settingsRef.current = settings;

  // Persist preferences & conversation locally.
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.langA, JSON.stringify(langA));
    } catch {
      // Ignore storage quota errors.
    }
  }, [langA]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.langB, JSON.stringify(langB));
    } catch {
      // Ignore storage quota errors.
    }
  }, [langB]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors.
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.turns, JSON.stringify(turns.slice(-200)));
    } catch {
      // Ignore storage quota errors.
    }
  }, [turns]);

  // Keep player volume / mute synced with settings.
  useEffect(() => {
    if (!playerRef.current) return;
    playerRef.current.setMuted(!settings.audioOutputEnabled);
    playerRef.current.setVolume(settings.outputVolume);
  }, [settings.audioOutputEnabled, settings.outputVolume]);

  // Session duration timer.
  useEffect(() => {
    if (!sessionStartedAt || phase === "idle" || phase === "error") {
      setElapsedSeconds(0);
      return;
    }
    const tick = () => {
      setElapsedSeconds(Math.floor((Date.now() - sessionStartedAt) / 1000));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sessionStartedAt, phase]);

  const flushCurrentTurn = useCallback((speakerOverride?: SpeakerSide | null) => {
    const sp = speakerOverride ?? activeSpeakerRef.current;
    const orig = liveOriginalRef.current.trim();
    const trans = liveTranslatedRef.current.trim();
    if (!sp || (!orig && !trans)) return;

    const sourceLang = sp === "A" ? langARef.current : langBRef.current;
    const targetLang = sp === "A" ? langBRef.current : langARef.current;

    const entry: ConversationTurn = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      speaker: sp,
      sourceLang,
      targetLang,
      originalText: orig,
      translatedText: trans,
      timestamp: Date.now(),
    };

    setTurns((prev) => [entry, ...prev].slice(0, 200));
    setLastTurnSpeaker(sp);
  }, []);

  const clearLiveBuffers = useCallback(() => {
    liveOriginalRef.current = "";
    liveTranslatedRef.current = "";
    setLiveOriginal("");
    setLiveTranslated("");
  }, []);

  const getPlayer = useCallback(() => {
    if (!playerRef.current) {
      const player = new PcmAudioPlayer();
      player.setMuted(!settingsRef.current.audioOutputEnabled);
      player.setVolume(settingsRef.current.outputVolume);
      player.setCallbacks((speaking, level) => {
        setIsPlayingAudio(speaking);
        setPlaybackLevel(speaking ? level : 0);
      });
      playerRef.current = player;
    }
    return playerRef.current;
  }, []);

  const stopSession = useCallback(
    (keepError = false) => {
      flushCurrentTurn();
      isLiveReadyRef.current = false;
      activeSpeakerRef.current = null;
      setActiveSpeaker(null);
      setMicLevel(0);
      setSessionStartedAt(null);

      if (micRef.current) {
        micRef.current.stop();
        micRef.current = null;
      }

      if (playerRef.current) {
        playerRef.current.stopAll();
      }

      const ws = wsRef.current;
      if (ws) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: "stop" }));
          } catch {
            // Ignore send errors on closing socket.
          }
        }
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // Ignore close errors.
        }
      }

      if (!keepError) {
        setPhase("idle");
      }
    },
    [flushCurrentTurn]
  );

  // Tear down audio & WebSocket cleanly on unmount.
  useEffect(() => {
    return () => {
      micRef.current?.stop();
      playerRef.current?.dispose();
      wsRef.current?.close();
    };
  }, []);

  const ensureWebSocket = useCallback((): Promise<WebSocket> => {
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      return Promise.resolve(existing);
    }

    if (existing) {
      try {
        existing.close();
      } catch {
        // Ignore close errors.
      }
      wsRef.current = null;
    }

    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/translate`);
      wsRef.current = ws;

      let settled = false;

      ws.onopen = () => {
        settled = true;
        resolve(ws);
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error("Could not connect to the live translation server."));
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          isLiveReadyRef.current = false;
          if (activeSpeakerRef.current) {
            flushCurrentTurn();
            activeSpeakerRef.current = null;
            setActiveSpeaker(null);
            micRef.current?.stop();
            micRef.current = null;
            setMicLevel(0);
            setSessionStartedAt(null);
            setPhase((prev) => (prev === "error" ? "error" : "idle"));
          }
        }
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type;

        if (type === "status") {
          const status = msg.status;
          if (status === "connecting") {
            setPhase("connecting");
          } else if (status === "ready") {
            isLiveReadyRef.current = true;
            setPhase("listening");
            setSessionStartedAt((prev) => prev ?? Date.now());
          } else if (status === "stopped") {
            isLiveReadyRef.current = false;
          }
          return;
        }

        if (type === "inputTranscript" && typeof msg.text === "string") {
          // When a brand-new utterance arrives after a completed turn, start fresh.
          const isNewUtterance = liveOriginalRef.current === "";
          const updated = appendChunk(liveOriginalRef.current, msg.text);
          liveOriginalRef.current = updated;
          setLiveOriginal(updated);
          if (isNewUtterance && liveTranslatedRef.current === "") {
            setLiveTranslated("");
          }
          if (activeSpeakerRef.current) {
            setLastTurnSpeaker(activeSpeakerRef.current);
          }
          return;
        }

        if (type === "outputTranscript" && typeof msg.text === "string") {
          const updated = appendChunk(liveTranslatedRef.current, msg.text);
          liveTranslatedRef.current = updated;
          setLiveTranslated(updated);
          if (activeSpeakerRef.current) {
            setLastTurnSpeaker(activeSpeakerRef.current);
          }
          return;
        }

        if (type === "audio" && typeof msg.data === "string") {
          getPlayer().playChunk(msg.data);
          return;
        }

        if (type === "interrupted") {
          playerRef.current?.stopAll();
          return;
        }

        if (type === "turnComplete") {
          flushCurrentTurn();
          // Keep visible on screen for reading; reset live refs for the next utterance.
          liveOriginalRef.current = "";
          liveTranslatedRef.current = "";
          return;
        }

        if (type === "error") {
          const errText =
            typeof msg.message === "string"
              ? msg.message
              : "Live translation encountered an error.";
          setErrorMessage(errText);
          setPhase("error");
          isLiveReadyRef.current = false;
          micRef.current?.stop();
          micRef.current = null;
          activeSpeakerRef.current = null;
          setActiveSpeaker(null);
          setMicLevel(0);
          setSessionStartedAt(null);
        }
      };
    });
  }, [flushCurrentTurn, getPlayer]);

  const startSpeaking = useCallback(
    async (speaker: SpeakerSide) => {
      setErrorMessage(null);

      // If switching from the other speaker, save their turn and silence previous audio.
      if (activeSpeakerRef.current && activeSpeakerRef.current !== speaker) {
        flushCurrentTurn(activeSpeakerRef.current);
        playerRef.current?.stopAll();
      }

      clearLiveBuffers();
      setLastTurnSpeaker(speaker);
      activeSpeakerRef.current = speaker;
      setActiveSpeaker(speaker);
      isLiveReadyRef.current = false;
      setPhase("connecting");

      try {
        // Unlock audio playback synchronously within the user gesture flow.
        await getPlayer().ensureReady();

        const ws = await ensureWebSocket();
        const targetLanguageCode =
          speaker === "A" ? langBRef.current : langARef.current;

        const currentSettings = settingsRef.current;
        ws.send(
          JSON.stringify({
            type: "start",
            speaker,
            targetLanguageCode,
            voiceName:
              currentSettings.voiceMode === "mirror"
                ? undefined
                : currentSettings.voiceMode,
            echoTargetLanguage: currentSettings.echoTargetLanguage,
            glossary: currentSettings.glossary,
          })
        );

        if (!micRef.current) {
          const mic = new MicrophoneCapture();
          micRef.current = mic;
          await mic.start(
            (base64Pcm16k) => {
              if (
                isLiveReadyRef.current &&
                wsRef.current &&
                wsRef.current.readyState === WebSocket.OPEN
              ) {
                wsRef.current.send(
                  JSON.stringify({ type: "audio", data: base64Pcm16k })
                );
              }
            },
            (level) => {
              const now = performance.now();
              if (now - lastLevelPaintRef.current > 65) {
                lastLevelPaintRef.current = now;
                setMicLevel(level);
              }
            }
          );
        }
      } catch (err) {
        const raw =
          err instanceof Error ? err.message : "Could not start live translation.";
        const friendly = /Permission denied|NotAllowedError/i.test(raw)
          ? "Microphone access was denied. Please allow microphone permission in your browser settings and try again."
          : raw;
        setErrorMessage(friendly);
        stopSession(true);
        setPhase("error");
      }
    },
    [clearLiveBuffers, ensureWebSocket, flushCurrentTurn, getPlayer, stopSession]
  );

  const handleToggleSpeaker = useCallback(
    (speaker: SpeakerSide) => {
      if (
        activeSpeakerRef.current === speaker &&
        (phase === "listening" || phase === "connecting")
      ) {
        stopSession();
      } else {
        void startSpeaking(speaker);
      }
    },
    [phase, startSpeaking, stopSession]
  );

  const handleSwapLanguages = () => {
    const prevA = langA;
    const prevB = langB;
    setLangA(prevB);
    setLangB(prevA);
    if (activeSpeakerRef.current) {
      stopSession();
    }
  };

  const handleUpdateSettings = (partial: Partial<TranslatorSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  // Keyboard shortcuts for fast desk interpretation.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (activeView !== "live") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "Escape" && activeSpeakerRef.current) {
        event.preventDefault();
        stopSession();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeView, stopSession]);

  // Compute what each speaker panel displays.
  const displaySpeaker = activeSpeaker ?? lastTurnSpeaker;
  const panelAPrimary =
    displaySpeaker === "A"
      ? liveOriginal
      : displaySpeaker === "B"
        ? liveTranslated
        : "";
  const panelASecondary =
    displaySpeaker === "B" ? liveOriginal : displaySpeaker === "A" ? liveTranslated : "";

  const panelBPrimary =
    displaySpeaker === "B"
      ? liveOriginal
      : displaySpeaker === "A"
        ? liveTranslated
        : "";
  const panelBSecondary =
    displaySpeaker === "A" ? liveOriginal : displaySpeaker === "B" ? liveTranslated : "";

  const isSessionActive = phase === "listening" || phase === "connecting";
  const formatElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F6F7F9] text-slate-900">
      {/* Top Bar — Clean 3-Zone Contract on Desktop, Compact App Bar on Mobile */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F6F7F9]/92 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
          {/* Zone 1: Single brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveView("coach")}
            className="font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Parley
          </button>

          {/* Zone 2: Desktop single-line navigation links */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 md:flex lg:gap-8"
          >
            {(
              [
                { id: "coach", label: "AI Robot" },
                { id: "live", label: "Translate" },
                { id: "practice", label: "Practice" },
                { id: "transcript", label: "History" },
                { id: "settings", label: "Settings" },
              ] as const
            ).map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== "live" && (phase === "listening" || phase === "connecting")) {
                      stopSession();
                    }
                    setActiveView(item.id);
                  }}
                  className={`relative min-h-[40px] py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? "text-slate-950"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-slate-950" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single contextual action or PWA install trigger */}
          <div className="flex items-center gap-2 shrink-0">
            {isSessionActive ? (
              <button
                type="button"
                onClick={() => stopSession()}
                className="min-h-[38px] rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                End session
              </button>
            ) : activeView === "live" ? (
              <button
                type="button"
                onClick={() =>
                  handleUpdateSettings({
                    faceToFaceFlip: !settings.faceToFaceFlip,
                  })
                }
                className={`flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
                  settings.faceToFaceFlip
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>Face-to-face</span>
              </button>
            ) : (
              <PWAInstallButton compact />
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 pb-24 pt-4 sm:px-6 sm:pt-6 md:pb-8 lg:px-8">
        {errorMessage && (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <p className="leading-snug">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setPhase("idle");
              }}
              aria-label="Dismiss error"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {activeView === "coach" && (
          <CoachView
            audioOutputEnabled={settings.audioOutputEnabled}
            outputVolume={settings.outputVolume}
            onToggleAudioOutput={() =>
              handleUpdateSettings({
                audioOutputEnabled: !settings.audioOutputEnabled,
              })
            }
            onActiveChange={setIsCoachActive}
            onSaveMistake={handleSaveMistake}
            onMessagesChange={handleCoachMessagesChange}
            onOpenPractice={() => setActiveView("practice")}
            mistakeCount={mistakes.filter((m) => !m.mastered).length}
          />
        )}

        {activeView === "practice" && (
          <PracticeView
            mistakes={mistakes}
            summary={sessionSummary}
            voiceName={coachSettingsSnapshot.voiceName}
            onToggleMastered={(id) =>
              setMistakes((prev) =>
                prev.map((m) =>
                  m.id === id ? { ...m, mastered: !m.mastered } : m
                )
              )
            }
            onDeleteMistake={(id) =>
              setMistakes((prev) => prev.filter((m) => m.id !== id))
            }
            onClearMistakes={() => setMistakes([])}
            onGenerateSummary={handleGenerateSummary}
            generatingSummary={generatingSummary}
            summaryError={summaryError}
            userTurnCount={coachMessages.filter((m) => m.role === "user").length}
            onGoToCoach={() => setActiveView("coach")}
          />
        )}

        {activeView === "live" && (
          <div className="flex flex-1 flex-col gap-5">
            {/* Compact workspace toolbar (unboxed metadata + quick controls) */}
            {!settings.faceToFaceFlip && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-800">
                    {getLanguageByCode(langA).name} ↔ {getLanguageByCode(langB).name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {settings.voiceMode === "mirror"
                      ? "Mirroring speaker voice"
                      : `${settings.voiceMode} voice`}
                  </span>
                  {isSessionActive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {formatElapsed(elapsedSeconds)}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateSettings({
                        audioOutputEnabled: !settings.audioOutputEnabled,
                      })
                    }
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 whitespace-nowrap"
                  >
                    {settings.audioOutputEnabled ? (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Audio on</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="h-3.5 w-3.5" />
                        <span>Muted</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleSwapLanguages}
                    className="flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 whitespace-nowrap"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span>Swap</span>
                  </button>
                </div>
              </div>
            )}

            {/* One-to-One Dual Speaker Stage */}
            <div
              className={
                settings.faceToFaceFlip
                  ? "mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3"
                  : "relative grid flex-1 items-stretch gap-4 lg:grid-cols-2 lg:gap-5"
              }
            >
              {/* Speaker B appears on top rotated 180° in face-to-face mode */}
              {settings.faceToFaceFlip ? (
                <>
                  <SpeakerPanel
                    side="B"
                    speakerLabel="Speaker B"
                    languageCode={langB}
                    targetLanguageCode={langA}
                    onLanguageChange={(code) => setLangB(code)}
                    phase={phase}
                    isThisSpeakerActive={activeSpeaker === "B"}
                    isOtherSpeakerActive={activeSpeaker === "A"}
                    isPlayingAudio={isPlayingAudio}
                    micLevel={micLevel}
                    playbackLevel={playbackLevel}
                    primaryText={panelBPrimary}
                    primaryIsTranslation={displaySpeaker === "A"}
                    secondaryText={panelBSecondary}
                    showSecondary={settings.showOriginalInBubble}
                    captionScale={settings.captionScale}
                    rotated
                    onToggleSpeak={() => handleToggleSpeaker("B")}
                  />
                  <div className="flex items-center justify-center gap-3 py-0.5">
                    <button
                      type="button"
                      onClick={handleSwapLanguages}
                      className="flex min-h-[40px] items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Swap languages</span>
                    </button>
                  </div>
                  <SpeakerPanel
                    side="A"
                    speakerLabel="Speaker A"
                    languageCode={langA}
                    targetLanguageCode={langB}
                    onLanguageChange={(code) => setLangA(code)}
                    phase={phase}
                    isThisSpeakerActive={activeSpeaker === "A"}
                    isOtherSpeakerActive={activeSpeaker === "B"}
                    isPlayingAudio={isPlayingAudio}
                    micLevel={micLevel}
                    playbackLevel={playbackLevel}
                    primaryText={panelAPrimary}
                    primaryIsTranslation={displaySpeaker === "B"}
                    secondaryText={panelASecondary}
                    showSecondary={settings.showOriginalInBubble}
                    captionScale={settings.captionScale}
                    onToggleSpeak={() => handleToggleSpeaker("A")}
                  />
                </>
              ) : (
                <>
                  <SpeakerPanel
                    side="A"
                    speakerLabel="Speaker A"
                    languageCode={langA}
                    targetLanguageCode={langB}
                    onLanguageChange={(code) => setLangA(code)}
                    phase={phase}
                    isThisSpeakerActive={activeSpeaker === "A"}
                    isOtherSpeakerActive={activeSpeaker === "B"}
                    isPlayingAudio={isPlayingAudio}
                    micLevel={micLevel}
                    playbackLevel={playbackLevel}
                    primaryText={panelAPrimary}
                    primaryIsTranslation={displaySpeaker === "B"}
                    secondaryText={panelASecondary}
                    showSecondary={settings.showOriginalInBubble}
                    captionScale={settings.captionScale}
                    onToggleSpeak={() => handleToggleSpeaker("A")}
                  />

                  {/* Centered swap button on desktop split seam */}
                  <button
                    type="button"
                    onClick={handleSwapLanguages}
                    aria-label="Swap speaker languages"
                    title="Swap languages"
                    className="hidden h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-all hover:scale-105 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 lg:absolute lg:left-1/2 lg:top-8 lg:z-10 lg:flex lg:-translate-x-1/2"
                  >
                    <ArrowLeftRight className="h-4 w-4" />
                  </button>

                  <SpeakerPanel
                    side="B"
                    speakerLabel="Speaker B"
                    languageCode={langB}
                    targetLanguageCode={langA}
                    onLanguageChange={(code) => setLangB(code)}
                    phase={phase}
                    isThisSpeakerActive={activeSpeaker === "B"}
                    isOtherSpeakerActive={activeSpeaker === "A"}
                    isPlayingAudio={isPlayingAudio}
                    micLevel={micLevel}
                    playbackLevel={playbackLevel}
                    primaryText={panelBPrimary}
                    primaryIsTranslation={displaySpeaker === "A"}
                    secondaryText={panelBSecondary}
                    showSecondary={settings.showOriginalInBubble}
                    captionScale={settings.captionScale}
                    onToggleSpeak={() => handleToggleSpeaker("B")}
                  />
                </>
              )}
            </div>

            {/* Recent Turns Strip (compact preview below booth) */}
            {!settings.faceToFaceFlip && turns.length > 0 && (
              <section
                aria-label="Recent conversation"
                className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 sm:px-6"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-slate-500">
                    Recent turns
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView("transcript")}
                    className="text-xs font-medium text-slate-700 underline-offset-4 hover:text-slate-950 hover:underline"
                  >
                    View all ({turns.length})
                  </button>
                </div>

                <div className="divide-y divide-slate-100">
                  {turns.slice(0, 3).map((turn) => {
                    const isA = turn.speaker === "A";
                    const src = getLanguageByCode(turn.sourceLang);
                    const tgt = getLanguageByCode(turn.targetLang);
                    return (
                      <div
                        key={turn.id}
                        className="grid gap-1.5 py-2.5 text-sm sm:grid-cols-[120px_1fr_1fr] sm:items-baseline sm:gap-4"
                      >
                        <div className="text-xs text-slate-500">
                          <span
                            className={`font-semibold ${
                              isA ? "text-blue-700" : "text-teal-700"
                            }`}
                          >
                            Speaker {turn.speaker}
                          </span>
                          <span className="ml-1.5 text-slate-400">
                            {src.code} → {tgt.code}
                          </span>
                        </div>
                        <p
                          dir={src.rtl ? "rtl" : "ltr"}
                          className="truncate text-slate-600"
                        >
                          {turn.originalText || "—"}
                        </p>
                        <p
                          dir={tgt.rtl ? "rtl" : "ltr"}
                          className="truncate font-medium text-slate-950"
                        >
                          {turn.translatedText || "—"}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {activeView === "transcript" && (
          <TranscriptView
            turns={turns}
            onClearAll={() => {
              setTurns([]);
              clearLiveBuffers();
              setLastTurnSpeaker(null);
            }}
            onStartLive={() => setActiveView("live")}
          />
        )}

        {activeView === "settings" && (
          <SettingsView
            settings={settings}
            onChange={handleUpdateSettings}
            isSessionActive={isSessionActive || isCoachActive}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/85 bg-white/92 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-16 grid-cols-5 items-center px-1">
          {(
            [
              { id: "coach", label: "Robot", icon: Bot },
              { id: "live", label: "Translate", icon: Languages },
              { id: "practice", label: "Practice", icon: BookOpen },
              { id: "transcript", label: "History", icon: History },
              { id: "settings", label: "Settings", icon: Settings },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (
                    item.id !== "live" &&
                    (phase === "listening" || phase === "connecting")
                  ) {
                    stopSession();
                  }
                  setActiveView(item.id);
                }}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors ${
                  isActive
                    ? "text-slate-950"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${
                    isActive ? "stroke-[2.25]" : "stroke-[1.75]"
                  }`}
                />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
