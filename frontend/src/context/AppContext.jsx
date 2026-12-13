import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { fetchHealthStatus } from "../services/healthService";
import {
  clearBackendConversation,
  createBackendConversation,
  fetchAiStatus,
  fetchConversationDetail,
  fetchConversations,
} from "../services/chatService";
import { getFrontendSupabaseStatus } from "../services/supabaseClient";
import {
  STORAGE_KEYS,
  cleanupLocalStorageOnStartup,
  loadJsonFromStorage,
  sanitizeConversationsForStorage,
  saveJsonToStorage,
} from "../services/storageService";
import {
  appendUniqueMessages,
  mapBackendDetailMessage,
  mergeServerConversations,
  preserveSessionImagePreviews,
} from "../services/conversationSync";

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

export function createInitialDemoConversations() {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  return [
    {
      id: "demo-conv-ipm",
      title: "Sample: Tomato leaf holes & IPM overview",
      isDemo: true,
      isPersisted: false,
      needsHydration: false,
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
      isPersisted: false,
      needsHydration: false,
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

export function syncConversationsWithServer(
  prevConversations,
  serverItems,
  dismissedDemoIds = new Set()
) {
  const hasServerConversations =
    Array.isArray(serverItems) && serverItems.length > 0;
  return mergeServerConversations(prevConversations, serverItems, {
    createDemoConversations: hasServerConversations
      ? undefined
      : createInitialDemoConversations,
    dismissedDemoIds,
  });
}

function revokeConversationBlobPreviews(conversation) {
  if (!conversation || !Array.isArray(conversation.messages)) return;
  for (const msg of conversation.messages) {
    if (typeof msg?.imagePreview === "string" && msg.imagePreview.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(msg.imagePreview);
      } catch {
        // Ignore URL revocation errors
      }
    }
  }
}

// Run startup localStorage cleanup once before initial state hydration
cleanupLocalStorageOnStartup();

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

  // Persistent lightweight user profile & preferences
  const [profile, setProfile] = useState(() =>
    loadJsonFromStorage(STORAGE_KEYS.profile, DEFAULT_PROFILE)
  );
  const [preferences, setPreferences] = useState(() =>
    loadJsonFromStorage(STORAGE_KEYS.preferences, DEFAULT_PREFERENCES)
  );

  // Conversations (persisted backend records + active drafts + sample demo previews)
  const [conversations, setConversations] = useState(() => {
    const savedDrafts = sanitizeConversationsForStorage(
      loadJsonFromStorage(STORAGE_KEYS.conversations, [])
    );
    return [...savedDrafts, ...createInitialDemoConversations()];
  });
  const [activeConversationId, setActiveConversationId] = useState(() => {
    const savedDrafts = sanitizeConversationsForStorage(
      loadJsonFromStorage(STORAGE_KEYS.conversations, [])
    );
    return savedDrafts[0]?.id || "demo-conv-ipm";
  });
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationDetailLoading, setConversationDetailLoading] = useState(false);
  const [deletingConversationId, setDeletingConversationId] = useState(null);
  const [conversationsError, setConversationsError] = useState(null);

  // Persistent local expert consultation requests
  const [consultationRequests, setConsultationRequests] = useState(() =>
    loadJsonFromStorage(STORAGE_KEYS.consultations, [])
  );

  // Notification read state
  const [readNotifications, setReadNotifications] = useState([]);

  // Sync guard refs
  const hydratingIdsRef = useRef(new Set());
  const failedHydrationIdsRef = useRef(new Set());
  const pendingCreatePromisesRef = useRef(new Map());
  const dismissedDemoIdsRef = useRef(new Set());

  const frontendSupabase = useMemo(() => getFrontendSupabaseStatus(), []);

  const hydrateConversation = useCallback(async (convId, { force = false } = {}) => {
    if (!convId) return;
    if (hydratingIdsRef.current.has(convId)) return;
    if (!force && failedHydrationIdsRef.current.has(convId)) return;

    hydratingIdsRef.current.add(convId);
    if (force) {
      failedHydrationIdsRef.current.delete(convId);
    }

    setConversationDetailLoading(true);
    setConversationsError(null);
    try {
      const detail = await fetchConversationDetail(convId);
      const mappedMessages = (detail.messages || []).map(mapBackendDetailMessage);
      failedHydrationIdsRef.current.delete(convId);
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const orderedMessages = preserveSessionImagePreviews(c.messages, mappedMessages);
          return {
            ...c,
            title: detail.title,
            language: detail.language,
            createdAt: detail.created_at,
            updatedAt: detail.updated_at,
            isPersisted: true,
            needsHydration: false,
            messageCount: orderedMessages.length,
            lastMessagePreview:
              orderedMessages[orderedMessages.length - 1]?.content?.slice(0, 140) ||
              c.lastMessagePreview,
            messages: orderedMessages,
          };
        })
      );
    } catch (err) {
      failedHydrationIdsRef.current.add(convId);
      setConversationsError(
        err?.message || "Failed to load conversation messages from database."
      );
    } finally {
      hydratingIdsRef.current.delete(convId);
      setConversationDetailLoading(hydratingIdsRef.current.size > 0);
    }
  }, []);

  const loadPersistedConversations = useCallback(async () => {
    setConversationsLoading(true);
    setConversationsError(null);
    failedHydrationIdsRef.current.clear();

    try {
      const data = await fetchConversations();
      const serverItems = data?.conversations || [];

      setConversations((prev) =>
        syncConversationsWithServer(prev, serverItems, dismissedDemoIdsRef.current)
      );

      if (serverItems.length > 0) {
        setActiveConversationId((currId) => {
          if (typeof currId === "string" && currId.startsWith("local-")) {
            return currId;
          }
          const stillExists = serverItems.some((b) => b.id === currId);
          return stillExists ? currId : serverItems[0].id;
        });
      }
    } catch (err) {
      setConversationsError(
        err?.message || "Unable to load persisted conversation history from the backend."
      );
    } finally {
      setConversationsLoading(false);
    }
  }, []);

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
      if (healthData?.status === "ok") {
        await loadPersistedConversations();
      }
    } catch (err) {
      setHealth(null);
      setAiStatus(null);
      setHealthError(err?.message || "Failed to connect to backend health endpoint.");
    } finally {
      setHealthLoading(false);
      setAiStatusLoading(false);
    }
  }, [loadPersistedConversations]);

  useEffect(() => {
    checkBackendHealth();
  }, [checkBackendHealth]);

  // Automatically hydrate selected persisted conversation when needed (with failure guard)
  useEffect(() => {
    const selected = conversations.find((c) => c.id === activeConversationId);
    if (
      selected?.isPersisted &&
      selected.needsHydration &&
      !hydratingIdsRef.current.has(selected.id) &&
      !failedHydrationIdsRef.current.has(selected.id)
    ) {
      hydrateConversation(selected.id);
    }
  }, [activeConversationId, conversations, hydrateConversation]);

  useEffect(() => {
    saveJsonToStorage(STORAGE_KEYS.profile, profile);
  }, [profile]);

  useEffect(() => {
    saveJsonToStorage(STORAGE_KEYS.preferences, preferences);
  }, [preferences]);

  useEffect(() => {
    try {
      // Never persist demo samples, server-synced records, or base64/blob image previews
      const sanitized = sanitizeConversationsForStorage(conversations);
      if (sanitized.length === 0) {
        localStorage.removeItem(STORAGE_KEYS.conversations);
      } else {
        localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(sanitized));
      }
    } catch {
      // Ignore storage errors
    }
  }, [conversations]);

  useEffect(() => {
    saveJsonToStorage(STORAGE_KEYS.consultations, consultationRequests);
  }, [consultationRequests]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const selectConversation = useCallback(
    (convId) => {
      setActiveConversationId(convId);
      setConversationsError(null);
      failedHydrationIdsRef.current.delete(convId);
      const target = conversations.find((c) => c.id === convId);
      if (target?.isPersisted && target.needsHydration) {
        hydrateConversation(convId, { force: true });
      }
    },
    [conversations, hydrateConversation]
  );

  const retryActiveConversationHydration = useCallback(() => {
    if (!activeConversationId) return;
    hydrateConversation(activeConversationId, { force: true });
  }, [activeConversationId, hydrateConversation]);

  const createNewConversation = useCallback(
    (initialTitle = "New Pest Inquiry") => {
      const now = new Date().toISOString();
      const tempId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nextConv = {
        id: tempId,
        title: initialTitle,
        language: preferences.language,
        isDemo: false,
        isPersisted: false,
        needsHydration: false,
        messageCount: 0,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      setConversations((prev) => [nextConv, ...prev]);
      setActiveConversationId(tempId);

      // Sync with backend repository asynchronously and track in-flight promise
      const createPromise = createBackendConversation({
        title: initialTitle,
        language: preferences.language,
      })
        .then((created) => {
          if (!created?.conversation_id) return null;
          setConversations((prev) =>
            prev.map((c) =>
              c.id === tempId
                ? {
                    ...c,
                    id: created.conversation_id,
                    title: created.title || c.title,
                    language: created.language || c.language,
                    createdAt: created.created_at || c.createdAt,
                    updatedAt: created.updated_at || c.updatedAt,
                    isPersisted: true,
                  }
                : c
            )
          );
          setActiveConversationId((curr) =>
            curr === tempId ? created.conversation_id : curr
          );
          return created.conversation_id;
        })
        .catch(() => null)
        .finally(() => {
          pendingCreatePromisesRef.current.delete(tempId);
        });

      pendingCreatePromisesRef.current.set(tempId, createPromise);
      return tempId;
    },
    [preferences.language]
  );

  /**
   * Wait for an in-flight POST /api/chat/new for a freshly created local draft
   * so the very first message doesn't spawn a second duplicate conversation row.
   */
  const resolveBackendConversationId = useCallback(
    async (convId) => {
      if (!convId) return null;
      const pending = pendingCreatePromisesRef.current.get(convId);
      if (pending) {
        const createdId = await pending;
        if (createdId) return createdId;
      }
      const current = conversations.find((c) => c.id === convId);
      return current?.isPersisted ? current.id : null;
    },
    [conversations]
  );

  const promoteConversationId = useCallback((oldId, persistedId) => {
    if (!persistedId || oldId === persistedId) return;
    setConversations((prev) => {
      const alreadyHasPersisted = prev.some((c) => c.id === persistedId);
      if (alreadyHasPersisted) {
        return prev.filter((c) => c.id !== oldId);
      }
      return prev.map((c) =>
        c.id === oldId ? { ...c, id: persistedId, isPersisted: true } : c
      );
    });
    setActiveConversationId((curr) => (curr === oldId ? persistedId : curr));
  }, []);

  const addMessagesToConversation = useCallback((convId, newMessages, maybeTitle) => {
    const now = new Date().toISOString();
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== convId) return conv;
        const shouldUpdateTitle =
          conv.messages.length === 0 && maybeTitle && conv.title === "New Pest Inquiry";
        const updatedMessages = appendUniqueMessages(conv.messages, newMessages);
        return {
          ...conv,
          title: shouldUpdateTitle ? maybeTitle : conv.title,
          updatedAt: now,
          messageCount: updatedMessages.length,
          lastMessagePreview:
            updatedMessages[updatedMessages.length - 1]?.content?.slice(0, 140) ||
            conv.lastMessagePreview,
          messages: updatedMessages,
        };
      })
    );
  }, []);

  const removeLastMessageFromConversation = useCallback((convId, messageId) => {
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.id !== convId) return conv;
        const filtered = conv.messages.filter((m) => m.id !== messageId);
        return {
          ...conv,
          messageCount: filtered.length,
          messages: filtered,
        };
      })
    );
  }, []);

  const deleteConversation = useCallback(
    async (convId) => {
      if (!convId || deletingConversationId === convId) return false;
      const target = conversations.find((c) => c.id === convId);
      setConversationsError(null);
      setDeletingConversationId(convId);

      try {
        const pendingCreate = pendingCreatePromisesRef.current.get(convId);
        let backendId = target?.isPersisted ? convId : null;
        if (!backendId && pendingCreate) {
          backendId = await pendingCreate;
        }

        if (backendId) {
          try {
            await clearBackendConversation(backendId);
          } catch (err) {
            if (err?.status !== 404) {
              setConversationsError(
                err?.message || "Failed to delete conversation from database."
              );
              return false;
            }
          }
        }

        if (target?.isDemo) {
          dismissedDemoIdsRef.current.add(convId);
        }
        revokeConversationBlobPreviews(target);

        setConversations((prev) => {
          const filtered = prev.filter((c) => c.id !== convId && c.id !== backendId);
          setActiveConversationId((currActive) =>
            currActive === convId || currActive === backendId
              ? filtered[0]?.id || null
              : currActive
          );
          return filtered;
        });
        return true;
      } finally {
        setDeletingConversationId((curr) => (curr === convId ? null : curr));
      }
    },
    [conversations, deletingConversationId]
  );

  const clearConversation = useCallback(
    async (convId) => {
      const target = conversations.find((c) => c.id === convId);
      if (target?.isPersisted) {
        const ok = await deleteConversation(convId);
        if (ok) {
          createNewConversation("New Pest Inquiry");
        }
        return;
      }

      revokeConversationBlobPreviews(target);
      const now = new Date().toISOString();
      setConversations((prev) =>
        prev.map((conv) =>
          conv.id === convId
            ? {
                ...conv,
                updatedAt: now,
                messageCount: 0,
                lastMessagePreview: null,
                messages: [],
              }
            : conv
        )
      );
    },
    [conversations, deleteConversation, createNewConversation]
  );

  const navigateTo = useCallback(
    (page, options = {}) => {
      if (options.pestId !== undefined) setSelectedPestId(options.pestId);
      if (options.cropId !== undefined) setSelectedCropId(options.cropId);
      if (options.conversationId !== undefined) {
        selectConversation(options.conversationId);
      }
      if (options.prompt !== undefined) setPrefilledPrompt(options.prompt);
      setActivePage(page);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [selectConversation]
  );

  const submitConsultationRequest = useCallback((requestData) => {
    const entry = {
      id: `consult-${Date.now()}`,
      ...requestData,
      status: "Saved Locally (Pending Directory Backend)",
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
      setActiveConversationId: selectConversation,
      activeConversation,
      conversationsLoading,
      conversationDetailLoading,
      deletingConversationId,
      conversationsError,
      setConversationsError,
      loadPersistedConversations,
      retryActiveConversationHydration,
      createNewConversation,
      resolveBackendConversationId,
      promoteConversationId,
      addMessagesToConversation,
      removeLastMessageFromConversation,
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
      selectConversation,
      activeConversation,
      conversationsLoading,
      conversationDetailLoading,
      deletingConversationId,
      conversationsError,
      loadPersistedConversations,
      retryActiveConversationHydration,
      createNewConversation,
      resolveBackendConversationId,
      promoteConversationId,
      addMessagesToConversation,
      removeLastMessageFromConversation,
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
