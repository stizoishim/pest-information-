import { useCallback, useEffect, useState } from "react";

function cleanTextForSpeech(rawText = "") {
  return rawText
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*_`>~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function useSpeechSynthesis() {
  const isSupported =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance !== "undefined";

  const [voices, setVoices] = useState([]);
  const [activeMessageId, setActiveMessageId] = useState(null);
  const [playbackState, setPlaybackState] = useState("idle"); // idle | playing | paused
  const [rate, setRate] = useState(1);
  const [ttsNotice, setTtsNotice] = useState(null);

  useEffect(() => {
    if (!isSupported) return undefined;

    const loadVoices = () => {
      const available = window.speechSynthesis.getVoices() || [];
      setVoices(available);
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);

    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [isSupported]);

  const findVoiceForLanguage = useCallback(
    (langCode = "en-IN") => {
      if (!voices.length) return null;
      const lowerCode = langCode.toLowerCase();
      const baseLang = lowerCode.split("-")[0];

      return (
        voices.find((v) => v.lang?.toLowerCase() === lowerCode) ||
        voices.find((v) => v.lang?.toLowerCase().startsWith(`${baseLang}-`)) ||
        voices.find((v) => v.lang?.toLowerCase() === baseLang) ||
        null
      );
    },
    [voices]
  );

  const hasVoiceForLanguage = useCallback(
    (langCode) => Boolean(findVoiceForLanguage(langCode)),
    [findVoiceForLanguage]
  );

  const stop = useCallback(() => {
    if (!isSupported) return;
    window.speechSynthesis.cancel();
    setActiveMessageId(null);
    setPlaybackState("idle");
  }, [isSupported]);

  const pause = useCallback(() => {
    if (!isSupported) return;
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      setPlaybackState("paused");
    }
  }, [isSupported]);

  const resume = useCallback(() => {
    if (!isSupported) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setPlaybackState("playing");
    }
  }, [isSupported]);

  const speak = useCallback(
    (
      messageId,
      rawText,
      langCode = "en-IN",
      langLabel = "English (India)",
      overrideRate = null
    ) => {
      setTtsNotice(null);
      if (!isSupported) {
        setTtsNotice(
          "Read-aloud voice playback is not supported in this browser."
        );
        return;
      }

      const cleaned = cleanTextForSpeech(rawText);
      if (!cleaned) return;

      // Prevent overlapping audio playback
      window.speechSynthesis.cancel();

      const utterance = new window.SpeechSynthesisUtterance(cleaned);
      utterance.lang = langCode;
      utterance.rate = overrideRate ?? rate;

      const matchedVoice = findVoiceForLanguage(langCode);
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      } else if (voices.length > 0) {
        setTtsNotice(
          `No dedicated ${langLabel} voice pack is installed in this browser; playing with the browser's fallback voice.`
        );
      }

      utterance.onstart = () => {
        setActiveMessageId(messageId);
        setPlaybackState("playing");
      };

      utterance.onpause = () => {
        setPlaybackState("paused");
      };

      utterance.onresume = () => {
        setPlaybackState("playing");
      };

      utterance.onend = () => {
        setActiveMessageId(null);
        setPlaybackState("idle");
      };

      utterance.onerror = (event) => {
        if (event?.error !== "canceled" && event?.error !== "interrupted") {
          setTtsNotice(
            `Unable to play speech in ${langLabel} (${event?.error || "playback error"}). Text response remains available.`
          );
        }
        setActiveMessageId(null);
        setPlaybackState("idle");
      };

      setActiveMessageId(messageId);
      setPlaybackState("playing");
      window.speechSynthesis.speak(utterance);
    },
    [isSupported, rate, findVoiceForLanguage, voices.length]
  );

  return {
    isSupported,
    voices,
    activeMessageId,
    playbackState,
    rate,
    setRate,
    ttsNotice,
    clearTtsNotice: () => setTtsNotice(null),
    hasVoiceForLanguage,
    speak,
    pause,
    resume,
    stop,
  };
}
