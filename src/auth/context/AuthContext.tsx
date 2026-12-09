import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { AuthAPI } from "../../services/http";
import { verifyPassword } from "../../shared/services/passwordService";
import { recordAuditEventBestEffort } from "../../shared/services/auditLogService";
import { AuthContext } from "./authContextStore";
import type {
  AuthContextValue,
  AuthUser,
  LoginCredentials,
  LoginUserRecord,
  StoredSession,
} from "../types/auth";

const SESSION_KEY = "mdms-session";
export const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
export const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const ACTIVITY_WRITE_INTERVAL_MS = 30 * 1000;
const SESSION_CHECK_INTERVAL_MS = 15 * 1000;

function clearSavedSession() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

function getSessionStorage(): Storage | null {
  if (localStorage.getItem(SESSION_KEY)) return localStorage;
  if (sessionStorage.getItem(SESSION_KEY)) return sessionStorage;
  return null;
}

function getSavedSession(): AuthUser | null {
  try {
    const storage = getSessionStorage();
    const saved = storage?.getItem(SESSION_KEY);
    if (!saved) return null;

    const parsed: StoredSession = JSON.parse(saved);
    if (
      !parsed.user ||
      !parsed.user.id ||
      !["enterprise", "zoneAdmin", "customer"].includes(parsed.user.role) ||
      parsed.user.status !== "active"
    ) {
      clearSavedSession();
      return null;
    }

    const now = Date.now();
    // Migrate sessions created before expiry metadata was introduced.
    const expiresAt = parsed.expiresAt === undefined
      ? now + SESSION_LIFETIME_MS
      : Number(parsed.expiresAt);
    const lastActivityAt = parsed.lastActivityAt === undefined
      ? now
      : Number(parsed.lastActivityAt);
    if (
      !Number.isFinite(expiresAt) ||
      !Number.isFinite(lastActivityAt) ||
      now >= expiresAt ||
      now - lastActivityAt >= INACTIVITY_TIMEOUT_MS
    ) {
      clearSavedSession();
      return null;
    }
    if (!parsed.expiresAt || !parsed.lastActivityAt) {
      storage?.setItem(
        SESSION_KEY,
        JSON.stringify({ ...parsed, expiresAt, lastActivityAt }),
      );
    }
    return parsed.user;
  } catch {
    clearSavedSession();
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(getSavedSession);
  const lastActivityWriteAt = useRef(0);

  async function login(credentials: LoginCredentials): Promise<void> {
    const email = credentials.email.trim().toLowerCase();
    const response = await AuthAPI.get<LoginUserRecord[]>("/users", {
      params: { email },
    });
    const matchedUser = response.data.find(
      (record) => record.email.toLowerCase() === email,
    );

    if (!matchedUser) {
      recordAuditEventBestEffort({
        userId: "system", action: "login_failed", entityType: "Session",
        entityId: "unknown-account", details: "Login failed for an unrecognized account.",
      });
      throw new Error("Invalid email address or password.");
    }
    if (
      !matchedUser.passwordHash ||
      !(await verifyPassword(credentials.password, matchedUser.passwordHash))
    ) {
      recordAuditEventBestEffort({
        userId: matchedUser.id, zoneId: matchedUser.zoneId,
        action: "login_failed", entityType: "Session", entityId: matchedUser.id,
        details: "Login failed because the supplied credentials were invalid.",
      });
      throw new Error("Invalid email address or password.");
    }
    if (matchedUser.status !== "active") {
      recordAuditEventBestEffort({
        userId: matchedUser.id, zoneId: matchedUser.zoneId,
        action: "login_blocked", entityType: "Session", entityId: matchedUser.id,
        details: "Login was blocked because the account is inactive.",
      });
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
    const now = Date.now();
    const session: StoredSession = {
      user: authenticatedUser,
      expiresAt: now + SESSION_LIFETIME_MS,
      lastActivityAt: now,
    };
    const storage = credentials.rememberMe ? localStorage : sessionStorage;
    clearSavedSession();
    storage.setItem(SESSION_KEY, JSON.stringify(session));
    lastActivityWriteAt.current = now;
    setUser(authenticatedUser);
    recordAuditEventBestEffort({
      userId: authenticatedUser.id,
      zoneId: authenticatedUser.zoneId,
      action: "login_succeeded",
      entityType: "Session",
      entityId: authenticatedUser.id,
      details: "User signed in successfully.",
    });
  }

  const logout = useCallback(() => {
    if (user) {
      recordAuditEventBestEffort({
        userId: user.id,
        zoneId: user.zoneId,
        action: "logout",
        entityType: "Session",
        entityId: user.id,
        details: "User signed out.",
      });
    }
    clearSavedSession();
    setUser(null);
  }, [user]);

  const updateUser = useCallback((updatedUser: Partial<AuthUser>) => {
    setUser((currentUser) => {
      if (!currentUser) return null;
      const updated = { ...currentUser, ...updatedUser };
      const storage = getSessionStorage();
      if (!storage) return null;
      try {
        const existing = JSON.parse(storage.getItem(SESSION_KEY) ?? "{}") as Partial<StoredSession>;
        const session: StoredSession = {
          user: updated,
          expiresAt: existing.expiresAt ?? Date.now() + SESSION_LIFETIME_MS,
          lastActivityAt: existing.lastActivityAt ?? Date.now(),
        };
        storage.setItem(SESSION_KEY, JSON.stringify(session));
      } catch {
        clearSavedSession();
        return null;
      }
      return updated;
    });
  }, []);

  useEffect(() => {
    if (!user) return;

    const readSession = () => {
      const storage = getSessionStorage();
      const raw = storage?.getItem(SESSION_KEY);
      if (!raw || !storage) return null;
      try {
        return { storage, session: JSON.parse(raw) as StoredSession };
      } catch {
        return null;
      }
    };
    const expireSession = () => {
      recordAuditEventBestEffort({
        userId: user.id,
        zoneId: user.zoneId,
        action: "session_expired",
        entityType: "Session",
        entityId: user.id,
        details: "Session ended after expiry or inactivity timeout.",
      });
      clearSavedSession();
      setUser(null);
    };
    const checkExpiry = () => {
      const saved = readSession();
      const now = Date.now();
      if (
        !saved
      ) {
        setUser(null);
      } else if (
        !Number.isFinite(saved.session.expiresAt) ||
        !Number.isFinite(saved.session.lastActivityAt) ||
        now >= saved.session.expiresAt ||
        now - saved.session.lastActivityAt >= INACTIVITY_TIMEOUT_MS
      ) {
        expireSession();
      }
    };
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivityWriteAt.current < ACTIVITY_WRITE_INTERVAL_MS) return;
      const saved = readSession();
      if (
        !saved
      ) {
        setUser(null);
        return;
      }
      if (
        now >= saved.session.expiresAt ||
        now - saved.session.lastActivityAt >= INACTIVITY_TIMEOUT_MS
      ) {
        expireSession();
        return;
      }
      saved.storage.setItem(
        SESSION_KEY,
        JSON.stringify({ ...saved.session, lastActivityAt: now }),
      );
      lastActivityWriteAt.current = now;
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== SESSION_KEY) return;
      if (event.newValue === null) setUser(null);
      else checkExpiry();
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      "pointerdown", "pointermove", "keydown", "scroll", "touchstart",
    ];
    activityEvents.forEach((name) =>
      window.addEventListener(name, recordActivity, { passive: true }),
    );
    window.addEventListener("storage", handleStorage);
    const interval = window.setInterval(checkExpiry, SESSION_CHECK_INTERVAL_MS);
    return () => {
      activityEvents.forEach((name) =>
        window.removeEventListener(name, recordActivity),
      );
      window.removeEventListener("storage", handleStorage);
      window.clearInterval(interval);
    };
  }, [user, logout]);

  const value: AuthContextValue = {
    user,
    isAuthenticated: user !== null,
    login,
    logout,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
