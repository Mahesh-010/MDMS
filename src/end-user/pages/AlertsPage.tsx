import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../../shared/components/EmptyState";
import { Loader } from "../../shared/components/Loader";
import { PageHeader } from "../../shared/components/PageHeader";
import { StatCard } from "../../shared/components/StatCard";
import { Toast } from "../../shared/components/Toast";
import { formatDateTime } from "../../shared/utils/formatDate";
import type {
  Alert,
  AlertSeverity,
  AlertStatus,
  Notification,
} from "../../shared/types";
import {
  getCustomerAlerts,
  getCustomerNotifications,
} from "../services/alertsService";
import {
  markNotificationRead,
  type NotificationFilter,
} from "../../shared/services/notificationService";
import type { CustomerAlertsData } from "../services/alertsService";
import { useAuth } from "../../auth/context/useAuth";
import "./AlertsPage.css";
import { LocalizedText } from '../../i18n/LocalizedText'

type ActiveTab = "alerts" | "notifications";
type SeverityFilter = "all" | AlertSeverity;
type StatusFilter = "all" | AlertStatus;

function severityLabel(severity: AlertSeverity) {
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

function statusLabel(status: AlertStatus) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function severityClass(severity: AlertSeverity) {
  return `alert-severity--${severity}`;
}

function statusClass(status: AlertStatus) {
  return `alert-status--${status}`;
}

const EMPTY_ALERTS: Alert[] = [];
const EMPTY_NOTIFICATIONS: Notification[] = [];

function getBillLinkForNotification(notification: Notification): string | null {
  if (notification.billId) {
    return `/user/bills/${encodeURIComponent(notification.billId)}`;
  }
  const billIdMatch =
    /\b(bill-[a-z0-9-]+)\b/i.exec(notification.message) ??
    /\b(bill-[a-z0-9-]+)\b/i.exec(notification.title);
  if (billIdMatch) {
    return `/user/bills/${encodeURIComponent(billIdMatch[1])}`;
  }
  if (/\b(bill|payment)\b/i.test(`${notification.title} ${notification.message}`)) {
    return "/user/bills";
  }
  return null;
}

export default function AlertsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<CustomerAlertsData | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("alerts");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [notificationFilter, setNotificationFilter] =
    useState<NotificationFilter>("all");
  const [selectedNotificationId, setSelectedNotificationId] = useState<
    string | null
  >(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [markingNotificationIds, setMarkingNotificationIds] = useState<
    Set<string>
  >(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    variant: "success" | "error";
    title: string;
    message: string;
  } | null>(null);

  const loadAlerts = useCallback(() => {
    if (!user) return Promise.reject(new Error("A signed-in customer account is required."));
    return getCustomerAlerts(user.id);
  }, [user]);

  useEffect(() => {
    let active = true;

    void loadAlerts()
      .then((response) => {
        if (active) setData(response);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load alerts and notifications.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadAlerts]);

  const alerts = data?.alerts ?? EMPTY_ALERTS;
  const notifications = data?.notifications ?? EMPTY_NOTIFICATIONS;

  const openCount = alerts.filter((alert) => alert.status === "open").length;

  const criticalCount = alerts.filter(
    (alert) => alert.severity === "critical",
  ).length;

  const warningCount = alerts.filter(
    (alert) => alert.severity === "warning",
  ).length;

  const unreadCount = notifications.filter(
    (notification) => notification.readAt === null,
  ).length;

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      const matchesSeverity =
        severityFilter === "all" || alert.severity === severityFilter;

      const matchesStatus =
        statusFilter === "all" || alert.status === statusFilter;

      const query = search.trim().toLowerCase();

      const matchesSearch =
        !query ||
        [alert.id, alert.title, alert.message, alert.meterId ?? ""].some(
          (value) => value.toLowerCase().includes(query),
        );

      return matchesSeverity && matchesStatus && matchesSearch;
    });
  }, [alerts, severityFilter, statusFilter, search]);

  const filteredNotifications = useMemo(() => {
    const query = search.trim().toLowerCase();

    return notifications.filter((notification) => {
      return (
        !query ||
        [notification.id, notification.title, notification.message].some(
          (value) => value.toLowerCase().includes(query),
        )
      );
    });
  }, [notifications, search]);

  const selectedNotification = useMemo(() => {
    if (filteredNotifications.length === 0) return null;
    return (
      filteredNotifications.find(
        (notification) => notification.id === selectedNotificationId,
      ) ?? filteredNotifications[0]
    );
  }, [filteredNotifications, selectedNotificationId]);

  const selectedNotificationBillLink = selectedNotification
    ? getBillLinkForNotification(selectedNotification)
    : null;

  async function handleNotificationFilterChange(
    filter: NotificationFilter,
  ): Promise<void> {
    if (!data || filter === notificationFilter) return;

    setLoadingNotifications(true);
    try {
      const results = await getCustomerNotifications(data.customer.id, filter);
      setData((current) =>
        current ? { ...current, notifications: results } : current,
      );
      setNotificationFilter(filter);
    } catch (err: unknown) {
      setToast({
        variant: "error",
        title: "Unable to filter notifications",
        message:
          err instanceof Error
            ? err.message
            : "Unable to load your notifications.",
      });
    } finally {
      setLoadingNotifications(false);
    }
  }

  async function handleMarkAsRead(notification: Notification): Promise<void> {
    if (!data || notification.readAt || markingNotificationIds.has(notification.id)) {
      return;
    }

    setMarkingNotificationIds((current) => new Set(current).add(notification.id));
    try {
      const updated = await markNotificationRead(
        notification.id,
        data.customer.id,
      );
      setData((current) => {
        if (!current) return current;
        return {
          ...current,
          notifications:
            notificationFilter === "unread"
              ? current.notifications.filter((item) => item.id !== updated.id)
              : current.notifications.map((item) =>
                  item.id === updated.id ? updated : item,
                ),
        };
      });
      setToast({
        variant: "success",
        title: "Notification marked as read",
        message: notification.title,
      });
    } catch (err: unknown) {
      setToast({
        variant: "error",
        title: "Unable to mark notification as read",
        message:
          err instanceof Error
            ? err.message
            : "Unable to update this notification.",
      });
    } finally {
      setMarkingNotificationIds((current) => {
        const next = new Set(current);
        next.delete(notification.id);
        return next;
      });
    }
  }

  if (loading) {
    return (
      <div className="alerts-loading">
        <Loader label="Loading alerts and notifications..." size="large" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="alerts-page">
        {toast && (
          <Toast
            variant={toast.variant}
            title={toast.title}
            message={toast.message}
            onDismiss={() => setToast(null)}
          />
        )}
        <PageHeader
          title="Alerts"
          subtitle="Stay informed about your electricity service."
        />

        <div className="alerts-error" role="alert">
          <h2><LocalizedText text={"Unable to load alerts"} /></h2>
          <p>{error ?? "Alert information is unavailable."}</p>

          <button
            className="ui-button ui-button--primary"
            type="button"
            onClick={() => {
              setLoading(true);
              setError(null);
              void loadAlerts()
                .then(setData)
                .catch((err: unknown) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to load alerts and notifications.",
                  );
                })
                .finally(() => setLoading(false));
            }}
          >
            <LocalizedText text={"Try again"} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="alerts-page">
      <PageHeader
        title="Alerts & Notifications"
        subtitle={`Important updates about your electricity service, ${data.customer.name}.`}
      />

      <section className="alerts-summary">
        <StatCard
          label="Total Alerts"
          value={alerts.length}
          hint="Alerts for your account and zone"
        />

        <StatCard
          label="Open Alerts"
          value={openCount}
          hint="Awaiting resolution"
        />

        <StatCard
          label="Critical Alerts"
          value={criticalCount}
          hint="High-priority alerts"
        />

        <StatCard
          label="Unread Notifications"
          value={unreadCount}
          hint={`${warningCount} warning alert(s)`}
        />
      </section>

      <section className="alerts-main-card">
        <div className="alerts-heading">
          <div>
            <h2><LocalizedText text={"Updates Centre"} /></h2>
            <p><LocalizedText text={"Review alerts and account notifications"} /></p>
          </div>

          <span className="alerts-zone-label">
            {data.customer.zoneId ?? "No zone"}
          </span>
        </div>

        <div className="alerts-tabs" role="tablist" aria-label="Update type">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "alerts"}
            className={activeTab === "alerts" ? "is-active" : ""}
            onClick={() => setActiveTab("alerts")}
          >
            <LocalizedText text={"Alerts"} /><span>{alerts.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "notifications"}
            className={activeTab === "notifications" ? "is-active" : ""}
            onClick={() => setActiveTab("notifications")}
          >
            <LocalizedText text={"Notifications"} /><span>{notifications.length}</span>
            {unreadCount > 0 && (
              <span className="alerts-unread-count">{unreadCount} <LocalizedText text={"new"} /></span>
            )}
          </button>
        </div>

        <div className="alerts-toolbar">
          <div className="alerts-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder={
                activeTab === "alerts"
                  ? "Search alerts, meter IDs..."
                  : "Search notifications..."
              }
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search updates"
            />
          </div>

          {activeTab === "alerts" ? (
            <div className="alerts-filters">
              <select
                value={severityFilter}
                onChange={(event) =>
                  setSeverityFilter(event.target.value as SeverityFilter)
                }
                aria-label="Filter by severity"
              >
                <option value="all"><LocalizedText text={"All severities"} /></option>
                <option value="critical"><LocalizedText text={"Critical"} /></option>
                <option value="warning"><LocalizedText text={"Warning"} /></option>
                <option value="info"><LocalizedText text={"Info"} /></option>
              </select>

              <select
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as StatusFilter)
                }
                aria-label="Filter by alert status"
              >
                <option value="all"><LocalizedText text={"All statuses"} /></option>
                <option value="open"><LocalizedText text={"Open"} /></option>
                <option value="acknowledged"><LocalizedText text={"Acknowledged"} /></option>
                <option value="resolved"><LocalizedText text={"Resolved"} /></option>
              </select>
            </div>
          ) : (
            <div className="alerts-filters">
              <select
                value={notificationFilter}
                onChange={(event) =>
                  void handleNotificationFilterChange(
                    event.target.value as NotificationFilter,
                  )
                }
                disabled={loadingNotifications}
                aria-label="Filter notifications"
              >
                <option value="all"><LocalizedText text={"All notifications"} /></option>
                <option value="unread"><LocalizedText text={"Unread"} /></option>
              </select>
            </div>
          )}
        </div>

        {activeTab === "alerts" ? (
          <div className="alerts-list" role="tabpanel">
            {filteredAlerts.length > 0 ? (
              filteredAlerts.map((alert: Alert) => (
                <article className="alert-item" key={alert.id}>
                  <div
                    className={`alert-severity-indicator ${severityClass(alert.severity)}`}
                    aria-hidden="true"
                  />

                  <div className="alert-item-content">
                    <div className="alert-item-heading">
                      <div>
                        <span
                          className={`alert-severity ${severityClass(alert.severity)}`}
                        >
                          {severityLabel(alert.severity)}
                        </span>

                        <h3>{alert.title}</h3>
                      </div>

                      <span
                        className={`alert-status ${statusClass(alert.status)}`}
                      >
                        {statusLabel(alert.status)}
                      </span>
                    </div>

                    <p>{alert.message}</p>

                    <div className="alert-item-meta">
                      <span><LocalizedText text={"Alert ID:"} />{' '}{alert.id}</span>

                      {alert.meterId && <span><LocalizedText text={"Meter:"} />{' '}{alert.meterId}</span>}

                      <span>{formatDateTime(alert.createdAt)}</span>
                    </div>
                  </div>
                </article>
              ))
            ) : (
              <EmptyState
                title="No alerts found"
                description="No alerts match your current search or filters."
                action={
                  <button
                    type="button"
                    className="ui-button ui-button--secondary"
                    onClick={() => {
                      setSearch("");
                      setSeverityFilter("all");
                      setStatusFilter("all");
                    }}
                  >
                    <LocalizedText text={"Clear filters"} /></button>
                }
              />
            )}
          </div>
        ) : (
          <div
            className="notifications-panel"
            role="tabpanel"
            aria-busy={loadingNotifications}
          >
            {loadingNotifications ? (
              <Loader label="Loading notifications..." />
            ) : filteredNotifications.length > 0 ? (
              <div className="notifications-split">
                <div className="notifications-list" role="listbox" aria-label="Notifications">
                  {filteredNotifications.map((notification: Notification) => {
                    const isUnread = notification.readAt === null;
                    const isSelected = selectedNotification?.id === notification.id;
                    return (
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        key={notification.id}
                        className={`notification-list-item ${isUnread ? "is-unread" : ""} ${isSelected ? "is-selected" : ""}`}
                        onClick={() => setSelectedNotificationId(notification.id)}
                      >
                        <span
                          className={`notification-dot ${isUnread ? "is-unread" : ""}`}
                          aria-hidden="true"
                        />
                        <div className="notification-list-copy">
                          <span className="notification-list-title">
                            {notification.title}
                          </span>
                          <time dateTime={notification.createdAt}>
                            {formatDateTime(notification.createdAt)}
                          </time>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedNotification && (
                  <article className="notification-detail" aria-live="polite">
                    <div className="notification-detail-header">
                      <div>
                        <h3>{selectedNotification.title}</h3>
                        <div className="notification-meta">
                          <span>
                            <LocalizedText text={"Received"} />{' '}{formatDateTime(selectedNotification.createdAt)}
                          </span>
                          <span>
                            {selectedNotification.readAt
                              ? `Read ${formatDateTime(selectedNotification.readAt)}`
                              : <LocalizedText text={"Unread"} />}
                          </span>
                        </div>
                      </div>
                      {selectedNotification.readAt === null && (
                        <button
                          type="button"
                          className="notification-mark-read"
                          disabled={markingNotificationIds.has(
                            selectedNotification.id,
                          )}
                          onClick={() =>
                            void handleMarkAsRead(selectedNotification)
                          }
                        >
                          {markingNotificationIds.has(selectedNotification.id)
                            ? <LocalizedText text={"Saving..."} />
                            : <LocalizedText text={"Mark as Read"} />}
                        </button>
                      )}
                    </div>

                    <p className="notification-detail-message">
                      {selectedNotification.message}
                    </p>

                    {selectedNotificationBillLink && (
                      <div className="notification-detail-actions">
                        <Link
                          className="ui-button ui-button--primary"
                          to={selectedNotificationBillLink}
                        >
                          <LocalizedText text={"View bill"} /></Link>
                      </div>
                    )}
                  </article>
                )}
              </div>
            ) : (
              <EmptyState
                title="No notifications yet"
                description={
                  search
                    ? "There are no notifications matching your search."
                    : "Account updates will appear here."
                }
                action={
                  search ? (
                    <button
                      type="button"
                      className="ui-button ui-button--secondary"
                      onClick={() => setSearch("")}
                    >
                      <LocalizedText text={"Clear search"} /></button>
                  ) : undefined
                }
              />
            )}
          </div>
        )}
      </section>

      <div className="alerts-readonly-note">
        <span>ⓘ</span>
        <p>
          <LocalizedText text={"Alerts are read-only in this phase. You can mark individual notifications as read."} /></p>
      </div>
    </div>
  );
}
