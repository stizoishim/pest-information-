import { apiRequest } from "./apiClient.js";

export async function fetchVerifiedExperts() {
  return apiRequest("/api/experts", {
    method: "GET",
    timeoutMs: 10000,
  });
}

export async function fetchConsultations() {
  return apiRequest("/api/consultations", {
    method: "GET",
    timeoutMs: 10000,
    requiresUserAuth: true,
  });
}

export async function fetchConsultationDetail(consultationId) {
  return apiRequest(`/api/consultations/${encodeURIComponent(consultationId)}`, {
    method: "GET",
    timeoutMs: 10000,
    requiresUserAuth: true,
  });
}

export async function createConsultationRequest({
  crop,
  pestOrProblem,
  description,
  location,
  urgency = "normal",
  conversationId = null,
  imageFile = null,
}) {
  const formData = new FormData();
  formData.append("crop", String(crop || "").trim());
  formData.append("pest_or_problem", String(pestOrProblem || "").trim());
  formData.append("description", String(description || "").trim());
  formData.append("location", String(location || "").trim());
  formData.append("urgency", String(urgency || "normal").trim().toLowerCase());
  if (conversationId) {
    formData.append("conversation_id", String(conversationId).trim());
  }
  if (imageFile) {
    formData.append("image", imageFile);
  }

  return apiRequest("/api/consultations", {
    method: "POST",
    timeoutMs: 25000,
    requiresUserAuth: true,
    body: formData,
  });
}

export async function cancelConsultationRequest(consultationId, reason = null) {
  return apiRequest(`/api/consultations/${encodeURIComponent(consultationId)}/cancel`, {
    method: "POST",
    timeoutMs: 10000,
    requiresUserAuth: true,
    body: JSON.stringify(reason ? { reason: String(reason).trim() } : {}),
  });
}
