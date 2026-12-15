import { useMemo } from "react";
import {
  BotMessageSquare,
  Bug,
  CheckCircle2,
  Database,
  Eye,
  ShieldAlert,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { DEMONSTRATION_CROPS } from "../data/cropsData";
import { DEMONSTRATION_PESTS } from "../data/pestsData";
import { CropIllustration } from "../components/AgriVisuals";

export function CropInformationPage() {
  const { selectedCropId, setSelectedCropId, navigateTo } = useApp();

  const activeCrop = useMemo(
    () =>
      DEMONSTRATION_CROPS.find((c) => c.id === selectedCropId) ||
      DEMONSTRATION_CROPS[0],
    [selectedCropId]
  );

  const relatedPests = useMemo(
    () =>
      DEMONSTRATION_PESTS.filter((p) => activeCrop.commonPestIds.includes(p.id)),
    [activeCrop]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Curated Crop Reference Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-400/20 dark:bg-emerald-950/30 dark:text-emerald-200">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>
            <strong>Curated Crop Guides:</strong> Crop-specific scouting checkpoints, common pests,
            and preventive IPM practices for major agricultural crops.
          </span>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold">
          8 Crop Categories
        </span>
      </div>

      {/* 8 Crop Category Selector */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        {DEMONSTRATION_CROPS.map((crop) => {
          const isSelected = crop.id === activeCrop.id;
          return (
            <button
              key={crop.id}
              type="button"
              onClick={() => setSelectedCropId(crop.id)}
              className={`flex flex-col items-center gap-2 rounded-2xl border p-3.5 text-center transition cursor-pointer ${
                isSelected
                  ? "border-emerald-600 bg-emerald-700 text-white shadow-md shadow-emerald-900/20 dark:border-emerald-400 dark:bg-emerald-600"
                  : "border-emerald-900/10 bg-white text-emerald-950 hover:border-emerald-600/30 hover:bg-emerald-50/70 dark:border-emerald-500/15 dark:bg-[#101c16] dark:text-emerald-100 dark:hover:bg-emerald-950/50"
              }`}
            >
              <CropIllustration cropId={crop.id} className="h-10 w-10" />
              <span className="text-xs font-semibold">{crop.name}</span>
            </button>
          );
        })}
      </section>

      {/* Selected Crop Detail View */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-6 rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <CropIllustration cropId={activeCrop.id} className="h-16 w-16 shrink-0" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    {activeCrop.season}
                  </span>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                    Crop Guide
                  </span>
                </div>
                <h2 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">
                  {activeCrop.name}
                </h2>
                <p className="text-xs italic text-emerald-800/75 dark:text-emerald-300/75">
                  {activeCrop.scientificName}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                navigateTo("assistant", {
                  prompt: `What are the most common pests affecting ${activeCrop.name} and how should I scout for them?`,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
            >
              <BotMessageSquare className="h-3.5 w-3.5" />
              Ask AI about {activeCrop.name}
            </button>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
              Crop Description
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-emerald-950/85 dark:text-emerald-100/85">
              {activeCrop.shortSummary}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-900/10 bg-emerald-50/50 p-4 dark:border-emerald-500/15 dark:bg-[#0b1610]">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900/75 dark:text-emerald-300/75">
                Field Scouting Focus
              </h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-950/80 dark:text-emerald-100/80">
              {activeCrop.scoutingFocus}
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
              Preventive IPM Practices
            </h3>
            <ul className="mt-2.5 space-y-2">
              {activeCrop.ipmChecklist.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-xs leading-relaxed text-emerald-950/80 dark:text-emerald-100/80"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Common Pests Affecting This Crop */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16]">
          <div>
            <div className="flex items-center gap-2">
              <Bug className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                Common Pests in {activeCrop.name}
              </h3>
            </div>
            <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
              Select a pest below to inspect symptoms and IPM notes in the Pest Library.
            </p>

            <div className="mt-4 space-y-3">
              {relatedPests.map((pest) => (
                <button
                  key={pest.id}
                  type="button"
                  onClick={() => navigateTo("pests", { pestId: pest.id })}
                  className="w-full rounded-2xl border border-emerald-900/10 bg-emerald-50/40 p-4 text-left transition hover:border-emerald-600/35 hover:bg-emerald-50 dark:border-emerald-500/15 dark:bg-[#0b1610] dark:hover:border-emerald-400/35 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
                      {pest.commonName}
                    </p>
                    <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                      {pest.category}
                    </span>
                  </div>
                  <p className="text-[11px] italic text-emerald-800/70 dark:text-emerald-300/70">
                    {pest.scientificName}
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-xs text-emerald-900/75 dark:text-emerald-200/75">
                    {pest.shortDescription}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Expert Verification Recommended</p>
                <p className="mt-1 opacity-85">
                  Before applying crop protection products on {activeCrop.name}, consult a local
                  agricultural extension officer.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo("experts")}
                  className="mt-2 font-semibold underline cursor-pointer"
                >
                  Open Expert Assistance →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
