/**
 * Pure helpers for deterministic conversation synchronization, chronological message ordering,
 * duplicate prevention, and preserving active-session blob image previews.
 */

export function mapBackendDetailMessage(msg) {
  return {
    id: msg.id,
    role: msg.role,
    content: msg.content,
    model: msg.model || undefined,
    provider: msg.provider || undefined,
    structuredAnalysis: msg.structured_analysis || undefined,
    imageName: msg.image_filename || undefined,
    timestamp: msg.created_at,
  };
}

export function sortMessagesChronologically(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
    .map((msg, idx) => ({ msg, idx }))
    .sort((a, b) => {
      const tA = a.msg?.timestamp ? Date.parse(a.msg.timestamp) : NaN;
      const tB = b.msg?.timestamp ? Date.parse(b.msg.timestamp) : NaN;
      if (!Number.isNaN(tA) && !Number.isNaN(tB) && tA !== tB) {
        return tA - tB;
      }
      return a.idx - b.idx;
    })
    .map((entry) => entry.msg);
}

/**
 * Append incoming messages without creating duplicates by message id.
 */
export function appendUniqueMessages(existingMessages, incomingMessages) {
  const existing = Array.isArray(existingMessages) ? existingMessages : [];
  const incoming = Array.isArray(incomingMessages) ? incomingMessages : [];
  const seenIds = new Set(existing.map((m) => m.id).filter(Boolean));
  const merged = [...existing];

  for (const msg of incoming) {
    if (!msg) continue;
    if (msg.id && seenIds.has(msg.id)) {
      continue;
    }
    if (msg.id) {
      seenIds.add(msg.id);
    }
    merged.push(msg);
  }

  return sortMessagesChronologically(merged);
}

/**
 * Preserve transient in-session blob: imagePreview URLs when replacing conversation
 * messages from backend hydration. Never attaches expired or base64 data.
 */
export function preserveSessionImagePreviews(existingMessages, serverMessages) {
  const orderedServer = sortMessagesChronologically(serverMessages);
  if (!Array.isArray(existingMessages) || existingMessages.length === 0) {
    return orderedServer;
  }

  const localUserImageMsgs = existingMessages.filter(
    (m) =>
      m &&
      m.role === "user" &&
      typeof m.imagePreview === "string" &&
      m.imagePreview.startsWith("blob:")
  );
  if (localUserImageMsgs.length === 0) {
    return orderedServer;
  }

  const consumed = new Set();
  return orderedServer.map((srv) => {
    if (srv.role !== "user" || !srv.imageName) return srv;
    const matchIndex = localUserImageMsgs.findIndex(
      (loc, i) => !consumed.has(i) && loc.imageName === srv.imageName
    );
    if (matchIndex === -1) return srv;
    consumed.add(matchIndex);
    return {
      ...srv,
      imagePreview: localUserImageMsgs[matchIndex].imagePreview,
    };
  });
}

/**
 * Merge backend conversation summaries with current UI conversations without
 * overwriting newer server state with stale local messages.
 */
export function mergeServerConversations(
  prevConversations,
  serverItems,
  { createDemoConversations, dismissedDemoIds = new Set() } = {}
) {
  const prev = Array.isArray(prevConversations) ? prevConversations : [];
  const server = Array.isArray(serverItems) ? serverItems : [];
  const prevMap = new Map(prev.map((c) => [c.id, c]));

  const mergedBackend = server.map((item) => {
    const serverCount = item.message_count || 0;
    const existing = prevMap.get(item.id);
    const baseRecord = {
      id: item.id,
      title: item.title,
      language: item.language,
      isDemo: false,
      isPersisted: true,
      needsHydration: serverCount > 0,
      messageCount: serverCount,
      lastMessagePreview: item.last_message_preview || null,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      messages: [],
    };

    if (!existing) {
      return baseRecord;
    }

    const localCount = existing.messages?.length || 0;
    const serverTimestampMs = item.updated_at ? Date.parse(item.updated_at) : 0;
    const localTimestampMs = existing.updatedAt ? Date.parse(existing.updatedAt) : 0;
    const isLocalFresh =
      !existing.needsHydration &&
      localCount > 0 &&
      localCount === serverCount &&
      localTimestampMs >= serverTimestampMs;

    if (isLocalFresh) {
      return {
        ...baseRecord,
        needsHydration: false,
        messages: sortMessagesChronologically(existing.messages),
      };
    }

    // Server has newer or different message state: mark for re-hydration,
    // keeping existing messages temporarily only so blob previews can be matched on hydrate.
    return {
      ...baseRecord,
      needsHydration: serverCount > 0,
      messages: serverCount === 0 ? [] : existing.messages || [],
    };
  });

  // Preserve active unsynced non-demo local drafts so an in-flight chat isn't lost on refresh
  const serverIds = new Set(server.map((s) => s.id));
  const localDrafts = prev.filter(
    (c) =>
      c &&
      !c.isDemo &&
      !c.isPersisted &&
      !serverIds.has(c.id) &&
      Array.isArray(c.messages) &&
      c.messages.length > 0
  );

  // Preserve non-dismissed demo samples cleanly (only seed fallback demos when server is empty)
  const existingDemos = prev.filter((c) => c.isDemo && !dismissedDemoIds.has(c.id));
  const fallbackDemos =
    existingDemos.length > 0
      ? existingDemos
      : server.length === 0 && typeof createDemoConversations === "function"
      ? createDemoConversations().filter((c) => !dismissedDemoIds.has(c.id))
      : [];

  return [...localDrafts, ...mergedBackend, ...fallbackDemos];
}

/**
 * Guard async conversation responses so older requests or previous actor sessions
 * (e.g. an in-flight guest fetch finishing after login) never overwrite current state.
 */
export function isFreshActorResponse({
  requestSeq,
  currentSeq,
  requestEpoch,
  currentEpoch,
  requestActorKey,
  currentActorKey,
}) {
  return (
    requestSeq === currentSeq &&
    requestEpoch === currentEpoch &&
    requestActorKey === currentActorKey
  );
}
