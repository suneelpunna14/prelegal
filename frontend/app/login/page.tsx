import type { Metadata } from "next";
import { Brand } from "@/components/Brand";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Prelegal to draft legal agreements.",
};

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm overflow-hidden rounded-lg bg-white shadow-md">
        <div className="border-b-4 border-accent bg-navy px-6 py-4">
          <Brand className="text-accent" />
        </div>
        <div className="space-y-5 p-6">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-navy">Sign in to Prelegal</h1>
            <p className="text-sm text-muted">
              Draft legal agreements from Common Paper templates. Demo sign-in: no password needed, and your
              details stay in this browser.
            </p>
          </div>
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
