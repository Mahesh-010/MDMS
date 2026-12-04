import { useContext } from "react";
import type { AuthContextValue } from "../types/auth";
import { AuthContext } from "./authContextStore";

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider.");
  }

  return context;
}
