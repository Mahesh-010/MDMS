import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PasswordField } from "../../shared/components/PasswordField";
import { AuthAPI } from "../../services/http";
import type { User } from "../../shared/types";
import { recordAuditEventBestEffort } from "../../shared/services/auditLogService";
import { hashPassword } from "../../shared/services/passwordService";
import "./AuthFlow.css";
import { LocalizedText } from '../../i18n/LocalizedText'

const minimumPasswordLength = 8;
type ResetAccount = User & {
  resetToken?: string | null;
  resetTokenExpiresAt?: string | null;
};

export default function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [validating, setValidating] = useState(true);
  const [account, setAccount] = useState<ResetAccount | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function validateToken() {
      if (!token) {
        setValidating(false);
        return;
      }
      try {
        const response = await AuthAPI.get<ResetAccount[]>("/users", {
          params: { resetToken: token },
        });
        const found = response.data.find((user) => user.resetToken === token);
        if (
          active &&
          found &&
          found.resetTokenExpiresAt &&
          new Date(found.resetTokenExpiresAt).getTime() > Date.now()
        ) {
          setAccount(found);
        }
      } catch {
        // A missing account or unavailable API both leave the link unusable.
      } finally {
        if (active) setValidating(false);
      }
    }
    void validateToken();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    if (!account || !token) return;
    if (newPassword.length < minimumPasswordLength) {
      setFormError(`Password must be at least ${minimumPasswordLength} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("Passwords do not match.");
      return;
    }

    setIsLoading(true);
    try {
      // Recheck before updating so expired or consumed links cannot be reused.
      const latest = await AuthAPI.get<ResetAccount>(`/users/${encodeURIComponent(account.id)}`);
      if (
        latest.data.resetToken !== token ||
        !latest.data.resetTokenExpiresAt ||
        new Date(latest.data.resetTokenExpiresAt).getTime() <= Date.now()
      ) {
        setAccount(null);
        setFormError("This reset link has expired or has already been used. Request a new link.");
        return;
      }

      const passwordHash = await hashPassword(newPassword);
      await AuthAPI.patch(`/users/${encodeURIComponent(account.id)}`, {
        passwordHash,
        password: "",
        resetToken: null,
        resetTokenExpiresAt: null,
      });
      recordAuditEventBestEffort({
        userId: account.id,
        zoneId: account.zoneId,
        action: "password_reset_completed",
        entityType: "User",
        entityId: account.id,
        details: "Password was reset using a valid recovery link.",
      });
      navigate("/login?passwordReset=1", { replace: true });
    } catch {
      setFormError("Unable to update your password. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  if (validating) {
    return <main className="auth-flow-page"><section className="auth-flow-card"><p><LocalizedText text={"Checking reset link…"} /></p></section></main>;
  }

  if (!account) {
    return (
      <main className="auth-flow-page">
        <section className="auth-flow-card">
          <div className="auth-flow-icon" aria-hidden="true">!</div>
          <p className="auth-flow-eyebrow"><LocalizedText text={"Password recovery"} /></p>
          <h1><LocalizedText text={"Reset link unavailable"} /></h1>
          <p className="auth-flow-description">
            <LocalizedText text={"This link is invalid, expired, or has already been used. Request a new reset link to continue."} /></p>
          <Link className="auth-flow-primary auth-flow-link-button" to="/forgot-password"><LocalizedText text={"Request a new link"} /></Link>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-flow-page">
      <section className="auth-flow-card" aria-labelledby="reset-title">
        <div className="auth-flow-icon" aria-hidden="true">M</div>
        <p className="auth-flow-eyebrow"><LocalizedText text={"Password recovery"} /></p>
        <h1 id="reset-title"><LocalizedText text={"Set a new password"} /></h1>
        <p className="auth-flow-description"><LocalizedText text={"Choose a password with at least"} />{' '}{minimumPasswordLength} <LocalizedText text={"characters."} /></p>
        <form className="auth-flow-form" noValidate onSubmit={handleSubmit}>
          <PasswordField id="new-password" label="New password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
          <PasswordField id="confirm-password" label="Confirm new password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
          {formError && <p className="auth-flow-notice" role="alert">{formError}</p>}
          <button type="submit" className="auth-flow-primary" disabled={isLoading}>
            {isLoading ? <LocalizedText text={"Updating password..."} /> : <LocalizedText text={"Update password"} />}
          </button>
        </form>
        <Link className="auth-flow-back-link" to="/login"><LocalizedText text={"Back to Login"} /></Link>
      </section>
    </main>
  );
}
