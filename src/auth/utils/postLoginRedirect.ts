import type { UserRole } from "../../shared/types";

interface RequestedPath {
  pathname?: unknown;
  search?: unknown;
  hash?: unknown;
}

const dashboardPaths: Record<UserRole, string> = {
  enterprise: "/enterprise/dashboard",
  zoneAdmin: "/zone/dashboard",
  customer: "/user/dashboard",
};

function isAllowedPath(pathname: string, role: UserRole): boolean {
  if (pathname === "/profile" || pathname.startsWith("/profile/")) return true;

  const rolePrefix: Record<UserRole, string> = {
    enterprise: "/enterprise",
    zoneAdmin: "/zone",
    customer: "/user",
  };
  const prefix = rolePrefix[role];
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function getPostLoginRedirect(
  role: UserRole,
  requestedPath: RequestedPath | null,
): string {
  const pathname =
    typeof requestedPath?.pathname === "string" ? requestedPath.pathname : "";

  if (
    !pathname.startsWith("/") ||
    pathname.startsWith("//") ||
    !isAllowedPath(pathname, role)
  ) {
    return dashboardPaths[role];
  }

  const search =
    typeof requestedPath?.search === "string" ? requestedPath.search : "";
  const hash = typeof requestedPath?.hash === "string" ? requestedPath.hash : "";
  return `${pathname}${search}${hash}`;
}
