export const STORAGE_KEYS = {
  conversations: "pest_assistant_conversations_v1",
  profile: "pest_assistant_profile_v1",
  preferences: "pest_assistant_preferences_v1",
  consultations: "pest_assistant_consultations_v1",
  theme: "pest_assistant_theme",
  clientToken: "pest_assistant_client_token_v1",
};

export const MAX_CONVERSATION_STORAGE_BYTES = 32 * 1024;
export const MAX_LOCAL_DRAFT_MESSAGES = 30;
export const MAX_GENERIC_APP_VALUE_BYTES = 64 * 1024;

const PROTECTED_KEYS = new Set([
  STORAGE_KEYS.profile,
  STORAGE_KEYS.preferences,
  STORAGE_KEYS.consultations,
  STORAGE_KEYS.theme,
  STORAGE_KEYS.clientToken,
]);

const BASE64_IMAGE_REGEX = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g;

function getDefaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function containsBase64ImageData(value) {
  if (typeof value === "string") {
    return value.includes("data:image/") && value.includes(";base64,");
  }
  if (Array.isArray(value)) {
    return value.some(containsBase64ImageData);
  }
  if (value && typeof value === "object") {
    return Object.values(value).some(containsBase64ImageData);
  }
  return false;
}

export function stripBase64ImageStrings(value) {
  if (typeof value === "string") {
    if (value.startsWith("blob:")) {
      return undefined;
    }
    return value.replace(BASE64_IMAGE_REGEX, "[image omitted]").trim();
  }
  if (Array.isArray(value)) {
    return value.map(stripBase64ImageStrings);
  }
  if (value && typeof value === "object") {
    const next = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === "imagePreview" || k === "imageDataUrl" || k === "image_data_url") {
        continue;
      }
      const cleaned = stripBase64ImageStrings(v);
      if (cleaned !== undefined) {
        next[k] = cleaned;
      }
    }
    return next;
  }
  return value;
}

export function sanitizeMessageForStorage(msg) {
  if (!msg || typeof msg !== "object") return null;
  const {
    imagePreview,
    imageDataUrl,
    image_data_url,
    structuredAnalysis,
    ...rest
  } = msg;
  void imagePreview;
  void imageDataUrl;
  void image_data_url;
  void structuredAnalysis;

  const cleaned = stripBase64ImageStrings(rest);
  if (typeof cleaned.content === "string" && cleaned.content.length > 4000) {
    cleaned.content = `${cleaned.content.slice(0, 4000)}...`;
  }
  return cleaned;
}

/**
 * Keep only unsynced non-demo local draft conversations in localStorage,
 * stripped of base64/blob previews and capped within MAX_CONVERSATION_STORAGE_BYTES.
 * Static demo conversations live in code and persisted conversations live in Supabase.
 */
export function sanitizeConversationsForStorage(conversations) {
  if (!Array.isArray(conversations)) return [];

  const localDrafts = conversations
    .filter(
      (c) =>
        c &&
        typeof c === "object" &&
        !c.isDemo &&
        !c.isPersisted &&
        Array.isArray(c.messages) &&
        c.messages.length > 0
    )
    .map((conv) => ({
      id: conv.id,
      title: typeof conv.title === "string" ? conv.title.slice(0, 140) : "New Pest Inquiry",
      language: conv.language || "English (India)",
      isDemo: false,
      isPersisted: false,
      needsHydration: false,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
      messages: conv.messages
        .slice(-MAX_LOCAL_DRAFT_MESSAGES)
        .map(sanitizeMessageForStorage)
        .filter(Boolean),
    }));

  // Drop oldest drafts if serialized size exceeds safe quota
  while (
    localDrafts.length > 0 &&
    JSON.stringify(localDrafts).length > MAX_CONVERSATION_STORAGE_BYTES
  ) {
    localDrafts.pop();
  }

  return localDrafts;
}

export function loadJsonFromStorage(key, fallback, storage = getDefaultStorage()) {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJsonToStorage(key, value, storage = getDefaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Audit existing localStorage entries at startup:
 * - Never deletes theme, clientToken, profile, preferences, or consultation records.
 * - Strips any legacy base64 image payloads and prunes bloated/corrupt conversation caches.
 */
export function cleanupLocalStorageOnStartup(storage = getDefaultStorage()) {
  const report = {
    cleanedKeys: [],
    removedKeys: [],
  };
  if (!storage) return report;

  try {
    // 1. Clean conversation cache (remove demo/persisted copies & any base64 image previews)
    const rawConvs = storage.getItem(STORAGE_KEYS.conversations);
    if (rawConvs !== null) {
      try {
        const parsed = JSON.parse(rawConvs);
        const sanitized = sanitizeConversationsForStorage(parsed);
        if (sanitized.length === 0) {
          storage.removeItem(STORAGE_KEYS.conversations);
          report.removedKeys.push(STORAGE_KEYS.conversations);
        } else {
          const nextRaw = JSON.stringify(sanitized);
          if (nextRaw !== rawConvs) {
            storage.setItem(STORAGE_KEYS.conversations, nextRaw);
            report.cleanedKeys.push(STORAGE_KEYS.conversations);
          }
        }
      } catch {
        storage.removeItem(STORAGE_KEYS.conversations);
        report.removedKeys.push(STORAGE_KEYS.conversations);
      }
    }

    // 2. Sanitize protected JSON objects only if they accidentally contain base64 image data
    for (const key of [STORAGE_KEYS.profile, STORAGE_KEYS.preferences, STORAGE_KEYS.consultations]) {
      const raw = storage.getItem(key);
      if (!raw) continue;
      if (containsBase64ImageData(raw)) {
        try {
          const cleaned = stripBase64ImageStrings(JSON.parse(raw));
          storage.setItem(key, JSON.stringify(cleaned));
          report.cleanedKeys.push(key);
        } catch {
          // Preserve rather than delete user settings if unparseable here
        }
      }
    }

    // 3. Audit any other legacy pest_assistant_* / cropcare_* keys for oversized blobs
    const allKeys = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key) allKeys.push(key);
    }

    for (const key of allKeys) {
      if (key === STORAGE_KEYS.conversations || PROTECTED_KEYS.has(key)) {
        continue;
      }
      if (!key.startsWith("pest_assistant_") && !key.startsWith("cropcare_")) {
        continue;
      }
      const raw = storage.getItem(key);
      if (!raw) continue;
      if (raw.length > MAX_GENERIC_APP_VALUE_BYTES || containsBase64ImageData(raw)) {
        storage.removeItem(key);
        report.removedKeys.push(key);
      }
    }
  } catch {
    // Ignore storage access errors in restricted browsing contexts
  }

  return report;
}
