import {
  ArrowRight,
  BookOpen,
  BotMessageSquare,
  Camera,
  CheckCircle2,
  Database,
  Leaf,
  MessageSquareText,
  Moon,
  ShieldCheck,
  Sprout,
  Sun,
  UserCheck,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useApp } from "../context/AppContext";
import { StatusBadge } from "../components/StatusBadge";

const FEATURES = [
  {
    icon: BotMessageSquare,
    title: "AI Agricultural Assistant",
    description:
      "Ask structured questions about crop symptoms, pest identification, and sustainable prevention practices in plain farmer-friendly language.",
    target: "assistant",
  },
  {
    icon: Camera,
    title: "Image-Based Pest Analysis",
    description:
      "Upload leaf or stem damage photos directly into the chat workspace for structured AI visual observations and IPM guidance.",
    target: "assistant",
  },
  {
    icon: Database,
    title: "Agricultural Pest Database",
    description:
      "Browse searchable pest profiles covering symptoms, affected crops, scientific names, and Integrated Pest Management (IPM) guidance.",
    target: "pests",
  },
  {
    icon: UserCheck,
    title: "Expert Assistance",
    description:
      "Locate agricultural extension specialists by region and specialization to confirm field diagnoses before applying treatments.",
    target: "experts",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Ask an agricultural question",
    description:
      "Describe what you observe in the field—leaf holes, curling shoots, honeydew, or yellowing foliage.",
  },
  {
    step: "02",
    title: "Describe or upload crop damage",
    description:
      "Attach a clear photo of the affected leaf, stem, or fruit alongside the crop type and growth stage.",
  },
  {
    step: "03",
    title: "Receive educational information",
    description:
      "Review likely pest categories, scouting cues, and non-chemical IPM prevention measures.",
  },
  {
    step: "04",
    title: "Contact agricultural experts",
    description:
      "Confirm the diagnosis with a qualified local agronomist or extension officer before deciding on treatment.",
  },
];

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const { navigateTo, health, healthLoading, authUser } = useApp();

  return (
    <div className="min-h-screen bg-[#f6faf7] text-[#10261b] dark:bg-[#08120d] dark:text-[#e9f5ee] transition-colors duration-200">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/80 backdrop-blur-md dark:border-emerald-500/15 dark:bg-[#09150f]/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white shadow-md shadow-emerald-900/20">
              <Leaf className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-sm font-bold tracking-tight text-emerald-950 dark:text-emerald-50">
                AI Pest Information Assistant
              </span>
              <span className="hidden text-[11px] text-emerald-700 dark:text-emerald-400 sm:block">
                Educational Crop Protection & IPM Platform
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-emerald-900/75 dark:text-emerald-100/75 md:flex">
            <a href="#features" className="hover:text-emerald-700 dark:hover:text-emerald-300">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-emerald-700 dark:hover:text-emerald-300">
              How It Works
            </a>
            <a href="#about-project" className="hover:text-emerald-700 dark:hover:text-emerald-300">
              About
            </a>
            <button
              type="button"
              onClick={() => navigateTo("pests")}
              className="hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
            >
              Pest Library
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-900/10 bg-white text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:bg-[#13221a] dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigateTo(authUser ? "account" : "login")}
              className="rounded-xl border border-emerald-700/25 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-400/25 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
            >
              {authUser ? "Account" : "Sign In"}
            </button>

            <button
              type="button"
              onClick={() => navigateTo("dashboard")}
              className="hidden rounded-xl border border-emerald-700/25 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-400/25 dark:text-emerald-200 dark:hover:bg-emerald-900/40 sm:inline-flex cursor-pointer"
            >
              Open Dashboard
            </button>

            <button
              type="button"
              onClick={() => navigateTo("assistant")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-900/20 transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
            >
              Start Chatting
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* A. Hero Section */}
      <section className="relative overflow-hidden agri-grid-pattern">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-96 w-[44rem] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl dark:bg-emerald-500/12" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-600/25 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-400/25 dark:text-emerald-300">
              <Sprout className="h-3.5 w-3.5" />
              Precision Crop Protection & Farmer Education
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 sm:text-5xl leading-[1.12]">
              Smarter Pest Insights.{" "}
              <span className="bg-gradient-to-r from-emerald-700 to-teal-600 bg-clip-text text-transparent dark:from-emerald-400 dark:to-teal-300">
                Safer Crop Decisions.
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-emerald-950/75 dark:text-emerald-100/75 sm:text-lg">
              <strong>AI Pest Information Assistant</strong> helps farmers understand common
              agricultural pests, recognize damage symptoms across major crops, explore Integrated
              Pest Management (IPM) practices, and connect with qualified experts before making
              treatment decisions.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => navigateTo("assistant")}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-900/20 transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
              >
                <MessageSquareText className="h-4 w-4" />
                Start Chatting
              </button>

              <button
                type="button"
                onClick={() => navigateTo("pests")}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-6 py-3 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-400/25 dark:bg-[#112019] dark:text-emerald-100 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                <BookOpen className="h-4 w-4" />
                Explore Pest Library
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-emerald-900/70 dark:text-emerald-200/70">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                IPM-First Education
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                8 Major Crop Guides
              </span>
              <StatusBadge
                label={
                  healthLoading
                    ? "Checking Backend..."
                    : health?.status === "ok"
                    ? "Backend API Online"
                    : "Backend Offline"
                }
                variant={healthLoading ? "neutral" : health?.status === "ok" ? "success" : "warning"}
              />
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl border border-emerald-900/15 bg-white/80 p-2 shadow-2xl emerald-glow-card dark:border-emerald-500/25 dark:bg-[#101d16]/90">
              <img
                src="/images/hero-agriculture.jpg"
                alt="Healthy green agricultural crop foliage under morning sunlight"
                className="aspect-video w-full rounded-2xl object-cover"
              />
              <div className="mt-2 grid grid-cols-3 gap-2 rounded-2xl bg-emerald-50/80 p-3 text-center dark:bg-emerald-950/60">
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">Pest Library</p>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-300/70">Curated Profiles</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">8 Crops</p>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-300/70">Field Guides</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">Expert-Led</p>
                  <p className="text-[11px] text-emerald-800/70 dark:text-emerald-300/70">Advisory First</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* B. Features Section */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Platform Capabilities
          </p>
          <h2 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50 sm:text-3xl">
            Designed for Real-World Field Scouting
          </h2>
          <p className="mt-2 text-sm text-emerald-900/70 dark:text-emerald-200/70">
            Every module focuses on clear pest symptom education, practical IPM prevention, and
            responsible escalation to qualified agronomists.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <button
                key={feat.title}
                type="button"
                onClick={() => navigateTo(feat.target)}
                className="group flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white p-6 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-emerald-600/35 hover:shadow-md dark:border-emerald-500/15 dark:bg-[#101c16] dark:hover:border-emerald-400/35 cursor-pointer"
              >
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-emerald-950 dark:text-emerald-50">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70">
                    {feat.description}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:gap-2 transition-all dark:text-emerald-400">
                  Open module <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* C. How It Works */}
      <section
        id="how-it-works"
        className="border-y border-emerald-900/10 bg-emerald-50/60 py-16 dark:border-emerald-500/15 dark:bg-[#0b1711]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              4-Step Workflow
            </p>
            <h2 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50 sm:text-3xl">
              How It Works
            </h2>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-emerald-900/10 bg-white p-6 dark:border-emerald-500/15 dark:bg-[#101c16]"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white dark:bg-emerald-600">
                  {item.step}
                </span>
                <h3 className="mt-4 text-base font-semibold text-emerald-950 dark:text-emerald-50">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-emerald-900/70 dark:text-emerald-200/70">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* D. About the Project */}
      <section id="about-project" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-8 rounded-3xl border border-emerald-900/10 bg-white p-8 shadow-sm dark:border-emerald-500/20 dark:bg-[#101c16] lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              About the Project
            </p>
            <h2 className="text-2xl font-bold text-emerald-950 dark:text-emerald-50">
              Built for Responsible Agricultural Decision Support
            </h2>
            <p className="text-sm leading-relaxed text-emerald-900/75 dark:text-emerald-100/75">
              Misidentifying a crop pest can lead to unnecessary pesticide applications, higher
              input costs, and harm to beneficial field insects. AI Pest Information Assistant is
              designed strictly as an educational companion—helping growers recognize symptoms,
              compare affected crops, and learn Integrated Pest Management (IPM) strategies while
              always recommending qualified agricultural experts for final confirmation and
              treatment decisions.
            </p>
          </div>
          <div className="lg:col-span-5 rounded-2xl border border-amber-500/25 bg-amber-50/80 p-5 dark:border-amber-400/20 dark:bg-amber-950/25">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400 mt-0.5" />
              <div className="space-y-1.5">
                <h3 className="text-sm font-semibold text-amber-950 dark:text-amber-200">
                  Expert Confirmation Policy
                </h3>
                <p className="text-xs leading-relaxed text-amber-900/80 dark:text-amber-200/80">
                  This platform does not prescribe chemical dosages or replace licensed
                  agronomists. Always verify field findings with your local agricultural extension
                  officer.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* E. Footer */}
      <footer className="border-t border-emerald-900/10 bg-white/80 py-10 dark:border-emerald-500/15 dark:bg-[#09150f]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div>
            <div className="flex items-center gap-2">
              <Leaf className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                AI Pest Information Assistant
              </span>
            </div>
            <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
              Educational crop pest information & IPM platform. Consult qualified agricultural
              experts before treatment.
            </p>
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-medium text-emerald-900/75 dark:text-emerald-200/75">
            <button type="button" onClick={() => navigateTo("dashboard")} className="hover:text-emerald-600 cursor-pointer">
              Dashboard
            </button>
            <button type="button" onClick={() => navigateTo("assistant")} className="hover:text-emerald-600 cursor-pointer">
              AI Assistant
            </button>
            <button type="button" onClick={() => navigateTo("pests")} className="hover:text-emerald-600 cursor-pointer">
              Pest Library
            </button>
            <button type="button" onClick={() => navigateTo("crops")} className="hover:text-emerald-600 cursor-pointer">
              Crop Info
            </button>
            <button type="button" onClick={() => navigateTo("experts")} className="hover:text-emerald-600 cursor-pointer">
              Expert Assistance
            </button>
            <button type="button" onClick={() => navigateTo("settings")} className="hover:text-emerald-600 cursor-pointer">
              Settings
            </button>
            <button type="button" onClick={() => navigateTo("about")} className="hover:text-emerald-600 cursor-pointer">
              About
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
