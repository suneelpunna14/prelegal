/**
 * The Mutual NDA side of the AI chat: merging the assistant's field updates into
 * the agreement's values (the request itself is in lib/documentChat.ts).
 */

import { isValidIsoDate } from "./dates";
import { MAX_TERM_YEARS, MIN_TERM_YEARS, type NdaValues, type Party } from "./nda";

/** Fields the assistant wants to change. null leaves a field as it is; "" clears it. */
export type NdaUpdates = {
  [K in Exclude<keyof NdaValues, "party1" | "party2">]: NdaValues[K] | null;
} & {
  party1: { [K in keyof Party]: string | null } | null;
  party2: { [K in keyof Party]: string | null } | null;
};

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
