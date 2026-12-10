import type { NdaTurn, NdaUpdates } from "../lib/ndaChat";

/** Updates that change nothing: every field null. */
export const NO_UPDATES: NdaUpdates = {
  purpose: null,
  effectiveDate: null,
  mndaTerm: null,
  mndaTermYears: null,
  confidentialityTerm: null,
  confidentialityYears: null,
  governingLaw: null,
  jurisdiction: null,
  modifications: null,
  party1: null,
  party2: null,
};

/** An assistant turn that changes only the given fields. */
export function ndaTurn(updates: Partial<NdaUpdates> = {}, reply = "Noted."): NdaTurn {
  return { reply, updates: { ...NO_UPDATES, ...updates } };
}
