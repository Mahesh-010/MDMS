import API from "../../services/http";
import type { IndianAddress, User, UserRole } from "../types";
import { hashPassword, verifyPassword } from "./passwordService";

interface JsonServerPage<T> {
  pages: number;
  data: T[];
}

export type UserProfile = Omit<User, "passwordHash">;

export interface UserProfileInput {
  name: string;
  email: string;
  phone: string;
  address?: IndianAddress;
}

type ValidatedProfileInput = Omit<UserProfileInput, "address"> &
  Pick<Partial<UserProfileInput>, "address">;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+?[0-9()\-\s]{7,20}$/;

function withoutPasswordHash(user: User): UserProfile {
  const profile = { ...user };
  delete profile.passwordHash;
  return profile;
}

export async function getDemoUser(role: UserRole): Promise<UserProfile> {
  let savedSession: string | null;
  try {
    savedSession =
      localStorage.getItem("mdms-session") ??
      sessionStorage.getItem("mdms-session");
  } catch {
    throw new Error("Unable to read the signed-in session.");
  }
  if (!savedSession) {
    throw new Error("A signed-in account is required.");
  }

  let session: { user?: { id?: string; role?: UserRole } };
  try {
    session = JSON.parse(savedSession) as {
      user?: { id?: string; role?: UserRole };
    };
  } catch {
    throw new Error("The signed-in session is invalid. Please sign in again.");
  }

  if (!session.user?.id || session.user.role !== role) {
    throw new Error(`A signed-in ${role} account is required.`);
  }

  const response = await API.get<User>(
    `/users/${encodeURIComponent(session.user.id)}`,
  );
  const user = response.data;
  if (user.role !== role || user.status !== "active") {
    throw new Error("The signed-in account is no longer active.");
  }

  return withoutPasswordHash(user);
}

function validateProfile(input: UserProfileInput): ValidatedProfileInput {
  const normalized = {
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
  };

  if (!normalized.name) throw new Error("Name is required.");
  if (normalized.name.length > 100) {
    throw new Error("Name must be 100 characters or fewer.");
  }
  if (!normalized.email || !emailPattern.test(normalized.email)) {
    throw new Error("Enter a valid email address.");
  }
  if (normalized.email.length > 150) {
    throw new Error("Email must be 150 characters or fewer.");
  }
  if (!normalized.phone || !phonePattern.test(normalized.phone)) {
    throw new Error("Enter a valid phone number.");
  }

  return { ...normalized, ...(input.address ? { address: input.address } : {}) };
}

async function ensureUniqueEmail(email: string, userId: string): Promise<void> {
  const firstPage = await API.get<JsonServerPage<User>>("/users", {
    params: {
      _page: 1,
      _per_page: 100,
    },
  });
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.data.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<User>>("/users", {
        params: {
          _page: index + 2,
          _per_page: 100,
        },
      }),
    ),
  );
  const users = [
    ...firstPage.data.data,
    ...remainingPages.flatMap((response) => response.data.data),
  ];
  const duplicate = users.find(
    (user) =>
      user.id !== userId &&
      user.email.trim().toLowerCase() === email.toLowerCase(),
  );

  if (duplicate) {
    throw new Error("An account with this email address already exists.");
  }
}

export async function updateUserProfile(
  userId: string,
  input: UserProfileInput,
): Promise<UserProfile> {
  const values = validateProfile(input);
  await ensureUniqueEmail(values.email, userId);

  const response = await API.patch<User>(
    `/users/${encodeURIComponent(userId)}`,
    values,
  );

  return withoutPasswordHash(response.data);
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!currentPassword) {
    throw new Error("Current password is required.");
  }
  if (newPassword.length < 8) {
    throw new Error("New password must be at least 8 characters.");
  }

  const response = await API.get<User & { password?: string }>(
    `/users/${encodeURIComponent(userId)}`,
  );
  const currentHash = response.data.passwordHash;
  const verified = currentHash
    ? await verifyPassword(currentPassword, currentHash)
    : response.data.password === currentPassword;
  if (!verified) {
    throw new Error("Current password is incorrect.");
  }

  const passwordHash = await hashPassword(newPassword);
  await API.patch<User>(`/users/${encodeURIComponent(userId)}`, {
    passwordHash,
    password: "",
  });
}

export function publishProfileName(name: string): void {
  window.dispatchEvent(
    new CustomEvent<string>("mdms:profile-name-updated", { detail: name }),
  );
}
