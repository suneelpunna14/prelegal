import { describe, expect, it } from "vitest";
import { defaultNdaValues, type NdaValues } from "./nda";
import { NO_UPDATES } from "@/test/turns";
import { applyNdaUpdates, type NdaUpdates } from "./ndaChat";

/** Applies updates, including deliberately wrong types the network could deliver. */
const apply = (updates: Partial<Record<keyof NdaUpdates, unknown>>, values: NdaValues = defaultNdaValues) =>
  applyNdaUpdates(values, { ...NO_UPDATES, ...updates } as NdaUpdates);

describe("applyNdaUpdates", () => {
  it("leaves every field alone when all updates are null", () => {
    expect(apply({})).toEqual(defaultNdaValues);
  });

  it("sets text fields, including clearing one with an empty string", () => {
    const values = apply({ governingLaw: "Delaware", jurisdiction: "New Castle, DE", purpose: "" });
    expect(values).toMatchObject({ governingLaw: "Delaware", jurisdiction: "New Castle, DE", purpose: "" });
  });

  it("merges party updates field by field", () => {
    const start = apply({ party1: { name: "Jane Doe", title: "CEO", company: null, noticeAddress: null } });
    const values = apply({ party1: { name: null, title: null, company: "Acme Inc", noticeAddress: null } }, start);
    expect(values.party1).toEqual({ name: "Jane Doe", title: "CEO", company: "Acme Inc", noticeAddress: "" });
    expect(values.party2).toEqual(defaultNdaValues.party2);
  });

  it("sets the term options and years", () => {
    const values = apply({ mndaTerm: "until-terminated", confidentialityTerm: "perpetual", mndaTermYears: 3, confidentialityYears: 10 });
    expect(values).toMatchObject({ mndaTerm: "until-terminated", confidentialityTerm: "perpetual", mndaTermYears: 3, confidentialityYears: 10 });
  });

  it.each([0, 11, 2.5, "3", Number.NaN, Infinity])("ignores %s as a number of years", (years) => {
    expect(apply({ mndaTermYears: years, confidentialityYears: years })).toMatchObject({ mndaTermYears: 1, confidentialityYears: 1 });
  });

  it("ignores unknown term options", () => {
    expect(apply({ mndaTerm: "forever", confidentialityTerm: "years-ish" })).toMatchObject({ mndaTerm: "expires", confidentialityTerm: "years" });
  });

  it("sets a valid effective date and ignores anything else", () => {
    expect(apply({ effectiveDate: "2027-01-15" }).effectiveDate).toBe("2027-01-15");
    for (const date of ["2026-02-30", "tomorrow", "", "20270115"]) {
      expect(apply({ effectiveDate: date }, { ...defaultNdaValues, effectiveDate: "2027-01-15" }).effectiveDate).toBe("2027-01-15");
    }
  });

  it("ignores wrong types and malformed parties", () => {
    const values = apply({ purpose: 42, governingLaw: { x: 1 }, party1: "Acme", party2: { name: 7, company: "Globex" } });
    expect(values.purpose).toBe(defaultNdaValues.purpose);
    expect(values.governingLaw).toBe("");
    expect(values.party1).toEqual(defaultNdaValues.party1);
    expect(values.party2).toMatchObject({ name: "", company: "Globex" });
  });

  it("does not change the values it was given", () => {
    const before = structuredClone(defaultNdaValues);
    apply({ governingLaw: "Delaware", party1: { name: "Jane", title: null, company: null, noticeAddress: null } });
    expect(defaultNdaValues).toEqual(before);
  });
});
