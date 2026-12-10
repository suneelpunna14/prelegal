import type { ChatTurn } from "../lib/documentChat";
import type { NdaUpdates } from "../lib/ndaChat";

/** NDA updates that change nothing: every field null. */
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

/** An assistant turn on the Mutual NDA that changes only the given fields. */
export function ndaTurn(updates: Partial<NdaUpdates> = {}, reply = "Noted."): ChatTurn {
  return { reply, documentType: "mutual-nda", updates: { ...NO_UPDATES, ...updates } };
}

/** An assistant turn on a field-list document (e.g. "cloud-service-agreement") that changes the given fields. */
export function fieldsTurn(documentType: string, updates: Record<string, string> = {}, reply = "Noted."): ChatTurn {
  return { reply, documentType, updates };
}

/** An assistant turn before any document is chosen. */
export function selectionTurn(reply = "What would you like to draft?"): ChatTurn {
  return { reply, documentType: null, updates: null };
}
