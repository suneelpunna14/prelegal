"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Replaces the current page with `path` (the static export has no server-side redirects). */
export function RedirectTo({ path }: { path: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(path);
  }, [router, path]);

  return (
    <p role="status" className="text-sm text-muted">
      Redirecting…
    </p>
  );
}
