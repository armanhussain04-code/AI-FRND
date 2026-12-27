import { useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Loader2,
  Play,
  Trash2,
  Volume2,
} from "lucide-react";
import { playPronunciation } from "../lib/ttsPlayer";
import { computeWordDiff } from "../lib/wordDiff";
import type { SavedMistake, SessionSummary } from "../types/translator";

interface PracticeViewProps {
  mistakes: SavedMistake[];
  summary: SessionSummary | null;
  voiceName: string;
  onToggleMastered: (id: string) => void;
  onDeleteMistake: (id: string) => void;
  onClearMistakes: () => void;
  onGenerateSummary: () => Promise<void>;
  generatingSummary: boolean;
  summaryError: string | null;
  userTurnCount: number;
  onGoToCoach: () => void;
}

export function PracticeView({
  mistakes,
  summary,
  voiceName,
  onToggleMastered,
  onDeleteMistake,
  onClearMistakes,
  onGenerateSummary,
  generatingSummary,
  summaryError,
  userTurnCount,
  onGoToCoach,
}: PracticeViewProps) {
  const [filter, setFilter] = useState<"all" | "active" | "mastered">("all");
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    if (filter === "active") return mistakes.filter((m) => !m.mastered);
    if (filter === "mastered") return mistakes.filter((m) => m.mastered);
    return mistakes;
  }, [mistakes, filter]);

  const masteredCount = mistakes.filter((m) => m.mastered).length;
  const activeCount = mistakes.length - masteredCount;

  const handlePlay = async (key: string, text: string, rate = 1) => {
    setPlayError(null);
    setPlayingKey(key);
    try {
      await playPronunciation(text, { voiceName, playbackRate: rate });
    } catch (err) {
      setPlayError(
        err instanceof Error ? err.message : "Could not play audio."
      );
    } finally {
      setPlayingKey((prev) => (prev === key ? null : prev));
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1400);
    } catch {
      // Ignore clipboard failures inside restricted frames.
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 py-2">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Practice notebook
          </h1>
          <p className="mt-1 text-sm text-slate-500 tabular-nums">
            {mistakes.length === 0
              ? "Detected mistakes from AI Coach are saved here automatically."
              : `${activeCount} to practice · ${masteredCount} mastered`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onGenerateSummary()}
          disabled={generatingSummary || userTurnCount < 2}
          className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          {generatingSummary ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileText className="h-4 w-4" />
          )}
          <span>
            {generatingSummary ? "Analyzing session..." : "Generate AI report"}
          </span>
        </button>
      </div>

      {summaryError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {summaryError}
        </div>
      )}

      {playError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          {playError}
        </div>
      )}

      {/* AI Session Report Card */}
      {summary && (
        <section
          aria-label="AI session report"
          className="rounded-2xl border border-slate-200/85 bg-white p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-baseline gap-3">
              <h2 className="font-display text-lg font-semibold text-slate-950">
                Session report
              </h2>
              <span className="font-mono text-sm font-semibold text-blue-700 tabular-nums">
                Estimated {summary.estimatedLevel}
              </span>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {new Date(summary.generatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>

          {summary.overallNote && (
            <p dir="auto" className="mt-4 text-[15px] leading-relaxed text-slate-700">
              {summary.overallNote}
            </p>
          )}

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-emerald-800">
                What you did well
              </h3>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                {summary.strengths.length > 0 ? (
                  summary.strengths.map((item, idx) => (
                    <li key={idx} dir="auto" className="leading-snug">
                      {item}
                    </li>
                  ))
                ) : (
                  <li className="text-slate-400">Keep speaking to build strengths.</li>
                )}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-amber-800">
                Focus areas next
              </h3>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                {summary.recurringMistakes.length > 0 ? (
                  summary.recurringMistakes.map((item, idx) => (
                    <li key={idx} dir="auto" className="leading-snug">
                      {item}
                    </li>
                  ))
                ) : (
                  <li className="text-slate-400">No recurring patterns detected.</li>
                )}
              </ul>
            </div>
          </div>

          {summary.practiceSentences.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-500">
                Say these aloud to practice
              </h3>
              <div className="mt-2.5 divide-y divide-slate-100">
                {summary.practiceSentences.map((sentence, idx) => {
                  const key = `summary-${idx}`;
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <p dir="auto" className="text-sm font-medium text-slate-900">
                        {sentence}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handlePlay(key, sentence, 1)}
                        disabled={playingKey === key}
                        className="flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-200 disabled:opacity-50"
                      >
                        {playingKey === key ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                        <span>Hear</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Filter & Clear Controls */}
      {mistakes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl bg-slate-200/60 p-1">
            {(
              [
                { id: "all", label: `All (${mistakes.length})` },
                { id: "active", label: `To practice (${activeCount})` },
                { id: "mastered", label: `Mastered (${masteredCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] rounded-lg px-3.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearMistakes();
                  setConfirmClear(false);
                }}
                className="min-h-[36px] rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700"
              >
                Confirm clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/60"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear notebook</span>
            </button>
          )}
        </div>
      )}

      {/* Mistakes List */}
      {mistakes.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No saved corrections yet
          </h2>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            Talk with AI Coach for a few turns and every grammar or phrasing
            upgrade is automatically collected here for easy audio review.
          </p>
          <button
            type="button"
            onClick={onGoToCoach}
            className="mt-6 min-h-[44px] rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            Open AI Coach
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center text-sm text-slate-500">
          No items in this filter.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/85 bg-white">
          {filtered.map((item) => {
            const diff = computeWordDiff(item.original, item.corrected);
            const normalKey = `${item.id}-1x`;
            const slowKey = `${item.id}-slow`;
            return (
              <article
                key={item.id}
                className={`space-y-3 p-5 sm:p-6 ${item.mastered ? "opacity-75" : ""}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-amber-800">
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.language === "auto" ? "Auto" : item.language}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {new Date(item.timestamp).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleMastered(item.id)}
                      className={`flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        item.mastered
                          ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{item.mastered ? "Mastered" : "Mark mastered"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.id, item.corrected)}
                      aria-label="Copy corrected sentence"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {copiedId === item.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteMistake(item.id)}
                      aria-label="Remove item"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Word Diff */}
                <p dir="auto" className="text-[15px] leading-relaxed">
                  {diff.map((tok, i) => (
                    <span
                      key={i}
                      className={
                        tok.type === "removed"
                          ? "mr-1 text-rose-700 line-through decoration-rose-400"
                          : tok.type === "added"
                            ? "mr-1 rounded bg-emerald-50 px-1 font-semibold text-emerald-800"
                            : "mr-1 text-slate-800"
                      }
                    >
                      {tok.value}
                    </span>
                  ))}
                </p>

                {item.explanation && (
                  <p dir="auto" className="text-xs leading-relaxed text-slate-600">
                    {item.explanation}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handlePlay(normalKey, item.corrected, 1)}
                    disabled={playingKey === normalKey}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {playingKey === normalKey ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3 fill-current" />
                    )}
                    <span>Hear it</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePlay(slowKey, item.corrected, 0.72)}
                    disabled={playingKey === slowKey}
                    className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {playingKey === slowKey ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    <span>Slow 0.72×</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
