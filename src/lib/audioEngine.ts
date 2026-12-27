/**
 * Raw PCM audio engine for Gemini Live Translate.
 * - Capture: resamples microphone input to 16kHz 16-bit signed PCM LE (base64).
 * - Playback: decodes 24kHz 16-bit signed PCM LE (base64) with gapless scheduling.
 */

const INPUT_TARGET_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

function resampleFloat32(
  input: Float32Array,
  sourceRate: number,
  targetRate: number
): Float32Array {
  if (sourceRate === targetRate) {
    return input;
  }
  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const low = Math.floor(srcIndex);
    const high = Math.min(low + 1, input.length - 1);
    const weight = srcIndex - low;
    output[i] = input[low] * (1 - weight) + input[high] * weight;
  }
  return output;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm16(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = byteLength / 2;
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSquares += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSquares / samples.length);
  // Boost gently for human speech range so UI meters respond naturally.
  return Math.min(1, rms * 3.8);
}

export class MicrophoneCapture {
  private audioCtx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private gainNode: GainNode | null = null;
  private isActive = false;

  async start(
    onAudioChunk: (base64Pcm16k: string) => void,
    onLevel: (level: number) => void
  ): Promise<void> {
    if (this.isActive) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "Microphone capture is not available in this browser context."
      );
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    this.stream = stream;

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    const audioCtx = new AudioCtxCtor({ sampleRate: INPUT_TARGET_RATE });
    this.audioCtx = audioCtx;
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    const source = audioCtx.createMediaStreamSource(stream);
    // Zero-gain node keeps ScriptProcessor pulling without playing mic feedback.
    const muteGain = audioCtx.createGain();
    muteGain.gain.value = 0;

    const processor = audioCtx.createScriptProcessor(2048, 1, 1);

    processor.onaudioprocess = (event) => {
      if (!this.isActive) return;
      const channelData = event.inputBuffer.getChannelData(0);
      const resampled = resampleFloat32(
        channelData,
        audioCtx.sampleRate,
        INPUT_TARGET_RATE
      );
      onLevel(computeRms(resampled));
      const base64 = float32ToPcm16Base64(resampled);
      onAudioChunk(base64);
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(audioCtx.destination);

    this.sourceNode = source;
    this.processorNode = processor;
    this.gainNode = muteGain;
    this.isActive = true;
  }

  stop(): void {
    this.isActive = false;

    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.processorNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.sourceNode = null;
    }

    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
      this.gainNode = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      void ctx.close().catch(() => {});
    }
  }
}

export class PcmAudioPlayer {
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private volume = 1;
  private muted = false;
  private onSpeakingChange: ((isSpeaking: boolean, level: number) => void) | null = null;
  private lastLevelResetTimer: number | null = null;

  setCallbacks(
    onSpeakingChange: (isSpeaking: boolean, level: number) => void
  ): void {
    this.onSpeakingChange = onSpeakingChange;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyGain();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  private applyGain(): void {
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.audioCtx.currentTime,
        0.015
      );
    }
  }

  async ensureReady(): Promise<AudioContext> {
    if (!this.audioCtx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.audioCtx = new AudioCtxCtor({ sampleRate: OUTPUT_SAMPLE_RATE });
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : this.volume;
      this.gainNode.connect(this.audioCtx.destination);
    }
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  playChunk(base64Pcm24k: string): void {
    void this.scheduleChunk(base64Pcm24k);
  }

  private async scheduleChunk(base64Pcm24k: string): Promise<void> {
    const ctx = await this.ensureReady();
    if (!this.gainNode) return;

    const samples = base64ToFloat32Pcm16(base64Pcm24k);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gainNode);

    const now = ctx.currentTime;
    const startTime = Math.max(now + 0.02, this.nextStartTime);
    this.nextStartTime = startTime + buffer.duration;

    this.activeSources.add(source);
    const level = computeRms(samples);
    this.onSpeakingChange?.(true, level);

    if (this.lastLevelResetTimer !== null) {
      window.clearTimeout(this.lastLevelResetTimer);
      this.lastLevelResetTimer = null;
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.lastLevelResetTimer = window.setTimeout(() => {
          if (this.activeSources.size === 0) {
            this.onSpeakingChange?.(false, 0);
          }
        }, 120);
      }
    };

    source.start(startTime);
  }

  stopAll(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
      } catch {
        // Ignore sources that already ended.
      }
    }
    this.activeSources.clear();
    if (this.audioCtx) {
      this.nextStartTime = this.audioCtx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
    if (this.lastLevelResetTimer !== null) {
      window.clearTimeout(this.lastLevelResetTimer);
      this.lastLevelResetTimer = null;
    }
    this.onSpeakingChange?.(false, 0);
  }

  dispose(): void {
    this.stopAll();
    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      this.gainNode = null;
      void ctx.close().catch(() => {});
    }
  }
}
