
import type { User } from "../../shared/types";

export type AuthUser = Pick<
  User,
  "id" | "name" | "email" | "role" | "zoneId" | "status"
>;

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => void;
  updateUser: (updatedUser: Partial<AuthUser>) => void;
}

export interface StoredSession {
  user: AuthUser;
}

export interface LoginUserRecord extends User {
  password?: string;
}