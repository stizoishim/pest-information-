export const EXPERT_REGIONS = [
  "North Agricultural Region",
  "South Agricultural Region",
  "Central Plains",
  "Western Dryland Region",
  "Eastern Delta Region",
  "Other / Local District",
];

export const CONSULTATION_URGENCY_OPTIONS = [
  {
    value: "low",
    label: "Low — Early observation / informational",
  },
  {
    value: "normal",
    label: "Normal — Mild symptoms noticed this week",
  },
  {
    value: "high",
    label: "High — Spreading leaf or stem damage",
  },
  {
    value: "urgent",
    label: "Urgent — Rapid crop stress or severe outbreak",
  },
];

export const CONSULTATION_STATUS_META = {
  submitted: {
    label: "Submitted (Awaiting Expert Assignment)",
    shortLabel: "Submitted",
    tone: "amber",
    description:
      "Saved in your account. Waiting for a verified agricultural specialist to review and take the case.",
  },
  under_review: {
    label: "Under Expert Review",
    shortLabel: "Under Review",
    tone: "blue",
    description: "Assigned to a verified agricultural specialist for assessment.",
  },
  answered: {
    label: "Expert Guidance Added",
    shortLabel: "Answered",
    tone: "emerald",
    description: "A verified agricultural specialist has posted response guidance below.",
  },
  closed: {
    label: "Closed",
    shortLabel: "Closed",
    tone: "slate",
    description: "This consultation record has been marked closed.",
  },
  cancelled: {
    label: "Cancelled by Grower",
    shortLabel: "Cancelled",
    tone: "rose",
    description: "Cancelled by you before expert resolution.",
  },
};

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
