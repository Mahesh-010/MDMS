import API from "../../services/http";
import type { Alert, Notification, UserRole } from "../types";
import { getDemoUser } from "./userProfileService";

interface JsonServerPage<T> {
  items: number;
  data: T[];
}

export type NotificationFilter = "all" | "unread";

export interface NotificationList {
  notifications: Notification[];
  totalItems: number;
}

interface NotificationWhere {
  userId: { eq: string };
  readAt?: { eq: null };
  id?: { eq: string };
}

const ZONE_ALERT_PREFIX = "alert-notif:";

function getZoneAlertReadStorageKey(userId: string): string {
  return `mdms-zone-read-alerts:${userId}`;
}

function getReadZoneAlertMap(userId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(getZoneAlertReadStorageKey(userId));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveReadZoneAlertMap(
  userId: string,
  map: Record<string, string>,
): void {
  try {
    localStorage.setItem(getZoneAlertReadStorageKey(userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in restricted environments.
  }
}

async function getZoneCriticalAlertNotifications(
  userId: string,
  zoneId: string,
): Promise<Notification[]> {
  const response = await API.get<JsonServerPage<Alert>>("/alerts", {
    params: {
      zoneId,
      severity: "critical",
      status: "open",
      _sort: "-createdAt",
      _page: 1,
      _per_page: 50,
    },
  });

  const readMap = getReadZoneAlertMap(userId);
  return response.data.data
    .filter(
      (alert) =>
        alert.zoneId === zoneId &&
        alert.severity === "critical" &&
        alert.status === "open",
    )
    .map((alert) => ({
      id: `${ZONE_ALERT_PREFIX}${alert.id}`,
      userId,
      title: alert.title,
      message: alert.message,
      createdAt: alert.createdAt,
      readAt: readMap[alert.id] ?? null,
    }));
}

export async function getNotificationsForUser(
  userId: string,
  filter: NotificationFilter = "all",
): Promise<NotificationList> {
  const where: NotificationWhere = { userId: { eq: userId } };
  if (filter === "unread") where.readAt = { eq: null };

  const response = await API.get<JsonServerPage<Notification>>(
    "/notifications",
    {
      params: {
        _where: JSON.stringify(where),
        _sort: "-createdAt",
        _page: 1,
        _per_page: 1000,
      },
    },
  );

  return {
    notifications: response.data.data,
    totalItems: response.data.items,
  };
}

export async function getLatestNotificationsForDemoUser(
  role: UserRole,
  limit = 8,
): Promise<Notification[]> {
  const user = await getDemoUser(role);
  const [userNotifications, zoneAlertNotifications] = await Promise.all([
    getNotificationsForUser(user.id, "all"),
    role === "zoneAdmin" && user.zoneId
      ? getZoneCriticalAlertNotifications(user.id, user.zoneId)
      : Promise.resolve([]),
  ]);

  return [...userNotifications.notifications, ...zoneAlertNotifications]
    .sort(
      (left, right) =>
        new Date(right.createdAt).getTime() -
        new Date(left.createdAt).getTime(),
    )
    .slice(0, limit);
}

export async function getUnreadNotificationCountForUser(
  userId: string,
): Promise<number> {
  const response = await API.get<JsonServerPage<Notification>>(
    "/notifications",
    {
      params: {
        _where: JSON.stringify({
          userId: { eq: userId },
          readAt: { eq: null },
        }),
        _page: 1,
        _per_page: 1,
      },
    },
  );

  return response.data.items;
}

export async function getDemoUserUnreadNotificationCount(
  role: UserRole,
): Promise<number> {
  const user = await getDemoUser(role);
  const [userCount, zoneAlertNotifications] = await Promise.all([
    getUnreadNotificationCountForUser(user.id),
    role === "zoneAdmin" && user.zoneId
      ? getZoneCriticalAlertNotifications(user.id, user.zoneId)
      : Promise.resolve([]),
  ]);

  const unreadZoneAlerts = zoneAlertNotifications.filter(
    (item) => item.readAt === null,
  ).length;

  return userCount + unreadZoneAlerts;
}

export async function markNotificationRead(
  notificationId: string,
  userId: string,
): Promise<Notification> {
  if (notificationId.startsWith(ZONE_ALERT_PREFIX)) {
    const alertId = notificationId.slice(ZONE_ALERT_PREFIX.length);
    const readAt = new Date().toISOString();
    const readMap = getReadZoneAlertMap(userId);
    readMap[alertId] = readMap[alertId] ?? readAt;
    saveReadZoneAlertMap(userId, readMap);

    const response = await API.get<Alert>(
      `/alerts/${encodeURIComponent(alertId)}`,
    );
    const alert = response.data;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("mdms:notifications-changed"));
    }
    return {
      id: notificationId,
      userId,
      title: alert.title,
      message: alert.message,
      createdAt: alert.createdAt,
      readAt: readMap[alertId],
    };
  }

  const where: NotificationWhere = {
    id: { eq: notificationId },
    userId: { eq: userId },
  };
  const response = await API.get<JsonServerPage<Notification>>(
    "/notifications",
    {
      params: {
        _where: JSON.stringify(where),
        _page: 1,
        _per_page: 1,
      },
    },
  );
  const notification = response.data.data[0];

  if (!notification) {
    throw new Error("Notification not found for this account.");
  }
  if (notification.readAt) return notification;

  const updated = await API.patch<Notification>(
    `/notifications/${encodeURIComponent(notification.id)}`,
    { readAt: new Date().toISOString() },
  );
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mdms:notifications-changed"));
  }
  return updated.data;
}

export async function markAllNotificationsReadForDemoUser(
  role: UserRole,
): Promise<void> {
  const user = await getDemoUser(role);
  const readAt = new Date().toISOString();
  const unread = await getNotificationsForUser(user.id, "unread");

  await Promise.all(
    unread.notifications.map((notification) =>
      API.patch<Notification>(
        `/notifications/${encodeURIComponent(notification.id)}`,
        { readAt },
      ),
    ),
  );

  if (role === "zoneAdmin" && user.zoneId) {
    const zoneAlerts = await getZoneCriticalAlertNotifications(
      user.id,
      user.zoneId,
    );
    const readMap = getReadZoneAlertMap(user.id);
    for (const item of zoneAlerts) {
      if (item.readAt === null) {
        const alertId = item.id.slice(ZONE_ALERT_PREFIX.length);
        readMap[alertId] = readAt;
      }
    }
    saveReadZoneAlertMap(user.id, readMap);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("mdms:notifications-changed"));
  }
}
