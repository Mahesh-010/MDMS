import { lazy, Suspense } from "react";
import ProtectedRoute from "../auth/components/ProtectedRoute";
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  type RouteObject,
} from "react-router-dom";
import { NotFoundPage } from "../shared/components/NotFoundPage";
import { PageLoader } from "../shared/components/PageLoader";
import { ServerErrorPage } from "../shared/components/ServerErrorPage";
import { AppLayout } from "../shared/layout/AppLayout";
import { StatusPage } from "../shared/pages/StatusPage";
import ZoneUserManagementPage from "../modules/zone-admin/pages/ZoneUserManagementPage";
import ZoneReportsPage from "../modules/zone-admin/pages/ZoneReportsPage";
import ZoneAlertsPage from "../modules/zone-admin/pages/ZoneAlertsPage";
import ZoneSettingsPage from "../modules/zone-admin/pages/ZoneSettingsPage";

function lazyPlaceholder(title: string) {
  return lazy(() =>
    import("../shared/pages/PlaceholderPage").then(({ PlaceholderPage }) => ({
      default: function RoutePage() {
        return <PlaceholderPage title={title} />;
      },
    })),
  );
}

function pageElement(title: string) {
  const Page = lazyPlaceholder(title);

  return (
    <Suspense fallback={<PageLoader />}>
      <Page />
    </Suspense>
  );
}

const publicRoutes: RouteObject[] = [
  {
    path: "check-your-email",
    lazy: async () => {
      const { default: CheckYourEmailPage } =
        await import("../auth/pages/CheckYourEmailPage");
      return {
        element: (
          <Suspense fallback={<PageLoader />}>
            <CheckYourEmailPage />
          </Suspense>
        ),
      };
    },
  },
  {
    path: "mail-preview",
    lazy: async () => {
      const { default: MailPreviewPage } =
        await import("../auth/pages/MailPreviewPage");
      return {
        element: (
          <Suspense fallback={<PageLoader />}>
            <MailPreviewPage />
          </Suspense>
        ),
      };
    },
  },
  {
    path: "login",
    lazy: async () => {
      const { default: LoginPage } = await import("../auth/pages/LoginPage");
      return {
        element: (
          <Suspense fallback={<PageLoader />}>
            <LoginPage />
          </Suspense>
        ),
      };
    },
  },
  {
    path: "session-expired",
    lazy: async () => {
      const { default: SessionExpiredPage } = await import(
        "../auth/pages/SessionExpiredPage"
      );
      return {
        element: (
          <Suspense fallback={<PageLoader />}>
            <SessionExpiredPage />
          </Suspense>
        ),
      };
    },
  },
  {
    path: "forgot-password",
    lazy: async () => {
      const { default: ForgotPasswordPage } =
        await import("../auth/pages/ForgotPasswordPage");
      return {
        element: (
          <Suspense fallback={<PageLoader />}>
            <ForgotPasswordPage />
          </Suspense>
        ),
      };
    },
  },
  {
    path: "reset-password/:token",
    lazy: async () => {
      const { default: ResetPasswordPage } =
        await import("../auth/pages/ResetPasswordPage");
      return {
        element: (
          <Suspense fallback={<PageLoader />}>
            <ResetPasswordPage />
          </Suspense>
        ),
      };
    },
  },
  {
    path: "maintenance",
    element: (
      <StatusPage
        eyebrow="Scheduled maintenance"
        title="We’ll be back soon"
        description="MDMS is temporarily unavailable while we carry out scheduled maintenance. Please try again shortly."
        primaryAction={{ label: "Back to Login", to: "/login" }}
      />
    ),
  },
  {
    path: "access-denied",
    element: (
      <StatusPage
        eyebrow="Access control"
        code="403"
        title="Access denied"
        description="You don’t have permission to view this page. Contact your administrator if you think you should have access."
        primaryAction={{ label: "Back to Login", to: "/login" }}
        secondaryAction={{ label: "Go to dashboard", to: "/user/dashboard" }}
      />
    ),
  },
];

const appRoutes: RouteObject[] = [
  {
    path: "user",
    element: (
      <ProtectedRoute allowedRoles={["customer"]}>
        <AppLayout role="end-user" />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate replace to="/user/dashboard" />,
      },
      {
        path: "dashboard",
        lazy: async () => {
          const { default: DashboardPage } =
            await import("../end-user/pages/DashboardPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <DashboardPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "bills",
        lazy: async () => {
          const { default: BillsPage } =
            await import("../end-user/pages/BillsPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <BillsPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "bills/:billId",
        lazy: async () => {
          const { default: BillDetailsPage } =
            await import("../end-user/pages/BillDetailsPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <BillDetailsPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "bills/:billId/pay",
        lazy: async () => {
          const { default: PaymentPage } =
            await import("../end-user/pages/PaymentPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <PaymentPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "payment-result/:paymentId",
        lazy: async () => {
          const { default: PaymentResultPage } =
            await import("../end-user/pages/PaymentResultPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <PaymentResultPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "meter-data",
        lazy: async () => {
          const { default: MeterDataPage } =
            await import("../end-user/pages/MeterDataPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <MeterDataPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "alerts",
        lazy: async () => {
          const { default: AlertsPage } =
            await import("../end-user/pages/AlertsPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <AlertsPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "settings",
        lazy: async () => {
          const { default: SettingsPage } =
            await import("../end-user/pages/SettingsPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <SettingsPage />
              </Suspense>
            ),
          };
        },
      },
    ],
  },
  {
    path: "zone",
    element: (
      <ProtectedRoute allowedRoles={["zoneAdmin"]}>
        <AppLayout role="zone" />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate replace to="/zone/dashboard" />,
      },
      {
        path: "dashboard",
        lazy: async () => {
          const { default: ZoneDashboardPage } =
            await import("../modules/zone-admin/pages/ZoneDashboardPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <ZoneDashboardPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "meters",
        lazy: async () => {
          const { default: ZoneMeterManagementPage } =
            await import("../modules/zone-admin/pages/ZoneMeterManagementPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <ZoneMeterManagementPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "meters/:meterId",
        lazy: async () => {
          const { default: ZoneMeterDetailsPage } =
            await import("../modules/zone-admin/pages/ZoneMeterDetailsPage");
          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <ZoneMeterDetailsPage />
              </Suspense>
            ),
          };
        },
      },
      { path: "users", element: <ZoneUserManagementPage /> },
      {
        path: "reports",
        element: <ZoneReportsPage />,
      },
      {
        path: "alerts",
        element: <ZoneAlertsPage />,
      },
      {
        path: "settings",
        element: <ZoneSettingsPage />,
      },
    ],
  },
  {
    path: "enterprise",
    element: (
      <ProtectedRoute allowedRoles={["enterprise"]}>
        <AppLayout role="enterprise" />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        element: <Navigate replace to="/enterprise/dashboard" />,
      },
      {
        path: "dashboard",
        lazy: async () => {
          const { default: EnterpriseDashboardPage } =
            await import("../modules/enterprise-admin/pages/EnterpriseDashboardPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <EnterpriseDashboardPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "zones",
        lazy: async () => {
          const { default: ZoneManagementPage } =
            await import("../modules/enterprise-admin/pages/ZoneManagementPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <ZoneManagementPage />
              </Suspense>
            ),
          };
        },
      },
      { path: "zones/:zoneId", element: pageElement("Zone details") },
      {
        path: "meters",
        lazy: async () => {
          const { default: MeterManagementPage } =
            await import("../modules/enterprise-admin/pages/MeterManagementPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <MeterManagementPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "users",
        lazy: async () => {
          const { default: UserManagementPage } =
            await import("../modules/enterprise-admin/pages/UserManagementPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <UserManagementPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "reports",
        lazy: async () => {
          const { default: ReportsAnalyticsPage } =
            await import("../modules/enterprise-admin/pages/ReportsAnalyticsPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <ReportsAnalyticsPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "alerts",
        lazy: async () => {
          const { default: AlertsPage } =
            await import("../modules/enterprise-admin/pages/AlertsPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <AlertsPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "audit-logs",
        lazy: async () => {
          const { default: AuditLogsPage } =
            await import("../modules/enterprise-admin/pages/AuditLogsPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <AuditLogsPage />
              </Suspense>
            ),
          };
        },
      },
      {
        path: "settings",
        lazy: async () => {
          const { default: EnterpriseSettingsPage } =
            await import("../modules/enterprise-admin/pages/EnterpriseSettingsPage");

          return {
            element: (
              <Suspense fallback={<PageLoader />}>
                <EnterpriseSettingsPage />
              </Suspense>
            ),
          };
        },
      },
    ],
  },
  {
    path: "profile",
    element: (
      <ProtectedRoute allowedRoles={["enterprise", "zoneAdmin", "customer"]}>
        <AppLayout role="end-user" />
      </ProtectedRoute>
    ),
    children: [
    {
      index: true,
      lazy: async () => {
        const { default: ProfilePage } = await import(
          "../shared/pages/ProfilePage"
        )

        return {
          element: (
            <Suspense fallback={<PageLoader />}>
              <ProfilePage />
            </Suspense>
          ),
        }
      },
    },
  ],
  },
];

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Outlet />,
    errorElement: <ServerErrorPage />,
    children: [
      ...publicRoutes,
      {
        index: true,
        element: <Navigate replace to="/login" />,
      },
      ...appRoutes,
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
