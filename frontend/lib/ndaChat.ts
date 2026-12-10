/**
 * The Mutual NDA side of the AI chat: the request to POST /api/nda/chat and the
 * merge of the assistant's field updates into the agreement's values.
 */

import type { ChatMessage } from "./chat";
import { isValidIsoDate, MAX_TERM_YEARS, MIN_TERM_YEARS, type NdaValues, type Party } from "./nda";

export const NDA_GREETING =
  "Hi! I'll help you draft a Mutual NDA. To start, which two companies are entering into it, and what will they be sharing confidential information for?";

/** Fields the assistant wants to change. null leaves a field as it is; "" clears it. */
export type NdaUpdates = {
  [K in Exclude<keyof NdaValues, "party1" | "party2">]: NdaValues[K] | null;
} & {
  party1: { [K in keyof Party]: string | null } | null;
  party2: { [K in keyof Party]: string | null } | null;
};

export interface NdaTurn {
  reply: string;
  updates: NdaUpdates;
}

export class ChatRequestError extends Error {}

const COULD_NOT_RESPOND = "The assistant could not respond. Please try again.";

/**
 * How many of the latest messages are sent (the backend accepts up to 50). Older
 * ones can go: the current values tell the assistant everything agreed so far.
 */
export const MAX_HISTORY = 40;

/** Asks the assistant for its next message, given the conversation so far and the current values. */
export async function requestNdaTurn(messages: ChatMessage[], values: NdaValues, today: string): Promise<NdaTurn> {
  let response: Response;
  try {
    response = await fetch("/api/nda/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.slice(-MAX_HISTORY), values, today }),
    });
  } catch {
    throw new ChatRequestError("Could not reach the assistant. Check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    // FastAPI errors are {"detail": "..."}; validation errors carry a list instead of a string.
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new ChatRequestError(typeof detail === "string" ? detail : COULD_NOT_RESPOND);
  }
  const turn = data as Partial<NdaTurn> | null;
  if (typeof turn?.reply !== "string" || !turn.reply.trim() || typeof turn.updates !== "object" || turn.updates === null) {
    throw new ChatRequestError(COULD_NOT_RESPOND);
  }
  return turn as NdaTurn;
}

const TEXT_FIELDS = ["purpose", "governingLaw", "jurisdiction", "modifications"] as const;
const PARTY_FIELDS = ["name", "title", "company", "noticeAddress"] as const;
const TERM_YEARS = ["mndaTermYears", "confidentialityYears"] as const;
const isString = (value: unknown): value is string => typeof value === "string";

function mergeParty(party: Party, update: unknown): Party {
  if (typeof update !== "object" || update === null) return party;
  const merged = { ...party };
  for (const field of PARTY_FIELDS) {
    const value = (update as Record<string, unknown>)[field];
    if (isString(value)) merged[field] = value;
  }
  return merged;
}

/**
 * Returns `values` with the assistant's updates applied. The updates arrive over
 * the network, so each field is type-checked and anything unexpected is ignored
 * rather than trusted: wrong types, unknown options, years outside 1-10 and dates
 * that are not real calendar dates.
 */
export function applyNdaUpdates(values: NdaValues, updates: NdaUpdates): NdaValues {
  const next: NdaValues = { ...values };
  for (const field of TEXT_FIELDS) {
    const value = updates[field];
    if (isString(value)) next[field] = value;
  }
  if (isString(updates.effectiveDate) && isValidIsoDate(updates.effectiveDate)) next.effectiveDate = updates.effectiveDate;
  if (updates.mndaTerm === "expires" || updates.mndaTerm === "until-terminated") next.mndaTerm = updates.mndaTerm;
  if (updates.confidentialityTerm === "years" || updates.confidentialityTerm === "perpetual")
    next.confidentialityTerm = updates.confidentialityTerm;
  for (const field of TERM_YEARS) {
    const value = updates[field];
    if (typeof value === "number" && Number.isInteger(value) && value >= MIN_TERM_YEARS && value <= MAX_TERM_YEARS)
      next[field] = value;
  }
  next.party1 = mergeParty(values.party1, updates.party1);
  next.party2 = mergeParty(values.party2, updates.party2);
  return next;
}
