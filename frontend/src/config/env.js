const rawApiBaseUrl = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

export const env = {
  apiBaseUrl: rawApiBaseUrl.replace(/\/+$/, ""),
  supabaseUrl: (import.meta.env.VITE_SUPABASE_URL || "").trim(),
  supabaseAnonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim(),
};
