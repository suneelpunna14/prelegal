// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field, inputClass, requiredFieldProps } from "./FormField";

describe("Field", () => {
  it("labels its control and shows the hint", () => {
    render(
      <Field label="Company" hint="Legal name" required>
        <input className={inputClass} />
      </Field>,
    );
    expect(screen.getByRole("textbox", { name: /Company/ })).toBeInTheDocument();
    expect(screen.getByText("Legal name")).toBeInTheDocument();
    expect(screen.getByText("*")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows the error with the given id only when there is one", () => {
    const { rerender } = render(
      <Field label="Company" controlId="company">
        <input />
      </Field>,
    );
    expect(document.getElementById("company-error")).toBeNull();
    rerender(
      <Field label="Company" error="Enter a company." controlId="company">
        <input />
      </Field>,
    );
    expect(document.getElementById("company-error")).toHaveTextContent("Enter a company.");
  });
});

describe("requiredFieldProps", () => {
  it("links the input to its error only when there is one", () => {
    expect(requiredFieldProps("company", undefined)).toEqual({
      id: "company",
      "aria-required": true,
      "aria-invalid": undefined,
      "aria-describedby": undefined,
    });
    expect(requiredFieldProps("company", "Enter a company.")).toMatchObject({
      "aria-invalid": true,
      "aria-describedby": "company-error",
    });
  });
});
