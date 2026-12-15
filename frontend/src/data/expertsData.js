export const EXPERT_REGIONS = [
  "North Agricultural Region",
  "South Agricultural Region",
  "Central Plains",
  "Western Dryland Region",
  "Eastern Delta Region",
  "Other / Local District",
];

/**
 * Verified public agricultural support guidance channels.
 * Never fabricates practitioner names, personal credentials, phone numbers, or emails.
 */
export const VERIFIED_EXTENSION_CHANNELS = [
  {
    id: "channel-kvk",
    title: "Krishi Vigyan Kendra (KVK) & Farm Science Centers",
    category: "Field Diagnosis",
    description:
      "District-level agricultural extension centers staffed by qualified subject-matter specialists for pest verification and crop clinic inspections.",
    actionHint: "Bring clear photos or a bagged affected plant sample to your district KVK.",
  },
  {
    id: "channel-state-agri",
    title: "State Department of Agriculture / Horticulture",
    category: "Approved Treatments",
    description:
      "Authorized regional agriculture officers who advise on locally registered crop protection products, safe dosages, and seasonal pest alerts.",
    actionHint: "Consult your block or taluk agriculture office before spraying any chemicals.",
  },
  {
    id: "channel-university",
    title: "State Agricultural University (SAU) Crop Clinics",
    category: "Plant Pathology & Entomology",
    description:
      "University diagnostic laboratories capable of confirming fungal, bacterial, viral, and insect causes when field symptoms overlap.",
    actionHint: "Request laboratory confirmation when leaf spots, wilting, or stunting persist.",
  },
];
