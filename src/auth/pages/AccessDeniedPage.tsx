import { useAuth } from "../context/useAuth";
import { StatusPage } from "../../shared/pages/StatusPage";

export default function AccessDeniedPage() {
  const { user } = useAuth();
  const dashboardPath =
    user?.role === "enterprise"
      ? "/enterprise/dashboard"
      : user?.role === "zoneAdmin"
        ? "/zone/dashboard"
        : user?.role === "customer"
          ? "/user/dashboard"
          : undefined;

  return (
    <StatusPage
      eyebrow="Access control"
      code="403"
      title="Access denied"
      description="You don’t have permission to view this page. Contact your administrator if you think you should have access."
      primaryAction={{ label: "Back to Login", to: "/login" }}
      secondaryAction={
        dashboardPath
          ? { label: "Go to dashboard", to: dashboardPath }
          : undefined
      }
    />
  );
}
