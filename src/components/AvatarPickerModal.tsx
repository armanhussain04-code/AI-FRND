import { useEffect, useRef, useState } from "react";
import { Check, Trash2, Upload, X } from "lucide-react";
import {
  AI_PERSONAS,
  USER_AVATAR_PRESETS,
  type AiPersona,
} from "../data/personas";
import type { CoachSettings } from "../types/translator";
import { AvatarPortrait } from "./AvatarPortrait";

interface AvatarPickerModalProps {
  open: boolean;
  initialTab: "ai" | "user";
  settings: CoachSettings;
  onUpdate: (partial: Partial<CoachSettings>) => void;
  onClose: () => void;
  disabled?: boolean;
}

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not process image."));
          return;
        }
        // Center-crop square
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Could not load selected image."));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export function AvatarPickerModal({
  open,
  initialTab,
  settings,
  onUpdate,
  onClose,
  disabled = false,
}: AvatarPickerModalProps) {
  const [tab, setTab] = useState<"ai" | "user">(initialTab);
  const [category, setCategory] = useState<"All" | AiPersona["category"]>("All");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const userFileRef = useRef<HTMLInputElement>(null);
  const personaFileRef = useRef<HTMLInputElement>(null);
  const uploadTargetPersonaIdRef = useRef<string>("custom-persona");

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setUploadError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filteredPersonas =
    category === "All"
      ? AI_PERSONAS
      : AI_PERSONAS.filter((p) => p.category === category);

  const handleUserPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      onUpdate({ userCustomPhoto: dataUrl, userAvatarPreset: "custom-upload" });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not upload image."
      );
    }
  };

  const handlePersonaPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      const id = uploadTargetPersonaIdRef.current;
      onUpdate({
        customPersonaPhotos: {
          ...settings.customPersonaPhotos,
          [id]: dataUrl,
        },
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not upload image."
      );
    }
  };

  const selectPersona = (persona: AiPersona) => {
    if (disabled) return;
    onUpdate({
      personaId: persona.id,
      voiceName: persona.voiceName,
    });
  };

  const selectedPreset = USER_AVATAR_PRESETS.find(
    (p) => p.id === settings.userAvatarPreset
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose avatars and AI character"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-lg font-semibold text-slate-950">
              Avatars & characters
            </h2>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab("ai")}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === "ai"
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                AI Character
              </button>
              <button
                type="button"
                onClick={() => setTab("user")}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === "user"
                    ? "bg-white text-slate-950 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Your Avatar
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <input
          ref={personaFileRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handlePersonaPhotoUpload(e)}
          className="hidden"
        />
        <input
          ref={userFileRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleUserPhotoUpload(e)}
          className="hidden"
        />

        {/* Body */}
        <div className="transcript-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {uploadError && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              {uploadError}
            </div>
          )}

          {disabled && tab === "ai" && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              Stop the active conversation first to switch AI characters.
            </div>
          )}

          {tab === "ai" ? (
            <div className="space-y-4">
              {/* Category Filter */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  ["All", "Robot", "Fiction", "Cinema", "Thinkers", "Tutor"] as const
                ).map(
                  (cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        category === cat
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {cat}
                    </button>
                  )
                )}
              </div>

              {/* Character Grid */}
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredPersonas.map((persona) => {
                  const isSelected = settings.personaId === persona.id;
                  const customPhoto = settings.customPersonaPhotos[persona.id];
                  const effectiveImage = customPhoto || persona.imageUrl;
                  return (
                    <div
                      key={persona.id}
                      onClick={() => selectPersona(persona)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          selectPersona(persona);
                        }
                      }}
                      className={`group flex cursor-pointer items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-colors ${
                        disabled ? "cursor-not-allowed opacity-70" : ""
                      } ${
                        isSelected
                          ? "border-slate-900 bg-slate-50"
                          : "border-slate-200/85 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                      }`}
                    >
                      <AvatarPortrait
                        name={
                          persona.id === "custom-persona" &&
                          settings.customPersonaName.trim()
                            ? settings.customPersonaName
                            : persona.name
                        }
                        imageUrl={effectiveImage}
                        svgKind={persona.svgKind}
                        initials={persona.initials}
                        bgClass={persona.accentBg}
                        sizeClass="h-14 w-14"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-display text-sm font-semibold text-slate-950">
                            {persona.id === "custom-persona" &&
                            settings.customPersonaName.trim()
                              ? settings.customPersonaName
                              : persona.name}
                          </span>
                          {isSelected && (
                            <Check className="h-4 w-4 shrink-0 text-slate-900" />
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {persona.tagline}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                          <span>Voice: {persona.voiceName}</span>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              uploadTargetPersonaIdRef.current = persona.id;
                              personaFileRef.current?.click();
                            }}
                            className="font-medium text-blue-700 hover:underline"
                          >
                            {customPhoto ? "Change photo" : "Upload photo"}
                          </button>
                          {customPhoto && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = { ...settings.customPersonaPhotos };
                                delete next[persona.id];
                                onUpdate({ customPersonaPhotos: next });
                              }}
                              aria-label="Remove custom photo"
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Custom Character Fields */}
              {settings.personaId === "custom-persona" && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div>
                    <label
                      htmlFor="custom-char-name"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Character name
                    </label>
                    <input
                      id="custom-char-name"
                      type="text"
                      maxLength={60}
                      value={settings.customPersonaName}
                      onChange={(e) =>
                        onUpdate({ customPersonaName: e.target.value })
                      }
                      placeholder="e.g., Sherlock Holmes, Virat Kohli, Batman"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-char-prompt"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Personality & speaking style
                    </label>
                    <textarea
                      id="custom-char-prompt"
                      rows={2}
                      maxLength={500}
                      value={settings.customPersonaPrompt}
                      onChange={(e) =>
                        onUpdate({ customPersonaPrompt: e.target.value })
                      }
                      placeholder="e.g., Calm detective who loves logical thinking, witty Hinglish tone, corrects grammar sharply."
                      className="mt-1 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-400">
                Character modes are playful conversational roleplay inspired by
                each archetype. You can upload your own local photo for any
                character (stored only in this browser).
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Live User Preview */}
              <div className="flex items-center gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
                <AvatarPortrait
                  name={settings.userName || "You"}
                  imageUrl={
                    settings.userAvatarPreset === "custom-upload"
                      ? settings.userCustomPhoto
                      : selectedPreset?.imageUrl
                  }
                  bgClass={selectedPreset?.bg || "bg-blue-700"}
                  sizeClass="h-16 w-16"
                />
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor="user-display-name"
                    className="block text-xs font-medium text-slate-500"
                  >
                    Your name
                  </label>
                  <input
                    id="user-display-name"
                    type="text"
                    maxLength={40}
                    value={settings.userName}
                    onChange={(e) => onUpdate({ userName: e.target.value })}
                    placeholder="Your name"
                    className="mt-1 min-h-[40px] w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Upload Own Photo */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => userFileRef.current?.click()}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
                >
                  <Upload className="h-4 w-4" />
                  <span>Upload your photo</span>
                </button>
                {settings.userCustomPhoto && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        userCustomPhoto: "",
                        userAvatarPreset: "default-photo",
                      })
                    }
                    className="min-h-[42px] rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Remove photo
                  </button>
                )}
              </div>

              {/* Presets */}
              <div>
                <h3 className="text-xs font-semibold text-slate-500">
                  Or pick a preset style
                </h3>
                <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-5">
                  {USER_AVATAR_PRESETS.map((preset) => {
                    const isSelected = settings.userAvatarPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdate({ userAvatarPreset: preset.id })
                        }
                        className={`flex flex-col items-center gap-2 rounded-2xl border p-3 transition-colors ${
                          isSelected
                            ? "border-slate-900 bg-slate-50"
                            : "border-slate-200/80 bg-white hover:bg-slate-50"
                        }`}
                      >
                        <AvatarPortrait
                          name={settings.userName || "You"}
                          imageUrl={preset.imageUrl}
                          bgClass={preset.bg}
                          sizeClass="h-12 w-12"
                        />
                        <span className="truncate text-[11px] font-medium text-slate-700">
                          {preset.label.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
