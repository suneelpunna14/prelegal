import type { ReactNode } from "react";
import type { NdaValues, Party } from "@/lib/nda";

const YEAR_OPTIONS = Array.from({ length: 10 }, (_, i) => i + 1);

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30";

interface NdaFormProps {
  values: NdaValues;
  onChange: (patch: Partial<NdaValues>) => void;
}

export function NdaForm({ values, onChange }: NdaFormProps) {
  return (
    <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
      <Section title="Agreement">
        <Field label="Purpose" hint="How Confidential Information may be used">
          <textarea
            className={inputClass}
            rows={3}
            value={values.purpose}
            onChange={(e) => onChange({ purpose: e.target.value })}
          />
        </Field>
        <Field label="Effective date">
          <input
            type="date"
            className={inputClass}
            value={values.effectiveDate}
            onChange={(e) => onChange({ effectiveDate: e.target.value })}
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
        <Field label="Governing law" hint="State whose laws govern the MNDA">
          <input
            className={inputClass}
            placeholder="Delaware"
            value={values.governingLaw}
            onChange={(e) => onChange({ governingLaw: e.target.value })}
          />
        </Field>
        <Field label="Jurisdiction" hint="City or county and state of the courts">
          <input
            className={inputClass}
            placeholder="New Castle, DE"
            value={values.jurisdiction}
            onChange={(e) => onChange({ jurisdiction: e.target.value })}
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

      <PartyFields title="Party 1" party={values.party1} onChange={(party1) => onChange({ party1 })} />
      <PartyFields title="Party 2" party={values.party2} onChange={(party2) => onChange({ party2 })} />
    </form>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4">
      <legend className="px-1 text-sm font-semibold text-zinc-900">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-zinc-800">{label}</span>
      {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
      {children}
    </label>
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
      <span className="text-sm font-medium text-zinc-800">{legend}</span>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name={name} checked={selected} onChange={() => onSelect(true)} />
        {yearsLabel}
        <select
          aria-label={`${legend} in years`}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm disabled:opacity-50"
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
        <input type="radio" name={name} checked={!selected} onChange={() => onSelect(false)} />
        {otherLabel}
      </label>
    </div>
  );
}

function PartyFields({ title, party, onChange }: { title: string; party: Party; onChange: (party: Party) => void }) {
  const field = (key: keyof Party, label: string, placeholder: string) => (
    <Field label={label}>
      <input
        className={inputClass}
        placeholder={placeholder}
        value={party[key]}
        onChange={(e) => onChange({ ...party, [key]: e.target.value })}
      />
    </Field>
  );
  return (
    <Section title={title}>
      {field("company", "Company", "Acme, Inc.")}
      {field("name", "Print name", "Jane Doe")}
      {field("title", "Title", "CEO")}
      {field("noticeAddress", "Notice address", "Email or postal address")}
    </Section>
  );
}
