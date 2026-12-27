export type SpeakerSide = "A" | "B";

export type ActiveView = "coach" | "live" | "practice" | "transcript" | "settings";

export type SessionPhase = "idle" | "connecting" | "listening" | "error";

export type CaptionScale = "standard" | "large" | "xlarge";

export type CorrectionStyle = "gentle" | "strict" | "chat";

export type LearnerLevel = "beginner" | "intermediate" | "advanced";

export interface CoachCorrection {
  status: "checking" | "done" | "error";
  hasError: boolean;
  corrected: string;
  alternatives?: string[];
  explanation: string;
  category: string;
  fluencyScore?: number;
  vocabularyTip?: string;
}

export interface CoachMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: number;
  correction?: CoachCorrection;
}

export interface SavedMistake {
  id: string;
  original: string;
  corrected: string;
  explanation: string;
  category: string;
  language: string;
  timestamp: number;
  mastered: boolean;
}

export interface SessionSummary {
  estimatedLevel: string;
  overallNote: string;
  strengths: string[];
  recurringMistakes: string[];
  practiceSentences: string[];
  generatedAt: number;
}

export interface CoachSettings {
  conversationLanguage: string;
  feedbackLanguage: string;
  correctionStyle: CorrectionStyle;
  level: LearnerLevel;
  topic: string;
  customScenario: string;
  voiceName: string;
  personaId: string;
  customPersonaName: string;
  customPersonaPrompt: string;
  customPersonaPhotos: Record<string, string>;
  userName: string;
  userAvatarPreset: string;
  userCustomPhoto: string;
}

export const DEFAULT_COACH_SETTINGS: CoachSettings = {
  conversationLanguage: "auto",
  feedbackLanguage: "Hinglish",
  correctionStyle: "gentle",
  level: "intermediate",
  topic: "Free talk",
  customScenario: "",
  voiceName: "Puck",
  personaId: "harry-robot",
  customPersonaName: "",
  customPersonaPrompt: "",
  customPersonaPhotos: {},
  userName: "You",
  userAvatarPreset: "default-photo",
  userCustomPhoto: "",
};

export const COACH_FEEDBACK_LANGUAGES = [
  { value: "same", label: "Same as spoken" },
  { value: "Hinglish", label: "Hinglish" },
  { value: "Hindi", label: "Hindi (हिन्दी)" },
  { value: "English", label: "English" },
  { value: "Urdu", label: "Urdu (اردو)" },
  { value: "Spanish", label: "Spanish (Español)" },
  { value: "Arabic", label: "Arabic (العربية)" },
  { value: "French", label: "French (Français)" },
  { value: "German", label: "German (Deutsch)" },
];

export const COACH_TOPICS = [
  "Free talk",
  "Daily conversation",
  "Job interview practice",
  "Travel & café",
  "Business meeting",
  "Small talk with friends",
  "Custom scenario...",
];

export interface ConversationTurn {
  id: string;
  speaker: SpeakerSide;
  sourceLang: string;
  targetLang: string;
  originalText: string;
  translatedText: string;
  timestamp: number;
}

export interface PresetVoice {
  id: string;
  display_name: string;
  gender: string;
  language_code: string;
  accent: string;
  description: string;
}

export interface TranslatorSettings {
  voiceMode: "mirror" | string;
  echoTargetLanguage: boolean;
  glossary: string;
  audioOutputEnabled: boolean;
  outputVolume: number;
  faceToFaceFlip: boolean;
  showOriginalInBubble: boolean;
  captionScale: CaptionScale;
}

export const DEFAULT_SETTINGS: TranslatorSettings = {
  voiceMode: "mirror",
  echoTargetLanguage: false,
  glossary: "",
  audioOutputEnabled: true,
  outputVolume: 1,
  faceToFaceFlip: false,
  showOriginalInBubble: true,
  captionScale: "large",
};

export const FALLBACK_PRESET_VOICES: PresetVoice[] = [
  { id: "Zephyr", display_name: "Zephyr", gender: "female", language_code: "en-US", accent: "Neutral", description: "Clear, balanced tone" },
  { id: "Kore", display_name: "Kore", gender: "female", language_code: "en-US", accent: "Warm", description: "Calm, natural cadence" },
  { id: "Puck", display_name: "Puck", gender: "male", language_code: "en-US", accent: "Friendly", description: "Upbeat, conversational" },
  { id: "Charon", display_name: "Charon", gender: "male", language_code: "en-US", accent: "Composed", description: "Steady, measured voice" },
  { id: "Fenrir", display_name: "Fenrir", gender: "male", language_code: "en-US", accent: "Direct", description: "Crisp, resonant delivery" },
  { id: "Aoede", display_name: "Aoede", gender: "female", language_code: "en-US", accent: "Expressive", description: "Fluid, articulate phrasing" },
];
