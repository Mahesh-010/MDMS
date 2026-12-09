import API from "../../services/http";
import type { Setting, User } from "../../shared/types";
import { recordAuditEventBestEffort } from "../../shared/services/auditLogService";
import {
  getDemoUser,
  updateUserProfile,
  type UserProfile,
  type UserProfileInput,
} from "../../shared/services/userProfileService";

interface JsonServerPage<T> {
  data: T[];
}

export interface CustomerPreferences {
  emailNotifications: boolean;
  smsNotifications: boolean;
  pushNotifications: boolean;
  language: string;
}

export interface CustomerSettingsData {
  profile: UserProfile;
  preferences: CustomerPreferences;
}

const defaultPreferences: CustomerPreferences = {
  emailNotifications: true,
  smsNotifications: true,
  pushNotifications: true,
  language: "en",
};

function getSettingValue<T extends string | boolean>(
  settings: Setting[],
  key: string,
  fallback: T,
): T {
  const setting = settings.find((item) => item.key === key);
  return (setting?.value as T | undefined) ?? fallback;
}

export async function getCustomerSettings(): Promise<CustomerSettingsData> {
  const profile = await getDemoUser("customer");
  const settingsResponse = await API.get<JsonServerPage<Setting>>("/settings", {
    params: {
      scope: "user",
      userId: profile.id,
      _page: 1,
      _per_page: 100,
    },
  });
  const settings = settingsResponse.data.data;

  return {
    profile,
    preferences: {
      emailNotifications:
        profile.notificationPreferences?.email ??
        getSettingValue(
          settings,
          "notifications.email",
          defaultPreferences.emailNotifications,
        ),
      smsNotifications:
        profile.notificationPreferences?.sms ??
        getSettingValue(
          settings,
          "notifications.sms",
          defaultPreferences.smsNotifications,
        ),
      pushNotifications: getSettingValue(
        settings,
        "notifications.push",
        defaultPreferences.pushNotifications,
      ),
      language: getSettingValue(
        settings,
        "preferences.language",
        defaultPreferences.language,
      ),
    },
  };
}

export async function updateCustomerProfile(
  userId: string,
  profile: UserProfileInput,
): Promise<UserProfile> {
  const updated = await updateUserProfile(userId, profile);
  recordAuditEventBestEffort({
    userId, zoneId: updated.zoneId, action: "profile_updated",
    entityType: "User", entityId: userId,
    details: "Customer updated their account profile.",
  });
  return updated;
}

export async function saveCustomerPreferences(
  userId: string,
  preferences: CustomerPreferences,
): Promise<void> {
  const preferenceResponse = await API.patch<User>(
    `/users/${encodeURIComponent(userId)}`,
    {
      notificationPreferences: {
        email: preferences.emailNotifications,
        sms: preferences.smsNotifications,
      },
    },
  );

  const entries: [string, string | boolean][] = [
    ["notifications.push", preferences.pushNotifications],
    ["preferences.language", preferences.language],
  ];

  const existingResponse = await API.get<JsonServerPage<Setting>>("/settings", {
    params: {
      scope: "user",
      userId,
      _page: 1,
      _per_page: 100,
    },
  });

  const existingSettings = existingResponse.data.data;
  await Promise.all(
    entries.map(async ([key, value]) => {
      const existing = existingSettings.find((setting) => setting.key === key);

      if (existing) {
        await API.patch(`/settings/${encodeURIComponent(existing.id)}`, {
          value,
        });
      } else {
        const id = `setting-user-${preferenceResponse.data.id}-${key.replaceAll(".", "-")}`;
        await API.post("/settings", {
          id,
          key,
          value,
          scope: "user",
          userId: preferenceResponse.data.id,
          zoneId: null,
        });
      }
    }),
  );
  recordAuditEventBestEffort({
    userId, action: "preferences_updated", entityType: "Setting", entityId: userId,
    details: "Customer updated notification and language preferences.",
  });
}
