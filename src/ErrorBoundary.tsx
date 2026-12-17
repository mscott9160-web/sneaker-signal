import { Component, type ReactNode } from "react";

/** Without this, one unexpected error leaves the visitor with a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page-message" role="alert">
        <h1>Something went wrong.</h1>
        <p>Reload the page to try again. Your saved releases are not affected.</p>
        <button onClick={() => window.location.reload()}>Reload the page</button>
      </main>
    );
  }
}
