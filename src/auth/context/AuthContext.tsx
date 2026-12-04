import { useCallback, useState, type ReactNode } from "react";

import { AuthAPI } from "../../services/http";
import { verifyPassword } from "../../shared/services/passwordService";
import { AuthContext } from "./authContextStore";
import type {
  AuthContextValue,
  AuthUser,
  LoginCredentials,
  LoginUserRecord,
  StoredSession,
} from "../types/auth";

const SESSION_KEY = "mdms-session";

function getSavedSession(): AuthUser | null {
  try {
    const saved =
      localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);

    if (!saved) return null;

    const parsed: StoredSession = JSON.parse(saved);

    if (
      !parsed.user ||
      !parsed.user.id ||
      !["enterprise", "zoneAdmin", "customer"].includes(parsed.user.role) ||
      parsed.user.status !== "active"
    ) {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }

    return parsed.user;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(getSavedSession);

  async function login(credentials: LoginCredentials): Promise<void> {
    const email = credentials.email.trim().toLowerCase();

    const response = await AuthAPI.get<LoginUserRecord[]>("/users", {
      params: { email },
    });

    const matchedUser = response.data.find(
      (record) => record.email.toLowerCase() === email,
    );

    if (!matchedUser) {
      throw new Error("Invalid email address or password.");
    }

    if (
      !matchedUser.passwordHash ||
      !(await verifyPassword(credentials.password, matchedUser.passwordHash))
    ) {
      throw new Error("Invalid email address or password.");
    }

    if (matchedUser.status !== "active") {
      throw new Error("Your account is inactive. Contact your administrator.");
    }

    const authenticatedUser: AuthUser = {
      id: matchedUser.id,
      name: matchedUser.name,
      email: matchedUser.email,
      role: matchedUser.role,
      zoneId: matchedUser.zoneId,
      status: matchedUser.status,
    };

    const session: StoredSession = { user: authenticatedUser };
    const storage = credentials.rememberMe ? localStorage : sessionStorage;

    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);

    storage.setItem(SESSION_KEY, JSON.stringify(session));

    setUser(authenticatedUser);
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
  }

  const updateUser = useCallback((updatedUser: Partial<AuthUser>) => {
    setUser((currentUser) => {
      if (!currentUser) return null;

      const updated = { ...currentUser, ...updatedUser };
      const session: StoredSession = { user: updated };

      const storage = localStorage.getItem(SESSION_KEY)
        ? localStorage
        : sessionStorage;

      storage.setItem(SESSION_KEY, JSON.stringify(session));

      return updated;
    });
  }, []);

  const value: AuthContextValue = {
    user,
    isAuthenticated: user !== null,
    login,
    logout,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
