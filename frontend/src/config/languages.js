export const VOICE_LANGUAGES = [
  {
    id: "en-IN",
    code: "en-IN",
    label: "English (India)",
    nativeLabel: "English (India)",
    promptLanguage: "English (India)",
  },
  {
    id: "hi-IN",
    code: "hi-IN",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    promptLanguage: "Hindi",
  },
  {
    id: "kn-IN",
    code: "kn-IN",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    promptLanguage: "Kannada",
  },
  {
    id: "ta-IN",
    code: "ta-IN",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    promptLanguage: "Tamil",
  },
  {
    id: "te-IN",
    code: "te-IN",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    promptLanguage: "Telugu",
  },
];

export function resolveLanguageOption(value) {
  if (!value) return VOICE_LANGUAGES[0];
  const normalized = value.trim().toLowerCase();
  if (normalized === "english") return VOICE_LANGUAGES[0];

  return (
    VOICE_LANGUAGES.find(
      (lang) =>
        lang.code.toLowerCase() === normalized ||
        lang.label.toLowerCase() === normalized ||
        lang.promptLanguage.toLowerCase() === normalized
    ) || VOICE_LANGUAGES[0]
  );
}
