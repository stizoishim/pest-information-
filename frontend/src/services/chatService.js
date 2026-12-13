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

export async function analyzeCropImage({
  conversationId,
  imageFile,
  question,
  history = [],
  language = "English",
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
  formData.append("language", language || "English");

  return apiRequest("/api/analyze-image", {
    method: "POST",
    timeoutMs: 45000,
    body: formData,
  });
}
