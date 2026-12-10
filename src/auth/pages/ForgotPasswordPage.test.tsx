import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ForgotPasswordPage from "./ForgotPasswordPage";

vi.mock("../context/useAuth", () => ({
  useAuth: () => ({
    requestPasswordReset: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe("ForgotPasswordPage form validation", () => {
  it("shows validation error when submitted with an empty email", async () => {
    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );

    fireEvent.submit(screen.getByRole("button", { name: /continue/i }).closest("form")!);

    expect(await screen.findByText("Email is required.")).toBeInTheDocument();
  });
});
