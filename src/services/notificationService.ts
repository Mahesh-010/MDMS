import API from "./http";
import type { Notification } from "../shared/types";

interface JsonServerPage<T> {
  first: number;
  prev: number | null;
  next: number | null;
  last: number;
  pages: number;
  items: number;
  data: T[];
}

async function getUserNotifications(userId: string): Promise<Notification[]> {
  const response = await API.get<JsonServerPage<Notification>>("/notifications", {
    params: { userId, _sort: "-createdAt", _page: 1, _per_page: 100 },
  });
  const firstPage = response.data;
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<Notification>>("/notifications", {
        params: { userId, _sort: "-createdAt", _page: index + 2, _per_page: 100 },
      }),
    ),
  );

  // Keep ownership filtering on the client as well as in the JSON Server query.
  return [...firstPage.data, ...remainingPages.flatMap((page) => page.data.data)]
    .filter((notification) => notification.userId === userId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function getNotifications(userId: string): Promise<Notification[]> {
  if (!userId) return [];
  return getUserNotifications(userId);
}

export async function markNotificationAsRead(
  userId: string,
  notificationId: string,
): Promise<Notification> {
  const candidates = await API.get<JsonServerPage<Notification>>("/notifications", {
    params: { id: notificationId, userId, _page: 1, _per_page: 1 },
  });
  const notification = candidates.data.data.find(
    (item) => item.id === notificationId && item.userId === userId,
  );
  if (!notification) throw new Error("Notification not found for this account.");
  if (notification.readAt) return notification;

  const response = await API.patch<Notification>(
    `/notifications/${encodeURIComponent(notification.id)}`,
    { readAt: new Date().toISOString() },
  );
  if (response.data.userId !== userId) {
    throw new Error("Notification ownership could not be verified.");
  }
  return response.data;
}

export async function markAllNotificationsAsRead(
  userId: string,
): Promise<Notification[]> {
  const notifications = await getUserNotifications(userId);
  const unread = notifications.filter((notification) => notification.readAt === null);
  const updated = await Promise.all(
    unread.map((notification) => markNotificationAsRead(userId, notification.id)),
  );
  const updatedById = new Map(updated.map((notification) => [notification.id, notification]));
  return notifications.map((notification) => updatedById.get(notification.id) ?? notification);
}
