import type { ReactNode } from "react";

/** Full-page placeholder while the browser checks whether the user is signed in. */
export function LoadingNotice({ children }: { children?: ReactNode }) {
  return (
    <main className="m-auto p-6 text-sm text-muted">
      <p role="status">Loading Prelegal…</p>
      {children}
    </main>
  );
}
