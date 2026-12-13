import { useCallback, useEffect, useState } from "react";
import { env } from "./config/env";
import { fetchHealthStatus } from "./services/healthService";
import { getFrontendSupabaseStatus } from "./services/supabaseClient";
import { StatusBadge } from "./components/StatusBadge";
import { ErrorBanner } from "./components/ErrorBanner";

export default function App() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);

  const frontendSupabase = getFrontendSupabaseStatus();

  const checkBackendHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHealthStatus();
      setHealth(data);
      setLastCheckedAt(new Date().toLocaleTimeString());
    } catch (err) {
      setHealth(null);
      setError(err?.message || "Failed to connect to backend health endpoint.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkBackendHealth();
  }, [checkBackendHealth]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50/70 via-stone-50 to-stone-100 px-4 py-10">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="rounded-2xl border border-emerald-200/80 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                Phase 1 — Project Foundation
              </p>
              <h1 className="mt-1 text-2xl font-bold text-stone-900">
                AI Pest Information Assistant
              </h1>
            </div>
            <StatusBadge
              label={loading ? "Checking API..." : health ? "Backend Connected" : "Backend Offline"}
              variant={loading ? "neutral" : health ? "success" : "error"}
            />
          </div>
          <p className="mt-3 text-sm text-stone-600">
            Educational crop pest assistant foundation. Chatbot, pest knowledge base, and
            AI-assisted crop image analysis will be added in upcoming phases.
          </p>
        </header>

        {error && (
          <ErrorBanner
            title="Backend Health Check Failed"
            message={error}
            onRetry={checkBackendHealth}
          />
        )}

        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-stone-900">
                System Connectivity & Readiness
              </h2>
              <p className="text-xs text-stone-500">
                Target API: <code className="rounded bg-stone-100 px-1.5 py-0.5">{env.apiBaseUrl}/api/health</code>
              </p>
            </div>
            <button
              type="button"
              onClick={checkBackendHealth}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {loading ? "Checking..." : "Re-check Connection"}
            </button>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-stone-800">FastAPI Backend</span>
                <StatusBadge
                  label={loading ? "Loading" : health?.status === "ok" ? "Healthy" : "Unavailable"}
                  variant={loading ? "neutral" : health?.status === "ok" ? "success" : "error"}
                />
              </div>
              {health ? (
                <dl className="mt-3 space-y-1 text-xs text-stone-600">
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Service</dt>
                    <dd className="font-medium text-stone-800">{health.service}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Version</dt>
                    <dd className="font-medium text-stone-800">{health.version}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Environment</dt>
                    <dd className="font-medium text-stone-800">{health.environment}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-stone-500">Last Verified</dt>
                    <dd className="font-medium text-stone-800">{lastCheckedAt}</dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-xs text-stone-500">
                  {loading
                    ? "Contacting FastAPI health endpoint..."
                    : "No health payload received from backend."}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-stone-800">Supabase Integration</span>
                <StatusBadge
                  label={
                    health?.supabase?.client_initialized
                      ? "Configured"
                      : "Pending Credentials"
                  }
                  variant={health?.supabase?.client_initialized ? "success" : "warning"}
                />
              </div>
              <div className="mt-3 space-y-2 text-xs text-stone-600">
                <div>
                  <span className="font-medium text-stone-700">Backend: </span>
                  <span>
                    {health?.supabase?.message ||
                      (loading ? "Checking backend status..." : "Unknown (backend unreachable)")}
                  </span>
                </div>
                <div>
                  <span className="font-medium text-stone-700">Frontend: </span>
                  <span>{frontendSupabase.message}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <footer className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
          <strong>Agricultural Advisory Notice:</strong> This assistant provides educational
          pest information only. Always consult a qualified local agricultural extension officer
          or agronomist before making crop treatment decisions.
        </footer>
      </div>
    </div>
  );
}
