import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { PasswordField } from "../../shared/components/PasswordField";
import API from "../../services/http";
import "./AuthFlow.css";

const minimumPasswordLength = 8;

interface ResetSession {
  userId: string;
  token: string;
}

function getResetSession(): ResetSession | null {
  try {
    const saved = sessionStorage.getItem("mdms-password-reset");
    return saved ? (JSON.parse(saved) as ResetSession) : null;
  } catch {
    return null;
  }
}

export default function ResetPasswordPage() {
  const { token } = useParams();
  const resetSession = getResetSession();
  const isValidToken = Boolean(
    resetSession && token && resetSession.token === token,
  );

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newPasswordError, setNewPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");
  const [formError, setFormError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdated, setIsUpdated] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const passwordError = !newPassword
      ? "New password is required."
      : newPassword.length < minimumPasswordLength
        ? `Password must be at least ${minimumPasswordLength} characters.`
        : "";

    const confirmationError = !confirmPassword
      ? "Please confirm your password."
      : confirmPassword !== newPassword
        ? "Passwords do not match."
        : "";

    setNewPasswordError(passwordError);
    setConfirmPasswordError(confirmationError);
    setFormError("");

    if (passwordError || confirmationError || !resetSession || !isValidToken) {
      return;
    }

    try {
      setIsLoading(true);

      await API.patch(`/users/${resetSession.userId}`, {
        password: newPassword,
      });

      sessionStorage.removeItem("mdms-password-reset");
      setIsUpdated(true);
    } catch {
      setFormError("Unable to update your password. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }

  if (!isValidToken) {
    return (
      <main className="auth-flow-page">
        <section className="auth-flow-card">
          <div className="auth-flow-icon" aria-hidden="true">
            !
          </div>
          <p className="auth-flow-eyebrow">Password recovery</p>
          <h1>Invalid reset link</h1>
          <p className="auth-flow-description">
            This reset link is invalid or the recovery session has expired.
            Please start the password recovery process again.
          </p>
          <Link
            className="auth-flow-primary auth-flow-link-button"
            to="/forgot-password"
          >
            Try again
          </Link>
        </section>
      </main>
    );
  }

  if (isUpdated) {
    return (
      <main className="auth-flow-page">
        <section
          className="auth-flow-card"
          aria-labelledby="reset-success-title"
        >
          <div className="auth-flow-icon is-success" aria-hidden="true">
            ✓
          </div>
          <p className="auth-flow-eyebrow">Password recovery</p>
          <h1 id="reset-success-title">Password updated</h1>
          <p className="auth-flow-description">
            Your password has been updated successfully. You can now sign in
            using your new password.
          </p>
          <Link className="auth-flow-primary auth-flow-link-button" to="/login">
            Go to Login
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-flow-page">
      <section className="auth-flow-card" aria-labelledby="reset-title">
        <div className="auth-flow-icon" aria-hidden="true">
          M
        </div>
        <p className="auth-flow-eyebrow">Password recovery</p>
        <h1 id="reset-title">Set a new password</h1>
        <p className="auth-flow-description">
          Use at least {minimumPasswordLength} characters and enter the same
          password in both fields.
        </p>

        <form className="auth-flow-form" noValidate onSubmit={handleSubmit}>
          <PasswordField
            id="new-password"
            label="New password"
            autoComplete="new-password"
            placeholder="Enter a new password"
            value={newPassword}
            error={newPasswordError}
            hint={`At least ${minimumPasswordLength} characters.`}
            required
            onChange={(event) => {
              setNewPassword(event.target.value);
              setNewPasswordError("");
            }}
          />

          <PasswordField
            id="confirm-password"
            label="Confirm new password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirmPassword}
            error={confirmPasswordError}
            required
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              setConfirmPasswordError("");
            }}
          />

          {formError && (
            <p className="auth-flow-notice" role="alert">
              {formError}
            </p>
          )}

          <button
            type="submit"
            className="auth-flow-primary"
            disabled={isLoading}
          >
            {isLoading ? "Updating password..." : "Update password"}
          </button>
        </form>

        <Link className="auth-flow-back-link" to="/login">
          Back to Login
        </Link>
      </section>
    </main>
  );
}
