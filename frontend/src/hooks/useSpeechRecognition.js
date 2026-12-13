import { useCallback, useEffect, useRef, useState } from "react";

function getSpeechRecognitionConstructor() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function useSpeechRecognition({ onFinalTranscript, onInterimTranscript } = {}) {
  const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
  const isSupported = Boolean(SpeechRecognitionCtor);

  const [isRecording, setIsRecording] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [voiceError, setVoiceError] = useState(null);
  const [unsupportedLanguage, setUnsupportedLanguage] = useState(null);

  const recognitionRef = useRef(null);
  const isRecordingRef = useRef(false);
  const finalCbRef = useRef(onFinalTranscript);
  const interimCbRef = useRef(onInterimTranscript);

  useEffect(() => {
    finalCbRef.current = onFinalTranscript;
    interimCbRef.current = onInterimTranscript;
  }, [onFinalTranscript, onInterimTranscript]);

  const stopListening = useCallback(() => {
    const instance = recognitionRef.current;
    isRecordingRef.current = false;
    setIsRecording(false);
    setInterimText("");
    if (instance) {
      try {
        instance.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const clearVoiceError = useCallback(() => {
    setVoiceError(null);
    setUnsupportedLanguage(null);
  }, []);

  const startListening = useCallback(
    (langCode = "en-IN", langLabel = "English (India)") => {
      setVoiceError(null);
      setUnsupportedLanguage(null);

      if (!SpeechRecognitionCtor) {
        setVoiceError(
          "Voice input is not supported in this browser. Please use Google Chrome or Microsoft Edge, or type your question below."
        );
        return false;
      }

      // Prevent multiple simultaneous recording sessions
      if (isRecordingRef.current || recognitionRef.current) {
        stopListening();
        return false;
      }

      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = langCode;
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
          isRecordingRef.current = true;
          setIsRecording(true);
          setInterimText("");
        };

        recognition.onresult = (event) => {
          let finalChunk = "";
          let interimChunk = "";

          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const transcript = event.results[i][0]?.transcript || "";
            if (event.results[i].isFinal) {
              finalChunk += transcript;
            } else {
              interimChunk += transcript;
            }
          }

          setInterimText(interimChunk.trim());
          if (interimChunk.trim() && interimCbRef.current) {
            interimCbRef.current(interimChunk.trim());
          }
          if (finalChunk.trim() && finalCbRef.current) {
            finalCbRef.current(finalChunk.trim());
          }
        };

        recognition.onerror = (event) => {
          const code = event?.error || "unknown";
          isRecordingRef.current = false;
          setIsRecording(false);
          setInterimText("");
          recognitionRef.current = null;

          if (code === "aborted") {
            return;
          }
          if (code === "not-allowed" || code === "service-not-allowed") {
            setVoiceError(
              "Microphone permission was denied. Please allow microphone access in your browser settings to speak your question."
            );
            return;
          }
          if (code === "audio-capture") {
            setVoiceError(
              "No microphone was detected on this device. Please connect a microphone or type your question."
            );
            return;
          }
          if (code === "no-speech") {
            setVoiceError(
              "No speech was detected. Please tap the microphone and speak clearly."
            );
            return;
          }
          if (code === "language-not-supported") {
            setUnsupportedLanguage(langCode);
            setVoiceError(
              `Speech recognition for ${langLabel} (${langCode}) is not supported by your current browser. Switch to English (India) or type your question.`
            );
            return;
          }
          if (code === "network") {
            setVoiceError(
              "Browser speech recognition failed due to a network or speech-service connection issue. You can still type or upload a photo."
            );
            return;
          }
          setVoiceError(
            `Voice recognition stopped (${code}). Please try again or type your question.`
          );
        };

        recognition.onend = () => {
          isRecordingRef.current = false;
          setIsRecording(false);
          setInterimText("");
          recognitionRef.current = null;
        };

        recognitionRef.current = recognition;
        recognition.start();
        return true;
      } catch (err) {
        isRecordingRef.current = false;
        setIsRecording(false);
        recognitionRef.current = null;
        setVoiceError(
          err?.message || "Could not start voice recognition in this browser."
        );
        return false;
      }
    },
    [SpeechRecognitionCtor, stopListening]
  );

  return {
    isSupported,
    isRecording,
    interimText,
    voiceError,
    unsupportedLanguage,
    startListening,
    stopListening,
    clearVoiceError,
  };
}
