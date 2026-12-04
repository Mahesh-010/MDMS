import axios from "axios";

const API = axios.create({
  baseURL: "http://localhost:3001",
  headers: {
    "Content-Type": "application/json",
  },
});

export const AuthAPI = axios.create({
  baseURL: "http://localhost:3001",
  headers: {
    "Content-Type": "application/json",
  },
});

const zoneScopedCollections = new Set([
  "users",
  "meters",
  "bills",
  "alerts",
  "consumption",
  "settings",
]);

API.interceptors.request.use((config) => {
  const collection = config.url?.split("?")[0]?.replace(/^\/+|\/+$/g, "");
  if (!collection || !zoneScopedCollections.has(collection)) return config;

  try {
    const saved =
      localStorage.getItem("mdms-session") ?? sessionStorage.getItem("mdms-session");
    const session = saved ? (JSON.parse(saved) as { user?: { role?: string; zoneId?: string | null } }) : null;
    const zoneId = session?.user?.role === "zoneAdmin" ? session.user.zoneId : null;
    if (zoneId) {
      config.params = { ...config.params, zoneId };
    }
  } catch {
    // Authentication flows handle invalid or missing sessions separately.
  }
  return config;
});

export default API;
