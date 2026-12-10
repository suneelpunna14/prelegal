// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RedirectTo } from "./RedirectTo";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

describe("RedirectTo", () => {
  it("replaces the page with the given path", () => {
    render(<RedirectTo path="/draft/" />);
    expect(screen.getByRole("status")).toHaveTextContent("Redirecting");
    expect(replace).toHaveBeenCalledWith("/draft/");
  });
});
