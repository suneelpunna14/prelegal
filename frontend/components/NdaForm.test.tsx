// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { defaultNdaValues, type NdaValues } from "@/lib/nda";
import { NdaForm } from "./NdaForm";

/** Renders the form with real state so typing accumulates, and records every patch. */
function renderForm(initial: Partial<NdaValues> = {}) {
  const patches: Partial<NdaValues>[] = [];
  let latest: NdaValues = { ...defaultNdaValues, ...initial };
  function Harness() {
    const [values, setValues] = useState<NdaValues>(latest);
    latest = values;
    return (
      <NdaForm
        values={values}
        onChange={(patch) => {
          patches.push(patch);
          setValues((v) => (latest = { ...v, ...patch }));
        }}
      />
    );
  }
  render(<Harness />);
  return { patches, values: () => latest };
}

const party = (title: string) => screen.getByRole("group", { name: title });

describe("NdaForm", () => {
  it("shows the default values", () => {
    renderForm();
    expect(screen.getByRole("textbox", { name: /purpose/i })).toHaveValue(defaultNdaValues.purpose);
    expect(screen.getByRole("radiogroup", { name: "MNDA term" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "MNDA term in years" })).toHaveValue("1");
    expect(screen.getByRole("combobox", { name: "Term of confidentiality in years" })).toHaveValue("1");
  });

  it("updates text fields as the user types", async () => {
    const user = userEvent.setup();
    const { values } = renderForm();

    await user.type(screen.getByRole("textbox", { name: /governing law/i }), "Delaware");
    await user.type(screen.getByRole("textbox", { name: /jurisdiction/i }), "New Castle, DE");
    await user.type(screen.getByRole("textbox", { name: /modifications/i }), "One{Enter}Two");

    expect(values()).toMatchObject({ governingLaw: "Delaware", jurisdiction: "New Castle, DE", modifications: "One\nTwo" });
  });

  it("can clear and replace the purpose", async () => {
    const user = userEvent.setup();
    const { values } = renderForm();
    const purpose = screen.getByRole("textbox", { name: /purpose/i });

    await user.clear(purpose);
    expect(values().purpose).toBe("");
    await user.type(purpose, "Due diligence");
    expect(values().purpose).toBe("Due diligence");
  });

  it("updates the effective date", () => {
    const { values } = renderForm();
    fireEvent.change(screen.getByLabelText(/effective date/i), { target: { value: "2027-01-15" } });
    expect(values().effectiveDate).toBe("2027-01-15");
  });

  it("switches the MNDA term and disables the years select when it does not apply", async () => {
    const user = userEvent.setup();
    const { values } = renderForm();
    const group = screen.getByRole("radiogroup", { name: "MNDA term" });
    const select = screen.getByRole("combobox", { name: "MNDA term in years" });

    expect(select).toBeEnabled();
    await user.click(within(group).getByRole("radio", { name: /continues until terminated/i }));
    expect(values().mndaTerm).toBe("until-terminated");
    expect(select).toBeDisabled();

    await user.click(within(group).getAllByRole("radio")[0]);
    expect(values().mndaTerm).toBe("expires");
    expect(select).toBeEnabled();
  });

  it("switches the confidentiality term", async () => {
    const user = userEvent.setup();
    const { values } = renderForm();
    const group = screen.getByRole("radiogroup", { name: "Term of confidentiality" });

    await user.click(within(group).getByRole("radio", { name: /in perpetuity/i }));
    expect(values().confidentialityTerm).toBe("perpetual");
    expect(screen.getByRole("combobox", { name: "Term of confidentiality in years" })).toBeDisabled();
  });

  it("offers 1 to 10 years and stores the choice as a number", async () => {
    const user = userEvent.setup();
    const { values } = renderForm();
    const select = screen.getByRole("combobox", { name: "MNDA term in years" });

    const options = within(select).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["1 year", ...Array.from({ length: 9 }, (_, i) => `${i + 2} years`)]);

    await user.selectOptions(select, "5");
    expect(values().mndaTermYears).toBe(5);
    await user.selectOptions(screen.getByRole("combobox", { name: "Term of confidentiality in years" }), "10");
    expect(values().confidentialityYears).toBe(10);
  });

  it("keeps each party's fields separate", async () => {
    const user = userEvent.setup();
    const { values } = renderForm();

    await user.type(within(party("Party 1")).getByRole("textbox", { name: "Company" }), "Acme");
    await user.type(within(party("Party 1")).getByRole("textbox", { name: "Print name" }), "Jane");
    await user.type(within(party("Party 2")).getByRole("textbox", { name: "Company" }), "Globex");
    await user.type(within(party("Party 2")).getByRole("textbox", { name: "Notice address" }), "john@globex.test");

    expect(values().party1).toEqual({ company: "Acme", name: "Jane", title: "", noticeAddress: "" });
    expect(values().party2).toEqual({ company: "Globex", name: "", title: "", noticeAddress: "john@globex.test" });
  });

  it("never navigates away if the form is submitted", () => {
    renderForm();
    const form = document.querySelector("form")!;
    const event = new Event("submit", { bubbles: true, cancelable: true });

    form.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("marks required fields and leaves optional ones unmarked", () => {
    renderForm();
    for (const name of [/purpose/i, /governing law/i, /jurisdiction/i]) {
      expect(screen.getByRole("textbox", { name })).toHaveAttribute("aria-required", "true");
    }
    expect(screen.getByLabelText(/effective date/i)).toHaveAttribute("aria-required", "true");
    expect(screen.getByRole("textbox", { name: /modifications/i })).not.toHaveAttribute("aria-required");
    for (const title of ["Party 1", "Party 2"]) {
      const group = within(party(title));
      for (const name of ["Company", "Print name", "Notice address"]) {
        expect(group.getByRole("textbox", { name })).toHaveAttribute("aria-required", "true");
      }
      expect(group.getByRole("textbox", { name: "Title" })).not.toHaveAttribute("aria-required");
    }
  });

  it("shows each error next to its field and links it for screen readers", () => {
    render(
      <NdaForm
        values={defaultNdaValues}
        onChange={() => {}}
        errors={{ jurisdiction: "Enter the city or county and state of the courts.", "party2.name": "Enter Party 2's print name." }}
      />,
    );

    const jurisdiction = screen.getByRole("textbox", { name: /jurisdiction/i });
    expect(jurisdiction).toHaveAttribute("aria-invalid", "true");
    expect(jurisdiction).toHaveAccessibleDescription("Enter the city or county and state of the courts.");
    expect(within(party("Party 2")).getByRole("textbox", { name: "Print name" })).toHaveAccessibleDescription(
      "Enter Party 2's print name.",
    );
    expect(within(party("Party 1")).getByRole("textbox", { name: "Print name" })).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("textbox", { name: /governing law/i })).not.toHaveAttribute("aria-invalid");
  });

  it("limits the date picker to the supported years", () => {
    renderForm();
    expect(screen.getByLabelText(/effective date/i)).toHaveAttribute("min", "1900-01-01");
    expect(screen.getByLabelText(/effective date/i)).toHaveAttribute("max", "2199-12-31");
  });

  it("gives every input an accessible name", () => {
    renderForm();
    for (const el of document.querySelectorAll("input, textarea, select")) {
      const named = el.closest("label") || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
      expect(named, el.outerHTML).toBeTruthy();
    }
  });
});
