export function PestIllustration({ visualType = "sucking", className = "h-16 w-16" }) {
  if (visualType === "larva") {
    return (
      <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
        <rect width="80" height="80" rx="18" className="fill-emerald-500/10 dark:fill-emerald-400/10" />
        <path
          d="M16 54C24 44 36 42 52 46C60 48 64 42 64 36"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-emerald-600/40 dark:text-emerald-400/40"
        />
        <path
          d="M22 44C26 32 34 28 42 32C48 35 52 29 58 29"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
          className="text-emerald-600 dark:text-emerald-400"
        />
        <circle cx="59" cy="29" r="3.5" className="fill-amber-500 dark:fill-amber-400" />
        <circle cx="31" cy="33" r="1.5" className="fill-white dark:fill-emerald-950" />
        <circle cx="39" cy="31" r="1.5" className="fill-white dark:fill-emerald-950" />
        <circle cx="47" cy="32" r="1.5" className="fill-white dark:fill-emerald-950" />
      </svg>
    );
  }

  if (visualType === "borer") {
    return (
      <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
        <rect width="80" height="80" rx="18" className="fill-emerald-500/10 dark:fill-emerald-400/10" />
        <path
          d="M34 16V64M46 16V64"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-emerald-700/50 dark:text-emerald-300/45"
        />
        <path
          d="M34 38C25 34 21 27 20 20M46 32C55 28 59 22 60 16"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-emerald-600 dark:text-emerald-400"
        />
        <circle cx="40" cy="44" r="5" className="fill-amber-500/90 dark:fill-amber-400" />
        <path
          d="M40 39V28"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeDasharray="3 3"
          className="text-amber-500 dark:text-amber-300"
        />
      </svg>
    );
  }

  if (visualType === "thrips") {
    return (
      <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
        <rect width="80" height="80" rx="18" className="fill-emerald-500/10 dark:fill-emerald-400/10" />
        <path
          d="M20 56C22 34 40 20 60 22C58 44 42 58 20 56Z"
          className="fill-emerald-600/15 stroke-emerald-600 dark:fill-emerald-400/15 dark:stroke-emerald-400"
          strokeWidth="2"
        />
        <path
          d="M32 45L48 31M36 48L40 44M42 40L47 36"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          className="text-amber-500 dark:text-amber-400"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
      <rect width="80" height="80" rx="18" className="fill-emerald-500/10 dark:fill-emerald-400/10" />
      <ellipse
        cx="40"
        cy="43"
        rx="11"
        ry="14"
        className="fill-emerald-600/20 stroke-emerald-600 dark:fill-emerald-400/20 dark:stroke-emerald-400"
        strokeWidth="2.2"
      />
      <circle cx="40" cy="26" r="5" className="fill-emerald-600 dark:fill-emerald-400" />
      <path
        d="M36 22L28 15M44 22L52 15M29 37L20 33M51 37L60 33M29 45L19 46M51 45L61 46M31 53L23 60M49 53L57 60"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="text-emerald-600 dark:text-emerald-400"
      />
    </svg>
  );
}

export function CropIllustration({ cropId = "rice", className = "h-12 w-12" }) {
  const accentMap = {
    rice: "text-emerald-600 dark:text-emerald-400",
    wheat: "text-amber-600 dark:text-amber-400",
    cotton: "text-teal-600 dark:text-teal-300",
    maize: "text-lime-600 dark:text-lime-400",
    tomato: "text-rose-600 dark:text-rose-400",
    chilli: "text-red-600 dark:text-red-400",
    groundnut: "text-amber-700 dark:text-amber-300",
    sugarcane: "text-green-600 dark:text-green-400",
  };
  const accent = accentMap[cropId] || accentMap.rice;

  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="16" className="fill-emerald-500/10 dark:fill-emerald-400/10" />
      <path
        d="M32 50V20"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        className={accent}
      />
      <path
        d="M32 38C22 36 18 28 19 20C27 21 31 28 32 38Z"
        fill="currentColor"
        fillOpacity="0.25"
        stroke="currentColor"
        strokeWidth="2"
        className={accent}
      />
      <path
        d="M32 30C42 28 46 20 45 13C37 14 33 21 32 30Z"
        fill="currentColor"
        fillOpacity="0.35"
        stroke="currentColor"
        strokeWidth="2"
        className={accent}
      />
      <circle cx="32" cy="17" r="3" fill="currentColor" className={accent} />
    </svg>
  );
}
