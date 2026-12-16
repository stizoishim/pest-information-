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
import {
  getFrontendSupabaseStatus,
  getSupabaseClient,
  isFrontendSupabaseConfigured,
} from "../services/supabaseClient";
import {
  claimGuestConversations,
  fetchAccountProfile,
  signOutAccount,
  updateAccountProfile,
} from "../services/authService";
import {
  cancelConsultationRequest,
  createConsultationRequest,
  fetchConsultationDetail,
  fetchConsultations,
  fetchVerifiedExperts,
} from "../services/consultationService";
import {
  clearStoredClientToken,
  getStoredClientToken,
  registerUserTokenRefresher,
  setActiveUserSessionToken,
} from "../services/clientAuth";
import {
  STORAGE_KEYS,
  cleanupLocalStorageOnStartup,
  loadJsonFromStorage,
  sanitizeConversationsForStorage,
  saveJsonToStorage,
} from "../services/storageService";
import {
  buildUrlForRoute,
  parseRouteFromLocation,
} from "../config/navigation.js";
import {
  appendUniqueMessages,
  isFreshActorResponse,
  mapBackendDetailMessage,
  mergeServerConversations,
  preserveSessionImagePreviews,
} from "../services/conversationSync";

const DEFAULT_PROFILE = {
  name: "Guest Grower",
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
  const initialRoute =
    typeof window !== "undefined" && window.location
      ? parseRouteFromLocation(window.location.pathname, window.location.search)
      : { page: "landing", pestId: null, cropId: null };

  const [activePage, setActivePage] = useState(initialRoute.page);
  const [selectedPestId, setSelectedPestId] = useState(initialRoute.pestId);
  const [selectedCropId, setSelectedCropId] = useState(initialRoute.cropId || "rice");
  const [prefilledPrompt, setPrefilledPrompt] = useState("");

  // Live backend health & AI status
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState(null);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  const [aiStatus, setAiStatus] = useState(null);
  const [aiStatusLoading, setAiStatusLoading] = useState(true);

  // Supabase Auth session & account profile state
  const accountConfigured = isFrontendSupabaseConfigured();
  const [authSession, setAuthSession] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(accountConfigured);
  const [accountProfileLoading, setAccountProfileLoading] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => {
    if (typeof window === "undefined") return false;
    const hash = window.location?.hash || "";
    const search = window.location?.search || "";
    return hash.includes("type=recovery") || search.includes("type=recovery");
  });
  const [claimNotice, setClaimNotice] = useState("");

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

  // Account-scoped backend consultation requests & verified expert directory
  const [consultationRequests, setConsultationRequests] = useState([]);
  const [consultationsLoading, setConsultationsLoading] = useState(false);
  const [consultationsError, setConsultationsError] = useState(null);
  const [selectedConsultation, setSelectedConsultation] = useState(null);
  const [consultationDetailLoading, setConsultationDetailLoading] = useState(false);
  const [consultationSubmitting, setConsultationSubmitting] = useState(false);
  const [cancellingConsultationId, setCancellingConsultationId] = useState(null);
  const [expertsDirectory, setExpertsDirectory] = useState({
    experts: [],
    verified_available: false,
    notice: "",
  });
  const [expertsLoading, setExpertsLoading] = useState(false);
  const [expertsError, setExpertsError] = useState(null);

  // Notification read state
  const [readNotifications, setReadNotifications] = useState([]);

  // Sync & session isolation guard refs
  const hydratingIdsRef = useRef(new Set());
  const failedHydrationIdsRef = useRef(new Set());
  const pendingCreatePromisesRef = useRef(new Map());
  const dismissedDemoIdsRef = useRef(new Set());
  const claimingGuestRef = useRef(false);
  const activeUserIdRef = useRef(null);
  const authResolvedRef = useRef(!accountConfigured);
  const backendHealthyRef = useRef(false);
  const actorEpochRef = useRef(0);
  const conversationsRequestSeqRef = useRef(0);
  const passwordRecoveryRef = useRef(isPasswordRecovery);
  const lastHydratedSessionRef = useRef("");

  useEffect(() => {
    passwordRecoveryRef.current = isPasswordRecovery;
  }, [isPasswordRecovery]);

  const frontendSupabase = useMemo(() => getFrontendSupabaseStatus(), []);

  const resetAuthClearedSessionState = useCallback(() => {
    activeUserIdRef.current = null;
    actorEpochRef.current += 1;
    conversationsRequestSeqRef.current += 1;
    hydratingIdsRef.current.clear();
    failedHydrationIdsRef.current.clear();
    lastHydratedSessionRef.current = "";
    passwordRecoveryRef.current = false;

    setActiveUserSessionToken("");
    setAuthSession(null);
    setAuthUser(null);
    setIsPasswordRecovery(false);
    setClaimNotice("");
    setProfile(DEFAULT_PROFILE);
    setConversations(createInitialDemoConversations());
    setActiveConversationId("demo-conv-ipm");
    setConsultationRequests([]);
    setConsultationsError(null);
    setSelectedConsultation(null);
    setReadNotifications([]);
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem(STORAGE_KEYS.conversations);
        localStorage.removeItem(STORAGE_KEYS.consultations);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const hydrateConversation = useCallback(async (convId, { force = false } = {}) => {
    if (!convId) return;
    if (hydratingIdsRef.current.has(convId)) return;
    if (!force && failedHydrationIdsRef.current.has(convId)) return;

    const reqEpoch = actorEpochRef.current;
    hydratingIdsRef.current.add(convId);
    if (force) {
      failedHydrationIdsRef.current.delete(convId);
    }

    setConversationDetailLoading(true);
    setConversationsError(null);
    try {
      const detail = await fetchConversationDetail(convId);
      if (reqEpoch !== actorEpochRef.current) {
        return;
      }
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
      if (reqEpoch !== actorEpochRef.current) {
        return;
      }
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
    if (accountConfigured && !authResolvedRef.current) {
      return;
    }

    const reqSeq = ++conversationsRequestSeqRef.current;
    const reqEpoch = actorEpochRef.current;
    const reqActorKey = activeUserIdRef.current
      ? `user:${activeUserIdRef.current}`
      : "guest";

    setConversationsLoading(true);
    setConversationsError(null);
    failedHydrationIdsRef.current.clear();

    try {
      const data = await fetchConversations();
      const currentActorKey = activeUserIdRef.current
        ? `user:${activeUserIdRef.current}`
        : "guest";
      if (
        !isFreshActorResponse({
          requestSeq: reqSeq,
          currentSeq: conversationsRequestSeqRef.current,
          requestEpoch: reqEpoch,
          currentEpoch: actorEpochRef.current,
          requestActorKey: reqActorKey,
          currentActorKey,
        })
      ) {
        return;
      }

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
      const currentActorKey = activeUserIdRef.current
        ? `user:${activeUserIdRef.current}`
        : "guest";
      if (
        !isFreshActorResponse({
          requestSeq: reqSeq,
          currentSeq: conversationsRequestSeqRef.current,
          requestEpoch: reqEpoch,
          currentEpoch: actorEpochRef.current,
          requestActorKey: reqActorKey,
          currentActorKey,
        })
      ) {
        return;
      }
      setConversationsError(
        err?.message || "Unable to load persisted conversation history from the backend."
      );
    } finally {
      if (reqSeq === conversationsRequestSeqRef.current) {
        setConversationsLoading(false);
      }
    }
  }, [accountConfigured]);

  const loadExpertsDirectory = useCallback(async () => {
    setExpertsLoading(true);
    setExpertsError(null);
    try {
      const data = await fetchVerifiedExperts();
      setExpertsDirectory({
        experts: Array.isArray(data?.experts) ? data.experts : [],
        verified_available: Boolean(data?.verified_available),
        notice: data?.notice || "",
      });
    } catch (err) {
      setExpertsError(
        err?.message || "Unable to verify agricultural expert directory status right now."
      );
    } finally {
      setExpertsLoading(false);
    }
  }, []);

  const loadConsultations = useCallback(async () => {
    if (!activeUserIdRef.current) {
      setConsultationRequests([]);
      setConsultationsError(null);
      return;
    }

    const reqEpoch = actorEpochRef.current;
    const expectedUserId = activeUserIdRef.current;
    setConsultationsLoading(true);
    setConsultationsError(null);

    try {
      const data = await fetchConsultations();
      if (
        reqEpoch !== actorEpochRef.current ||
        activeUserIdRef.current !== expectedUserId
      ) {
        return;
      }
      setConsultationRequests(Array.isArray(data?.consultations) ? data.consultations : []);
    } catch (err) {
      if (
        reqEpoch !== actorEpochRef.current ||
        activeUserIdRef.current !== expectedUserId
      ) {
        return;
      }
      setConsultationsError(
        err?.message || "Unable to load your consultation requests right now."
      );
    } finally {
      if (reqEpoch === actorEpochRef.current) {
        setConsultationsLoading(false);
      }
    }
  }, []);

  const loadConsultationDetail = useCallback(async (consultationId) => {
    if (!consultationId || !activeUserIdRef.current) return null;
    const reqEpoch = actorEpochRef.current;
    const expectedUserId = activeUserIdRef.current;
    setConsultationDetailLoading(true);

    try {
      const detail = await fetchConsultationDetail(consultationId);
      if (
        reqEpoch !== actorEpochRef.current ||
        activeUserIdRef.current !== expectedUserId
      ) {
        return null;
      }
      setSelectedConsultation(detail);
      setConsultationRequests((prev) =>
        prev.map((item) => (item.id === detail.id ? { ...item, ...detail } : item))
      );
      return detail;
    } finally {
      if (reqEpoch === actorEpochRef.current) {
        setConsultationDetailLoading(false);
      }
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
      const isOk = healthData?.status === "ok";
      backendHealthyRef.current = isOk;
      if (isOk && authResolvedRef.current && !activeUserIdRef.current) {
        await loadPersistedConversations();
      }
    } catch (err) {
      backendHealthyRef.current = false;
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

  const syncGuestChatsToAccount = useCallback(async () => {
    const guestToken = getStoredClientToken();
    if (!guestToken || claimingGuestRef.current) {
      return { claimed_count: 0, conversation_ids: [], message: "No unclaimed guest session found." };
    }
    claimingGuestRef.current = true;
    try {
      const res = await claimGuestConversations(guestToken);
      clearStoredClientToken();
      if (res?.claimed_count > 0) {
        setClaimNotice(
          res.message ||
            `Synced ${res.claimed_count} guest conversation(s) to your account.`
        );
      }
      return res;
    } finally {
      claimingGuestRef.current = false;
    }
  }, []);

  const loadAccountUserProfile = useCallback(async (sessionUser) => {
    if (!sessionUser) return;
    setAccountProfileLoading(true);
    try {
      const p = await fetchAccountProfile();
      setProfile({
        name: p.display_name || sessionUser.email?.split("@")[0] || "CropCare Grower",
        role: p.role || "Grower / Field Scout",
        location: p.location || "Not specified",
        primaryCrops: Array.isArray(p.primary_crops)
          ? p.primary_crops
          : DEFAULT_PROFILE.primaryCrops,
      });
      if (p.preferred_language) {
        setPreferences((prev) => ({
          ...prev,
          language: p.preferred_language,
        }));
      }
    } catch {
      setProfile((prev) => ({
        ...prev,
        name:
          sessionUser.user_metadata?.display_name ||
          sessionUser.email?.split("@")[0] ||
          prev.name,
      }));
    } finally {
      setAccountProfileLoading(false);
    }
  }, []);

  const saveAccountProfile = useCallback(async (profilePayload) => {
    const saved = await updateAccountProfile(profilePayload);
    setProfile({
      name: saved.display_name,
      role: saved.role,
      location: saved.location,
      primaryCrops: saved.primary_crops || [],
    });
    if (saved.preferred_language) {
      setPreferences((prev) => ({
        ...prev,
        language: saved.preferred_language,
      }));
    }
    return saved;
  }, []);

  // Initialize & subscribe to Supabase Auth session state
  useEffect(() => {
    registerUserTokenRefresher(async () => {
      const client = await getSupabaseClient();
      if (!client) return "";
      const { data } = await client.auth.refreshSession();
      return data?.session?.access_token || "";
    });

    if (!accountConfigured) {
      authResolvedRef.current = true;
      setAuthLoading(false);
      return undefined;
    }

    let mounted = true;
    let subscription = null;
    let initialResolved = false;

    const handleSession = async (session, eventName = "") => {
      if (!mounted) return;
      const nextUser = session?.user || null;
      const prevUserId = activeUserIdRef.current;
      const nextUserId = nextUser?.id || null;
      const actorChanged = prevUserId !== nextUserId;

      if (actorChanged) {
        actorEpochRef.current += 1;
        conversationsRequestSeqRef.current += 1;
        hydratingIdsRef.current.clear();
        failedHydrationIdsRef.current.clear();
      }

      authResolvedRef.current = true;
      activeUserIdRef.current = nextUserId;

      setActiveUserSessionToken(session?.access_token || "");
      setAuthSession(session || null);
      setAuthUser(nextUser);
      setAuthLoading(false);

      if (eventName === "PASSWORD_RECOVERY") {
        passwordRecoveryRef.current = true;
        setIsPasswordRecovery(true);
        setActivePage("resetPassword");
      }

      if (session?.access_token && nextUser) {
        const isRecoveryFlow =
          eventName === "PASSWORD_RECOVERY" || passwordRecoveryRef.current;

        // Avoid repeating profile + conversation fetches on token refreshes or duplicate initial events
        if (eventName === "TOKEN_REFRESHED" && !actorChanged) {
          return;
        }
        const sessionMode = isRecoveryFlow ? "recovery" : "standard";
        const sessionHydrationKey = `${nextUser.id}:${sessionMode}`;
        if (
          !actorChanged &&
          (lastHydratedSessionRef.current === sessionHydrationKey ||
            (eventName === "INITIAL_SESSION" &&
              lastHydratedSessionRef.current === `${nextUser.id}:recovery`))
        ) {
          return;
        }
        lastHydratedSessionRef.current = sessionHydrationKey;

        await loadAccountUserProfile(nextUser);
        if (!isRecoveryFlow) {
          try {
            if (getStoredClientToken()) {
              await syncGuestChatsToAccount();
            }
          } catch {
            // User can retry manual sync from Account page if claim fails transiently
          }
        }
        if (mounted) {
          await loadPersistedConversations();
          await loadConsultations();
        }
      } else if (prevUserId && !nextUser) {
        resetAuthClearedSessionState();
        if (backendHealthyRef.current && mounted) {
          await loadPersistedConversations();
        }
      } else if (!nextUser && eventName === "INITIAL_SESSION" && backendHealthyRef.current) {
        await loadPersistedConversations();
      }
    };

    (async () => {
      try {
        const client = await getSupabaseClient();
        if (!client || !mounted) {
          if (mounted) {
            authResolvedRef.current = true;
            setAuthLoading(false);
          }
          return;
        }

        // Register listener BEFORE getSession() so PASSWORD_RECOVERY / redirect events aren't missed
        const { data: listenerData } = client.auth.onAuthStateChange((event, session) => {
          if (event === "INITIAL_SESSION") {
            if (initialResolved) return;
            initialResolved = true;
          }
          handleSession(session || null, event);
        });
        subscription = listenerData?.subscription || null;

        const { data } = await client.auth.getSession();
        if (!initialResolved && mounted) {
          initialResolved = true;
          await handleSession(data?.session || null, "INITIAL_SESSION");
        }
      } catch {
        if (mounted) {
          authResolvedRef.current = true;
          setAuthLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
      subscription?.unsubscribe?.();
    };
  }, [
    accountConfigured,
    loadAccountUserProfile,
    loadConsultations,
    loadPersistedConversations,
    resetAuthClearedSessionState,
    syncGuestChatsToAccount,
  ]);

  const logoutAccount = useCallback(async () => {
    try {
      await signOutAccount();
    } catch {
      // signOutAccount already performs local scope fallback; still reset React state cleanly
    } finally {
      resetAuthClearedSessionState();
    }
  }, [resetAuthClearedSessionState]);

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
      else if (page !== "pests") setSelectedPestId(null);

      if (options.cropId !== undefined) setSelectedCropId(options.cropId);
      if (options.conversationId !== undefined) {
        selectConversation(options.conversationId);
      }
      if (options.prompt !== undefined) setPrefilledPrompt(options.prompt);
      setActivePage(page);

      if (typeof window !== "undefined" && window.history?.pushState && window.location) {
        const nextUrl = buildUrlForRoute(page, {
          pestId: options.pestId !== undefined ? options.pestId : undefined,
          cropId: options.cropId !== undefined ? options.cropId : selectedCropId,
        });
        const currentUrl = `${window.location.pathname || "/"}${window.location.search || ""}`;
        if (nextUrl !== currentUrl) {
          const historyState = {
            page,
            pestId: options.pestId ?? null,
            cropId: options.cropId ?? selectedCropId,
          };
          if (options.replace) {
            window.history.replaceState(historyState, "", nextUrl);
          } else {
            window.history.pushState(historyState, "", nextUrl);
          }
        }
      }

      if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [selectConversation, selectedCropId]
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return undefined;
    }

    const handlePopState = (event) => {
      const parsed =
        window.location
          ? parseRouteFromLocation(window.location.pathname, window.location.search)
          : { page: "landing", pestId: null, cropId: null };
      const nextPage = event?.state?.page || parsed.page;
      const nextPestId =
        event?.state?.pestId !== undefined ? event.state.pestId : parsed.pestId;
      const nextCropId =
        event?.state?.cropId !== undefined ? event.state.cropId : parsed.cropId;

      setActivePage(nextPage);
      setSelectedPestId(nextPestId ?? null);
      if (nextCropId) {
        setSelectedCropId(nextCropId);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const submitConsultationRequest = useCallback(async (requestData) => {
    setConsultationSubmitting(true);
    try {
      const created = await createConsultationRequest(requestData);
      setConsultationRequests((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      setSelectedConsultation(created);
      return created;
    } finally {
      setConsultationSubmitting(false);
    }
  }, []);

  const cancelConsultation = useCallback(async (consultationId, reason = null) => {
    setCancellingConsultationId(consultationId);
    try {
      const res = await cancelConsultationRequest(consultationId, reason);
      const updated = res?.consultation;
      if (updated) {
        setConsultationRequests((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
        );
        setSelectedConsultation((curr) =>
          curr?.id === updated.id ? updated : curr
        );
      }
      return res;
    } finally {
      setCancellingConsultationId(null);
    }
  }, []);

  const notifications = useMemo(() => {
    const items = [
      {
        id: "notif-backend-status",
        title: health?.status === "ok" ? "Assistant Service Connected" : "Service Offline",
        description:
          health?.status === "ok"
            ? "Live pest guidance and cloud chat history are available."
            : healthError || "Unable to reach the assistant service right now.",
        type: health?.status === "ok" ? "success" : "warning",
      },
      {
        id: "notif-ai-status",
        title: aiStatus?.ready
          ? "AI Crop & Pest Engine Ready"
          : "AI Service Temporarily Unavailable",
        description: aiStatus?.ready
          ? "Text questions, voice input, and crop photo analysis are ready."
          : "AI responses are currently unavailable. Please try again shortly.",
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
      accountConfigured,
      authSession,
      authUser,
      authLoading,
      accountProfileLoading,
      isPasswordRecovery,
      setIsPasswordRecovery,
      claimNotice,
      setClaimNotice,
      saveAccountProfile,
      syncGuestChatsToAccount,
      logoutAccount,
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
      consultationsLoading,
      consultationsError,
      selectedConsultation,
      setSelectedConsultation,
      consultationDetailLoading,
      consultationSubmitting,
      cancellingConsultationId,
      expertsDirectory,
      expertsLoading,
      expertsError,
      loadExpertsDirectory,
      loadConsultations,
      loadConsultationDetail,
      submitConsultationRequest,
      cancelConsultation,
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
      accountConfigured,
      authSession,
      authUser,
      authLoading,
      accountProfileLoading,
      isPasswordRecovery,
      claimNotice,
      saveAccountProfile,
      syncGuestChatsToAccount,
      logoutAccount,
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
      consultationsLoading,
      consultationsError,
      selectedConsultation,
      setSelectedConsultation,
      consultationDetailLoading,
      consultationSubmitting,
      cancellingConsultationId,
      expertsDirectory,
      expertsLoading,
      expertsError,
      loadExpertsDirectory,
      loadConsultations,
      loadConsultationDetail,
      submitConsultationRequest,
      cancelConsultation,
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
