export const PAGE_ROUTES = {
  landing: "/",
  dashboard: "/dashboard",
  assistant: "/assistant",
  pests: "/pests",
  crops: "/crops",
  experts: "/experts",
  consultations: "/consultations",
  history: "/history",
  settings: "/settings",
  about: "/about",
  login: "/login",
  signup: "/signup",
  resetPassword: "/reset-password",
  account: "/account",
};

const PATH_TO_PAGE = Object.fromEntries(
  Object.entries(PAGE_ROUTES).map(([page, route]) => [route, page])
);

export function normalizePathname(pathname = "/") {
  if (typeof pathname !== "string" || !pathname.trim()) {
    return "/";
  }
  const clean = pathname.trim().replace(/\/+$/, "");
  return clean === "" ? "/" : clean.toLowerCase();
}

export function parseRouteFromLocation(pathname = "/", search = "") {
  const normalized = normalizePathname(pathname);
  const page = PATH_TO_PAGE[normalized] || "landing";
  const params = new URLSearchParams(search || "");

  const pestId = params.get("pest") || null;
  const cropId = params.get("crop") || null;

  return { page, pestId, cropId };
}

export function buildUrlForRoute(page, options = {}) {
  const basePath = PAGE_ROUTES[page] || "/";
  const params = new URLSearchParams();

  if (page === "pests" && options.pestId) {
    params.set("pest", String(options.pestId));
  }
  if (page === "crops" && options.cropId) {
    params.set("crop", String(options.cropId));
  }

  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}
