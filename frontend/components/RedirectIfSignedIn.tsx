"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";

/** Sends a signed-in user to `path` (e.g. from the landing page into the app). Renders nothing. */
export function RedirectIfSignedIn({ path }: { path: string }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedIn") router.replace(path);
  }, [status, router, path]);

  return null;
}
