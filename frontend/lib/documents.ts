/**
 * The document types the assistant can draft, as defined in documents.json at the
 * repository root (the backend reads the same file: backend/app/documents.py).
 *
 * Every type except the Mutual NDA is described by two parties and a list of
 * fields. Its values are a flat map from field key to text, e.g.
 * { "customer.company": "Acme Inc", "fees": "$12,000 per year" }, and its cover
 * page is generated from the field list (the templates hold only the standard terms).
 */

import { formatDate, isValidIsoDate } from "./dates";
import { inline, paragraphs } from "./markdown";

export const MUTUAL_NDA = "mutual-nda";

/** Longest values the backend accepts (MAX_TEXT and MAX_LONG_TEXT in backend/app/drafting.py). */
export const MAX_TEXT = 300;
export const MAX_LONG_TEXT = 2000;

export interface FieldDefinition {
  key: string;
  label: string;
  description: string;
  type: "text" | "longtext" | "date";
  required: boolean;
  /** "today": the field follows the user's local date until the assistant sets one. */
  default?: "today";
}

export interface PartyDefinition {
  key: string;
  label: string;
}

export interface DocumentDefinition {
  id: string;
  name: string;
  summary: string;
  /** Template file names in templates/. Only the Mutual NDA has a cover page template. */
  standardTerms: string;
  coverPage?: string;
  parties?: PartyDefinition[];
  fields?: FieldDefinition[];
}

/** A document definition with its template text, as the build loads it (lib/templates.ts). */
export interface DocumentTemplate {
  definition: DocumentDefinition;
  /** The cover page template's Markdown; null where the cover page is generated. */
  coverPage: string | null;
  standardTerms: string;
}

export type FieldValues = Record<string, string>;

/** Details every party has; each becomes a field keyed "<party>.<detail>" (as PARTY_DETAILS in the backend). */
const PARTY_DETAILS = [
  { detail: "company", label: "company name", required: true },
  { detail: "name", label: "signer's name", required: true },
  { detail: "title", label: "signer's title", required: false },
  { detail: "noticeAddress", label: "notice address", required: true },
] as const;

/** Signature-table rows filled from each party's details. */
const SIGNATURE_ROWS: { label: string; detail: (typeof PARTY_DETAILS)[number]["detail"] | null }[] = [
  { label: "Signature", detail: null },
  { label: "Print Name", detail: "name" },
  { label: "Title", detail: "title" },
  { label: "Company", detail: "company" },
  { label: "Notice Address <label>Use either email or postal address</label>", detail: "noticeAddress" },
  { label: "Date", detail: null },
];

/** The party details (both parties) followed by the document's own fields. */
export function allFields(definition: DocumentDefinition): FieldDefinition[] {
  const partyFields = (definition.parties ?? []).flatMap((party) =>
    PARTY_DETAILS.map(({ detail, label, required }) => ({
      key: `${party.key}.${detail}`,
      label: `${party.label} ${label}`,
      description: "",
      type: "text" as const,
      required,
    })),
  );
  return [...partyFields, ...(definition.fields ?? [])];
}

/** Every field blank (dates that follow today are filled in by `withToday`). */
export function emptyFieldValues(definition: DocumentDefinition): FieldValues {
  return Object.fromEntries(allFields(definition).map((field) => [field.key, ""]));
}

/** `values` with each blank field that defaults to today set to `today`. */
export function withToday(definition: DocumentDefinition, values: FieldValues, today: string): FieldValues {
  const next = { ...values };
  for (const field of definition.fields ?? []) {
    if (field.default === "today" && !next[field.key]) next[field.key] = today;
  }
  return next;
}

/** Labels of the required fields that are still blank, in the document's order. */
export function missingFields(definition: DocumentDefinition, values: FieldValues): string[] {
  return allFields(definition)
    .filter((field) => field.required && !(values[field.key] ?? "").trim())
    .map((field) => field.label);
}

const maxLength = (field: FieldDefinition) => (field.type === "longtext" ? MAX_LONG_TEXT : MAX_TEXT);

/**
 * Returns `values` with the assistant's updates ({ key: value }, only the fields
 * that change) applied. The updates arrive over the network, so anything
 * unexpected is ignored rather than trusted: unknown keys, non-text values, text
 * over the length limit and dates that are not real calendar dates.
 */
export function applyFieldUpdates(definition: DocumentDefinition, values: FieldValues, updates: unknown): FieldValues {
  if (typeof updates !== "object" || updates === null) return values;
  const next = { ...values };
  for (const field of allFields(definition)) {
    const value = (updates as Record<string, unknown>)[field.key];
    if (typeof value !== "string" || value.length > maxLength(field)) continue;
    if (field.type === "date" && !isValidIsoDate(value)) continue;
    next[field.key] = value;
  }
  return next;
}

function fieldText(field: FieldDefinition, value: string): string {
  if (!value.trim()) return field.required ? `\\[${field.label}\\]` : "None.";
  if (field.type === "date") return formatDate(value) || `\\[${field.label}\\]`;
  return field.type === "longtext" ? paragraphs(value) : inline(value);
}

/**
 * The cover page Markdown for a document without a cover page template: its key
 * terms, then a signature table for the two parties. Blank required fields show
 * as "[Label]"; blank optional ones as "None.". User values are escaped.
 */
export function generateCoverPage(definition: DocumentDefinition, values: FieldValues): string {
  const parties = definition.parties ?? [];
  const fields = definition.fields ?? [];
  const startDate = fields.find((field) => field.type === "date");
  const cell = (party: PartyDefinition, detail: string | null) => (detail ? inline(values[`${party.key}.${detail}`] ?? "") : "");

  return [
    `# ${definition.name}`,
    "## Cover Page",
    `This ${definition.name} consists of: (1) this Cover Page and (2) the Common Paper ${definition.name} Standard Terms that follow it. ` +
      "Any modifications of the Standard Terms should be made on this Cover Page, which will control over conflicts with the Standard Terms.",
    ...fields.map((field) => `### ${field.label}\n\n${fieldText(field, values[field.key] ?? "")}`),
    `By signing this Cover Page, each party agrees to enter into this ${definition.name}` +
      (startDate ? ` as of the ${startDate.label}.` : "."),
    [
      `|| ${parties.map((party) => party.label.toUpperCase()).join(" | ")} |`,
      `|:--- | ${parties.map(() => ":----:").join(" | ")} |`,
      ...SIGNATURE_ROWS.map(({ label, detail }) => `| ${label} | ${parties.map((party) => cell(party, detail)).join(" | ")} |`),
    ].join("\n"),
    `Common Paper ${definition.name} free to use under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).`,
  ].join("\n\n");
}
