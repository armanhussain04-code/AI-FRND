import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LANGUAGES } from "../data/languages";
import {
  AI_PERSONAS,
  USER_AVATAR_PRESETS,
  getPersonaById,
} from "../data/personas";
import { MicrophoneCapture, PcmAudioPlayer } from "../lib/audioEngine";
import { playPronunciation, stopPronunciation } from "../lib/ttsPlayer";
import { computeWordDiff } from "../lib/wordDiff";
import {
  COACH_FEEDBACK_LANGUAGES,
  COACH_TOPICS,
  DEFAULT_COACH_SETTINGS,
  FALLBACK_PRESET_VOICES,
  type CoachCorrection,
  type CoachMessage,
  type CoachSettings,
  type CorrectionStyle,
  type LearnerLevel,
  type PresetVoice,
  type SavedMistake,
  type SessionPhase,
} from "../types/translator";
import { AvatarPickerModal } from "./AvatarPickerModal";
import { AvatarPortrait } from "./AvatarPortrait";
import { LiveAvatarStage } from "./LiveAvatarStage";

const COACH_STORAGE_KEYS = {
  settings: "parley.coach.settings",
  messages: "parley.coach.messages",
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

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

interface CoachViewProps {
  audioOutputEnabled: boolean;
  outputVolume: number;
  onToggleAudioOutput: () => void;
  onActiveChange?: (active: boolean) => void;
  onSaveMistake?: (mistake: SavedMistake) => void;
  onMessagesChange?: (messages: CoachMessage[], settings: CoachSettings) => void;
  onOpenPractice?: () => void;
  mistakeCount?: number;
}

export function CoachView({
  audioOutputEnabled,
  outputVolume,
  onToggleAudioOutput,
  onActiveChange,
  onSaveMistake,
  onMessagesChange,
  onOpenPractice,
  mistakeCount = 0,
}: CoachViewProps) {
  const [settings, setSettings] = useState<CoachSettings>(() => {
    const saved = readStorage<Partial<CoachSettings>>(
      COACH_STORAGE_KEYS.settings,
      {}
    );
    const merged: CoachSettings = {
      ...DEFAULT_COACH_SETTINGS,
      ...saved,
    };
    if (merged.personaId === "parley-coach") {
      merged.personaId = "harry-robot";
      merged.voiceName = "Puck";
    }
    return merged;
  });
  const [messages, setMessages] = useState<CoachMessage[]>(() =>
    readStorage<CoachMessage[]>(COACH_STORAGE_KEYS.messages, [])
  );
  const [voices, setVoices] = useState<PresetVoice[]>(FALLBACK_PRESET_VOICES);

  const [phase, setPhase] = useState<SessionPhase>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [liveUserText, setLiveUserText] = useState("");
  const [liveAiText, setLiveAiText] = useState("");
  const [micLevel, setMicLevel] = useState(0);
  const [playbackLevel, setPlaybackLevel] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [playingTtsKey, setPlayingTtsKey] = useState<string | null>(null);
  const [typedInput, setTypedInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<"ai" | "user">("ai");

  const harryPersona = getPersonaById("harry-robot");
  const hazelPersona = getPersonaById("hazel-robot");
  const activePersona = getPersonaById(settings.personaId);
  const personaDisplayName =
    activePersona.id === "custom-persona" && settings.customPersonaName.trim()
      ? settings.customPersonaName.trim()
      : activePersona.name;
  const personaImage =
    settings.customPersonaPhotos?.[activePersona.id] || activePersona.imageUrl;
  const userPreset = USER_AVATAR_PRESETS.find(
    (p) => p.id === settings.userAvatarPreset
  );
  const userImage =
    settings.userAvatarPreset === "custom-upload"
      ? settings.userCustomPhoto
      : userPreset?.imageUrl;
  const userDisplayName = settings.userName.trim() || "You";

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicrophoneCapture | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const isLiveReadyRef = useRef(false);
  const liveUserRef = useRef("");
  const liveAiRef = useRef("");
  const settingsRef = useRef(settings);
  const lastLevelPaintRef = useRef(0);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const audioEnabledRef = useRef(audioOutputEnabled);
  const outputVolumeRef = useRef(outputVolume);

  settingsRef.current = settings;
  audioEnabledRef.current = audioOutputEnabled;
  outputVolumeRef.current = outputVolume;

  const isSessionActive = phase === "listening" || phase === "connecting";

  useEffect(() => {
    onActiveChange?.(isSessionActive);
  }, [isSessionActive, onActiveChange]);

  useEffect(() => {
    onMessagesChange?.(messages, settings);
  }, [messages, settings, onMessagesChange]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        COACH_STORAGE_KEYS.settings,
        JSON.stringify(settings)
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        COACH_STORAGE_KEYS.messages,
        JSON.stringify(messages.slice(-100))
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [messages]);

  useEffect(() => {
    if (!playerRef.current) return;
    playerRef.current.setMuted(!audioOutputEnabled);
    playerRef.current.setVolume(outputVolume);
  }, [audioOutputEnabled, outputVolume]);

  useEffect(() => {
    let active = true;
    fetch("/api/voices")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { voices?: PresetVoice[] } | null) => {
        if (active && data?.voices && data.voices.length > 0) {
          setVoices(data.voices);
        }
      })
      .catch(() => {
        // Keep curated fallback voices if endpoint unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sessionStartedAt || phase !== "listening") {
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

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, liveUserText, liveAiText]);

  const stats = useMemo(() => {
    const userMsgs = messages.filter((m) => m.role === "user");
    const checked = userMsgs.filter((m) => m.correction?.status === "done");
    const cleanCount = checked.filter((m) => !m.correction?.hasError).length;
    const accuracy =
      checked.length > 0 ? Math.round((cleanCount / checked.length) * 100) : null;
    const scores = checked
      .map((m) => m.correction?.fluencyScore)
      .filter((s): s is number => typeof s === "number");
    const avgScore =
      scores.length > 0
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : null;

    let streak = 0;
    for (let i = checked.length - 1; i >= 0; i--) {
      if (!checked[i].correction?.hasError) streak += 1;
      else break;
    }

    return {
      turns: userMsgs.length,
      checkedCount: checked.length,
      correctionCount: checked.length - cleanCount,
      accuracy,
      avgScore,
      streak,
    };
  }, [messages]);

  const checkGrammar = useCallback(
    async (messageId: string, text: string) => {
      const trimmed = text.trim();
      if (trimmed.length < 3) return;
      try {
        const res = await fetch("/api/coach/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: trimmed,
            conversationLanguage: settingsRef.current.conversationLanguage,
            feedbackLanguage: settingsRef.current.feedbackLanguage,
            level: settingsRef.current.level,
          }),
        });
        if (!res.ok) {
          throw new Error("Grammar check unavailable");
        }
        const data = (await res.json()) as {
          hasError: boolean;
          corrected: string;
          alternatives?: string[];
          explanation: string;
          category: string;
          fluencyScore?: number;
          vocabularyTip?: string;
        };
        const correction: CoachCorrection = {
          status: "done",
          hasError: Boolean(data.hasError && data.corrected),
          corrected: data.corrected || "",
          alternatives: Array.isArray(data.alternatives) ? data.alternatives : [],
          explanation: data.explanation || "",
          category: data.category || "None",
          fluencyScore:
            typeof data.fluencyScore === "number" ? data.fluencyScore : undefined,
          vocabularyTip: data.vocabularyTip || "",
        };
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, correction } : m))
        );

        if (correction.hasError && onSaveMistake) {
          onSaveMistake({
            id: messageId,
            original: trimmed,
            corrected: correction.corrected,
            explanation: correction.explanation,
            category: correction.category,
            language: settingsRef.current.conversationLanguage,
            timestamp: Date.now(),
            mastered: false,
          });
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  correction: {
                    status: "error",
                    hasError: false,
                    corrected: "",
                    explanation: "",
                    category: "None",
                  },
                }
              : m
          )
        );
      }
    },
    [onSaveMistake]
  );

  const commitTurn = useCallback(() => {
    const userText = liveUserRef.current.trim();
    const aiText = liveAiRef.current.trim();

    liveUserRef.current = "";
    liveAiRef.current = "";
    setLiveUserText("");
    setLiveAiText("");

    if (!userText && !aiText) return;

    const now = Date.now();
    const additions: CoachMessage[] = [];
    let userMsgId: string | null = null;

    if (userText) {
      userMsgId = `u-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const shouldCheck =
        settingsRef.current.correctionStyle !== "chat" && userText.length >= 3;
      additions.push({
        id: userMsgId,
        role: "user",
        text: userText,
        timestamp: now,
        correction: shouldCheck
          ? {
              status: "checking",
              hasError: false,
              corrected: "",
              explanation: "",
              category: "None",
            }
          : undefined,
      });
    }

    if (aiText) {
      additions.push({
        id: `a-${now + 1}-${Math.random().toString(36).slice(2, 7)}`,
        role: "assistant",
        text: aiText,
        timestamp: now + 1,
      });
    }

    setMessages((prev) => [...prev, ...additions].slice(-100));

    if (userMsgId && settingsRef.current.correctionStyle !== "chat") {
      void checkGrammar(userMsgId, userText);
    }
  }, [checkGrammar]);

  const getPlayer = useCallback(() => {
    if (!playerRef.current) {
      const player = new PcmAudioPlayer();
      player.setMuted(!audioEnabledRef.current);
      player.setVolume(outputVolumeRef.current);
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
      commitTurn();
      stopPronunciation();
      isLiveReadyRef.current = false;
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
            // Ignore errors during close.
          }
        }
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // Ignore errors during close.
        }
      }

      if (!keepError) {
        setPhase("idle");
      }
    },
    [commitTurn]
  );

  useEffect(() => {
    return () => {
      stopPronunciation();
      micRef.current?.stop();
      playerRef.current?.dispose();
      wsRef.current?.close();
    };
  }, []);

  const startSession = useCallback(async () => {
    setErrorMessage(null);
    stopPronunciation();
    setPhase("connecting");
    isLiveReadyRef.current = false;

    try {
      await getPlayer().ensureReady();

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/coach`);
      wsRef.current = ws;

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        ws.onopen = () => {
          settled = true;
          resolve();
        };
        ws.onerror = () => {
          if (!settled) {
            settled = true;
            reject(new Error("Could not connect to AI Coach server."));
          }
        };
      });

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === "status") {
          if (msg.status === "connecting") {
            setPhase("connecting");
          } else if (msg.status === "ready") {
            isLiveReadyRef.current = true;
            setPhase("listening");
            setSessionStartedAt(Date.now());
          } else if (msg.status === "stopped") {
            isLiveReadyRef.current = false;
          }
          return;
        }

        if (msg.type === "inputTranscript" && typeof msg.text === "string") {
          const updated = appendChunk(liveUserRef.current, msg.text);
          liveUserRef.current = updated;
          setLiveUserText(updated);
          return;
        }

        if (msg.type === "outputTranscript" && typeof msg.text === "string") {
          const updated = appendChunk(liveAiRef.current, msg.text);
          liveAiRef.current = updated;
          setLiveAiText(updated);
          return;
        }

        if (msg.type === "audio" && typeof msg.data === "string") {
          getPlayer().playChunk(msg.data);
          return;
        }

        if (msg.type === "interrupted") {
          playerRef.current?.stopAll();
          commitTurn();
          return;
        }

        if (msg.type === "turnComplete") {
          commitTurn();
          return;
        }

        if (msg.type === "error") {
          const text =
            typeof msg.message === "string"
              ? msg.message
              : "AI Coach encountered an error.";
          setErrorMessage(text);
          setPhase("error");
          isLiveReadyRef.current = false;
          micRef.current?.stop();
          micRef.current = null;
          setMicLevel(0);
          setSessionStartedAt(null);
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          isLiveReadyRef.current = false;
          micRef.current?.stop();
          micRef.current = null;
          setMicLevel(0);
          setSessionStartedAt(null);
          commitTurn();
          setPhase((prev) => (prev === "error" ? "error" : "idle"));
        }
      };

      const current = settingsRef.current;
      const effectiveTopic =
        current.topic === "Custom scenario..."
          ? current.customScenario.trim()
          : current.topic;
      const persona = getPersonaById(current.personaId);
      const effectivePersonaName =
        persona.id === "custom-persona" && current.customPersonaName.trim()
          ? current.customPersonaName.trim()
          : persona.name;
      const effectivePersonaPrompt =
        persona.id === "custom-persona"
          ? current.customPersonaPrompt.trim() ||
            `Roleplay playfully and naturally as ${effectivePersonaName}, staying helpful, respectful, and correcting the user's language mistakes gently.`
          : persona.personaPrompt;

      ws.send(
        JSON.stringify({
          type: "start",
          conversationLanguage: current.conversationLanguage,
          feedbackLanguage: current.feedbackLanguage,
          correctionStyle: current.correctionStyle,
          level: current.level,
          topic: effectiveTopic,
          voiceName: current.voiceName,
          personaName: effectivePersonaName,
          personaPrompt: effectivePersonaPrompt,
        })
      );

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
    } catch (err) {
      const raw =
        err instanceof Error ? err.message : "Could not start AI Coach session.";
      const friendly = /Permission denied|NotAllowedError/i.test(raw)
        ? "Microphone access was denied. Please allow microphone permission in your browser and try again."
        : raw;
      setErrorMessage(friendly);
      stopSession(true);
      setPhase("error");
    }
  }, [commitTurn, getPlayer, stopSession]);

  // Keyboard Escape stops live session quickly.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isSessionActive) {
        event.preventDefault();
        stopSession();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSessionActive, stopSession]);

  const handleToggleTalk = () => {
    if (isSessionActive) {
      stopSession();
    } else {
      void startSession();
    }
  };

  const handleHearCorrection = async (
    key: string,
    text: string,
    playbackRate = 1
  ) => {
    setErrorMessage(null);
    setPlayingTtsKey(key);
    try {
      await playPronunciation(text, {
        voiceName: settings.voiceName,
        playbackRate,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not play pronunciation."
      );
    } finally {
      setPlayingTtsKey((prev) => (prev === key ? null : prev));
    }
  };

  const handlePracticeCorrected = (corrected: string) => {
    if (
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN ||
      !isLiveReadyRef.current
    ) {
      setTypedInput(corrected);
      setErrorMessage(
        "Tap Start live conversation first — I placed the sentence in the input box for you."
      );
      return;
    }

    const prompt = `Let me practice this corrected sentence: "${corrected}". Please tell me if it sounds natural now and continue our conversation.`;
    wsRef.current.send(JSON.stringify({ type: "text", text: prompt }));
    setMessages((prev) =>
      [
        ...prev,
        {
          id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: "user" as const,
          text: corrected,
          timestamp: Date.now(),
        },
      ].slice(-100)
    );
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typedInput.trim();
    if (!text) return;

    if (
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN ||
      !isLiveReadyRef.current
    ) {
      setErrorMessage(
        "Tap Start live conversation first to send a message inside the live session."
      );
      return;
    }

    setTypedInput("");
    const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const shouldCheck = settings.correctionStyle !== "chat" && text.length >= 3;

    setMessages((prev) =>
      [
        ...prev,
        {
          id: userMsgId,
          role: "user" as const,
          text,
          timestamp: Date.now(),
          correction: shouldCheck
            ? {
                status: "checking" as const,
                hasError: false,
                corrected: "",
                explanation: "",
                category: "None",
              }
            : undefined,
        },
      ].slice(-100)
    );

    wsRef.current.send(JSON.stringify({ type: "text", text }));
    if (shouldCheck) {
      void checkGrammar(userMsgId, text);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failure.
    }
  };

  const updateSettings = (partial: Partial<CoachSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  const formatElapsed = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="flex flex-1 flex-col gap-5">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <p className="leading-snug">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMessage(null);
              if (phase === "error") setPhase("idle");
            }}
            aria-label="Dismiss error"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Compact Unboxed Live Metrics & Context Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-900">
            {settings.conversationLanguage === "auto"
              ? "Auto-detect"
              : settings.conversationLanguage}
          </span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{settings.level}</span>
          {stats.accuracy !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-700">
                {stats.accuracy}% accurate
              </span>
            </>
          )}
          {stats.avgScore !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-700">
                Fluency {stats.avgScore}/100
              </span>
            </>
          )}
          {stats.streak >= 2 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-emerald-700">
                {stats.streak} clean streak
              </span>
            </>
          )}
          {phase === "listening" && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-blue-700">
                {formatElapsed(elapsedSeconds)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onOpenPractice && (
            <button
              type="button"
              onClick={onOpenPractice}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>
                Notebook{mistakeCount > 0 ? ` (${mistakeCount})` : ""}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAudioOutput}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 whitespace-nowrap"
          >
            {audioOutputEnabled ? (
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
        </div>
      </div>

      {/* Main 2-Column Coach Layout */}
      <div className="grid flex-1 items-start gap-5 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        {/* Left Column: Prominent Front-Facing AI Avatar Stage & Quick Controls */}
        <section
          aria-label="Live AI avatar stage"
          className="flex flex-col gap-4"
        >
          <LiveAvatarStage
            persona={activePersona}
            personaName={personaDisplayName}
            personaImage={personaImage}
            harryPersona={harryPersona}
            hazelPersona={hazelPersona}
            onSelectRobot={(robot) =>
              updateSettings({
                personaId: robot.id,
                voiceName: robot.voiceName,
              })
            }
            userName={userDisplayName}
            userImage={userImage}
            userBgClass={userPreset?.bg || "bg-blue-700"}
            phase={phase}
            isPlayingAudio={isPlayingAudio}
            micLevel={micLevel}
            playbackLevel={playbackLevel}
            elapsedSeconds={elapsedSeconds}
            liveUserText={liveUserText}
            liveAiText={liveAiText}
            audioOutputEnabled={audioOutputEnabled}
            onToggleTalk={handleToggleTalk}
            onToggleAudio={onToggleAudioOutput}
            onOpenAiPicker={() => {
              setPickerTab("ai");
              setPickerOpen(true);
            }}
            onOpenUserPicker={() => {
              setPickerTab("user");
              setPickerOpen(true);
            }}
          />

          {/* Quick Character Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {AI_PERSONAS.slice(0, 5).map((persona) => {
              const isSelected = settings.personaId === persona.id;
              const photo =
                settings.customPersonaPhotos?.[persona.id] || persona.imageUrl;
              return (
                <button
                  key={persona.id}
                  type="button"
                  disabled={isSessionActive}
                  onClick={() =>
                    updateSettings({
                      personaId: persona.id,
                      voiceName: persona.voiceName,
                    })
                  }
                  className={`flex min-h-[40px] items-center gap-2 rounded-full border pl-1.5 pr-3.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                    isSelected
                      ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <AvatarPortrait
                    name={persona.name}
                    imageUrl={photo}
                    svgKind={persona.svgKind}
                    initials={persona.initials}
                    bgClass={persona.accentBg}
                    sizeClass="h-6 w-6"
                  />
                  <span>{persona.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setPickerTab("ai");
                setPickerOpen(true);
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap"
            >
              <Users className="h-3.5 w-3.5" />
              <span>All</span>
            </button>
          </div>

          {/* Compact Coaching Setup Controls */}
          <div className="space-y-3.5 rounded-2xl border border-slate-200/85 bg-white p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="coach-language"
                  className="block text-xs font-medium text-slate-500"
                >
                  Speak with AI in
                </label>
                <select
                  id="coach-language"
                  disabled={isSessionActive}
                  value={settings.conversationLanguage}
                  onChange={(e) =>
                    updateSettings({ conversationLanguage: e.target.value })
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm font-medium text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none disabled:opacity-60"
                >
                  <option value="auto">Auto-detect (Any language)</option>
                  <option value="Hinglish">Hinglish (Hindi + English)</option>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.name}>
                      {l.name}
                      {l.nativeName !== l.name ? ` · ${l.nativeName}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="coach-feedback-lang"
                  className="block text-xs font-medium text-slate-500"
                >
                  Explain corrections in
                </label>
                <select
                  id="coach-feedback-lang"
                  disabled={isSessionActive}
                  value={settings.feedbackLanguage}
                  onChange={(e) =>
                    updateSettings({ feedbackLanguage: e.target.value })
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm font-medium text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none disabled:opacity-60"
                >
                  {COACH_FEEDBACK_LANGUAGES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs font-medium text-slate-500">
                Correction style
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { id: "gentle", label: "Gentle" },
                    { id: "strict", label: "Strict Coach" },
                    { id: "chat", label: "Chat Only" },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    disabled={isSessionActive}
                    onClick={() =>
                      updateSettings({
                        correctionStyle: mode.id as CorrectionStyle,
                      })
                    }
                    className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60 ${
                      settings.correctionStyle === mode.id
                        ? "bg-white text-slate-950 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs font-medium text-slate-500">
                Your level
              </span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { id: "beginner", label: "Beginner" },
                    { id: "intermediate", label: "Intermediate" },
                    { id: "advanced", label: "Advanced" },
                  ] as const
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={isSessionActive}
                    onClick={() =>
                      updateSettings({ level: lvl.id as LearnerLevel })
                    }
                    className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-60 ${
                      settings.level === lvl.id
                        ? "bg-white text-slate-950 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="coach-topic"
                  className="block text-xs font-medium text-slate-500"
                >
                  Scenario
                </label>
                <select
                  id="coach-topic"
                  disabled={isSessionActive}
                  value={settings.topic}
                  onChange={(e) => updateSettings({ topic: e.target.value })}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-slate-400 focus:outline-none disabled:opacity-60"
                >
                  {COACH_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="coach-voice"
                  className="block text-xs font-medium text-slate-500"
                >
                  AI Voice
                </label>
                <select
                  id="coach-voice"
                  disabled={isSessionActive}
                  value={settings.voiceName}
                  onChange={(e) =>
                    updateSettings({ voiceName: e.target.value })
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-slate-400 focus:outline-none disabled:opacity-60"
                >
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.display_name}
                      {v.gender ? ` · ${v.gender}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {settings.topic === "Custom scenario..." && (
              <input
                type="text"
                disabled={isSessionActive}
                maxLength={140}
                value={settings.customScenario}
                onChange={(e) =>
                  updateSettings({ customScenario: e.target.value })
                }
                placeholder="e.g., Mock interview for software engineer role"
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none disabled:opacity-60"
              />
            )}
          </div>
        </section>

        {/* Right Column: Live Feed & Smart Correction Cards */}
        <section
          aria-label="Conversation and corrections"
          className="flex min-h-[460px] flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-base font-semibold text-slate-950">
                Conversation & corrections
              </h2>
              {stats.turns > 0 && (
                <span className="text-xs text-slate-500 tabular-nums">
                  {stats.turns} {stats.turns === 1 ? "turn" : "turns"} ·{" "}
                  {stats.correctionCount}{" "}
                  {stats.correctionCount === 1 ? "fix" : "fixes"}
                </span>
              )}
            </div>

            {messages.length > 0 &&
              (confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setConfirmClear(false);
                    }}
                    className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear</span>
                </button>
              ))}
          </div>

          {/* Scrollable Conversation Feed */}
          <div className="transcript-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center px-4 text-center">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Ready when you are
                </h3>
                <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
                  Speak in English, Hindi, Hinglish, or any other language. The
                  AI replies live, highlights exact word fixes, gives fluency
                  scores, and lets you replay the right pronunciation at normal
                  or slow speed.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === "user";
                const corr = msg.correction;
                const showDiff =
                  isUser && corr?.status === "done" && corr.hasError && corr.corrected;
                const diffTokens = showDiff
                  ? computeWordDiff(msg.text, corr.corrected)
                  : [];

                return (
                  <article key={msg.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <div className="flex items-center gap-2">
                        {isUser ? (
                          <AvatarPortrait
                            name={userDisplayName}
                            imageUrl={userImage}
                            bgClass={userPreset?.bg || "bg-blue-700"}
                            sizeClass="h-6 w-6"
                          />
                        ) : (
                          <AvatarPortrait
                            name={personaDisplayName}
                            imageUrl={personaImage}
                            svgKind={activePersona.svgKind}
                            initials={activePersona.initials}
                            bgClass={activePersona.accentBg}
                            sizeClass="h-6 w-6"
                          />
                        )}
                        <span
                          className={`font-semibold ${
                            isUser ? "text-blue-700" : "text-teal-700"
                          }`}
                        >
                          {isUser ? userDisplayName : personaDisplayName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-400">
                          {formatTime(msg.timestamp)}
                        </span>
                        {isUser &&
                          corr?.status === "done" &&
                          typeof corr.fluencyScore === "number" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`font-mono tabular-nums font-medium ${
                                  corr.fluencyScore >= 85
                                    ? "text-emerald-700"
                                    : corr.fluencyScore >= 65
                                      ? "text-amber-700"
                                      : "text-rose-700"
                                }`}
                              >
                                {corr.fluencyScore}/100
                              </span>
                            </>
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.text)}
                        aria-label="Copy message"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        {copiedId === msg.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <div
                      dir="auto"
                      className={`rounded-xl px-4 py-3 text-[15px] leading-relaxed ${
                        isUser
                          ? "bg-blue-50/65 text-slate-900"
                          : "bg-slate-50 text-slate-950"
                      }`}
                    >
                      {msg.text}
                    </div>

                    {/* Advanced Correction Card */}
                    {isUser && corr && (
                      <div className="ml-1 sm:ml-2">
                        {corr.status === "checking" && (
                          <p className="text-xs text-slate-400">
                            Analyzing phrasing...
                          </p>
                        )}

                        {corr.status === "done" && !corr.hasError && (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span>Natural phrasing</span>
                            </div>
                            {corr.alternatives && corr.alternatives.length > 0 && (
                              <p
                                dir="auto"
                                className="text-xs text-slate-500"
                              >
                                Another natural way:{" "}
                                <span className="font-medium text-slate-800">
                                  {corr.alternatives[0]}
                                </span>
                              </p>
                            )}
                          </div>
                        )}

                        {showDiff && (
                          <div className="space-y-2.5 rounded-xl border border-amber-200/90 bg-amber-50/55 px-4 py-3.5 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-amber-800">
                              <span>Better way · {corr.category}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(
                                    `${msg.id}-fix`,
                                    corr.corrected
                                  )
                                }
                                className="underline-offset-2 hover:underline"
                              >
                                {copiedId === `${msg.id}-fix` ? "Copied" : "Copy"}
                              </button>
                            </div>

                            {/* Inline Word Diff */}
                            <p
                              dir="auto"
                              className="text-[15px] leading-relaxed"
                            >
                              {diffTokens.map((tok, i) => (
                                <span
                                  key={i}
                                  className={
                                    tok.type === "removed"
                                      ? "mr-1 text-rose-700 line-through decoration-rose-400"
                                      : tok.type === "added"
                                        ? "mr-1 rounded bg-emerald-100/90 px-1 font-semibold text-emerald-900"
                                        : "mr-1 text-slate-800"
                                  }
                                >
                                  {tok.value}
                                </span>
                              ))}
                            </p>

                            {corr.explanation && (
                              <p
                                dir="auto"
                                className="text-xs leading-relaxed text-amber-950/90"
                              >
                                {corr.explanation}
                              </p>
                            )}

                            {corr.vocabularyTip && (
                              <p
                                dir="auto"
                                className="text-xs leading-relaxed text-slate-700"
                              >
                                <span className="font-semibold text-slate-900">
                                  Tip:{" "}
                                </span>
                                {corr.vocabularyTip}
                              </p>
                            )}

                            {corr.alternatives && corr.alternatives.length > 0 && (
                              <div className="border-t border-amber-200/70 pt-2 text-xs text-slate-700">
                                <span className="font-medium text-slate-500">
                                  Alternatives:{" "}
                                </span>
                                {corr.alternatives.join(" · ")}
                              </div>
                            )}

                            {/* Audio Replay + Practice Again Actions */}
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleHearCorrection(
                                    `${msg.id}-1x`,
                                    corr.corrected,
                                    1
                                  )
                                }
                                disabled={playingTtsKey === `${msg.id}-1x`}
                                className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {playingTtsKey === `${msg.id}-1x` ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Play className="h-3 w-3 fill-current" />
                                )}
                                <span>Hear it</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleHearCorrection(
                                    `${msg.id}-slow`,
                                    corr.corrected,
                                    0.72
                                  )
                                }
                                disabled={playingTtsKey === `${msg.id}-slow`}
                                className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                              >
                                {playingTtsKey === `${msg.id}-slow` ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Volume2 className="h-3 w-3" />
                                )}
                                <span>Slow</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handlePracticeCorrected(corr.corrected)
                                }
                                className="flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Try again live</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Live text input inside active session */}
          <form
            onSubmit={handleSendText}
            className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3"
          >
            <input
              type="text"
              value={typedInput}
              onChange={(e) => setTypedInput(e.target.value)}
              placeholder={
                isSessionActive
                  ? "Or type a sentence to send live..."
                  : "Start conversation to speak or type..."
              }
              disabled={!isSessionActive}
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none disabled:bg-slate-100/70 disabled:text-slate-400"
            />
            <button
              type="submit"
              disabled={!isSessionActive || !typedInput.trim()}
              aria-label="Send message"
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      </div>

      <AvatarPickerModal
        open={pickerOpen}
        initialTab={pickerTab}
        settings={{
          ...settings,
          customPersonaPhotos: settings.customPersonaPhotos ?? {},
        }}
        onUpdate={updateSettings}
        onClose={() => setPickerOpen(false)}
        disabled={isSessionActive}
      />
    </div>
  );
}
