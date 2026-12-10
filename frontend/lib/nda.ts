/**
 * Fills the Common Paper Mutual NDA cover page template with user-supplied values.
 *
 * The template (templates/Mutual-NDA-coverpage.md) marks the fields to fill with
 * bracketed placeholders and task-list checkboxes. Each placeholder is replaced by
 * exact match, and a placeholder that is missing or appears more than once throws,
 * so a change to the template fails loudly instead of producing a half-filled NDA.
 */

import { formatDate, isValidIsoDate, MAX_YEAR, MIN_YEAR } from "./dates";
import { inline, paragraphs } from "./markdown";

export interface Party {
  name: string;
  title: string;
  company: string;
  noticeAddress: string;
}

export interface NdaValues {
  purpose: string;
  /** ISO date (YYYY-MM-DD); empty keeps the template placeholder. */
  effectiveDate: string;
  mndaTerm: "expires" | "until-terminated";
  mndaTermYears: number;
  confidentialityTerm: "years" | "perpetual";
  confidentialityYears: number;
  governingLaw: string;
  jurisdiction: string;
  modifications: string;
  party1: Party;
  party2: Party;
}

const emptyParty: Party = { name: "", title: "", company: "", noticeAddress: "" };

export const defaultNdaValues: NdaValues = {
  purpose: "Evaluating whether to enter into a business relationship with the other party.",
  effectiveDate: "",
  mndaTerm: "expires",
  mndaTermYears: 1,
  confidentialityTerm: "years",
  confidentialityYears: 1,
  governingLaw: "",
  jurisdiction: "",
  modifications: "",
  party1: emptyParty,
  party2: emptyParty,
};

/** Free-text placeholders, exactly as they appear in the cover page template. */
const PLACEHOLDER = {
  purpose: "[Evaluating whether to enter into a business relationship with the other party.]",
  effectiveDate: "[Today’s date]",
  governingLaw: "[Fill in state]",
  jurisdiction: "[Fill in city or county and state, i.e. “courts located in New Castle, DE”]",
  modifications: "List any modifications to the MNDA",
} as const;

/** The term the template pre-fills in its "N years" options. */
const TEMPLATE_YEARS = "[1 year(s)]";

/** Text of the template's task-list options; the checked one is chosen from the form. */
const TERM_OPTION = {
  mndaExpires: `Expires ${TEMPLATE_YEARS} from Effective Date.`,
  mndaUntilTerminated: "Continues until terminated in accordance with the terms of the MNDA.",
  confidentialityYears: `${TEMPLATE_YEARS} from Effective Date, but in the case of trade secrets until Confidential Information is no longer considered a trade secret under applicable laws.`,
  confidentialityPerpetual: "In perpetuity.",
} as const;

/** Signature-table rows filled from each party's details. */
const PARTY_ROWS: { label: string; field: keyof Party; emptyCells: number }[] = [
  { label: "Print Name", field: "name", emptyCells: 1 }, // the template's row has a single empty cell
  { label: "Title", field: "title", emptyCells: 2 },
  { label: "Company", field: "company", emptyCells: 2 },
  { label: "Notice Address <label>Use either email or postal address</label>", field: "noticeAddress", emptyCells: 2 },
];

function years(count: number): string {
  return `${count} year${count === 1 ? "" : "s"}`;
}

/** Allowed length of the MNDA and confidentiality terms, in years (also in backend/app/nda_chat.py). */
export const MIN_TERM_YEARS = 1;
export const MAX_TERM_YEARS = 10;

/**
 * Replaces each key of `replacements` in `template` in a single pass, so text that
 * has already been substituted (user input) is never searched again.
 */
function replaceAll(template: string, replacements: Map<string, string>): string {
  for (const find of replacements.keys()) {
    const count = template.split(find).length - 1;
    if (count !== 1) {
      throw new Error(`Mutual NDA cover page template changed: expected "${find}" exactly once, found ${count}.`);
    }
  }
  const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp([...replacements.keys()].map(escapeRegExp).join("|"), "g");
  return template.replace(pattern, (match) => replacements.get(match)!);
}

/** Returns the cover page Markdown with every field filled from `values`. */
export function fillCoverPage(template: string, values: NdaValues): string {
  const replacements = new Map<string, string>();
  const fill = (placeholder: string, value: string) => replacements.set(placeholder, value || placeholder);
  /** `templateMark` is how the template itself ticks the option ("x" or " "). */
  const option = (templateMark: "x" | " ", text: string, checked: boolean, termYears = 1) =>
    replacements.set(
      `- [${templateMark}]     ${text}`,
      `- [${checked ? "x" : " "}] ${text.replace(TEMPLATE_YEARS, years(termYears))}`,
    );

  fill(PLACEHOLDER.purpose, inline(values.purpose));
  fill(PLACEHOLDER.effectiveDate, formatDate(values.effectiveDate));
  fill(PLACEHOLDER.governingLaw, inline(values.governingLaw));
  fill(PLACEHOLDER.jurisdiction, inline(values.jurisdiction));
  replacements.set(PLACEHOLDER.modifications, paragraphs(values.modifications) || "None.");

  option("x", TERM_OPTION.mndaExpires, values.mndaTerm === "expires", values.mndaTermYears);
  option(" ", TERM_OPTION.mndaUntilTerminated, values.mndaTerm === "until-terminated");
  option("x", TERM_OPTION.confidentialityYears, values.confidentialityTerm === "years", values.confidentialityYears);
  option(" ", TERM_OPTION.confidentialityPerpetual, values.confidentialityTerm === "perpetual");

  for (const { label, field, emptyCells } of PARTY_ROWS) {
    replacements.set(
      `| ${label} |${" |".repeat(emptyCells)}`,
      `| ${label} | ${inline(values.party1[field])} | ${inline(values.party2[field])} |`,
    );
  }

  return replaceAll(template, replacements);
}

/** A form field that can carry a validation error, e.g. "governingLaw" or "party1.company". */
export type NdaField =
  | "purpose"
  | "effectiveDate"
  | "governingLaw"
  | "jurisdiction"
  | `${"party1" | "party2"}.${keyof Party}`;

export type NdaErrors = Partial<Record<NdaField, string>>;

/** Party details a signable MNDA needs; Title is optional. */
const REQUIRED_PARTY_FIELDS: { field: keyof Party; label: string }[] = [
  { field: "company", label: "company" },
  { field: "name", label: "print name" },
  { field: "noticeAddress", label: "notice address" },
];

/**
 * Checks that every field the cover page needs is filled in, so a downloaded MNDA
 * never contains template placeholders. Returns one message per invalid field;
 * an empty object means the agreement is complete.
 */
export function validateNda(values: NdaValues): NdaErrors {
  const errors: NdaErrors = {};
  const blank = (text: string) => !text.trim();

  if (blank(values.purpose)) errors.purpose = "Enter the purpose of the MNDA.";
  if (blank(values.effectiveDate)) errors.effectiveDate = "Enter the effective date.";
  else if (!isValidIsoDate(values.effectiveDate))
    errors.effectiveDate = `Enter a valid date between ${MIN_YEAR} and ${MAX_YEAR}.`;
  if (blank(values.governingLaw)) errors.governingLaw = "Enter the state whose laws govern the MNDA.";
  if (blank(values.jurisdiction)) errors.jurisdiction = "Enter the city or county and state of the courts.";

  for (const key of ["party1", "party2"] as const) {
    const n = key === "party1" ? 1 : 2;
    for (const { field, label } of REQUIRED_PARTY_FIELDS) {
      if (blank(values[key][field])) errors[`${key}.${field}`] = `Enter Party ${n}'s ${label}.`;
    }
  }
  return errors;
}
