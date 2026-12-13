import { apiRequest } from "./apiClient";

export async function fetchHealthStatus() {
  return apiRequest("/api/health", { method: "GET" });
}
