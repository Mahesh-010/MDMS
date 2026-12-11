import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/context/useAuth";
import { PageHeader } from "../components/PageHeader";
import { Input } from "../components/Input";
import { Loader } from "../components/Loader";
import { PasswordField } from "../components/PasswordField";
import { Toast } from "../components/Toast";
import {
  changeUserPassword,
  getDemoUser,
  publishProfileName,
  updateUserProfile,
  type UserProfile,
} from "../services/userProfileService";
import "./ProfilePage.css";
import { LocalizedText } from '../../i18n/LocalizedText'

interface ToastMessage {
  variant: "success" | "error";
  title: string;
  message: string;
}

export default function ProfilePage() {
  const { user: actor, updateUser } = useAuth();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [profileErrors, setProfileErrors] = useState<{
    name?: string;
    email?: string;
    phone?: string;
  }>({});
  const [passwordErrors, setPasswordErrors] = useState<{
    current?: string;
    new?: string;
    confirm?: string;
  }>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    let active = true;

    if (!actor) return;

    void getDemoUser(actor.role)
      .then((user) => {
        if (!active) return;
        setProfile(user);
        setName(user.name);
        setEmail(user.email);
        setPhone(user.phone ?? "");
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(
            err instanceof Error
              ? err.message
              : "Unable to load your profile.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [actor]);

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: typeof profileErrors = {};
    if (!name.trim()) errors.name = "Name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (!/^\+?[0-9()\-\s]{7,20}$/.test(phone.trim())) {
      errors.phone = "Enter a valid phone number.";
    }
    setProfileErrors(errors);
    if (Object.keys(errors).length > 0 || !profile) return;

    setSavingProfile(true);
    try {
      const updated = await updateUserProfile(profile.id, {
        name,
        email,
        phone,
      });
      setProfile(updated);
      setName(updated.name);
      setEmail(updated.email);
      setPhone(updated.phone ?? "");
      updateUser({ name: updated.name, email: updated.email });
      publishProfileName(updated.name);
      setToast({
        variant: "success",
        title: "Profile updated",
        message: "Your name, email, and phone number have been saved.",
      });
    } catch (err: unknown) {
      setToast({
        variant: "error",
        title: "Profile update failed",
        message:
          err instanceof Error ? err.message : "Unable to update your profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors: typeof passwordErrors = {};
    if (!currentPassword) errors.current = "Current password is required.";
    if (!newPassword) {
      errors.new = "New password is required.";
    } else if (newPassword.length < 8) {
      errors.new = "New password must be at least 8 characters.";
    }
    if (!confirmPassword) {
      errors.confirm = "Please confirm your new password.";
    } else if (confirmPassword !== newPassword) {
      errors.confirm = "Passwords do not match.";
    }
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0 || !profile) return;

    setSavingPassword(true);
    try {
      await changeUserPassword(profile.id, currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setToast({
        variant: "success",
        title: "Password changed",
        message: "Your new password has been saved.",
      });
    } catch (err: unknown) {
      setToast({
        variant: "error",
        title: "Password change failed",
        message:
          err instanceof Error
            ? err.message
            : "Unable to change your password.",
      });
    } finally {
      setSavingPassword(false);
    }
  }

  if (loading) {
    return (
      <div className="profile-loading">
        <Loader label="Loading your profile..." size="large" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="profile-page">
        <PageHeader title="My Profile" subtitle="Manage your account details." />
        <div className="profile-error" role="alert">
          <p>{loadError ?? "Your profile is unavailable."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page">
      {toast && (
        <Toast
          variant={toast.variant}
          title={toast.title}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      )}
      <PageHeader
        title="My Profile"
        subtitle="Update your contact details and account password."
      />

      <section className="profile-card">
        <div className="profile-card-heading">
          <h2><LocalizedText text={"Personal Information"} /></h2>
          <p><LocalizedText text={"Changes are saved to your signed-in account."} /></p>
        </div>
        <form className="profile-form" onSubmit={handleProfileSave} noValidate>
          <Input
            id="profile-name"
            label="Full name"
            autoComplete="name"
            maxLength={100}
            required
            value={name}
            error={profileErrors.name}
            onChange={(event) => setName(event.target.value)}
          />
          <Input
            id="profile-email"
            label="Email address"
            type="email"
            autoComplete="email"
            maxLength={150}
            required
            value={email}
            error={profileErrors.email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <Input
            id="profile-phone"
            label="Phone number"
            type="tel"
            autoComplete="tel"
            maxLength={20}
            required
            value={phone}
            error={profileErrors.phone}
            onChange={(event) => setPhone(event.target.value)}
          />
          <div className="profile-form-footer">
            <span><LocalizedText text={"Account ID:"} />{' '}{profile.id}</span>
            <button
              className="ui-button ui-button--primary"
              type="submit"
              disabled={savingProfile}
            >
              {savingProfile ? <LocalizedText text={"Saving..."} /> : "Save Profile"}
            </button>
          </div>
        </form>
      </section>

      <section className="profile-card">
        <div className="profile-card-heading">
          <h2><LocalizedText text={"Change Password"} /></h2>
          <p><LocalizedText text={"Verify your current password before choosing a new one."} /></p>
        </div>
        <form
          className="profile-password-form"
          onSubmit={handlePasswordChange}
          noValidate
        >
          <PasswordField
            id="profile-current-password"
            label="Current password"
            autoComplete="current-password"
            required
            value={currentPassword}
            error={passwordErrors.current}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <PasswordField
            id="profile-new-password"
            label="New password"
            autoComplete="new-password"
            hint="At least 8 characters."
            required
            value={newPassword}
            error={passwordErrors.new}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <PasswordField
            id="profile-confirm-password"
            label="Confirm new password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            error={passwordErrors.confirm}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          <div className="profile-form-footer">
            <span><LocalizedText text={"Your password is stored as a salted hash."} /></span>
            <button
              className="ui-button ui-button--primary"
              type="submit"
              disabled={savingPassword}
            >
              {savingPassword ? <LocalizedText text={"Saving..."} /> : <LocalizedText text={"Change Password"} />}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
