import {
  ArrowRight,
  BookOpen,
  BotMessageSquare,
  Camera,
  Database,
  Lightbulb,
  MessageSquare,
  RefreshCw,
  Server,
  ShieldAlert,
  Sprout,
  UserCheck,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { DEMONSTRATION_PESTS } from "../data/pestsData";
import { DEMONSTRATION_CROPS } from "../data/cropsData";
import { StatusBadge } from "../components/StatusBadge";
import { ErrorBanner } from "../components/ErrorBanner";
import { CropIllustration, PestIllustration } from "../components/AgriVisuals";

const EDUCATIONAL_TIPS = [
  {
    title: "Scout Fields Early & Regularly",
    body: "Inspect undersides of leaves and central whorls weekly—catching aphids or larvae early prevents widespread yield loss.",
  },
  {
    title: "Protect Beneficial Insects",
    body: "Ladybird beetles, lacewings, and field spiders naturally suppress sap-sucking pests when broad-spectrum sprays are avoided.",
  },
  {
    title: "Verify Before Treating",
    body: "Nutrient deficiencies and viral symptoms can mimic insect injury. Always confirm with a qualified agricultural expert first.",
  },
];

export function DashboardPage() {
  const {
    navigateTo,
    profile,
    health,
    healthLoading,
    healthError,
    lastCheckedAt,
    checkBackendHealth,
    aiStatus,
    aiStatusLoading,
    conversations,
    createNewConversation,
  } = useApp();

  const popularPests = DEMONSTRATION_PESTS.slice(0, 4);
  const recentConversations = conversations.slice(0, 3);

  const handleStartNewChat = () => {
    createNewConversation("New Pest Inquiry");
    navigateTo("assistant");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-900/10 bg-gradient-to-br from-emerald-900 via-emerald-800 to-[#0f291e] p-6 text-white shadow-lg dark:border-emerald-500/20 sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/20 blur-2xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Welcome back, {profile.name}
            </p>
            <h2 className="text-2xl font-bold sm:text-3xl">
              AI Pest Information Assistant Workspace
            </h2>
            <p className="text-sm leading-relaxed text-emerald-100/85">
              Ask crop pest questions, preview image-based symptom checks, study Integrated Pest
              Management (IPM) guides, and locate agricultural extension support before making
              treatment decisions.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={handleStartNewChat}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-emerald-900 shadow-sm transition hover:bg-emerald-50 cursor-pointer"
            >
              <BotMessageSquare className="h-4 w-4" />
              New AI Chat
            </button>
            <button
              type="button"
              onClick={() => navigateTo("pests")}
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/20 cursor-pointer"
            >
              <BookOpen className="h-4 w-4" />
              Browse Pests
            </button>
          </div>
        </div>
      </section>

      {/* Quick-Access Feature Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            title: "AI Pest Chatbot",
            desc: "Ask questions by text or voice and upload crop images for structured AI guidance.",
            icon: BotMessageSquare,
            action: () => navigateTo("assistant"),
          },
          {
            title: "Pest Library",
            desc: "Browse curated pest profiles by crop and damage symptoms.",
            icon: BookOpen,
            action: () => navigateTo("pests"),
          },
          {
            title: "Crop Information",
            desc: "Explore Rice, Wheat, Cotton, Maize, Tomato, Chilli & more.",
            icon: Sprout,
            action: () => navigateTo("crops"),
          },
          {
            title: "Expert Assistance",
            desc: "Submit crop consultation requests, track history, and view verified extension channels.",
            icon: UserCheck,
            action: () => navigateTo("experts"),
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={card.action}
              className="group rounded-2xl border border-emerald-900/10 bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-emerald-600/30 dark:border-emerald-500/15 dark:bg-[#101c16] dark:hover:border-emerald-400/35 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <Icon className="h-5 w-5" />
                </div>
                <ArrowRight className="h-4 w-4 text-emerald-700/50 transition group-hover:translate-x-0.5 group-hover:text-emerald-600 dark:text-emerald-400/50" />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                {card.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-emerald-900/65 dark:text-emerald-200/65">
                {card.desc}
              </p>
            </button>
          );
        })}
      </section>

      {/* Live Service Availability */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Server className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <div>
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-50">
                Service Availability
              </h3>
              <p className="text-xs text-emerald-900/60 dark:text-emerald-200/60">
                Live availability of the assistant service, cloud history, and AI engine
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={checkBackendHealth}
            disabled={healthLoading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-700/20 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-400/25 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? "animate-spin" : ""}`} />
            {healthLoading ? "Checking..." : "Refresh Status"}
          </button>
        </div>

        {healthError && (
          <div className="mt-4">
            <ErrorBanner
              title="Service Connection Issue"
              message="Could not reach the assistant service right now. Check your connection and retry."
              onRetry={checkBackendHealth}
            />
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-900/80 dark:text-emerald-200/80">
                Assistant Service
              </span>
              <StatusBadge
                label={healthLoading ? "Checking" : health?.status === "ok" ? "Online" : "Offline"}
                variant={healthLoading ? "neutral" : health?.status === "ok" ? "success" : "error"}
              />
            </div>
            <p className="mt-2 text-xs text-emerald-900/65 dark:text-emerald-200/65">
              {health?.status === "ok"
                ? `Connected${lastCheckedAt ? ` • Checked ${lastCheckedAt}` : ""}`
                : "Unable to reach the assistant service right now."}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-900/80 dark:text-emerald-200/80">
                Cloud Chat History
              </span>
              <StatusBadge
                label={health?.supabase?.client_initialized ? "Active" : "Local Only"}
                variant={health?.supabase?.client_initialized ? "success" : "warning"}
              />
            </div>
            <p className="mt-2 text-xs text-emerald-900/65 dark:text-emerald-200/65">
              {health?.supabase?.client_initialized
                ? "Conversations are synced securely to persistent cloud storage."
                : "Running with temporary local session storage."}
            </p>
          </div>

          <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/40 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-900/80 dark:text-emerald-200/80">
                AI Vision &amp; Pest Engine
              </span>
              <StatusBadge
                label={
                  aiStatusLoading
                    ? "Checking"
                    : aiStatus?.ready
                    ? "Ready"
                    : health?.status === "ok"
                    ? "Unavailable"
                    : "Offline"
                }
                variant={
                  aiStatusLoading
                    ? "neutral"
                    : aiStatus?.ready
                    ? "success"
                    : health?.status === "ok"
                    ? "warning"
                    : "error"
                }
              />
            </div>
            <p className="mt-2 text-xs text-emerald-900/65 dark:text-emerald-200/65">
              {aiStatus?.ready
                ? "Ready for text questions, voice queries, and crop photo analysis."
                : "AI assistant responses are temporarily unavailable."}
            </p>
          </div>
        </div>
      </section>

      {/* Main Grid: Recent Conversations + Popular Pests */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Recent Conversations */}
        <section className="lg:col-span-5 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-50">
                Recent Conversations
              </h3>
              <p className="text-xs text-emerald-900/60 dark:text-emerald-200/60">
                Saved inquiries and starter examples
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo("history")}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              View all
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {recentConversations.length === 0 ? (
              <p className="rounded-xl border border-dashed border-emerald-900/15 p-4 text-xs text-emerald-900/60 dark:border-emerald-500/20 dark:text-emerald-200/60">
                No conversations yet. Start a new chat to save inquiries locally.
              </p>
            ) : (
              recentConversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => navigateTo("assistant", { conversationId: conv.id })}
                  className="flex w-full items-start justify-between gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/35 p-3.5 text-left transition hover:border-emerald-600/30 hover:bg-emerald-50/80 dark:border-emerald-500/15 dark:bg-[#0b1610] dark:hover:bg-emerald-950/50 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <p className="truncate text-sm font-medium text-emerald-950 dark:text-emerald-50">
                        {conv.title}
                      </p>
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-900/60 dark:text-emerald-200/60">
                      {(conv.messages.length > 0 ? conv.messages.length : conv.messageCount || 0)} messages •{" "}
                      {new Date(conv.updatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                      conv.isDemo
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
                        : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
                    }`}
                  >
                    {conv.isDemo ? "Demo" : conv.isPersisted ? "Saved" : "Draft"}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>

        {/* Popular Pest Information (Demonstration Dataset) */}
        <section className="lg:col-span-7 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-50">
                  Popular Pest Information
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                  <Database className="h-2.5 w-2.5" />
                  Reference Guide
                </span>
              </div>
              <p className="text-xs text-emerald-900/60 dark:text-emerald-200/60">
                Curated educational pest profiles and visual scouting signs
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo("pests")}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              Open Pest Library
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {popularPests.map((pest) => (
              <button
                key={pest.id}
                type="button"
                onClick={() => navigateTo("pests", { pestId: pest.id })}
                className="flex items-start gap-3 rounded-xl border border-emerald-900/10 bg-emerald-50/35 p-3.5 text-left transition hover:border-emerald-600/35 dark:border-emerald-500/15 dark:bg-[#0b1610] dark:hover:border-emerald-400/35 cursor-pointer"
              >
                <PestIllustration visualType={pest.visualType} className="h-12 w-12 shrink-0" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                    {pest.commonName}
                  </p>
                  <p className="truncate text-[11px] italic text-emerald-800/70 dark:text-emerald-300/70">
                    {pest.scientificName}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-emerald-900/65 dark:text-emerald-200/65">
                    Crops: {pest.affectedCrops.slice(0, 3).join(", ")}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* Crop Information Shortcuts + Educational IPM Tips */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-50">
                Crop Information Shortcuts
              </h3>
              <p className="text-xs text-emerald-900/60 dark:text-emerald-200/60">
                Jump directly to scouting & common pest profiles for 8 crops
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo("crops")}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 cursor-pointer"
            >
              View all crops
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {DEMONSTRATION_CROPS.map((crop) => (
              <button
                key={crop.id}
                type="button"
                onClick={() => navigateTo("crops", { cropId: crop.id })}
                className="flex flex-col items-center gap-2 rounded-xl border border-emerald-900/10 bg-emerald-50/35 p-3 text-center transition hover:border-emerald-600/35 hover:bg-emerald-50 dark:border-emerald-500/15 dark:bg-[#0b1610] dark:hover:bg-emerald-950/50 cursor-pointer"
              >
                <CropIllustration cropId={crop.id} className="h-10 w-10" />
                <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-50">
                  {crop.name}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div>
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-amber-500" />
              <h3 className="text-base font-semibold text-emerald-950 dark:text-emerald-50">
                Educational Agricultural Tips
              </h3>
            </div>
            <div className="mt-4 space-y-3">
              {EDUCATIONAL_TIPS.map((tip) => (
                <div
                  key={tip.title}
                  className="rounded-xl border border-emerald-900/10 bg-emerald-50/35 p-3 dark:border-emerald-500/15 dark:bg-[#0b1610]"
                >
                  <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                    {tip.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70">
                    {tip.body}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-50/75 p-3.5 dark:border-amber-400/20 dark:bg-amber-950/25">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                <span className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                  Need treatment confirmation?
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigateTo("experts")}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-amber-800 cursor-pointer"
              >
                <Camera className="hidden" />
                Ask an Expert
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
