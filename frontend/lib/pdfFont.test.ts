import { describe, expect, it } from "vitest";
import { unsupportedPdfCharacters } from "./pdfFont";

describe("unsupportedPdfCharacters", () => {
  it("accepts Latin, accented, Polish, Vietnamese, Greek and Cyrillic text and common symbols", () => {
    expect(
      unsupportedPdfCharacters([
        "Québec — “curly” ‘quotes’ € £ ¥ § © ® ™ № … • ½ ±\nnew line\ttab",
        "Łukasz Żółć Nguyễn Văn Đức",
        "Ελληνική Иван Петров Київ",
      ]),
    ).toEqual([]);
  });

  it("lists each unsupported character once, in order of appearance, across all the texts", () => {
    expect(unsupportedPdfCharacters(["Acme", "株式会社テスト ✓", "שלום 株"])).toEqual([
      "株", "式", "会", "社", "テ", "ス", "ト", "✓", "ש", "ל", "ו", "ם",
    ]);
  });

  it("checks emoji as whole characters", () => {
    expect(unsupportedPdfCharacters(["Deal 🤝"])).toEqual(["🤝"]);
  });
});
