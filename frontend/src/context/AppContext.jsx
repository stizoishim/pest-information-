import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchHealthStatus } from "../services/healthService";
import {
  clearBackendConversation,
  fetchAiStatus,
} from "../services/chatService";
import { getFrontendSupabaseStatus } from "../services/supabaseClient";

const STORAGE_KEYS = {
  conversations: "pest_assistant_conversations_v1",
  profile: "pest_assistant_profile_v1",
  preferences: "pest_assistant_preferences_v1",
  consultations: "pest_assistant_consultations_v1",
};

const DEFAULT_PROFILE = {
  name: "Farmer Guest",
  role: "Grower / Field Scout",
  location: "Not specified",
  primaryCrops: ["Rice", "Tomato", "Maize"],
};

const DEFAULT_PREFERENCES = {
  language: "English (India)",
  enterToSend: true,
  showTimestamps: true,
  autoScroll: true,
  notifyHealthAlerts: true,
  notifyIpmTips: true,
  notifyExpertUpdates: true,
};

function createInitialDemoConversations() {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  return [
    {
      id: "demo-conv-ipm",
      title: "Sample: Tomato leaf holes & IPM overview",
      isDemo: true,
      createdAt: oneHourAgo,
      updatedAt: oneHourAgo,
      messages: [
        {
          id: "msg-demo-1",
          role: "user",
          content: "What causes holes in tomato leaves?",
          timestamp: oneHourAgo,
        },
        {
          id: "msg-demo-2",
          role: "assistant",
          isDemoSample: true,
          content:
            "[Sample Educational Preview]\n\nHoles in tomato leaves are commonly associated with chewing pests such as caterpillars (including tomato fruit borer larvae in early stages), flea beetles, or leaf-eating beetles.\n\nHelpful scouting steps:\n• Inspect the undersides of leaves for small green caterpillars or dark frass pellets.\n• Check whether feeding appears as tiny 'shot holes' (typical of flea beetles) or larger irregular chewed edges (typical of caterpillars).\n• Avoid broad-spectrum chemical sprays before confirming the cause—consult a qualified local agricultural extension officer for field verification and treatment decisions.",
          timestamp: oneHourAgo,
        },
      ],
    },
    {
      id: "demo-conv-aphids",
      title: "Sample: Identifying aphids on chilli shoots",
      isDemo: true,
      createdAt: yesterday,
      updatedAt: yesterday,
      messages: [
        {
          id: "msg-demo-3",
          role: "user",
          content: "How do I identify aphids?",
          timestamp: yesterday,
        },
        {
          id: "msg-demo-4",
          role: "assistant",
          isDemoSample: true,
          content:
            "[Sample Educational Preview]\n\nAphids are tiny (1–3 mm), soft-bodied pear-shaped insects that cluster on tender shoot tips and leaf undersides. They may be green, yellow, or dark brown.\n\nCommon indicators:\n• Curled or puckered young leaves\n• Clear sticky honeydew on leaves or black sooty mold\n• Ants climbing stems to harvest honeydew\n\nIntegrated Pest Management (IPM) encourages checking for natural predators like ladybird beetles first and consulting a qualified agronomist before choosing any intervention.",
          timestamp: yesterday,
        },
      ],
    },
  ];
}

function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [activePage, setActivePage] = useState("landing");
  const [selectedPestId, setSelectedPestId] = useState(null);
  const [selectedCropId, setSelectedCropId] = useState("rice");
  const [prefilledPrompt, setPrefilledPrompt] = useState("");

  // Live backend health & AI status
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(null);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  const [aiStatus, setAiStatus] = useState(null);
  const [aiStatusLoading, setAiStatusLoading] = useState(true);

  const frontendSupabase = useMemo(() => getFrontendSupabaseStatus(), []);

  const checkBackendHealth = useCallback(async () => {
    setHealthLoading(true);
    setAiStatusLoading(true);
    setHealthError(null);
    try {
      const [healthData, aiData] = await Promise.all([
        fetchHealthStatus(),
        fetchAiStatus().catch(() => null),
      ]);
      setHealth(healthData);
      setAiStatus(aiData);
      setLastCheckedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setHealth(null);
      setAiStatus(null);
      setHealthError(err?.message || "Failed to connect to backend health endpoint.");
    } finally {
      setHealthLoading(false);
      setAiStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    checkBackendHealth();
  }, [checkBackendHealth]);

  // Persistent user profile & preferences
  const [profile, setProfile] = useState(() =>
    loadFromStorage(STORAGE_KEYS.profile, DEFAULT_PROFILE)
  );
  const [preferences, setPreferences] = useState(() =>
    loadFromStorage(STORAGE_KEYS.preferences, DEFAULT_PREFERENCES)
  );

  // Persistent local conversations
  const [conversations, setConversations] = useState(() =>
    loadFromStorage(STORAGE_KEYS.conversations, createInitialDemoConversations())
  );
  const [activeConversationId, setActiveConversationId] = useState(() => {
    const saved = loadFromStorage(STORAGE_KEYS.conversations, null);
    return Array.isArray(saved) && saved.length > 0 ? saved[0].id : "demo-conv-ipm";
  });

  // Persistent local expert consultation requests (pending Phase 6 backend)
  const [consultationRequests, setConsultationRequests] = useState(() =>
    loadFromStorage(STORAGE_KEYS.consultations, [])
  );

  // Notification read state
  const [readNotifications, setReadNotifications] = useState([]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
    } catch {
      // Ignore storage errors
    }
  }, [profile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(preferences));
    } catch {
      // Ignore storage errors
    }
  }, [preferences]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(conversations));
    } catch {
      // Ignore storage errors
    }
  }, [conversations]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.consultations,
        JSON.stringify(consultationRequests)
      );
    } catch {
      // Ignore storage errors
    }
  }, [consultationRequests]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const createNewConversation = useCallback((initialTitle = "New Pest Inquiry") => {
    const now = new Date().toISOString();
    const newId = `conv-${Date.now()}`;
    const nextConv = {
      id: newId,
      title: initialTitle,
      isDemo: false,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    setConversations((prev) => [nextConv, ...prev]);
    setActiveConversationId(newId);
    return newId;
  }, []);

  const addMessagesToConversation = useCallback((convId, newMessages, maybeTitle) => {
    const now = new Date().toISOString();
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== convId) return conv;
        const shouldUpdateTitle =
          conv.messages.length === 0 && maybeTitle && conv.title === "New Pest Inquiry";
        return {
          ...conv,
          title: shouldUpdateTitle ? maybeTitle : conv.title,
          updatedAt: now,
          messages: [...conv.messages, ...newMessages],
        };
      })
    );
  }, []);

  const clearConversation = useCallback((convId) => {
    const now = new Date().toISOString();
    setConversations((prev) =>
      prev.map((conv) =>
        conv.id === convId ? { ...conv, updatedAt: now, messages: [] } : conv
      )
    );
    clearBackendConversation(convId).catch(() => {});
  }, []);

  const deleteConversation = useCallback(
    (convId) => {
      setConversations((prev) => {
        const filtered = prev.filter((c) => c.id !== convId);
        if (activeConversationId === convId) {
          setActiveConversationId(filtered[0]?.id || null);
        }
        return filtered;
      });
      clearBackendConversation(convId).catch(() => {});
    },
    [activeConversationId]
  );

  const navigateTo = useCallback((page, options = {}) => {
    if (options.pestId !== undefined) setSelectedPestId(options.pestId);
    if (options.cropId !== undefined) setSelectedCropId(options.cropId);
    if (options.conversationId !== undefined) setActiveConversationId(options.conversationId);
    if (options.prompt !== undefined) setPrefilledPrompt(options.prompt);
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const submitConsultationRequest = useCallback((requestData) => {
    const entry = {
      id: `consult-${Date.now()}`,
      ...requestData,
      status: "Saved Locally (Pending Phase 6 Backend)",
      createdAt: new Date().toISOString(),
    };
    setConsultationRequests((prev) => [entry, ...prev]);
    return entry;
  }, []);

  const notifications = useMemo(() => {
    const items = [
      {
        id: "notif-backend-status",
        title: health?.status === "ok" ? "FastAPI Backend Connected" : "Backend Offline",
        description:
          health?.status === "ok"
            ? `Health endpoint verified (${health.environment}).`
            : healthError || "Start FastAPI backend to verify live API connectivity.",
        type: health?.status === "ok" ? "success" : "warning",
      },
      {
        id: "notif-ai-status",
        title: aiStatus?.ready
          ? `${aiStatus.provider === "gemini" ? "Gemini" : "OpenAI"} AI Assistant Ready`
          : "AI Provider Key Required on Backend",
        description: aiStatus?.ready
          ? `Connected to ${aiStatus.provider} model ${aiStatus.model} via FastAPI.`
          : aiStatus?.message ||
            "Configure GEMINI_API_KEY or OPENAI_API_KEY in backend/.env to enable live AI pest guidance.",
        type: aiStatus?.ready ? "success" : "warning",
      },
      {
        id: "notif-ipm-reminder",
        title: "Agricultural Advisory Reminder",
        description:
          "Always verify pest diagnoses with a qualified local agronomist before applying treatments.",
        type: "info",
      },
    ];
    return items.map((n) => ({ ...n, read: readNotifications.includes(n.id) }));
  }, [health, healthError, aiStatus, readNotifications]);

  const markAllNotificationsRead = useCallback(() => {
    setReadNotifications(notifications.map((n) => n.id));
  }, [notifications]);

  const value = useMemo(
    () => ({
      activePage,
      navigateTo,
      selectedPestId,
      setSelectedPestId,
      selectedCropId,
      setSelectedCropId,
      prefilledPrompt,
      setPrefilledPrompt,
      health,
      healthLoading,
      healthError,
      lastCheckedAt,
      checkBackendHealth,
      aiStatus,
      aiStatusLoading,
      frontendSupabase,
      profile,
      setProfile,
      preferences,
      setPreferences,
      conversations,
      activeConversationId,
      setActiveConversationId,
      activeConversation,
      createNewConversation,
      addMessagesToConversation,
      clearConversation,
      deleteConversation,
      consultationRequests,
      submitConsultationRequest,
      notifications,
      markAllNotificationsRead,
    }),
    [
      activePage,
      navigateTo,
      selectedPestId,
      selectedCropId,
      prefilledPrompt,
      health,
      healthLoading,
      healthError,
      lastCheckedAt,
      checkBackendHealth,
      aiStatus,
      aiStatusLoading,
      frontendSupabase,
      profile,
      preferences,
      conversations,
      activeConversationId,
      activeConversation,
      createNewConversation,
      addMessagesToConversation,
      clearConversation,
      deleteConversation,
      consultationRequests,
      submitConsultationRequest,
      notifications,
      markAllNotificationsRead,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return ctx;
}
