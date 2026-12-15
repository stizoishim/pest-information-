import { useMemo, useState } from "react";
import {
  BotMessageSquare,
  CheckCircle2,
  Database,
  Filter,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { DEMONSTRATION_PESTS, PEST_CATEGORIES } from "../data/pestsData";
import { DEMONSTRATION_CROPS } from "../data/cropsData";
import { PestIllustration } from "../components/AgriVisuals";

export function PestLibraryPage() {
  const { selectedPestId, setSelectedPestId, navigateTo } = useApp();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedCrop, setSelectedCrop] = useState("All Crops");

  const cropOptions = useMemo(
    () => ["All Crops", ...DEMONSTRATION_CROPS.map((c) => c.name)],
    []
  );

  const filteredPests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return DEMONSTRATION_PESTS.filter((pest) => {
      const matchesCategory =
        selectedCategory === "All" || pest.category === selectedCategory;
      const matchesCrop =
        selectedCrop === "All Crops" || pest.affectedCrops.includes(selectedCrop);
      const matchesQuery =
        !q ||
        pest.commonName.toLowerCase().includes(q) ||
        pest.scientificName.toLowerCase().includes(q) ||
        pest.shortDescription.toLowerCase().includes(q) ||
        pest.symptoms.some((s) => s.toLowerCase().includes(q));
      return matchesCategory && matchesCrop && matchesQuery;
    });
  }, [searchQuery, selectedCategory, selectedCrop]);

  const activePest = useMemo(
    () => DEMONSTRATION_PESTS.find((p) => p.id === selectedPestId) || null,
    [selectedPestId]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Educational Reference Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-400/20 dark:bg-emerald-950/30 dark:text-emerald-200">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <span>
            <strong>Curated Pest Reference:</strong> Educational summaries of common crop pests,
            visual symptoms, and IPM practices. Always confirm diagnoses with a local expert.
          </span>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold">
          {filteredPests.length} of {DEMONSTRATION_PESTS.length} pests shown
        </span>
      </div>

      {/* Search and Filters */}
      <section className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm dark:border-emerald-500/15 dark:bg-[#101c16] space-y-4">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by pest name, scientific name, or symptom..."
              className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-10 pr-4 text-sm text-emerald-950 placeholder:text-emerald-900/45 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50 dark:placeholder:text-emerald-200/40"
            />
          </div>

          <div className="md:col-span-3">
            <label className="sr-only" htmlFor="pest-crop-filter">
              Filter by crop
            </label>
            <div className="relative">
              <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-800/50 dark:text-emerald-300/50" />
              <select
                id="pest-crop-filter"
                value={selectedCrop}
                onChange={(e) => setSelectedCrop(e.target.value)}
                className="w-full rounded-xl border border-emerald-900/15 bg-emerald-50/40 py-2.5 pl-9 pr-3 text-sm text-emerald-950 focus:border-emerald-600 focus:outline-none dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-50"
              >
                {cropOptions.map((crop) => (
                  <option key={crop} value={crop}>
                    {crop}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-3 flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("All");
                setSelectedCrop("All Crops");
              }}
              className="w-full rounded-xl border border-emerald-900/15 px-4 py-2.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap gap-2">
          {PEST_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-emerald-700 text-white dark:bg-emerald-600"
                    : "border border-emerald-900/10 bg-emerald-50/60 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-200 dark:hover:bg-emerald-900/40"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </section>

      {/* Pest Grid */}
      {filteredPests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-emerald-900/20 bg-white p-10 text-center dark:border-emerald-500/25 dark:bg-[#101c16]">
          <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">
            No matching pest profiles found
          </p>
          <p className="mt-1 text-xs text-emerald-900/65 dark:text-emerald-200/65">
            Try clearing your search query or selecting &ldquo;All Crops&rdquo;.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredPests.map((pest) => (
            <article
              key={pest.id}
              className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-sm transition hover:border-emerald-600/35 dark:border-emerald-500/15 dark:bg-[#101c16] dark:hover:border-emerald-400/35"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <PestIllustration visualType={pest.visualType} className="h-14 w-14 shrink-0" />
                    <div>
                      <span className="inline-block rounded-md bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                        {pest.category}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-emerald-950 dark:text-emerald-50">
                        {pest.commonName}
                      </h3>
                      <p className="text-xs italic text-emerald-800/75 dark:text-emerald-300/75">
                        {pest.scientificName}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                    IPM Guide
                  </span>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-emerald-900/75 dark:text-emerald-200/75">
                  {pest.shortDescription}
                </p>

                <div className="mt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
                    Affected Crops
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {pest.affectedCrops.map((crop) => (
                      <span
                        key={crop}
                        className="rounded-full border border-emerald-900/10 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-200"
                      >
                        {crop}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
                    Key Symptoms
                  </p>
                  <ul className="mt-1 space-y-1 text-xs text-emerald-900/75 dark:text-emerald-200/75">
                    {pest.symptoms.slice(0, 2).map((symptom) => (
                      <li key={symptom} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        <span>{symptom}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2 border-t border-emerald-900/10 pt-3.5 dark:border-emerald-500/15">
                <button
                  type="button"
                  onClick={() => setSelectedPestId(pest.id)}
                  className="flex-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 cursor-pointer"
                >
                  View Full Profile
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigateTo("assistant", {
                      prompt: `Tell me about ${pest.commonName} (${pest.scientificName}) symptoms and IPM prevention.`,
                    })
                  }
                  className="rounded-xl border border-emerald-900/15 px-3 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
                >
                  Ask AI
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Expandable Pest Detail Modal */}
      {activePest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pest-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-emerald-900/15 bg-white p-6 shadow-2xl dark:border-emerald-500/25 dark:bg-[#101c16]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <PestIllustration visualType={activePest.visualType} className="h-16 w-16 shrink-0" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      {activePest.category}
                    </span>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      Educational Reference
                    </span>
                  </div>
                  <h2
                    id="pest-modal-title"
                    className="mt-1 text-xl font-bold text-emerald-950 dark:text-emerald-50"
                  >
                    {activePest.commonName}
                  </h2>
                  <p className="text-xs italic text-emerald-800/75 dark:text-emerald-300/75">
                    {activePest.scientificName} • Typical risk level: {activePest.severity}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPestId(null)}
                className="rounded-xl p-2 text-emerald-900/60 hover:bg-emerald-50 dark:text-emerald-200/70 dark:hover:bg-emerald-900/40 cursor-pointer"
                aria-label="Close pest detail"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-sm">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
                  Overview
                </h4>
                <p className="mt-1.5 text-sm leading-relaxed text-emerald-950/85 dark:text-emerald-100/85">
                  {activePest.shortDescription}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
                  Commonly Affected Crops
                </h4>
                <div className="mt-2 flex flex-wrap gap-2">
                  {activePest.affectedCrops.map((crop) => (
                    <span
                      key={crop}
                      className="rounded-full border border-emerald-900/15 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900 dark:border-emerald-500/20 dark:bg-[#0b1610] dark:text-emerald-200"
                    >
                      {crop}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
                  Damage Symptoms & Scouting Cues
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-emerald-950/80 dark:text-emerald-100/80">
                  {activePest.symptoms.map((sym) => (
                    <li key={sym} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{sym}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900/60 dark:text-emerald-300/60">
                  Integrated Pest Management (IPM) & Prevention
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-emerald-950/80 dark:text-emerald-100/80">
                  {activePest.ipmNotes.map((note) => (
                    <li key={note} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-amber-500/25 bg-amber-50/80 p-3.5 text-xs text-amber-950 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span>
                    Educational summary only. Consult a qualified agricultural expert before
                    choosing any chemical or biological treatment.
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2.5 border-t border-emerald-900/10 pt-4 dark:border-emerald-500/15">
              <button
                type="button"
                onClick={() => {
                  const pest = activePest;
                  setSelectedPestId(null);
                  navigateTo("experts");
                  void pest;
                }}
                className="rounded-xl border border-emerald-900/15 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/20 dark:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
              >
                Consult Expert
              </button>
              <button
                type="button"
                onClick={() => {
                  const pest = activePest;
                  setSelectedPestId(null);
                  navigateTo("assistant", {
                    prompt: `How can I scout for and prevent ${pest.commonName} in ${pest.affectedCrops[0]}?`,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 cursor-pointer"
              >
                <BotMessageSquare className="h-3.5 w-3.5" />
                Ask AI Assistant
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
