import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts.css";
import "./index.css";
import { ErrorBoundary } from "./ErrorBoundary";
import { Root } from "./Root";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Root pathname={window.location.pathname} />
    </ErrorBoundary>
  </StrictMode>,
);
