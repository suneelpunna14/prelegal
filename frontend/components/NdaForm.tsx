import type { ReactNode } from "react";
import { MAX_YEAR, MIN_YEAR, type NdaErrors, type NdaField, type NdaValues, type Party } from "@/lib/nda";
import { Field, inputClass, RequiredMark, requiredFieldProps } from "./FormField";

const YEAR_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);

interface NdaFormProps {
  values: NdaValues;
  onChange: (patch: Partial<NdaValues>) => void;
  /** Validation errors to show next to their fields; omit to show none. */
  errors?: NdaErrors;
}

/** DOM id of a field's input; its error message uses the same id plus "-error". */
const fieldId = (field: NdaField) => `nda-${field.replace(".", "-")}`;

// Props for a Field showing a field's error message.
const fieldError = (field: NdaField, errors: NdaErrors) => ({ error: errors[field], controlId: fieldId(field) });

export function NdaForm({ values, onChange, errors = {} }: NdaFormProps) {
  const required = (field: NdaField) => requiredFieldProps(fieldId(field), errors[field]);

  return (
    <form className="space-y-6" onSubmit={(e) => e.preventDefault()} noValidate>
      <p className="text-xs text-muted">
        Fields marked <RequiredMark /> are required to download the PDF.
      </p>
      <Section title="Agreement">
        <Field label="Purpose" hint="How Confidential Information may be used" {...fieldError("purpose", errors)} required>
          <textarea
            className={inputClass}
            rows={3}
            value={values.purpose}
            onChange={(e) => onChange({ purpose: e.target.value })}
            {...required("purpose")}
          />
        </Field>
        <Field label="Effective date" {...fieldError("effectiveDate", errors)} required>
          <input
            type="date"
            className={inputClass}
            min={`${MIN_YEAR}-01-01`}
            max={`${MAX_YEAR}-12-31`}
            value={values.effectiveDate}
            onChange={(e) => onChange({ effectiveDate: e.target.value })}
            {...required("effectiveDate")}
          />
        </Field>
      </Section>

      <Section title="Term">
        <TermChoice
          legend="MNDA term"
          name="mndaTerm"
          selected={values.mndaTerm === "expires"}
          years={values.mndaTermYears}
          yearsLabel="Expires after"
          otherLabel="Continues until terminated"
          onSelect={(expires) => onChange({ mndaTerm: expires ? "expires" : "until-terminated" })}
          onYearsChange={(mndaTermYears) => onChange({ mndaTermYears })}
        />
        <TermChoice
          legend="Term of confidentiality"
          name="confidentialityTerm"
          selected={values.confidentialityTerm === "years"}
          years={values.confidentialityYears}
          yearsLabel="Protected for"
          otherLabel="In perpetuity"
          onSelect={(forYears) => onChange({ confidentialityTerm: forYears ? "years" : "perpetual" })}
          onYearsChange={(confidentialityYears) => onChange({ confidentialityYears })}
        />
      </Section>

      <Section title="Governing law & jurisdiction">
        <Field label="Governing law" hint="State whose laws govern the MNDA" {...fieldError("governingLaw", errors)} required>
          <input
            className={inputClass}
            placeholder="Delaware"
            value={values.governingLaw}
            onChange={(e) => onChange({ governingLaw: e.target.value })}
            {...required("governingLaw")}
          />
        </Field>
        <Field label="Jurisdiction" hint="City or county and state of the courts" {...fieldError("jurisdiction", errors)} required>
          <input
            className={inputClass}
            placeholder="New Castle, DE"
            value={values.jurisdiction}
            onChange={(e) => onChange({ jurisdiction: e.target.value })}
            {...required("jurisdiction")}
          />
        </Field>
        <Field label="MNDA modifications" hint="Optional: one modification per line">
          <textarea
            className={inputClass}
            rows={3}
            value={values.modifications}
            onChange={(e) => onChange({ modifications: e.target.value })}
          />
        </Field>
      </Section>

      <PartyFields party="party1" title="Party 1" values={values.party1} errors={errors} required={required} onChange={(party1) => onChange({ party1 })} />
      <PartyFields party="party2" title="Party 2" values={values.party2} errors={errors} required={required} onChange={(party2) => onChange({ party2 })} />
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-lg border border-gray-200 bg-white p-4">
      <legend className="px-1 text-sm font-semibold text-navy">{title}</legend>
      {children}
    </fieldset>
  );
}

interface TermChoiceProps {
  legend: string;
  name: string;
  /** True when the "for N years" option is chosen. */
  selected: boolean;
  years: number;
  yearsLabel: string;
  otherLabel: string;
  onSelect: (forYears: boolean) => void;
  onYearsChange: (years: number) => void;
}

function TermChoice(props: TermChoiceProps) {
  const { legend, name, selected, years, yearsLabel, otherLabel, onSelect, onYearsChange } = props;
  return (
    <div role="radiogroup" aria-label={legend} className="space-y-2">
      <span className="text-sm font-medium text-navy">{legend}</span>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" className="accent-secondary" name={name} checked={selected} onChange={() => onSelect(true)} />
        {yearsLabel}
        <select
          aria-label={`${legend} in years`}
          className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50"
          value={years}
          disabled={!selected}
          onChange={(e) => onYearsChange(Number(e.target.value))}
        >
          {YEAR_OPTIONS.map((n) => (
            <option key={n} value={n}>
              {n} year{n === 1 ? "" : "s"}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" className="accent-secondary" name={name} checked={!selected} onChange={() => onSelect(false)} />
        {otherLabel}
      </label>
    </div>
  );
}

interface PartyFieldsProps {
  party: "party1" | "party2";
  title: string;
  values: Party;
  errors: NdaErrors;
  required: (field: NdaField) => object;
  onChange: (party: Party) => void;
}

function PartyFields({ party, title, values, errors, required, onChange }: PartyFieldsProps) {
  const field = (key: keyof Party, label: string, placeholder: string, isRequired: boolean) => (
    <Field label={label} {...fieldError(`${party}.${key}`, errors)} required={isRequired}>
      <input
        className={inputClass}
        placeholder={placeholder}
        value={values[key]}
        onChange={(e) => onChange({ ...values, [key]: e.target.value })}
        {...(isRequired ? required(`${party}.${key}`) : {})}
      />
    </Field>
  );
  return (
    <Section title={title}>
      {field("company", "Company", "Acme, Inc.", true)}
      {field("name", "Print name", "Jane Doe", true)}
      {field("title", "Title", "CEO", false)}
      {field("noticeAddress", "Notice address", "Email or postal address", true)}
    </Section>
  );
}
