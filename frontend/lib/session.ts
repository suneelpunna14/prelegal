/**
 * Who is signed in, as the backend sees it (backend/app/auth.py).
 *
 * The session itself is an HttpOnly cookie the page cannot read, so this module
 * asks GET /api/auth/me once the first component subscribes and keeps the answer
 * in a small store. Signing in, signing up and signing out update the store, and
 * any API call answered 401 marks the user signed out (`expireSession`), which
 * sends them back to the sign-in page. The check is repeated when the tab becomes
 * visible again, so signing out in another tab is noticed.
 */
import { useSyncExternalStore } from "react";
import { ApiError, requestJson, type RequestOptions } from "./http";

export interface Session {
  name: string;
  email: string;
}

export type SessionState =
  | { status: "loading"; session: null }
  | { status: "signedOut"; session: null }
  | { status: "signedIn"; session: Session };

export interface SignInInput {
  email: string;
  password: string;
}

export interface SignUpInput extends SignInInput {
  name: string;
}

/** Shortest password the backend accepts (MIN_PASSWORD in backend/app/auth.py). */
export const MIN_PASSWORD = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type FormErrors<T> = Partial<Record<keyof T, string>>;

function emailError(email: string): string | undefined {
  if (!email.trim()) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(email.trim())) return "Enter a valid email address, like jane@example.com.";
}

export function validateSignIn({ email, password }: SignInInput): FormErrors<SignInInput> {
  const errors: FormErrors<SignInInput> = {};
  const emailMessage = emailError(email);
  if (emailMessage) errors.email = emailMessage;
  if (!password) errors.password = "Enter your password.";
  return errors;
}

export function validateSignUp({ name, email, password }: SignUpInput): FormErrors<SignUpInput> {
  const errors: FormErrors<SignUpInput> = {};
  if (!name.trim()) errors.name = "Enter your name.";
  const emailMessage = emailError(email);
  if (emailMessage) errors.email = emailMessage;
  if (password.length < MIN_PASSWORD) errors.password = `Use at least ${MIN_PASSWORD} characters.`;
  return errors;
}

// --- The store ---

const LOADING: SessionState = { status: "loading", session: null };
const SIGNED_OUT: SessionState = { status: "signedOut", session: null };

let state: SessionState = LOADING;
let checking: Promise<void> | null = null;
// Bumped by every sign-in and sign-out here, so a check that started before one cannot undo it.
let version = 0;
const listeners = new Set<() => void>();

function setState(next: SessionState) {
  state = next;
  listeners.forEach((listener) => listener());
}

/** Records a sign-in or sign-out made here, superseding any check still in flight. */
function settle(next: SessionState) {
  version++;
  setState(next);
}

function toState(session: Session | null): SessionState {
  return session ? { status: "signedIn", session } : SIGNED_OUT;
}

/** Asks the backend who is signed in (one request at a time). */
function refresh(): Promise<void> {
  const started = version;
  checking ??= requestJson<{ user: Session | null }>("/api/auth/me")
    .then((data) => {
      if (version === started) setState(toState(data?.user ?? null));
    })
    // Unreachable server: keep what we knew, or count as signed out if we knew nothing.
    .catch(() => {
      if (state.status === "loading") setState(SIGNED_OUT);
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}

function onVisible() {
  if (document.visibilityState === "visible") void refresh();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) document.addEventListener("visibilitychange", onVisible);
  if (state.status === "loading") void refresh();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) document.removeEventListener("visibilitychange", onVisible);
  };
}

/**
 * The current session. While prerendering, hydrating and until the backend has
 * answered, the status is "loading", so pages only redirect once it is known.
 */
export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, () => state, () => LOADING);
}

// --- Actions ---

async function authenticate(path: string, body: object): Promise<void> {
  const data = await requestJson<{ user: Session }>(path, { method: "POST", body });
  settle(toState(data.user));
}

/** Signs in. Throws ApiError (e.g. 401 "Incorrect email or password.") on failure. */
export function signIn({ email, password }: SignInInput): Promise<void> {
  return authenticate("/api/auth/signin", { email: email.trim(), password });
}

/** Creates an account and signs in. Throws ApiError (e.g. 409 when the email is taken). */
export function signUp({ name, email, password }: SignUpInput): Promise<void> {
  return authenticate("/api/auth/signup", { name: name.trim(), email: email.trim(), password });
}

/** Signs out on the server (best effort) and here. */
export async function signOut(): Promise<void> {
  try {
    await requestJson("/api/auth/signout", { method: "POST" });
  } catch {
    // Signed out here regardless; the session will expire on the server.
  }
  settle(SIGNED_OUT);
}

/** Records that the backend no longer recognises the session (an API call answered 401). */
export function expireSession(): void {
  if (state.status !== "signedOut") settle(SIGNED_OUT);
}

/**
 * requestJson for routes that need a signed-in user: a 401 also signs the user
 * out here, so the app sends them to the sign-in page.
 */
export async function authedRequest<T>(path: string, init?: RequestOptions): Promise<T> {
  try {
    return await requestJson<T>(path, init);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) expireSession();
    throw err;
  }
}

/** Forgets the session so each test starts from "loading". */
export function resetSessionForTests(): void {
  state = LOADING;
  checking = null;
  version = 0;
  listeners.clear();
  document.removeEventListener("visibilitychange", onVisible);
}
