import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { AuthForm } from "@/components/AuthForm";
import { SIGNUP_PATH } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Prelegal to draft legal agreements and pick up your saved drafts.",
};

export default function LoginPage() {
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to continue drafting and see your saved documents."
      switchPrompt="New to Prelegal?"
      switchLabel="Create an account"
      switchHref={SIGNUP_PATH}
    >
      <AuthForm mode="signIn" />
    </AuthCard>
  );
}
