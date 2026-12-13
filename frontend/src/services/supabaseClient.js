import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env";

let supabaseInstance = null;
let initError = null;

export function isFrontendSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabaseAnonKey);
}

export function getSupabaseClient() {
  if (!isFrontendSupabaseConfigured()) {
    return null;
  }
  if (supabaseInstance) {
    return supabaseInstance;
  }
  try {
    supabaseInstance = createClient(env.supabaseUrl, env.supabaseAnonKey);
    initError = null;
    return supabaseInstance;
  } catch (err) {
    initError = err?.message || "Failed to initialize Supabase client.";
    return null;
  }
}

export function getFrontendSupabaseStatus() {
  if (!isFrontendSupabaseConfigured()) {
    return {
      configured: false,
      ready: false,
      message: "VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY not set yet.",
    };
  }
  const client = getSupabaseClient();
  if (client) {
    return {
      configured: true,
      ready: true,
      message: "Frontend Supabase client initialized.",
    };
  }
  return {
    configured: true,
    ready: false,
    message: initError || "Supabase client initialization failed.",
  };
}
