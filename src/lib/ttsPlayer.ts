/**
 * Fetches high-clarity pronunciation WAV audio from /api/coach/tts
 * (gemini-3.8-flash-lite-tts) with in-memory caching and variable playback speed.
 */

const cache = new Map<string, string>();
let activeAudio: HTMLAudioElement | null = null;

export async function playPronunciation(
  text: string,
  options?: { voiceName?: string; playbackRate?: number }
): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) return;

  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }

  const voice = options?.voiceName || "Zephyr";
  const rate = options?.playbackRate ?? 1;
  const cacheKey = `${voice}::${trimmed}`;

  let dataUrl = cache.get(cacheKey);
  if (!dataUrl) {
    const res = await fetch("/api/coach/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: trimmed, voiceName: voice }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || "Could not generate pronunciation audio.");
    }
    const data = (await res.json()) as { audio?: string; mimeType?: string };
    if (!data.audio) {
      throw new Error("No audio returned.");
    }
    dataUrl = `data:${data.mimeType || "audio/wav"};base64,${data.audio}`;
    if (cache.size > 40) {
      const firstKey = cache.keys().next().value;
      if (firstKey) cache.delete(firstKey);
    }
    cache.set(cacheKey, dataUrl);
  }

  const audio = new Audio(dataUrl);
  audio.playbackRate = rate;
  activeAudio = audio;

  return new Promise<void>((resolve, reject) => {
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
      resolve();
    };
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      reject(new Error("Could not play pronunciation audio."));
    };
    void audio.play().catch((err) => {
      if (activeAudio === audio) activeAudio = null;
      reject(err instanceof Error ? err : new Error("Playback blocked."));
    });
  });
}

export function stopPronunciation(): void {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }
}
