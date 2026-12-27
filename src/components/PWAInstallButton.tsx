import { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 ${
          compact
            ? "min-h-[36px] px-3 py-1.5 text-xs"
            : "min-h-[40px] px-4 py-2 text-xs"
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 ${
            compact
              ? "min-h-[36px] px-3 py-1.5 text-xs"
              : "min-h-[40px] px-3.5 py-2 text-xs"
          }`}
        >
          <Share className="h-3.5 w-3.5" />
          <span>Add App</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install on iPhone or iPad"
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 backdrop-blur-xs sm:items-center"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-slate-950">
                  Mobile Home Screen par add karein
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-slate-600">
                <li>
                  1. Safari ke niche <strong>Share</strong> button par tap karein.
                </li>
                <li>
                  2. Neeche scroll karke <strong>Add to Home Screen</strong> chunein.
                </li>
                <li>
                  3. <strong>Add</strong> dabate hi Harry & Hazel app icon phone par aa jayega.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
