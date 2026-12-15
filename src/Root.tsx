import { lazy, Suspense } from "react";
import App from "./App.tsx";
import { isEditorPath } from "./routes";

// Visitors never download the editor.
const Editor = lazy(() => import("./Editor").then((module) => ({ default: module.Editor })));

export function Root({ pathname }: { pathname: string }) {
  if (!isEditorPath(pathname)) return <App />;
  return (
    <Suspense fallback={<p role="status">Loading the release desk...</p>}>
      <Editor />
    </Suspense>
  );
}
