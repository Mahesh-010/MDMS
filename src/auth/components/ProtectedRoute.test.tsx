import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ProtectedRoute from "./ProtectedRoute";

const mockUseAuth = vi.fn();

vi.mock("../context/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

describe("ProtectedRoute", () => {
  it("redirects to /login when not logged in", () => {
    mockUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={["/user/dashboard"]}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<ProtectedRoute allowedRoles={["customer"]} />}>
            <Route path="/user/dashboard" element={<div>User Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Login Page")).toBeInTheDocument();
  });

  it("shows Access denied when user has the wrong role", () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "User", email: "u@test.com", role: "customer" },
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={["/enterprise/dashboard"]}>
        <Routes>
          <Route path="/access-denied" element={<div>Access denied</div>} />
          <Route element={<ProtectedRoute allowedRoles={["enterprise"]} />}>
            <Route path="/enterprise/dashboard" element={<div>Enterprise</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Access denied")).toBeInTheDocument();
  });

  it("renders child route when user has an allowed role", () => {
    mockUseAuth.mockReturnValue({
      user: { id: "u1", name: "User", email: "u@test.com", role: "customer" },
      isAuthenticated: true,
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={["/user/dashboard"]}>
        <Routes>
          <Route element={<ProtectedRoute allowedRoles={["customer"]} />}>
            <Route path="/user/dashboard" element={<div>User Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("User Dashboard")).toBeInTheDocument();
  });
});
