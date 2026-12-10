/**
 * Temporary sign-in for the V1 foundation: there is no password and no server
 * call. The user's name and email are kept in this browser's localStorage only,
 * so this is not a security boundary. Real authentication replaces it later.
 */
import { useMemo, useSyncExternalStore } from "react";

export const SESSION_KEY = "prelegal.session";

export interface Session {
  name: string;
  email: string;
}

export type LoginInput = Session;

export type LoginErrors = Partial<Record<keyof LoginInput, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin({ name, email }: LoginInput): LoginErrors {
  const errors: LoginErrors = {};
  if (!name.trim()) errors.name = "Enter your name.";
  if (!email.trim()) errors.email = "Enter your email address.";
  else if (!EMAIL_PATTERN.test(email.trim())) errors.email = "Enter a valid email address, like jane@example.com.";
  return errors;
}

/** Parses a stored session; anything missing or malformed counts as signed out. */
export function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const { name, email } = value as Record<string, unknown>;
  if (typeof name !== "string" || typeof email !== "string") return null;
  if (!name.trim() || !email.trim()) return null;
  return { name, email };
}

// localStorage can throw (e.g. blocked storage), so every access is guarded.
function readRaw(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // The storage event reports sign-in and sign-out from other tabs.
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function getSession(): Session | null {
  return parseSession(readRaw());
}

/** Signs the user in. Returns false if the browser refused to store the session. */
export function saveSession(input: LoginInput): boolean {
  const session: Session = { name: input.name.trim(), email: input.email.trim() };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    return false;
  }
  notify();
  return true;
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing stored that we can reach, so the user is already signed out.
  }
  notify();
}

export type SessionState =
  | { status: "loading"; session: null }
  | { status: "signedOut"; session: null }
  | { status: "signedIn"; session: Session };

/**
 * The current session. While prerendering and hydrating, the status is
 * "loading" (the server cannot see localStorage), so pages only redirect once
 * the browser has said whether the user is signed in.
 */
export function useSession(): SessionState {
  // The snapshot is the raw string: a stable primitive, unlike a parsed object.
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, readRaw, () => undefined);
  return useMemo(() => {
    if (raw === undefined) return { status: "loading", session: null };
    const session = parseSession(raw);
    return session ? { status: "signedIn", session } : { status: "signedOut", session: null };
  }, [raw]);
}
