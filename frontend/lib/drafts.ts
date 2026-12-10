/**
 * A document being drafted: which document it is and the values agreed so far.
 *
 * The Mutual NDA keeps its own values and cover page template (lib/nda.ts); every
 * other document is a list of fields with a generated cover page (lib/documents.ts).
 * These functions hide that difference from the page.
 */

import {
  applyFieldUpdates,
  emptyFieldValues,
  generateCoverPage,
  missingFields,
  MUTUAL_NDA,
  withToday,
  type DocumentTemplate,
  type FieldValues,
} from "./documents";
import { defaultNdaValues, fillCoverPage, validateNda, type NdaField, type NdaValues } from "./nda";
import { applyNdaUpdates, type NdaUpdates } from "./ndaChat";

export type Draft =
  | { kind: "nda"; template: DocumentTemplate; values: NdaValues }
  | { kind: "fields"; template: DocumentTemplate; values: FieldValues };

/** A new draft of `template`, with nothing filled in yet. */
export function startDraft(template: DocumentTemplate): Draft {
  return template.definition.id === MUTUAL_NDA
    ? { kind: "nda", template, values: defaultNdaValues }
    : { kind: "fields", template, values: emptyFieldValues(template.definition) };
}

/** `draft` with the assistant's updates applied (null changes nothing). */
export function applyUpdates(draft: Draft, updates: unknown): Draft {
  if (typeof updates !== "object" || updates === null) return draft;
  return draft.kind === "nda"
    ? { ...draft, values: applyNdaUpdates(draft.values, updates as NdaUpdates) }
    : { ...draft, values: applyFieldUpdates(draft.template.definition, draft.values, updates) };
}

/** `draft` with every blank date that follows today set to `today`: what the preview, PDF and assistant see. */
export function withTodaysDate(draft: Draft, today: string): Draft {
  return draft.kind === "nda"
    ? { ...draft, values: { ...draft.values, effectiveDate: draft.values.effectiveDate || today } }
    : { ...draft, values: withToday(draft.template.definition, draft.values, today) };
}

/** The filled-in cover page Markdown. */
export function coverPageOf(draft: Draft): string {
  return draft.kind === "nda"
    ? fillCoverPage(draft.template.coverPage ?? "", draft.values)
    : generateCoverPage(draft.template.definition, draft.values);
}

const NDA_LABELS = {
  purpose: "purpose",
  effectiveDate: "effective date",
  governingLaw: "governing law",
  jurisdiction: "jurisdiction",
  company: "company",
  name: "signer's name",
  title: "title",
  noticeAddress: "notice address",
} as const;

/** How the download warning names an NDA field, e.g. "Party 2 notice address". */
function ndaLabel(field: NdaField): string {
  const [first, partyField] = field.split(".") as [string, keyof typeof NDA_LABELS | undefined];
  if (!partyField) return NDA_LABELS[first as keyof typeof NDA_LABELS];
  return `Party ${first.slice(-1)} ${NDA_LABELS[partyField]}`;
}

/** Labels of what the document still needs before it can be downloaded. */
export function missingOf(draft: Draft): string[] {
  return draft.kind === "nda"
    ? (Object.keys(validateNda(draft.values)) as NdaField[]).map(ndaLabel)
    : missingFields(draft.template.definition, draft.values);
}

/** Every piece of text the user supplied (to check the PDF font can draw it). */
export function textsOf(draft: Draft): string[] {
  if (draft.kind === "fields") return Object.values(draft.values);
  const { purpose, governingLaw, jurisdiction, modifications, party1, party2 } = draft.values;
  return [purpose, governingLaw, jurisdiction, modifications, ...Object.values(party1), ...Object.values(party2)];
}

/** The downloaded PDF's file name, e.g. "Cloud-Service-Agreement.pdf". */
export function pdfFileName(draft: Draft): string {
  return `${draft.template.definition.name.replace(/\s+/g, "-")}.pdf`;
}

/** The companies named so far, in party order (blank ones left out). */
function companiesOf(draft: Draft): string[] {
  const companies =
    draft.kind === "nda"
      ? [draft.values.party1.company, draft.values.party2.company]
      : (draft.template.definition.parties ?? []).map((party) => draft.values[`${party.key}.company`] ?? "");
  return companies.map((company) => company.trim()).filter(Boolean);
}

/** Longest title the backend accepts (MAX_TITLE in backend/app/saved_documents.py). */
export const MAX_TITLE = 200;

/** How the draft is listed in My documents, e.g. "Mutual Non-Disclosure Agreement: Acme Inc & Globex LLC". */
export function draftTitle(draft: Draft): string {
  const companies = companiesOf(draft);
  const title = companies.length > 0 ? `${draft.template.definition.name}: ${companies.join(" & ")}` : draft.template.definition.name;
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
}

/**
 * A saved draft of `template`, reopened from its stored values. They are applied
 * like the assistant's updates, so anything stale or malformed is ignored.
 */
export function restoreDraft(template: DocumentTemplate, values: unknown): Draft {
  return applyUpdates(startDraft(template), values);
}
