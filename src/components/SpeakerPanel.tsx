import { Mic, Square, Volume2, Copy, Check } from "lucide-react";
import { useState } from "react";
import { getLanguageByCode } from "../data/languages";
import type {
  CaptionScale,
  SessionPhase,
  SpeakerSide,
} from "../types/translator";
import { AudioMeter } from "./AudioMeter";
import { LanguageSelector } from "./LanguageSelector";

interface SpeakerPanelProps {
  side: SpeakerSide;
  speakerLabel: string;
  languageCode: string;
  targetLanguageCode: string;
  onLanguageChange: (code: string) => void;
  phase: SessionPhase;
  isThisSpeakerActive: boolean;
  isOtherSpeakerActive: boolean;
  isPlayingAudio: boolean;
  micLevel: number;
  playbackLevel: number;
  primaryText: string;
  primaryIsTranslation: boolean;
  secondaryText: string;
  showSecondary: boolean;
  captionScale: CaptionScale;
  rotated?: boolean;
  onToggleSpeak: () => void;
}

const SCALE_CLASSES: Record<CaptionScale, string> = {
  standard: "text-xl sm:text-2xl leading-snug",
  large: "text-2xl sm:text-[1.75rem] leading-[1.32]",
  xlarge: "text-[1.75rem] sm:text-[2.15rem] leading-[1.24]",
};

export function SpeakerPanel({
  side,
  speakerLabel,
  languageCode,
  targetLanguageCode,
  onLanguageChange,
  phase,
  isThisSpeakerActive,
  isOtherSpeakerActive,
  isPlayingAudio,
  micLevel,
  playbackLevel,
  primaryText,
  primaryIsTranslation,
  secondaryText,
  showSecondary,
  captionScale,
  rotated = false,
  onToggleSpeak,
}: SpeakerPanelProps) {
  const [copied, setCopied] = useState(false);

  const lang = getLanguageByCode(languageCode);
  const targetLang = getLanguageByCode(targetLanguageCode);

  const isA = side === "A";
  const accentText = isA ? "text-blue-700" : "text-teal-700";
  const meterBar = isA ? "bg-blue-600" : "bg-teal-600";
  const activeBorder = isA ? "border-blue-300" : "border-teal-300";
  const activeRing = isA ? "bg-blue-50/55" : "bg-teal-50/55";
  const buttonIdle = isA
    ? "bg-blue-700 text-white hover:bg-blue-800 active:scale-[0.99]"
    : "bg-teal-700 text-white hover:bg-teal-800 active:scale-[0.99]";
  const buttonActive = "bg-slate-900 text-white hover:bg-slate-800 active:scale-[0.99]";

  const isConnectingThis = isThisSpeakerActive && phase === "connecting";
  const isListeningThis = isThisSpeakerActive && phase === "listening";
  const isReceivingTranslation = isOtherSpeakerActive && (isPlayingAudio || primaryIsTranslation);

  const stateText = isConnectingThis
    ? "Connecting"
    : isListeningThis
      ? `Listening · translating to ${targetLang.name}`
      : isOtherSpeakerActive
        ? isPlayingAudio
          ? `Speaking translation`
          : `Receiving translation`
        : `Ready to speak`;

  const meterActive = isListeningThis || (isOtherSpeakerActive && isPlayingAudio);
  const meterLevel = isListeningThis ? micLevel : playbackLevel;

  const handleCopy = async () => {
    if (!primaryText.trim()) return;
    try {
      await navigator.clipboard.writeText(primaryText.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be unavailable inside restricted iframes.
    }
  };

  return (
    <section
      aria-label={`${speakerLabel} (${lang.name})`}
      className={`relative flex min-h-[260px] flex-1 flex-col justify-between rounded-2xl border bg-white p-5 transition-colors duration-200 sm:min-h-[340px] sm:p-7 ${
        rotated ? "rotate-180" : ""
      } ${
        isListeningThis || isConnectingThis
          ? `${activeBorder} ${activeRing}`
          : "border-slate-200/85"
      }`}
    >
      {/* Header Row: Speaker label + searchable language selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span className={accentText}>{speakerLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stateText}</span>
          </div>
          <LanguageSelector
            value={languageCode}
            onChange={onLanguageChange}
            disabled={isListeningThis || isConnectingThis}
            accentClass={accentText}
            label={`${speakerLabel} language`}
          />
        </div>

        <div className="flex items-center gap-2">
          {primaryText.trim() && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label="Copy current text"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          )}
          <AudioMeter
            level={meterLevel}
            active={meterActive}
            barClass={isReceivingTranslation && !isListeningThis ? (isA ? "bg-teal-600" : "bg-blue-600") : meterBar}
            label={`${speakerLabel} audio activity`}
          />
        </div>
      </div>

      {/* Live Caption Viewport */}
      <div className="my-5 flex flex-1 flex-col justify-center">
        {primaryText.trim() ? (
          <div className="space-y-3">
            <p
              dir={lang.rtl ? "rtl" : "ltr"}
              className={`font-display font-semibold tracking-tight text-slate-950 ${SCALE_CLASSES[captionScale]} ${
                primaryIsTranslation ? "" : "text-slate-900"
              }`}
              style={{ textWrap: "balance" }}
            >
              {primaryText}
            </p>
            {showSecondary && secondaryText.trim() && (
              <p
                dir="auto"
                className="border-t border-slate-100 pt-2.5 text-sm leading-relaxed text-slate-500 sm:text-[15px]"
              >
                {secondaryText}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <p className="font-display text-lg font-medium text-slate-400 sm:text-xl">
              {isListeningThis
                ? `Speak in ${lang.name}...`
                : isConnectingThis
                  ? "Starting live translation..."
                  : isOtherSpeakerActive
                    ? `Translated ${targetLang.name} will appear here`
                    : `Tap Speak to translate ${lang.name} to ${targetLang.name}`}
            </p>
            {!isThisSpeakerActive && !isOtherSpeakerActive && (
              <p className="text-sm text-slate-400">
                Real-time speech and live captions in {targetLang.name}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
        <div className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
          {isOtherSpeakerActive && isPlayingAudio ? (
            <>
              <Volume2 className="h-3.5 w-3.5 text-slate-600" />
              <span>Playing translated voice</span>
            </>
          ) : (
            <span>
              {lang.name} → {targetLang.name}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleSpeak}
          className={`flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl px-6 py-3 text-[15px] font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 sm:w-auto sm:min-w-[200px] whitespace-nowrap shrink-0 ${
            isListeningThis || isConnectingThis ? buttonActive : buttonIdle
          }`}
        >
          {isListeningThis || isConnectingThis ? (
            <>
              <Square className="h-4 w-4 fill-current" />
              <span>{isConnectingThis ? "Cancel" : "Stop speaking"}</span>
            </>
          ) : (
            <>
              <Mic className="h-[18px] w-[18px]" />
              <span>
                {isOtherSpeakerActive ? `Switch to ${lang.name}` : `Speak ${lang.name}`}
              </span>
            </>
          )}
        </button>
      </div>
    </section>
  );
}
