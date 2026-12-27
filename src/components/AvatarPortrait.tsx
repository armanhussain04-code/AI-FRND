import { useEffect, useState } from "react";
import type { PersonaSvgKind } from "../data/personas";

interface AvatarPortraitProps {
  name: string;
  imageUrl?: string | null;
  svgKind?: PersonaSvgKind;
  initials?: string;
  bgClass?: string;
  sizeClass?: string;
  className?: string;
}

function renderCustomEmblem(kind: PersonaSvgKind, initials: string) {
  switch (kind) {
    case "doom":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="doomBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#064e3b" />
              <stop offset="100%" stopColor="#091512" />
            </linearGradient>
            <linearGradient id="doomSteel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d1d5db" />
              <stop offset="55%" stopColor="#6b7280" />
              <stop offset="100%" stopColor="#374151" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#doomBg)" />
          {/* Emerald hood */}
          <path
            d="M16 96 C18 46, 30 16, 50 14 C70 16, 82 46, 84 96 Z"
            fill="#047857"
            opacity="0.92"
          />
          <path
            d="M28 92 C28 52, 36 26, 50 24 C64 26, 72 52, 72 92 Z"
            fill="#052e23"
          />
          {/* Steel faceplate mask */}
          <path
            d="M34 38 L50 32 L66 38 L64 68 L50 78 L36 68 Z"
            fill="url(#doomSteel)"
          />
          <path d="M50 32 L50 78" stroke="#1f2937" strokeWidth="1.5" opacity="0.45" />
          {/* Glowing brow visor slit */}
          <rect x="38" y="47" width="9" height="4" rx="2" fill="#34d399" />
          <rect x="53" y="47" width="9" height="4" rx="2" fill="#34d399" />
          {/* Mask grille */}
          <path
            d="M41 61 H59 M42 65 H58 M44 69 H56"
            stroke="#1f2937"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Cloak clasp medallions */}
          <circle cx="30" cy="83" r="5" fill="#d4af37" />
          <circle cx="70" cy="83" r="5" fill="#d4af37" />
        </svg>
      );

    case "srk":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <radialGradient id="srkSpot" cx="50%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#92400e" />
              <stop offset="55%" stopColor="#29170a" />
              <stop offset="100%" stopColor="#0f0b08" />
            </radialGradient>
          </defs>
          <rect width="100" height="100" fill="url(#srkSpot)" />
          {/* Warm cinema spotlight rays */}
          <circle cx="50" cy="36" r="28" fill="#fbbf24" opacity="0.16" />
          {/* Stylized tuxedo shoulders & crisp collar */}
          <path d="M18 100 C22 72, 34 65, 50 65 C66 65, 78 72, 82 100 Z" fill="#18181b" />
          <path d="M40 65 L50 86 L60 65 Z" fill="#f8fafc" />
          <path d="M36 66 L50 86 L43 96 L28 74 Z" fill="#27272a" />
          <path d="M64 66 L50 86 L57 96 L72 74 Z" fill="#27272a" />
          {/* Iconic golden monogram above */}
          <text
            x="50"
            y="45"
            textAnchor="middle"
            fill="#fde68a"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="24"
            letterSpacing="1.5"
          >
            {initials}
          </text>
          <path d="M32 53 H68" stroke="#f59e0b" strokeWidth="1.2" opacity="0.65" />
        </svg>
      );

    case "salman":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="skBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#27272a" />
              <stop offset="100%" stopColor="#09090b" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#skBg)" />
          {/* Cool rim light arc */}
          <circle cx="50" cy="40" r="32" fill="#38bdf8" opacity="0.09" />
          {/* Minimal aviator sunglasses motif */}
          <path
            d="M21 44 C21 38, 28 35, 39 36 C46 37, 47 41, 47 46 C47 54, 41 60, 32 59 C24 58, 21 51, 21 44 Z"
            fill="#111827"
            stroke="#d4d4d8"
            strokeWidth="2.2"
          />
          <path
            d="M79 44 C79 38, 72 35, 61 36 C54 37, 53 41, 53 46 C53 54, 59 60, 68 59 C76 58, 79 51, 79 44 Z"
            fill="#111827"
            stroke="#d4d4d8"
            strokeWidth="2.2"
          />
          <path d="M46 41 H54 M45 37 H55" stroke="#d4d4d8" strokeWidth="2" />
          <path d="M27 42 L34 52" stroke="#ffffff" strokeWidth="1.6" opacity="0.35" strokeLinecap="round" />
          <path d="M59 42 L66 52" stroke="#ffffff" strokeWidth="1.6" opacity="0.35" strokeLinecap="round" />
          {/* Turquoise bracelet accent bar below */}
          <rect x="28" y="76" width="44" height="5" rx="2.5" fill="#06b6d4" opacity="0.85" />
          <text
            x="50"
            y="72"
            textAnchor="middle"
            fill="#f4f4f5"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="11"
            letterSpacing="2.5"
          >
            {initials}
          </text>
        </svg>
      );

    case "cricket":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="crBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1e3a8a" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#crBg)" />
          <circle cx="50" cy="48" r="26" fill="#dc2626" opacity="0.9" />
          <path
            d="M32 30 Q50 50 68 70"
            fill="none"
            stroke="#fecaca"
            strokeWidth="2.2"
            strokeDasharray="3 3"
          />
          <text
            x="50"
            y="56"
            textAnchor="middle"
            fill="#ffffff"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="20"
            letterSpacing="1"
          >
            {initials}
          </text>
        </svg>
      );

    case "startup":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="stBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#stBg)" />
          <path d="M22 70 L42 50 L56 60 L78 32" fill="none" stroke="#818cf8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="78" cy="32" r="4.5" fill="#e0e7ff" />
          <text
            x="50"
            y="84"
            textAnchor="middle"
            fill="#e0e7ff"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="14"
            letterSpacing="2"
          >
            {initials}
          </text>
        </svg>
      );

    case "british":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="brBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#881337" />
              <stop offset="100%" stopColor="#1e1b4b" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#brBg)" />
          <circle cx="50" cy="50" r="30" fill="none" stroke="#fecdd3" strokeWidth="1.5" opacity="0.55" />
          <text
            x="50"
            y="58"
            textAnchor="middle"
            fill="#fff1f2"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="24"
            letterSpacing="1"
          >
            {initials}
          </text>
        </svg>
      );

    case "coach":
      return (
        <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id="pcBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0f766e" />
              <stop offset="100%" stopColor="#134e4a" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#pcBg)" />
          <g fill="#ccfbf1" opacity="0.92">
            <rect x="26" y="42" width="6" height="16" rx="3" />
            <rect x="37" y="30" width="6" height="40" rx="3" />
            <rect x="48" y="22" width="6" height="56" rx="3" />
            <rect x="59" y="34" width="6" height="32" rx="3" />
            <rect x="70" y="44" width="6" height="12" rx="3" />
          </g>
        </svg>
      );

    default:
      return null;
  }
}

export function AvatarPortrait({
  name,
  imageUrl,
  svgKind,
  initials,
  bgClass = "bg-slate-800",
  sizeClass = "h-12 w-12",
  className = "",
}: AvatarPortraitProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  const computedInitials =
    initials ||
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") ||
    "?";

  const showImage = Boolean(imageUrl) && !imgFailed;
  const showSvg = !showImage && svgKind && svgKind !== "custom";

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full ${sizeClass} ${
        showImage || showSvg ? "bg-slate-900" : bgClass
      } ${className}`}
    >
      {showImage ? (
        <img
          src={imageUrl || ""}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : showSvg ? (
        renderCustomEmblem(svgKind, computedInitials)
      ) : (
        <div className="flex h-full w-full items-center justify-center font-display font-bold tracking-tight text-white select-none">
          <span className={computedInitials.length > 2 ? "text-[0.8em]" : "text-[1em]"}>
            {computedInitials}
          </span>
        </div>
      )}
    </div>
  );
}
