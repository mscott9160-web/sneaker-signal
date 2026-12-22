import { lazy, Suspense } from "react";
import App from "./App.tsx";
import { PrivacyPage, TermsPage } from "./LegalPages";
import { NotificationSettings } from "./NotificationSettings";
import { UnsubscribePage } from "./UnsubscribePage";
import { getRoute } from "./routes";

// Visitors never download the editor.
const Editor = lazy(() => import("./Editor").then((module) => ({ default: module.Editor })));

export function Root({ pathname }: { pathname: string }) {
  const route = getRoute(pathname);
  if (route === "privacy") return <PrivacyPage />;
  if (route === "terms") return <TermsPage />;
  if (route === "notifications") return <NotificationSettings />;
  if (route === "unsubscribe") return <UnsubscribePage />;
  if (route === "home") return <App />;
  return (
    <Suspense fallback={<p role="status">Loading the release desk...</p>}>
      <Editor />
    </Suspense>
  );
}
