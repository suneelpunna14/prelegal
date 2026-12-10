"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/http";
import { DOCUMENTS_PATH, DRAFT_PATH } from "@/lib/routes";
import {
  MIN_PASSWORD,
  signIn,
  signUp,
  useSession,
  validateSignIn,
  validateSignUp,
  type FormErrors,
  type SignUpInput,
} from "@/lib/session";
import { ErrorAlert, Field, focusFirstInvalid, inputClass, requiredFieldProps, submitButtonClass } from "./FormField";

type Mode = "signIn" | "signUp";

const SETTINGS = {
  signIn: { submit: "Sign in", busy: "Signing in…", next: DOCUMENTS_PATH },
  // A new account has nothing saved yet: go straight to drafting.
  signUp: { submit: "Create account", busy: "Creating your account…", next: DRAFT_PATH },
} as const;

/**
 * The sign-in form (email and password) or the sign-up form (also a name).
 * Errors show once the user has tried to submit; server errors (a wrong password,
 * an email already registered) appear above the button.
 */
export function AuthForm({ mode }: { mode: Mode }) {
  const { status } = useSession();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<SignUpInput>({ name: "", email: "", password: "" });
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const settings = SETTINGS[mode];

  const validate = (input: SignUpInput): FormErrors<SignUpInput> => (mode === "signUp" ? validateSignUp(input) : validateSignIn(input));
  const errors = showErrors ? validate(values) : {};

  // Signed in (here, or already, or in another tab): go into the app.
  useEffect(() => {
    if (status === "signedIn") router.replace(settings.next);
  }, [status, router, settings.next]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setServerError(null);
    if (Object.keys(validate(values)).length > 0) {
      setShowErrors(true);
      focusFirstInvalid(() => formRef.current);
      return;
    }
    setSubmitting(true);
    try {
      await (mode === "signUp" ? signUp(values) : signIn(values));
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  if (status === "signedIn") {
    return (
      <p role="status" className="text-sm text-muted">
        Signing you in…
      </p>
    );
  }

  const inputProps = (field: keyof SignUpInput) => ({
    ...requiredFieldProps(`auth-${field}`, errors[field]),
    className: inputClass,
    value: values[field],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [field]: e.target.value })),
  });

  return (
    // Hidden until the session is known, so signed-in users never see the form flash.
    <form ref={formRef} noValidate onSubmit={handleSubmit} className={`space-y-4 ${status === "loading" ? "invisible" : ""}`}>
      {mode === "signUp" && (
        <Field label="Full name" error={errors.name} controlId="auth-name" required>
          <input autoComplete="name" placeholder="Jane Doe" {...inputProps("name")} />
        </Field>
      )}
      <Field label="Work email" error={errors.email} controlId="auth-email" required>
        <input type="email" autoComplete="email" placeholder="jane@example.com" {...inputProps("email")} />
      </Field>
      <Field
        label="Password"
        hint={mode === "signUp" ? `At least ${MIN_PASSWORD} characters.` : undefined}
        error={errors.password}
        controlId="auth-password"
        required
      >
        <input type="password" autoComplete={mode === "signUp" ? "new-password" : "current-password"} {...inputProps("password")} />
      </Field>
      {serverError && <ErrorAlert>{serverError}</ErrorAlert>}
      <button type="submit" disabled={submitting} className={`w-full ${submitButtonClass}`}>
        {submitting ? settings.busy : settings.submit}
      </button>
    </form>
  );
}
