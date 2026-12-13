import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Eye,
  HelpCircle,
  ShieldAlert,
  Sparkles,
  Sprout,
} from "lucide-react";

const CONFIDENCE_STYLES = {
  high: "bg-emerald-500/15 text-emerald-800 border-emerald-500/30 dark:text-emerald-300",
  moderate: "bg-amber-500/15 text-amber-800 border-amber-500/30 dark:text-amber-300",
  low: "bg-rose-500/15 text-rose-800 border-rose-500/30 dark:text-rose-300",
};

const QUALITY_STYLES = {
  clear: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  moderate: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
  unclear: "bg-rose-500/10 text-rose-800 dark:text-rose-300",
};

export function ImageAnalysisCard({ analysis, onConsultExpert }) {
  if (!analysis) return null;

  const confidenceStyle =
    CONFIDENCE_STYLES[analysis.confidence_level] || CONFIDENCE_STYLES.low;
  const qualityStyle = QUALITY_STYLES[analysis.image_quality] || QUALITY_STYLES.moderate;

  return (
    <div className="space-y-3 text-xs">
      {/* Top Summary Badges */}
      <div className="flex flex-wrap items-center gap-2 border-b border-emerald-900/10 pb-2.5 dark:border-emerald-500/20">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
          <Sprout className="h-3 w-3" />
          Crop: {analysis.affected_crop}
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${qualityStyle}`}
        >
          Image Quality: {analysis.image_quality}
        </span>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${confidenceStyle}`}
        >
          Confidence: {analysis.confidence_level}
        </span>
      </div>

      {/* 1. Direct Visual Observations */}
      <div className="rounded-xl border border-emerald-900/10 bg-white/80 p-3 dark:border-emerald-500/20 dark:bg-[#0c1711]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
          <Eye className="h-3.5 w-3.5" />
          Direct Visual Observations
        </div>
        <ul className="mt-2 space-y-1 text-emerald-950/85 dark:text-emerald-100/85">
          {analysis.image_observations.map((obs) => (
            <li key={obs} className="flex items-start gap-1.5">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span>{obs}</span>
            </li>
          ))}
        </ul>

        <div className="mt-2.5">
          <p className="text-[11px] font-semibold text-emerald-900/75 dark:text-emerald-200/75">
            Visible Symptoms:
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {analysis.visible_symptoms.map((sym) => (
              <span
                key={sym}
                className="rounded-lg border border-emerald-900/10 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-950/60 dark:text-emerald-200"
              >
                {sym}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 2. AI-Generated Possibilities & Uncertainty */}
      <div className="rounded-xl border border-emerald-900/10 bg-white/80 p-3 dark:border-emerald-500/20 dark:bg-[#0c1711]">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            AI-Generated Possibilities
          </span>
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
            Not a Confirmed Diagnosis
          </span>
        </div>

        <ul className="mt-2 space-y-1 font-medium text-emerald-950 dark:text-emerald-50">
          {analysis.possible_identifications.map((item) => (
            <li key={item} className="flex items-start gap-1.5">
              <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <p className="mt-2 rounded-lg bg-emerald-500/5 px-2.5 py-2 text-[11px] leading-relaxed text-emerald-900/80 dark:text-emerald-200/80">
          <strong>Uncertainty & Visual Limits:</strong> {analysis.uncertainty_explanation}
        </p>

        <div className="mt-2.5">
          <p className="text-[11px] font-semibold text-emerald-900/75 dark:text-emerald-200/75">
            Possible Causes & Alternatives:
          </p>
          <ul className="mt-1 space-y-1 text-emerald-950/80 dark:text-emerald-100/80">
            {analysis.possible_causes.map((cause) => (
              <li key={cause} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span>{cause}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 3. IPM Prevention & Next Steps */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-900/10 bg-white/80 p-3 dark:border-emerald-500/20 dark:bg-[#0c1711]">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Prevention (IPM)
          </div>
          <ul className="mt-2 space-y-1 text-emerald-950/85 dark:text-emerald-100/85">
            {analysis.prevention_recommendations.map((rec) => (
              <li key={rec} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>{rec}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-emerald-900/10 bg-white/80 p-3 dark:border-emerald-500/20 dark:bg-[#0c1711]">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            <Compass className="h-3.5 w-3.5" />
            Suggested Next Steps
          </div>
          <ul className="mt-2 space-y-1 text-emerald-950/85 dark:text-emerald-100/85">
            {analysis.suggested_next_steps.map((step) => (
              <li key={step} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 4. When to Consult an Expert */}
      <div className="rounded-xl border border-amber-500/30 bg-amber-50/85 p-3 text-amber-950 dark:border-amber-400/25 dark:bg-amber-950/35 dark:text-amber-100">
        <div className="flex items-start gap-2">
          {analysis.is_crop_or_plant_image ? (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          )}
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider">
              When to Consult an Agricultural Expert
            </p>
            <p className="text-[11px] leading-relaxed opacity-95">
              {analysis.when_to_consult_expert}
            </p>
            {onConsultExpert && (
              <button
                type="button"
                onClick={onConsultExpert}
                className="mt-1 inline-block text-[11px] font-semibold underline cursor-pointer"
              >
                Open Expert Assistance Directory →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
