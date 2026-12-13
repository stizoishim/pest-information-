import { apiRequest } from "./apiClient.js";

export async function fetchAiStatus() {
  return apiRequest("/api/ai/status", {
    method: "GET",
    timeoutMs: 8000,
  });
}

export async function fetchConversations() {
  return apiRequest("/api/conversations", {
    method: "GET",
    timeoutMs: 10000,
    requiresAuth: true,
  });
}

export async function fetchConversationDetail(conversationId) {
  return apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    method: "GET",
    timeoutMs: 10000,
    requiresAuth: true,
  });
}

export async function createBackendConversation({
  title = "New Pest Inquiry",
  language = "English (India)",
} = {}) {
  return apiRequest("/api/chat/new", {
    method: "POST",
    timeoutMs: 10000,
    requiresAuth: true,
    body: JSON.stringify({ title, language }),
  });
}

export async function clearBackendConversation(conversationId) {
  if (!conversationId) return null;
  return apiRequest(`/api/chat/${encodeURIComponent(conversationId)}`, {
    method: "DELETE",
    timeoutMs: 10000,
    requiresAuth: true,
  });
}

export async function sendAssistantMessage({
  conversationId,
  message,
  history = [],
  language = "English (India)",
  imageDataUrl = null,
}) {
  return apiRequest("/api/chat", {
    method: "POST",
    timeoutMs: 35000,
    requiresAuth: true,
    body: JSON.stringify({
      conversation_id: conversationId || null,
      message,
      history,
      language,
      image_data_url: imageDataUrl || null,
    }),
  });
}

export async function analyzeCropImage({
  conversationId,
  imageFile,
  question,
  history = [],
  language = "English (India)",
}) {
  const formData = new FormData();
  formData.append("image", imageFile);
  formData.append(
    "question",
    question || "Please analyze this crop image for possible pests, symptoms, or damage."
  );
  if (conversationId) {
    formData.append("conversation_id", conversationId);
  }
  formData.append("history", JSON.stringify(history));
  formData.append("language", language || "English (India)");

  return apiRequest("/api/analyze-image", {
    method: "POST",
    timeoutMs: 45000,
    requiresAuth: true,
    body: formData,
  });
}
