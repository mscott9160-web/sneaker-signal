export const routePaths = {
  home: "/",
  editor: "/editor",
  notifications: "/settings/notifications",
  privacy: "/privacy",
  terms: "/terms",
  unsubscribe: "/unsubscribe",
} as const;

export type Route = keyof typeof routePaths;

/** Unknown paths get the home page here; in production Vercel answers them with a 404. */
export function getRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  const routes = Object.keys(routePaths) as Route[];
  return routes.find((route) => routePaths[route] === path) ?? "home";
}

/** Public contact address, set per deployment. The legal pages need one before launch. */
export const contactEmail = import.meta.env.VITE_CONTACT_EMAIL?.trim() || null;
