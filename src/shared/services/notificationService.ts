import API from "../../services/http";
import type { Notification, UserRole } from "../types";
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
  return getUnreadNotificationCountForUser(user.id);
}

export async function markNotificationRead(
  notificationId: string,
  userId: string,
): Promise<Notification> {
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
  window.dispatchEvent(new Event("mdms:notifications-changed"));
  return updated.data;
}
