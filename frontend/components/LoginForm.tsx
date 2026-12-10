"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { DRAFT_PATH } from "@/lib/routes";
import { saveSession, useSession, validateLogin, type LoginInput } from "@/lib/session";
import { ErrorAlert, Field, focusFirstInvalid, inputClass, requiredFieldProps, submitButtonClass } from "./FormField";

/** Temporary sign-in form: name and email only, stored in this browser. */
export function LoginForm() {
  const { status } = useSession();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<LoginInput>({ name: "", email: "" });
  // Errors are shown only once the user has tried to sign in.
  const [showErrors, setShowErrors] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const errors = showErrors ? validateLogin(values) : {};

  // Already signed in (including from another tab): go straight into the app.
  useEffect(() => {
    if (status === "signedIn") router.replace(DRAFT_PATH);
  }, [status, router]);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaveError(null);
    if (Object.keys(validateLogin(values)).length > 0) {
      setShowErrors(true);
      focusFirstInvalid(() => formRef.current);
      return;
    }
    if (!saveSession(values)) {
      setSaveError("Could not sign you in because this browser blocked storage. Allow site data and try again.");
      return;
    }
    router.replace(DRAFT_PATH);
  }

  if (status === "signedIn") {
    return (
      <p role="status" className="text-sm text-muted">
        Signing you in…
      </p>
    );
  }

  const inputProps = (field: keyof LoginInput) => ({
    ...requiredFieldProps(`login-${field}`, errors[field]),
    className: inputClass,
    value: values[field],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [field]: e.target.value })),
  });

  return (
    // Hidden until the browser has read the session, so signed-in users never see the form flash.
    <form ref={formRef} noValidate onSubmit={handleSubmit} className={`space-y-4 ${status === "loading" ? "invisible" : ""}`}>
      <Field label="Name" error={errors.name} controlId="login-name" required>
        <input autoComplete="name" placeholder="Jane Doe" {...inputProps("name")} />
      </Field>
      <Field label="Email" error={errors.email} controlId="login-email" required>
        <input type="email" autoComplete="email" placeholder="jane@example.com" {...inputProps("email")} />
      </Field>
      {saveError && <ErrorAlert>{saveError}</ErrorAlert>}
      <button type="submit" className={`w-full ${submitButtonClass}`}>
        Sign in
      </button>
    </form>
  );
}
