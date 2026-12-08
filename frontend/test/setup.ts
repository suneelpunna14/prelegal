import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount anything rendered by a component test so tests stay independent.
afterEach(() => cleanup());

// Some Node releases (seen on v23.4.0) return a Buffer instead of a string from
// TextDecoder("ascii"/"latin1").decode(). fontkit relies on it to recognise font
// files, so embedded fonts fail with "Unknown font format" when rendering PDFs in
// Node. Browsers are unaffected. Patch only when the bug is present.
if (typeof new TextDecoder("ascii").decode(new Uint8Array([65])) !== "string") {
  const decode = TextDecoder.prototype.decode;
  TextDecoder.prototype.decode = function (this: TextDecoder, ...args: Parameters<TextDecoder["decode"]>) {
    const result: unknown = decode.apply(this, args);
    return typeof result === "string" ? result : Buffer.from(result as Uint8Array).toString("latin1");
  };
}
