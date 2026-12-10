import type { ReactNode } from "react";

/** Shared text input style; invalid fields (aria-invalid) get a red border. */
export const inputClass =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40 aria-[invalid=true]:border-red-600 aria-[invalid=true]:ring-red-600/20";

export function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-red-600">
      *
    </span>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  /** Error message shown under the input. */
  error?: string;
  /** DOM id of the control; the error message gets the same id plus "-error". */
  controlId?: string;
  required?: boolean;
  children: ReactNode;
}

/** A labelled form control with an optional hint and error message. */
export function Field({ label, hint, error, controlId, required, children }: FieldProps) {
  return (
    <div className="space-y-1">
      <label className="block space-y-1">
        <span className="text-sm font-medium text-navy">
          {label} {required && <RequiredMark />}
        </span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
        {children}
      </label>
      {error && (
        <p id={controlId && `${controlId}-error`} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** Purple submit-style button (the project's color for submit actions). */
export const submitButtonClass =
  "rounded-md bg-secondary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-secondary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60";

/** A form-level error message, announced to screen readers. */
export function ErrorAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  );
}

/** Once error messages have rendered, moves focus to the first invalid field inside root. */
export function focusFirstInvalid(root: () => ParentNode | null) {
  requestAnimationFrame(() => root()?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

/** Accessibility props tying a required input to its error message (shown by Field with id `${id}-error`). */
export function requiredFieldProps(id: string, error: string | undefined) {
  return {
    id,
    "aria-required": true,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  } as const;
}
