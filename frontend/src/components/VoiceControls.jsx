import { Globe, Pause, Play, Square, Volume2 } from "lucide-react";
import { VOICE_LANGUAGES } from "../config/languages";

const SPEED_OPTIONS = [
  { value: 0.85, label: "0.85x" },
  { value: 1, label: "1x" },
  { value: 1.25, label: "1.25x" },
  { value: 1.5, label: "1.5x" },
];

export function LanguageSelector({ selectedLanguage, onChangeLanguage, disabled = false }) {
  return (
    <div className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-900/15 bg-emerald-50/70 px-2 py-1 dark:border-emerald-500/25 dark:bg-[#13221a] sm:px-2.5 sm:py-1.5">
      <Globe className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
      <label htmlFor="voice-language-select" className="sr-only">
        Assistant & Voice Language
      </label>
      <select
        id="voice-language-select"
        value={selectedLanguage.id}
        disabled={disabled}
        onChange={(e) => {
          const found = VOICE_LANGUAGES.find((l) => l.id === e.target.value);
          if (found) onChangeLanguage(found);
        }}
        className="max-w-[115px] truncate bg-transparent text-xs font-semibold text-emerald-950 focus:outline-none disabled:opacity-60 dark:text-emerald-100 sm:max-w-none cursor-pointer"
      >
        {VOICE_LANGUAGES.map((lang) => (
          <option
            key={lang.id}
            value={lang.id}
            className="bg-white text-emerald-950 dark:bg-[#101c16] dark:text-emerald-50"
          >
            {lang.label === lang.nativeLabel
              ? lang.label
              : `${lang.label} (${lang.nativeLabel})`}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SpeechPlaybackControls({
  messageId,
  text,
  langCode,
  langLabel,
  speech,
}) {
  if (!speech.isSupported) {
    return (
      <span className="text-[10px] text-emerald-900/50 dark:text-emerald-200/50">
        Audio playback unavailable
      </span>
    );
  }

  const isThisMessage = speech.activeMessageId === messageId;
  const isPlaying = isThisMessage && speech.playbackState === "playing";
  const isPaused = isThisMessage && speech.playbackState === "paused";

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!isThisMessage && (
        <button
          type="button"
          onClick={() => speech.speak(messageId, text, langCode, langLabel)}
          title={`Read response aloud (${langLabel})`}
          className="inline-flex items-center gap-1 rounded-md border border-emerald-900/15 bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 transition hover:bg-emerald-100/70 dark:border-emerald-500/25 dark:bg-[#0d1812] dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
        >
          <Volume2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
          Listen
        </button>
      )}

      {isPlaying && (
        <>
          <button
            type="button"
            onClick={speech.pause}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
          >
            <Pause className="h-3 w-3" />
            Pause
          </button>
          <button
            type="button"
            onClick={speech.stop}
            className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300 cursor-pointer"
          >
            <Square className="h-2.5 w-2.5 fill-current" />
            Stop
          </button>
        </>
      )}

      {isPaused && (
        <>
          <button
            type="button"
            onClick={speech.resume}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-0.5 text-[10px] font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
          >
            <Play className="h-3 w-3 fill-current" />
            Resume
          </button>
          <button
            type="button"
            onClick={speech.stop}
            className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 transition hover:bg-rose-500/20 dark:text-rose-300 cursor-pointer"
          >
            <Square className="h-2.5 w-2.5 fill-current" />
            Stop
          </button>
        </>
      )}

      <label className="sr-only" htmlFor={`tts-speed-${messageId}`}>
        Speaking speed
      </label>
      <select
        id={`tts-speed-${messageId}`}
        value={speech.rate}
        onChange={(e) => {
          const nextRate = Number(e.target.value);
          speech.setRate(nextRate);
          if (isPlaying) {
            speech.speak(messageId, text, langCode, langLabel, nextRate);
          }
        }}
        title="Speaking speed"
        className="rounded-md border border-emerald-900/15 bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-emerald-900 focus:outline-none dark:border-emerald-500/25 dark:bg-[#0d1812] dark:text-emerald-200 cursor-pointer"
      >
        {SPEED_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
