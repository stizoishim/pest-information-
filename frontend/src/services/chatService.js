import { apiRequest } from "./apiClient";

/**
 * Phase 3 preparation service for AI Chatbot & Image Analysis.
 * Currently probes backend readiness without fabricating AI responses.
 */
export async function sendAssistantMessage({ conversationId, message, imageFile, health }) {
  // Check if backend is reachable first
  if (!health || health.status !== "ok") {
    return {
      connected: false,
      aiReady: false,
      statusCode: "BACKEND_UNREACHABLE",
      notice:
        "FastAPI backend is currently unreachable. Start the backend server on port 8000 and verify connectivity before sending AI queries.",
    };
  }

  // Probe planned Phase 3 endpoint if available; do not fake AI output if 404/unimplemented
  try {
    const payload = {
      conversation_id: conversationId,
      message,
      has_image: Boolean(imageFile),
    };
    const response = await apiRequest("/api/chat", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 6000,
    });
    return {
      connected: true,
      aiReady: true,
      data: response,
    };
  } catch (err) {
    if (err?.status === 404 || err?.status === 501) {
      return {
        connected: true,
        aiReady: false,
        statusCode: "PHASE_3_PENDING",
        notice:
          "Backend Foundation (Phase 1) is connected, while the OpenAI chat & image-analysis endpoint (/api/chat) is scheduled for Phase 3. Your message has been saved locally in this session.",
      };
    }

    return {
      connected: false,
      aiReady: false,
      statusCode: err?.code || "REQUEST_FAILED",
      notice:
        err?.message ||
        "Unable to reach the AI chat endpoint right now. Please verify the backend service.",
    };
  }
}
