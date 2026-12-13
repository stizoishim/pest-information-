import { Loader2, Sprout } from "lucide-react";

export function PageLoadingFallback({ fullScreen = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 px-6 text-center ${
        fullScreen
          ? "min-h-screen bg-[#f6faf7] text-[#10261b] dark:bg-[#08120d] dark:text-[#e9f5ee]"
          : "min-h-[320px] w-full flex-1 rounded-3xl border border-emerald-900/10 bg-white/80 p-10 dark:border-emerald-500/15 dark:bg-[#0e1913]/80"
      }`}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-600/10 text-emerald-700 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-400">
        <Sprout className="h-5 w-5" />
        <Loader2 className="absolute -bottom-1 -right-1 h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-300" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
          Loading workspace...
        </p>
        <p className="text-xs text-emerald-900/60 dark:text-emerald-200/60">
          Preparing AI Pest Information Assistant modules
        </p>
      </div>
    </div>
  );
}
