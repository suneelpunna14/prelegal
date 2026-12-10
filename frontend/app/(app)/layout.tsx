import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";

/** Layout for signed-in pages. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
