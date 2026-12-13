import { CheckCircle2, Leaf, RefreshCw, ShieldCheck } from "lucide-react";
import { useApp } from "../context/AppContext";
import { env } from "../config/env";
import { StatusBadge } from "../components/StatusBadge";

const OBJECTIVES = [
  "Help farmers understand common agricultural pests across major crops.",
  "Provide educational information about pest symptoms and visual damage cues.",
  "Explain which crops are commonly affected and critical scouting stages.",
  "Promote prevention and Integrated Pest Management (IPM) practices.",
  "Support farmer-uploaded crop images for AI-assisted pest analysis (Phase 3).",
  "Always recommend consulting qualified agricultural experts before treatment decisions.",
];

export function AboutPage() {
  const {
    health,
    healthLoading,
    lastCheckedAt,
    checkBackendHealth,
    frontendSupabase,
    navigateTo,
  } = useApp();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-700 text-white dark:bg-emerald-600">
            <Leaf className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-emerald-950 dark:text-emerald-50">
              AI Pest Information Assistant
            </h2>
            <p className="text-xs text-emerald-800/75 dark:text-emerald-300/75">
              Educational Agricultural Pest Knowledge & IPM Platform
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-emerald-950/80 dark:text-emerald-100/80">
          This platform empowers growers and field scouts with clear, structured educational
          information about common agricultural pests, crop symptoms, and preventive Integrated
          Pest Management (IPM) strategies. It is built as a modular, phased React + Vite +
          FastAPI + Supabase application.
        </p>

        <h3 className="mt-6 text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
          Core Project Objectives
        </h3>
        <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {OBJECTIVES.map((obj) => (
            <li
              key={obj}
              className="flex items-start gap-2 rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-3 text-xs leading-relaxed dark:border-emerald-500/15 dark:bg-[#0b1610]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{obj}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-amber-500/25 bg-amber-50/80 p-6 text-xs text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold">Agricultural Treatment Disclaimer</h3>
            <p className="leading-relaxed">
              Information provided by this application—including future AI-assisted image
              analyses—is strictly educational. Always consult a qualified local agricultural
              extension specialist, crop clinic, or licensed agronomist before making pesticide
              or treatment decisions.
            </p>
          </div>
        </div>
      </section>

      {/* Live Phase 1 System Diagnostics */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              System Diagnostics (Phase 1 Foundation)
            </h3>
            <p className="text-xs text-emerald-900/60 dark:text-emerald-200/60">
              API Endpoint: <code className="rounded bg-emerald-500/10 px-1.5 py-0.5">{env.apiBaseUrl}/api/health</code>
            </p>
          </div>
          <button
            type="button"
            onClick={checkBackendHealth}
            disabled={healthLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? "animate-spin" : ""}`} />
            Re-check Backend
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <div className="flex items-center justify-between">
              <span className="font-semibold">FastAPI Backend</span>
              <StatusBadge
                label={health?.status === "ok" ? "Healthy" : "Offline"}
                variant={health?.status === "ok" ? "success" : "error"}
              />
            </div>
            <p className="mt-2 opacity-80">
              {health
                ? `${health.service} v${health.version} (${health.environment}) • Verified ${lastCheckedAt}`
                : "Backend not reachable."}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Supabase Status</span>
              <StatusBadge
                label={health?.supabase?.client_initialized ? "Ready" : "Pending Credentials"}
                variant={health?.supabase?.client_initialized ? "success" : "warning"}
              />
            </div>
            <p className="mt-2 opacity-80">
              Backend: {health?.supabase?.message || "Unknown"}
              <br />
              Frontend: {frontendSupabase.message}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigateTo("landing")}
            className="rounded-xl border border-emerald-900/15 px-3.5 py-2 text-xs font-semibold hover:bg-emerald-50 dark:border-emerald-500/20 dark:hover:bg-emerald-900/40 cursor-pointer"
          >
            View Landing Page
          </button>
          <button
            type="button"
            onClick={() => navigateTo("dashboard")}
            className="rounded-xl border border-emerald-900/15 px-3.5 py-2 text-xs font-semibold hover:bg-emerald-50 dark:border-emerald-500/20 dark:hover:bg-emerald-900/40 cursor-pointer"
          >
            Open Dashboard
          </button>
        </div>
      </section>
    </div>
  );
}
