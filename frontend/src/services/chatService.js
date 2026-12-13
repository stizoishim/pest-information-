import { apiRequest } from "./apiClient";

export async function fetchAiStatus() {
  return apiRequest("/api/ai/status", {
    method: "GET",
    timeoutMs: 8000,
  });
}

export async function createBackendConversation() {
  return apiRequest("/api/chat/new", {
    method: "POST",
    timeoutMs: 8000,
  });
}

export async function clearBackendConversation(conversationId) {
  if (!conversationId) return null;
  return apiRequest(`/api/chat/${encodeURIComponent(conversationId)}`, {
    method: "DELETE",
    timeoutMs: 8000,
  });
}

export async function sendAssistantMessage({
  conversationId,
  message,
  history = [],
  language = "English",
  imageDataUrl = null,
}) {
  return apiRequest("/api/chat", {
    method: "POST",
    timeoutMs: 35000,
    body: JSON.stringify({
      conversation_id: conversationId,
      message,
      history,
      language,
      image_data_url: imageDataUrl || null,
    }),
  });
}
