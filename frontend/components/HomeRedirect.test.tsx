// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveSession } from "@/lib/session";
import { HomeRedirect } from "./HomeRedirect";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

beforeEach(() => {
  localStorage.clear();
  replace.mockClear();
});

describe("HomeRedirect", () => {
  it("sends signed-out visitors to sign in", () => {
    render(<HomeRedirect />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(replace).toHaveBeenCalledWith("/login/");
  });

  it("sends signed-in users to the drafting page", () => {
    saveSession({ name: "Jane", email: "jane@example.com" });
    render(<HomeRedirect />);
    expect(replace).toHaveBeenCalledWith("/draft/");
  });
});
