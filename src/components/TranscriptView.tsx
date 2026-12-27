import { useMemo, useState } from "react";
import { Check, Copy, Download, Loader2, Search, Trash2, Volume2 } from "lucide-react";
import { getLanguageByCode } from "../data/languages";
import { playPronunciation } from "../lib/ttsPlayer";
import type { ConversationTurn } from "../types/translator";

interface TranscriptViewProps {
  turns: ConversationTurn[];
  onClearAll: () => void;
  onStartLive: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function TranscriptView({
  turns,
  onClearAll,
  onStartLive,
}: TranscriptViewProps) {
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const handlePlay = async (id: string, text: string) => {
    if (!text.trim()) return;
    setPlayingId(id);
    try {
      await playPronunciation(text.trim(), { playbackRate: 1 });
    } catch {
      // Ignore audio errors gracefully.
    } finally {
      setPlayingId((prev) => (prev === id ? null : prev));
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return turns;
    return turns.filter(
      (turn) =>
        turn.originalText.toLowerCase().includes(q) ||
        turn.translatedText.toLowerCase().includes(q) ||
        getLanguageByCode(turn.sourceLang).name.toLowerCase().includes(q) ||
        getLanguageByCode(turn.targetLang).name.toLowerCase().includes(q)
    );
  }, [turns, query]);

  const buildPlainText = () =>
    turns
      .map((turn) => {
        const src = getLanguageByCode(turn.sourceLang).name;
        const tgt = getLanguageByCode(turn.targetLang).name;
        const time = formatTime(turn.timestamp);
        const lines = [
          `[${time}] Speaker ${turn.speaker} (${src} → ${tgt})`,
        ];
        if (turn.originalText.trim()) {
          lines.push(`  ${src}: ${turn.originalText.trim()}`);
        }
        if (turn.translatedText.trim()) {
          lines.push(`  ${tgt}: ${turn.translatedText.trim()}`);
        }
        return lines.join("\n");
      })
      .join("\n\n");

  const handleCopyTurn = async (turn: ConversationTurn) => {
    const text = [turn.originalText.trim(), turn.translatedText.trim()]
      .filter(Boolean)
      .join("\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(turn.id);
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard may be unavailable inside restricted iframes.
    }
  };

  const handleCopyAll = async () => {
    if (turns.length === 0) return;
    try {
      await navigator.clipboard.writeText(buildPlainText());
      setCopiedAll(true);
      window.setTimeout(() => setCopiedAll(false), 1600);
    } catch {
      // Ignore clipboard failure.
    }
  };

  const handleExport = () => {
    if (turns.length === 0) return;
    const blob = new Blob([buildPlainText()], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `parley-transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleConfirmClear = () => {
    onClearAll();
    setConfirmClear(false);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 py-2">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            Conversation transcript
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {turns.length === 0
              ? "Spoken turns and translations will appear here automatically."
              : `${turns.length} ${turns.length === 1 ? "turn" : "turns"} saved in this browser`}
          </p>
        </div>

        {turns.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAll()}
              className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap shrink-0"
            >
              {copiedAll ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>{copiedAll ? "Copied" : "Copy all"}</span>
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              <span>Export .txt</span>
            </button>
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleConfirmClear}
                  className="min-h-[40px] rounded-lg bg-red-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="flex min-h-[40px] items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:bg-red-50 hover:text-red-700 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-4 w-4" />
                <span>Clear</span>
              </button>
            )}
          </div>
        )}
      </div>

      {turns.length > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search phrases or languages..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      )}

      {turns.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-16 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            No conversation recorded yet
          </h2>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
            Start a live one-to-one translation session and every spoken phrase
            and its translation will be logged here.
          </p>
          <button
            type="button"
            onClick={onStartLive}
            className="mt-6 min-h-[44px] rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
          >
            Go to live session
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center text-sm text-slate-500">
          No entries match "{query}".
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/85 bg-white">
          {filtered.map((turn) => {
            const src = getLanguageByCode(turn.sourceLang);
            const tgt = getLanguageByCode(turn.targetLang);
            const isA = turn.speaker === "A";
            return (
              <article
                key={turn.id}
                className="flex flex-col gap-3 px-5 py-5 sm:px-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        isA ? "text-blue-700" : "text-teal-700"
                      }`}
                    >
                      Speaker {turn.speaker}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {src.name} → {tgt.name}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatTime(turn.timestamp)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {turn.translatedText.trim() && (
                      <button
                        type="button"
                        onClick={() => void handlePlay(turn.id, turn.translatedText)}
                        disabled={playingId === turn.id}
                        aria-label="Play translated audio"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                      >
                        {playingId === turn.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyTurn(turn)}
                      aria-label="Copy entry"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      {copiedId === turn.id ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 sm:gap-6">
                  <div>
                    <div className="text-xs text-slate-400">{src.name}</div>
                    <p
                      dir={src.rtl ? "rtl" : "ltr"}
                      className="mt-1 text-[15px] leading-relaxed text-slate-700"
                    >
                      {turn.originalText || "—"}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">{tgt.name}</div>
                    <p
                      dir={tgt.rtl ? "rtl" : "ltr"}
                      className="mt-1 text-[15px] font-medium leading-relaxed text-slate-950"
                    >
                      {turn.translatedText || "—"}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
