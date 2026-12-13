import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  User,
  Volume2,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { analyzeCropImage, sendAssistantMessage } from "../services/chatService";
import { resolveLanguageOption } from "../config/languages";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "../hooks/useSpeechSynthesis";
import { StatusBadge } from "../components/StatusBadge";
import { ImageAnalysisCard } from "../components/ImageAnalysisCard";
import {
  LanguageSelector,
  SpeechPlaybackControls,
} from "../components/VoiceControls";

const SUGGESTED_QUESTIONS = [
  "What are crop pests?",
  "How do I identify aphids?",
  "What causes holes in tomato leaves?",
  "How can I prevent stem borers?",
  "What is integrated pest management?",
  "Why are my crop leaves turning yellow?",
];

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];

export function AIAssistantPage() {
  const {
    health,
    healthLoading,
    checkBackendHealth,
    aiStatus,
    aiStatusLoading,
    conversations,
    activeConversationId,
    setActiveConversationId,
    activeConversation,
    conversationDetailLoading,
    conversationsError,
    createNewConversation,
    resolveBackendConversationId,
    retryActiveConversationHydration,
    promoteConversationId,
    addMessagesToConversation,
    clearConversation,
    preferences,
    setPreferences,
    prefilledPrompt,
    setPrefilledPrompt,
    navigateTo,
  } = useApp();

  const selectedLanguage = resolveLanguageOption(preferences.language);

  const [inputValue, setInputValue] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const [analyzingImage, setAnalyzingImage] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [lastFailedPayload, setLastFailedPayload] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [historySidebarOpen, setHistorySidebarOpen] = useState(true);
  const [showSuggestionsBar, setShowSuggestionsBar] = useState(true);

  const fileInputRef = useRef(null);
  const messageListRef = useRef(null);
  const pendingPreviewUrlRef = useRef("");

  useEffect(() => {
    return () => {
      if (
        pendingPreviewUrlRef.current &&
        pendingPreviewUrlRef.current.startsWith("blob:")
      ) {
        try {
          URL.revokeObjectURL(pendingPreviewUrlRef.current);
        } catch {
          // Ignore revocation errors on unmount
        }
      }
    };
  }, []);

  const handleFinalTranscript = useCallback((transcript) => {
    setInputValue((prev) => {
      const trimmed = prev.trim();
      return trimmed ? `${trimmed} ${transcript}` : transcript;
    });
  }, []);

  const recognition = useSpeechRecognition({
    onFinalTranscript: handleFinalTranscript,
  });

  const speech = useSpeechSynthesis();

  const hasBrowserVoiceForSelectedLang =
    !speech.isSupported ||
    speech.voices.length === 0 ||
    speech.hasVoiceForLanguage(selectedLanguage.code);

  const handleLanguageChange = (nextLang) => {
    if (recognition.isRecording) {
      recognition.stopListening();
    }
    if (speech.playbackState !== "idle") {
      speech.stop();
    }
    recognition.clearVoiceError();
    speech.clearTtsNotice();
    setPreferences((prev) => ({
      ...prev,
      language: nextLang.promptLanguage,
    }));
  };

  const handleToggleMic = () => {
    if (recognition.isRecording) {
      recognition.stopListening();
      return;
    }
    if (speech.playbackState !== "idle") {
      speech.stop();
    }
    recognition.startListening(selectedLanguage.code, selectedLanguage.label);
  };

  useEffect(() => {
    if (prefilledPrompt) {
      setInputValue(prefilledPrompt);
      setPrefilledPrompt("");
    }
  }, [prefilledPrompt, setPrefilledPrompt]);

  useEffect(() => {
    if (preferences.autoScroll && messageListRef.current) {
      const container = messageListRef.current;
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [activeConversation?.messages?.length, sending, preferences.autoScroll]);

  const processSelectedFile = (file) => {
    setChatError(null);
    if (!file) return;

    const lowerName = (file.name || "").toLowerCase();
    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    const hasValidType = file.type ? ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase()) : hasValidExt;

    if (!hasValidType && !hasValidExt) {
      setChatError("Unsupported file format. Please select a JPG, JPEG, PNG, or WEBP image.");
      return;
    }

    if (file.size === 0) {
      setChatError("The selected image file is empty.");
      return;
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setChatError("Image exceeds the 5 MB size limit. Please choose a smaller photo.");
      return;
    }

    if (
      pendingPreviewUrlRef.current &&
      pendingPreviewUrlRef.current.startsWith("blob:")
    ) {
      try {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
      } catch {
        // Ignore revocation errors
      }
    }

    try {
      const objectUrl = URL.createObjectURL(file);
      pendingPreviewUrlRef.current = objectUrl;
      setSelectedImage(file);
      setImagePreviewUrl(objectUrl);
    } catch {
      setChatError("Could not generate an image preview for the selected file.");
    }
  };

  const handleImageSelect = (event) => {
    const file = event.target.files?.[0];
    processSelectedFile(file);
    event.target.value = "";
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setIsDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      processSelectedFile(file);
    }
  };

  const removeSelectedImage = ({ revoke = true } = {}) => {
    if (
      revoke &&
      pendingPreviewUrlRef.current &&
      pendingPreviewUrlRef.current.startsWith("blob:")
    ) {
      try {
        URL.revokeObjectURL(pendingPreviewUrlRef.current);
      } catch {
        // Ignore revocation errors
      }
    }
    pendingPreviewUrlRef.current = "";
    setSelectedImage(null);
    setImagePreviewUrl("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleCopy = async (msgId, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId((curr) => (curr === msgId ? null : curr)), 1800);
    } catch {
      setChatError("Clipboard copy failed. Please copy text manually.");
    }
  };

  const submitToBackend = async ({
    localConvId,
    backendConversationId,
    text,
    history,
    imageFile,
  }) => {
    setSending(true);
    setAnalyzingImage(Boolean(imageFile));
    setChatError(null);
    setLastFailedPayload(null);

    try {
      if (imageFile) {
        const response = await analyzeCropImage({
          conversationId: backendConversationId,
          imageFile,
          question: text,
          history,
          language: selectedLanguage.promptLanguage,
        });

        const resolvedConvId = response.conversation_id || localConvId;
        if (response.conversation_id) {
          promoteConversationId(localConvId, response.conversation_id);
        }

        addMessagesToConversation(resolvedConvId, [
          {
            id: `msg-ai-${Date.now()}`,
            role: "assistant",
            model: response.model,
            provider: response.provider,
            content: response.reply,
            structuredAnalysis: response.analysis,
            languageCode: selectedLanguage.code,
            languageLabel: selectedLanguage.label,
            timestamp: response.created_at || new Date().toISOString(),
          },
        ]);
      } else {
        const response = await sendAssistantMessage({
          conversationId: backendConversationId,
          message: text,
          history,
          language: selectedLanguage.promptLanguage,
        });

        const resolvedConvId = response.conversation_id || localConvId;
        if (response.conversation_id) {
          promoteConversationId(localConvId, response.conversation_id);
        }

        addMessagesToConversation(resolvedConvId, [
          {
            id: `msg-ai-${Date.now()}`,
            role: "assistant",
            model: response.model,
            provider: response.provider,
            content: response.reply,
            languageCode: selectedLanguage.code,
            languageLabel: selectedLanguage.label,
            timestamp: response.created_at || new Date().toISOString(),
          },
        ]);
      }
    } catch (err) {
      const errMessage =
        err?.message || "Unable to reach the AI assistant right now. Please retry.";
      setChatError(errMessage);
      setLastFailedPayload({
        localConvId,
        backendConversationId,
        text,
        history,
        imageFile,
      });
    } finally {
      setSending(false);
      setAnalyzingImage(false);
    }
  };

  const handleSend = async (overrideText = null) => {
    if (recognition.isRecording) {
      recognition.stopListening();
    }

    const text = (overrideText ?? inputValue).trim();
    const attachedFile = overrideText === null ? selectedImage : null;
    if (!text && !attachedFile) return;
    if (sending) return;

    const effectiveText =
      text || "Please analyze this uploaded crop image for visible pests, symptoms, or damage.";
    let targetConvId = activeConversationId;
    let targetConv = activeConversation;
    let existingMessages = targetConv?.messages || [];

    // Do not append live queries into static sample demo conversations
    if (!targetConvId || !targetConv || targetConv.isDemo) {
      targetConvId = createNewConversation(
        attachedFile ? `Image: ${attachedFile.name.slice(0, 30)}` : effectiveText.slice(0, 42)
      );
      targetConv = null;
      existingMessages = [];
    }

    let backendConversationId = targetConv?.isPersisted ? targetConv.id : null;

    const priorHistory = existingMessages
      .filter(
        (m) =>
          (m.role === "user" || m.role === "assistant") &&
          !m.isDemoSample &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-14)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    const attachedPreview = overrideText === null ? imagePreviewUrl || null : null;
    const attachedName = attachedFile?.name || null;

    if (overrideText === null) {
      setInputValue("");
      // Keep the blob preview URL alive inside the sent message during this active session
      removeSelectedImage({ revoke: false });
    }

    const userMessage = {
      id: `msg-user-${Date.now()}`,
      role: "user",
      content: effectiveText,
      imagePreview: attachedPreview,
      imageName: attachedName,
      timestamp: new Date().toISOString(),
    };

    addMessagesToConversation(
      targetConvId,
      [userMessage],
      attachedFile ? `Image: ${attachedFile.name.slice(0, 30)}` : effectiveText.slice(0, 42)
    );

    if (!backendConversationId) {
      backendConversationId = await resolveBackendConversationId(targetConvId);
    }

    await submitToBackend({
      localConvId: targetConvId,
      backendConversationId,
      text: effectiveText,
      history: priorHistory,
      imageFile: attachedFile,
    });
  };

  const handleRetry = async () => {
    if (!lastFailedPayload || sending) return;
    const resolvedBackendId =
      lastFailedPayload.backendConversationId ||
      (await resolveBackendConversationId(lastFailedPayload.localConvId));
    await submitToBackend({
      ...lastFailedPayload,
      backendConversationId: resolvedBackendId,
    });
  };

  const handleKeyDown = (event) => {
    if (preferences.enterToSend && event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!sending) {
        handleSend();
      }
    }
  };

  const messages = activeConversation?.messages || [];

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative mx-auto flex h-full min-h-0 w-full max-w-7xl flex-1 overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-sm dark:border-emerald-500/20 dark:bg-[#0e1913]"
    >
      {/* Drag-and-Drop Overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-emerald-950/75 p-6 text-center text-white backdrop-blur-xs">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-500/20">
            <UploadCloud className="h-8 w-8 text-emerald-300" />
          </div>
          <p className="text-base font-bold">Drop crop photo to upload</p>
          <p className="text-xs text-emerald-200">
            Supports JPG, JPEG, PNG, and WEBP up to 5 MB
          </p>
        </div>
      )}

      {/* Chat History Inner Sidebar */}
      {historySidebarOpen && (
        <aside className="hidden min-h-0 w-72 shrink-0 flex-col border-r border-emerald-900/10 bg-emerald-50/40 dark:border-emerald-500/15 dark:bg-[#0a140f] md:flex">
          <div className="flex shrink-0 items-center justify-between border-b border-emerald-900/10 p-4 dark:border-emerald-500/15">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-900/70 dark:text-emerald-300/75">
              Conversations
            </span>
            <button
              type="button"
              onClick={() => {
                speech.stop();
                createNewConversation("New Pest Inquiry");
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
            {conversations.length === 0 ? (
              <p className="p-3 text-xs text-emerald-900/60 dark:text-emerald-200/60">
                No conversations yet. Click &ldquo;New&rdquo; to start.
              </p>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === activeConversation?.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      speech.stop();
                      setChatError(null);
                      setLastFailedPayload(null);
                      setActiveConversationId(conv.id);
                    }}
                    className={`w-full rounded-xl p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? "bg-emerald-700 text-white shadow-sm dark:bg-emerald-600"
                        : "hover:bg-emerald-100/70 text-emerald-950 dark:text-emerald-100 dark:hover:bg-emerald-900/35"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold">{conv.title}</p>
                      {conv.isDemo && (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200"
                          }`}
                        >
                          Demo
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-1 text-[10px] ${
                        isSelected
                          ? "text-emerald-100"
                          : "text-emerald-900/60 dark:text-emerald-200/60"
                      }`}
                    >
                      {conv.messages.length > 0 ? conv.messages.length : conv.messageCount || 0} msgs •{" "}
                      {new Date(conv.updatedAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Chat Pane */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Chat Header & Language / Connection Controls */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-emerald-900/10 bg-white/90 px-4 py-3 dark:border-emerald-500/15 dark:bg-[#101d16] sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setHistorySidebarOpen((v) => !v)}
              className="hidden md:flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-900/10 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
              title={historySidebarOpen ? "Hide chat list" : "Show chat list"}
            >
              {historySidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>

            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-emerald-950 dark:text-emerald-50">
                {activeConversation?.title || "New Pest Inquiry"}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={
                    healthLoading
                      ? "Checking Backend..."
                      : health?.status === "ok"
                      ? "Backend Connected"
                      : "Backend Offline"
                  }
                  variant={healthLoading ? "neutral" : health?.status === "ok" ? "success" : "error"}
                />
                <StatusBadge
                  label={
                    aiStatusLoading
                      ? "Checking AI..."
                      : aiStatus?.ready
                      ? `AI Ready (${aiStatus.model})`
                      : health?.status === "ok"
                      ? "AI Key Missing"
                      : "AI Unavailable"
                  }
                  variant={
                    aiStatusLoading
                      ? "neutral"
                      : aiStatus?.ready
                      ? "success"
                      : health?.status === "ok"
                      ? "warning"
                      : "error"
                  }
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LanguageSelector
              selectedLanguage={selectedLanguage}
              onChangeLanguage={handleLanguageChange}
              disabled={sending}
            />

            <button
              type="button"
              onClick={() => {
                speech.stop();
                createNewConversation("New Pest Inquiry");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/10 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-100 dark:hover:bg-emerald-900/40 md:hidden cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New
            </button>

            {activeConversation && messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  speech.stop();
                  setChatError(null);
                  setLastFailedPayload(null);
                  clearConversation(activeConversation.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Live AI Status Banner when AI is not ready or backend is offline */}
        {(!healthLoading && health?.status !== "ok") || (!aiStatusLoading && health?.status === "ok" && !aiStatus?.ready) ? (
          <div className="shrink-0 border-b border-amber-500/20 bg-amber-50/80 px-4 py-2 text-xs text-amber-950 dark:border-amber-400/15 dark:bg-amber-950/30 dark:text-amber-200 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>AI Service Notice:</strong>{" "}
                {health?.status !== "ok"
                  ? "FastAPI backend is currently offline. Start the backend server to connect with the AI Pest Information Assistant."
                  : aiStatus?.message ||
                    "Active AI provider API key is not configured on the backend. Add it to backend/.env to enable live AI responses."}
              </span>
              <button
                type="button"
                onClick={checkBackendHealth}
                className="font-semibold underline cursor-pointer"
              >
                Re-check Status
              </button>
            </div>
          </div>
        ) : null}

        {/* Browser Voice / Language Support Advisory */}
        {(!recognition.isSupported || !hasBrowserVoiceForSelectedLang || speech.ttsNotice) && (
          <div className="shrink-0 border-b border-emerald-900/10 bg-emerald-50/60 px-4 py-1.5 text-[11px] text-emerald-950/85 dark:border-emerald-500/15 dark:bg-emerald-950/35 dark:text-emerald-200/85 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                {speech.ttsNotice
                  ? speech.ttsNotice
                  : !recognition.isSupported
                  ? "Browser speech-to-text is unavailable here (supported on Chrome/Edge). Typed questions and photo uploads work normally."
                  : `No dedicated local browser voice was found for ${selectedLanguage.label} (${selectedLanguage.code}); text responses work in ${selectedLanguage.label}, while voice input/playback depends on browser language support.`}
              </span>
              {speech.ttsNotice && (
                <button
                  type="button"
                  onClick={speech.clearTtsNotice}
                  className="font-semibold underline cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          </div>
        )}

        {/* Database Persistence Error Notice */}
        {conversationsError && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rose-500/25 bg-rose-50/90 px-4 py-2 text-xs text-rose-900 dark:bg-rose-950/40 dark:text-rose-200 sm:px-6">
            <span>
              <strong>History Sync Notice:</strong> {conversationsError}
            </span>
            <button
              type="button"
              onClick={retryActiveConversationHydration}
              className="font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Message Feed */}
        <div
          ref={messageListRef}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-5 sm:px-6"
        >
          {conversationDetailLoading && messages.length === 0 ? (
            <div className="flex h-full items-center justify-center py-10 text-xs text-emerald-900/70 dark:text-emerald-200/70">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-600" />
              Loading persisted conversation messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="mx-auto max-w-2xl py-6 text-center space-y-5">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                <Sparkles className="h-7 w-7" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                  Ask by Voice, Text, or Crop Photo
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70">
                  Tap the microphone to speak in {selectedLanguage.label}, type your pest
                  question, or upload/drag-and-drop a crop photo (JPG, PNG, WEBP) for structured AI
                  analysis.
                </p>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 text-left">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSend(q)}
                    className="rounded-xl border border-emerald-900/10 bg-emerald-50/50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 transition hover:border-emerald-600/35 hover:bg-emerald-100/60 disabled:opacity-60 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-100 dark:hover:border-emerald-400/40 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              const isSystem = msg.role === "system";
              const msgLangCode = msg.languageCode || selectedLanguage.code;
              const msgLangLabel = msg.languageLabel || selectedLanguage.label;

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser && (
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        isSystem
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-emerald-700 text-white dark:bg-emerald-600"
                      }`}
                    >
                      {isSystem ? <AlertCircle className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                    </div>
                  )}

                  <div
                    className={`min-w-0 break-words rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                      msg.structuredAnalysis
                        ? "w-full max-w-[92%] sm:max-w-[85%]"
                        : "max-w-[85%] sm:max-w-[76%]"
                    } ${
                      isUser
                        ? "bg-emerald-700 text-white dark:bg-emerald-600"
                        : isSystem
                        ? "border border-amber-500/30 bg-amber-50/90 text-amber-950 dark:border-amber-400/25 dark:bg-amber-950/35 dark:text-amber-100"
                        : "border border-emerald-900/10 bg-emerald-50/60 text-emerald-950 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-50"
                    }`}
                  >
                    {msg.isDemoSample && (
                      <span className="mb-2 inline-block rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                        Sample Demo Response
                      </span>
                    )}

                    {msg.imagePreview ? (
                      <div className="mb-2.5 overflow-hidden rounded-xl border border-white/20">
                        <img
                          src={msg.imagePreview}
                          alt={msg.imageName || "Uploaded crop preview"}
                          className="max-h-56 w-full object-cover"
                        />
                        {msg.imageName && (
                          <p className="bg-black/25 px-2.5 py-1 text-[10px] text-white">
                            {msg.imageName}
                          </p>
                        )}
                      </div>
                    ) : msg.imageName ? (
                      <div className="mb-2 inline-flex items-center gap-1.5 rounded-lg bg-black/15 px-2.5 py-1 text-[11px] text-emerald-50">
                        <ImagePlus className="h-3.5 w-3.5 shrink-0" />
                        <span>Analyzed photo: {msg.imageName} (image file not stored)</span>
                      </div>
                    ) : null}

                    {msg.structuredAnalysis ? (
                      <ImageAnalysisCard
                        analysis={msg.structuredAnalysis}
                        onConsultExpert={() => navigateTo("experts")}
                      />
                    ) : (
                      <p className="whitespace-pre-line text-xs sm:text-sm">{msg.content}</p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-900/5 pt-2 dark:border-emerald-500/10">
                      {preferences.showTimestamps && (
                        <span
                          className={`text-[10px] ${
                            isUser
                              ? "text-emerald-100/80"
                              : "text-emerald-900/55 dark:text-emerald-200/55"
                          }`}
                        >
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {msg.model ? ` • ${msg.model}` : ""}
                        </span>
                      )}

                      {!isUser && !isSystem && (
                        <div className="flex flex-wrap items-center gap-2">
                          <SpeechPlaybackControls
                            messageId={msg.id}
                            text={msg.content}
                            langCode={msgLangCode}
                            langLabel={msgLangLabel}
                            speech={speech}
                          />

                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-emerald-800/80 transition hover:bg-emerald-900/10 dark:text-emerald-200/80 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {isUser && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-900/10 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-700 text-white">
                <Bot className="h-4 w-4" />
              </div>
              <div className="inline-flex items-center gap-2.5 rounded-2xl border border-emerald-900/10 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-200">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-600 dark:bg-emerald-400 [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-600 dark:bg-emerald-400 [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-600 dark:bg-emerald-400" />
                </span>
                <span>
                  {analyzingImage
                    ? "Analyzing uploaded crop photo with Gemini Vision..."
                    : "AI Pest Assistant is preparing your answer..."}
                </span>
              </div>
            </div>
          )}

          </div>

        {/* Suggested Quick Chips when conversation has messages (wrapped cleanly, no horizontal scroll) */}
        {messages.length > 0 && (
          <div className="shrink-0 border-t border-emerald-900/10 bg-emerald-50/30 px-4 py-2 dark:border-emerald-500/15 dark:bg-[#0b1510] sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-emerald-900/65 dark:text-emerald-300/65">
                Suggested Questions
              </span>
              <button
                type="button"
                onClick={() => setShowSuggestionsBar((prev) => !prev)}
                className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
              >
                {showSuggestionsBar ? "Hide" : "Show"}
              </button>
            </div>
            {showSuggestionsBar && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => handleSend(q)}
                    disabled={sending}
                    className="max-w-full rounded-full border border-emerald-900/10 bg-white px-3 py-1 text-left text-[11px] font-medium text-emerald-900 transition hover:border-emerald-600/35 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-100 cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Composer Area */}
        <div className="shrink-0 border-t border-emerald-900/10 bg-white p-3 dark:border-emerald-500/15 dark:bg-[#101d16] sm:p-4">
          {/* Active Recording Status Banner */}
          {recognition.isRecording && (
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-950 dark:text-emerald-100">
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
                </span>
                <span className="font-semibold">
                  Listening ({selectedLanguage.label})...
                </span>
                <span className="truncate italic opacity-80">
                  {recognition.interimText
                    ? `"${recognition.interimText}"`
                    : "Speak your question. Audio is processed locally and never saved."}
                </span>
              </div>
              <button
                type="button"
                onClick={recognition.stopListening}
                className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                Stop
              </button>
            </div>
          )}

          {/* Voice Input Error Banner */}
          {recognition.voiceError && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <MicOff className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <span>{recognition.voiceError}</span>
              </div>
              <button
                type="button"
                onClick={recognition.clearVoiceError}
                aria-label="Dismiss voice notice"
                className="cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {chatError && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{chatError}</span>
              </div>
              <div className="flex items-center gap-2">
                {lastFailedPayload && (
                  <button
                    type="button"
                    onClick={handleRetry}
                    disabled={sending}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setChatError(null);
                    setLastFailedPayload(null);
                  }}
                  aria-label="Dismiss error"
                  className="cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {imagePreviewUrl && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/15 bg-emerald-50/70 p-2.5 dark:border-emerald-500/25 dark:bg-emerald-950/40">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={imagePreviewUrl}
                  alt="Selected crop preview"
                  className="h-14 w-14 shrink-0 rounded-lg object-cover border border-emerald-900/10"
                />
                <div className="min-w-0 text-xs">
                  <p className="truncate font-semibold text-emerald-950 dark:text-emerald-100">
                    {selectedImage?.name}
                  </p>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-300/70">
                    {selectedImage ? `${Math.round(selectedImage.size / 1024)} KB • Ready for AI image analysis` : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-200 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Replace
                </button>
                <button
                  type="button"
                  onClick={removeSelectedImage}
                  disabled={sending}
                  className="rounded-lg p-1.5 text-emerald-900/70 hover:bg-emerald-900/10 dark:text-emerald-200 cursor-pointer"
                  aria-label="Remove uploaded image"
                  title="Remove uploaded image"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleImageSelect}
              className="hidden"
              id="crop-image-upload"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              title="Upload crop image (JPG, JPEG, PNG, WEBP up to 5 MB) or drag & drop"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-900/15 bg-emerald-50/70 text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-300 dark:hover:bg-emerald-900/50 cursor-pointer"
              aria-label="Upload crop image"
            >
              <ImagePlus className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={handleToggleMic}
              disabled={sending}
              aria-pressed={recognition.isRecording}
              aria-label={recognition.isRecording ? "Stop voice input" : "Start voice input"}
              title={
                recognition.isRecording
                  ? "Stop recording"
                  : `Speak question in ${selectedLanguage.label}`
              }
              className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-50 cursor-pointer ${
                recognition.isRecording
                  ? "border-rose-500 bg-rose-600 text-white shadow-md shadow-rose-500/30 animate-pulse"
                  : "border-emerald-900/15 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-300 dark:hover:bg-emerald-900/50"
              }`}
            >
              {recognition.isRecording ? (
                <MicOff className="h-5 w-5" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </button>

            <textarea
              rows={1}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                recognition.isRecording
                  ? `Listening in ${selectedLanguage.label}... recognized words appear here to edit`
                  : selectedImage
                  ? "Ask by voice or text about this crop photo (or click Analyze)..."
                  : preferences.enterToSend
                  ? `Ask in ${selectedLanguage.label} by voice or text (Enter to send)...`
                  : `Ask in ${selectedLanguage.label} by voice or text...`
              }
              className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-emerald-900/15 bg-emerald-50/40 px-3.5 py-2.5 text-sm text-emerald-950 placeholder:text-emerald-900/45 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50 dark:placeholder:text-emerald-200/40"
            />

            <button
              type="button"
              onClick={() => handleSend()}
              disabled={sending || (!inputValue.trim() && !selectedImage)}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="hidden sm:inline">{selectedImage ? "Analyze" : "Send"}</span>
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900/60 dark:text-emerald-200/60">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Educational guidance only — consult an agricultural expert before applying treatments.
            </span>
            <button
              type="button"
              onClick={() => navigateTo("experts")}
              className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              Find Expert Support →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
