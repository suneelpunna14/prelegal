import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { AuthForm } from "@/components/AuthForm";
import { LOGIN_PATH } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Create an account",
  description: "Create a Prelegal account to draft legal agreements with an AI assistant.",
};

export default function SignUpPage() {
  return (
    <AuthCard
      title="Create your account"
      subtitle="Start drafting agreements with the assistant. It only takes a minute."
      switchPrompt="Already have an account?"
      switchLabel="Sign in"
      switchHref={LOGIN_PATH}
    >
      <AuthForm mode="signUp" />
    </AuthCard>
  );
}
