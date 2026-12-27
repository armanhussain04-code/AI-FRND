import { useEffect, useState } from "react";
import { Mic, PhoneOff, Users, Volume2, VolumeX } from "lucide-react";
import type { AiPersona } from "../data/personas";
import type { SessionPhase } from "../types/translator";
import { AudioMeter } from "./AudioMeter";

interface LiveAvatarStageProps {
  persona: AiPersona;
  personaName: string;
  personaImage?: string | null;
  harryPersona: AiPersona;
  hazelPersona: AiPersona;
  onSelectRobot: (robot: AiPersona) => void;
  userName: string;
  userImage?: string | null;
  userBgClass?: string;
  phase: SessionPhase;
  isPlayingAudio: boolean;
  micLevel: number;
  playbackLevel: number;
  elapsedSeconds: number;
  liveUserText: string;
  liveAiText: string;
  audioOutputEnabled: boolean;
  onToggleTalk: () => void;
  onToggleAudio: () => void;
  onOpenAiPicker: () => void;
  onOpenUserPicker: () => void;
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function LiveAvatarStage({
  persona,
  personaName,
  personaImage,
  harryPersona,
  hazelPersona,
  onSelectRobot,
  userName,
  userImage,
  userBgClass = "bg-blue-700",
  phase,
  isPlayingAudio,
  micLevel,
  playbackLevel,
  elapsedSeconds,
  liveUserText,
  liveAiText,
  audioOutputEnabled,
  onToggleTalk,
  onToggleAudio,
  onOpenAiPicker,
  onOpenUserPicker,
}: LiveAvatarStageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [userImgFailed, setUserImgFailed] = useState(false);

  useEffect(() => {
    setHeroImgFailed(false);
  }, [personaImage]);

  useEffect(() => {
    setUserImgFailed(false);
  }, [userImage]);

  const isSessionActive = phase === "listening" || phase === "connecting";
  const showHeroImage = Boolean(personaImage) && !heroImgFailed;
  const showUserImage = Boolean(userImage) && !userImgFailed;

  const isHazel = persona.id === hazelPersona.id;
  const isHarry = persona.id === harryPersona.id;

  const speakScale =
    phase === "listening" && isPlayingAudio
      ? 1.02 + Math.min(0.04, playbackLevel * 0.055)
      : 1;

  const speakingGlowClass = isHazel
    ? "from-rose-300/35 via-amber-200/15 to-transparent"
    : "from-sky-400/35 via-blue-400/15 to-transparent";

  const activeRingClass =
    phase === "listening" && isPlayingAudio
      ? isHazel
        ? "ring-2 ring-rose-300/80"
        : "ring-2 ring-sky-400/80"
      : phase === "listening"
        ? "ring-2 ring-blue-400/55"
        : "ring-1 ring-slate-200/80";

  const userInitials =
    userName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "Y";

  const statusLabel =
    phase === "connecting"
      ? `Calling ${personaName}...`
      : phase === "listening"
        ? isPlayingAudio
          ? `${personaName} is speaking`
          : "Listening to you"
        : isHarry
          ? "Boy AI Robot"
          : isHazel
            ? "Girl AI Robot"
            : "Ready to talk";

  const activeSubtitle = liveAiText.trim()
    ? liveAiText.trim()
    : liveUserText.trim()
      ? liveUserText.trim()
      : "";

  const meterBarClass = isPlayingAudio
    ? isHazel
      ? "bg-rose-300"
      : "bg-sky-400"
    : "bg-emerald-400";

  return (
    <div
      className={`relative flex min-h-[470px] w-full flex-col justify-between overflow-hidden rounded-3xl bg-slate-950 shadow-xl shadow-slate-900/12 transition-all duration-200 sm:min-h-[520px] lg:min-h-[560px] ${activeRingClass}`}
    >
      {/* Full-Presence Front-Facing Robot Background */}
      <div className="absolute inset-0 overflow-hidden bg-[#10161e]">
        {showHeroImage ? (
          <img
            src={personaImage || ""}
            alt={personaName}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            style={
              phase === "listening" && isPlayingAudio
                ? { transform: `scale(${speakScale})` }
                : undefined
            }
            className={`h-full w-full object-cover object-top transition-transform duration-150 ease-out ${
              phase === "listening" && isPlayingAudio
                ? ""
                : "animate-robot-float"
            }`}
          />
        ) : (
          <div
            className={`flex h-full w-full flex-col items-center justify-center ${
              persona.svgKind === "doom"
                ? "bg-[radial-gradient(circle_at_50%_35%,#065f46_0%,#052e23_45%,#020b09_100%)]"
                : isHazel
                  ? "bg-[radial-gradient(circle_at_50%_35%,#4c1d2f_0%,#1e1b24_55%,#090d14_100%)]"
                  : "bg-[radial-gradient(circle_at_50%_35%,#1e3a5f_0%,#0f172a_55%,#020617_100%)]"
            }`}
          >
            {persona.svgKind === "doom" ? (
              <svg
                viewBox="0 0 240 300"
                style={{ transform: `scale(${speakScale})` }}
                className="h-[80%] w-auto transition-transform duration-150 ease-out"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="doomHeroSteel" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#e5e7eb" />
                    <stop offset="50%" stopColor="#6b7280" />
                    <stop offset="100%" stopColor="#1f2937" />
                  </linearGradient>
                </defs>
                <path
                  d="M10 300 C18 190, 48 165, 120 165 C192 165, 222 190, 230 300 Z"
                  fill="#047857"
                />
                <path
                  d="M44 210 C42 92, 72 28, 120 26 C168 28, 198 92, 196 210 Z"
                  fill="#065f46"
                />
                <path
                  d="M64 198 C64 106, 86 52, 120 50 C154 52, 176 106, 176 198 Z"
                  fill="#04221a"
                />
                <path
                  d="M84 96 L120 82 L156 96 L152 166 L120 192 L88 166 Z"
                  fill="url(#doomHeroSteel)"
                />
                <rect x="94" y="118" width="20" height="8" rx="4" fill="#34d399" />
                <rect x="126" y="118" width="20" height="8" rx="4" fill="#34d399" />
                <path
                  d="M100 150 H140 M103 160 H137 M107 170 H133"
                  stroke="#111827"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 240 280"
                style={{ transform: `scale(${speakScale})` }}
                className="h-[74%] w-auto transition-transform duration-150 ease-out"
                aria-hidden="true"
              >
                <rect x="110" y="28" width="20" height="28" rx="10" fill="#64748b" />
                <circle
                  cx="120"
                  cy="22"
                  r="11"
                  fill={isHazel ? "#fda4af" : "#38bdf8"}
                />
                <rect
                  x="48"
                  y="56"
                  width="144"
                  height="122"
                  rx="48"
                  fill="#e2e8f0"
                />
                <rect
                  x="64"
                  y="74"
                  width="112"
                  height="86"
                  rx="34"
                  fill="#020617"
                />
                <circle
                  cx="96"
                  cy="112"
                  r="12"
                  fill={isHazel ? "#fecdd3" : "#7dd3fc"}
                />
                <circle
                  cx="144"
                  cy="112"
                  r="12"
                  fill={isHazel ? "#fecdd3" : "#7dd3fc"}
                />
                <path
                  d="M98 136 Q120 150 142 136"
                  fill="none"
                  stroke={isHazel ? "#fda4af" : "#bae6fd"}
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <path
                  d="M42 280 C48 214, 78 194, 120 194 C162 194, 192 214, 198 280 Z"
                  fill="#cbd5e1"
                />
              </svg>
            )}
          </div>
        )}

        {/* Audio-reactive ambient speaking aura */}
        {phase === "listening" && isPlayingAudio && (
          <div
            aria-hidden="true"
            style={{ opacity: 0.35 + Math.min(0.55, playbackLevel * 0.9) }}
            className={`pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t ${speakingGlowClass} transition-opacity duration-100`}
          />
        )}
      </div>

      {/* Top Overlay: Boy / Girl Robot Switcher + User PiP */}
      <div className="relative z-10 flex items-start justify-between gap-2.5 bg-gradient-to-b from-slate-950/75 via-slate-950/30 to-transparent p-3.5 sm:p-5">
        <div className="flex flex-col gap-2">
          {/* Instant Boy / Girl Robot Switcher */}
          <div
            role="group"
            aria-label="Choose Harry or Hazel robot"
            className="inline-flex items-center rounded-2xl bg-slate-950/65 p-1 ring-1 ring-white/20 backdrop-blur-md"
          >
            {[
              { robot: harryPersona, role: "Boy" },
              { robot: hazelPersona, role: "Girl" },
            ].map(({ robot, role }) => {
              const selected = persona.id === robot.id;
              return (
                <button
                  key={robot.id}
                  type="button"
                  disabled={isSessionActive}
                  onClick={() => onSelectRobot(robot)}
                  className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap disabled:opacity-60 sm:px-3.5 ${
                    selected
                      ? robot.id === hazelPersona.id
                        ? "bg-rose-400/95 text-slate-950 shadow-sm"
                        : "bg-sky-400/95 text-slate-950 shadow-sm"
                      : "text-white/85 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span>{robot.name}</span>
                  <span
                    className={`text-[10px] font-medium ${
                      selected ? "text-slate-900/75" : "text-white/55"
                    }`}
                  >
                    {role}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pl-1 text-xs font-medium text-white/90 drop-shadow-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                phase === "listening"
                  ? isPlayingAudio
                    ? isHazel
                      ? "bg-rose-300"
                      : "bg-sky-400"
                    : "bg-emerald-400"
                  : phase === "connecting"
                    ? "bg-amber-400"
                    : "bg-white/60"
              }`}
            />
            <span>{statusLabel}</span>
            {phase === "listening" && (
              <>
                <span aria-hidden="true" className="text-white/50">
                  ·
                </span>
                <span className="font-mono tabular-nums text-white/85">
                  {formatElapsed(elapsedSeconds)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* User Picture-in-Picture (Self Avatar) */}
        <button
          type="button"
          onClick={onOpenUserPicker}
          aria-label="Edit your avatar"
          className={`group relative h-20 w-16 shrink-0 overflow-hidden rounded-2xl bg-slate-900 shadow-lg transition-all duration-150 hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-24 sm:w-20 ${
            phase === "listening" && !isPlayingAudio && micLevel > 0.08
              ? "ring-2 ring-emerald-400"
              : "ring-1 ring-white/30"
          }`}
        >
          {showUserImage ? (
            <img
              src={userImage || ""}
              alt={userName}
              referrerPolicy="no-referrer"
              onError={() => setUserImgFailed(true)}
              className="h-full w-full object-cover object-top"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center font-display text-lg font-bold text-white ${userBgClass}`}
            >
              {userInitials}
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 to-transparent px-1.5 pb-1 pt-3 text-center">
            <span className="block truncate text-[10px] font-medium text-white/95">
              {userName}
            </span>
          </div>
        </button>
      </div>

      {/* Bottom Scrim: Live Caption + Robot Name + Voice-Reactive Call Dock */}
      <div className="relative z-10 flex flex-col gap-3.5 bg-gradient-to-t from-slate-950/94 via-slate-950/65 to-transparent px-4 pb-4 pt-16 sm:px-6 sm:pb-5">
        {/* Live Subtitle Overlay */}
        {activeSubtitle && (
          <div className="max-w-lg rounded-2xl bg-slate-950/45 px-3.5 py-2.5 ring-1 ring-white/10 backdrop-blur-sm">
            <p
              dir="auto"
              className="line-clamp-3 font-display text-[15px] font-medium leading-snug text-white sm:text-base"
            >
              <span className="mr-1.5 text-xs font-semibold text-white/70">
                {liveAiText.trim() ? `${personaName}:` : `${userName}:`}
              </span>
              {activeSubtitle}
            </p>
          </div>
        )}

        {/* Robot Identity + Live Waveform */}
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-bold tracking-tight text-white sm:text-[1.75rem]">
              {personaName}
            </h1>
            <p className="truncate text-xs text-white/75 sm:text-sm">
              {persona.tagline}
            </p>
          </div>

          <AudioMeter
            level={isPlayingAudio ? playbackLevel : micLevel}
            active={phase === "listening"}
            barClass={meterBarClass}
            label="Live speech activity"
          />
        </div>

        {/* Thumb-Friendly Mobile & Desktop Call Controls */}
        <div className="flex items-center justify-between gap-2.5 border-t border-white/15 pt-3.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenAiPicker}
            className="flex min-h-[46px] items-center gap-2 rounded-xl bg-white/12 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/22 whitespace-nowrap shrink-0"
          >
            <Users className="h-4 w-4" />
            <span>More AI</span>
          </button>

          <button
            type="button"
            onClick={onToggleTalk}
            className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold shadow-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap sm:max-w-[240px] ${
              isSessionActive
                ? "bg-red-600 text-white hover:bg-red-700"
                : isHazel
                  ? "bg-rose-400 text-slate-950 hover:bg-rose-300"
                  : "bg-sky-400 text-slate-950 hover:bg-sky-300"
            }`}
          >
            {isSessionActive ? (
              <>
                <PhoneOff className="h-4 w-4" />
                <span>{phase === "connecting" ? "Cancel" : "End call"}</span>
              </>
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span>Talk to {personaName}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleAudio}
            aria-label={audioOutputEnabled ? "Mute robot voice" : "Unmute robot voice"}
            className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-white/12 text-white backdrop-blur-md transition-colors hover:bg-white/22"
          >
            {audioOutputEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4 text-rose-300" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
