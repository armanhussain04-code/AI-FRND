import { useEffect, useState } from "react";
import { RefreshCw, Volume2, VolumeX } from "lucide-react";
import {
  FALLBACK_PRESET_VOICES,
  type CaptionScale,
  type PresetVoice,
  type TranslatorSettings,
} from "../types/translator";

interface SettingsViewProps {
  settings: TranslatorSettings;
  onChange: (next: Partial<TranslatorSettings>) => void;
  isSessionActive: boolean;
}

export function SettingsView({
  settings,
  onChange,
  isSessionActive,
}: SettingsViewProps) {
  const [voices, setVoices] = useState<PresetVoice[]>(FALLBACK_PRESET_VOICES);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voicesError, setVoicesError] = useState<string | null>(null);

  const fetchVoices = async () => {
    setLoadingVoices(true);
    setVoicesError(null);
    try {
      const res = await fetch("/api/voices");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Could not load additional preset voices.");
      }
      const data = (await res.json()) as { voices?: PresetVoice[] };
      if (Array.isArray(data.voices) && data.voices.length > 0) {
        setVoices(data.voices);
      }
    } catch (err) {
      setVoicesError(
        err instanceof Error
          ? err.message
          : "Using built-in preset voices while offline."
      );
    } finally {
      setLoadingVoices(false);
    }
  };

  useEffect(() => {
    void fetchVoices();
  }, []);

  const scaleOptions: { id: CaptionScale; label: string }[] = [
    { id: "standard", label: "Standard" },
    { id: "large", label: "Large" },
    { id: "xlarge", label: "Extra large" },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 py-2">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
          Interpreter settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isSessionActive
            ? "Voice and glossary changes apply the next time a speaker starts or switches turns."
            : "Customize voice output, captions, and layout for your conversation."}
        </p>
      </div>

      {/* Voice Output */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-950">
              Voice output
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Mirror each speaker’s natural voice or choose a single preset voice.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchVoices()}
            disabled={loadingVoices}
            className="flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingVoices ? "animate-spin" : ""}`}
            />
            <span>Refresh voices</span>
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => onChange({ voiceMode: "mirror" })}
              className={`min-h-[38px] rounded-lg px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                settings.voiceMode === "mirror"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Mirror speaker voice
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  voiceMode:
                    settings.voiceMode === "mirror"
                      ? voices[0]?.id || "Zephyr"
                      : settings.voiceMode,
                })
              }
              className={`min-h-[38px] rounded-lg px-4 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                settings.voiceMode !== "mirror"
                  ? "bg-white text-slate-950 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Preset voice
            </button>
          </div>
        </div>

        {settings.voiceMode !== "mirror" && (
          <div className="mt-4">
            <label
              htmlFor="preset-voice-select"
              className="block text-xs font-medium text-slate-600"
            >
              Select voice
            </label>
            <select
              id="preset-voice-select"
              value={settings.voiceMode}
              onChange={(e) => onChange({ voiceMode: e.target.value })}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 focus:border-slate-400 focus:outline-none sm:max-w-sm"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.display_name}
                  {v.gender ? ` · ${v.gender}` : ""}
                  {v.accent ? ` · ${v.accent}` : ""}
                </option>
              ))}
            </select>
            {voicesError && (
              <p className="mt-2 text-xs text-amber-700">{voicesError}</p>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                onChange({ audioOutputEnabled: !settings.audioOutputEnabled })
              }
              className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                settings.audioOutputEnabled
                  ? "border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100"
                  : "border-slate-200 bg-white text-slate-400 hover:bg-slate-50"
              }`}
              aria-label={
                settings.audioOutputEnabled
                  ? "Mute translated speech"
                  : "Unmute translated speech"
              }
            >
              {settings.audioOutputEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>
            <div>
              <div className="text-sm font-medium text-slate-900">
                Spoken playback
              </div>
              <div className="text-xs text-slate-500">
                {settings.audioOutputEnabled ? "Enabled" : "Muted (captions only)"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:w-56">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              aria-label="Output volume"
              disabled={!settings.audioOutputEnabled}
              value={settings.outputVolume}
              onChange={(e) =>
                onChange({ outputVolume: Number(e.target.value) })
              }
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-slate-900 disabled:opacity-40"
            />
            <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-500">
              {Math.round(settings.outputVolume * 100)}%
            </span>
          </div>
        </div>
      </section>

      {/* Translation Options */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-950">
          Translation preferences
        </h2>

        <div className="mt-4 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Echo same-language speech
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                When off, speech already in the target language won’t be repeated back aloud.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.echoTargetLanguage}
              onClick={() =>
                onChange({ echoTargetLanguage: !settings.echoTargetLanguage })
              }
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                settings.echoTargetLanguage ? "bg-slate-900" : "bg-slate-200"
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.echoTargetLanguage
                    ? "translate-x-6"
                    : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <label
              htmlFor="glossary-input"
              className="block text-sm font-medium text-slate-900"
            >
              Glossary & proper nouns
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              Optional names, acronyms, or domain terms to preserve accurately.
            </p>
            <textarea
              id="glossary-input"
              rows={2}
              maxLength={300}
              value={settings.glossary}
              onChange={(e) => onChange({ glossary: e.target.value })}
              placeholder="e.g., Dr. Alvarez, cardiology clinic, Parley"
              className="mt-2 w-full resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
            />
            <div className="mt-1 text-right font-mono text-[11px] tabular-nums text-slate-400">
              {settings.glossary.length}/300
            </div>
          </div>
        </div>
      </section>

      {/* Display & Table Layout */}
      <section className="rounded-2xl border border-slate-200/85 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-950">
          Display & table layout
        </h2>

        <div className="mt-4 space-y-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Caption text size
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Adjust live readability for handheld or across-the-table use.
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {scaleOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ captionScale: opt.id })}
                  className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.captionScale === opt.id
                      ? "bg-white text-slate-950 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-start justify-between gap-4 border-t border-slate-100 pt-5">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Face-to-face flip mode
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Stacks both sides and rotates Speaker B 180° for laying a device flat between two people.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.faceToFaceFlip}
              onClick={() =>
                onChange({ faceToFaceFlip: !settings.faceToFaceFlip })
              }
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                settings.faceToFaceFlip ? "bg-slate-900" : "bg-slate-200"
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.faceToFaceFlip ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <div className="flex items-start justify-between gap-4 border-t border-slate-100 pt-5">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Show paired reference line
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Display the original sentence softly beneath its translation inside the live panels.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.showOriginalInBubble}
              onClick={() =>
                onChange({
                  showOriginalInBubble: !settings.showOriginalInBubble,
                })
              }
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
                settings.showOriginalInBubble ? "bg-slate-900" : "bg-slate-200"
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  settings.showOriginalInBubble
                    ? "translate-x-6"
                    : "translate-x-1"
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      <p className="text-xs text-slate-400">
        Your language selections and conversation history are stored locally in this browser.
      </p>
    </div>
  );
}
