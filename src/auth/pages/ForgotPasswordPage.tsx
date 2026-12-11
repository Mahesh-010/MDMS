import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Input } from "../../shared/components/Input";
import { AuthAPI } from "../../services/http";
import type { User } from "../../shared/types";
import { queueMailPreview } from "../services/mailPreview";
import "./AuthFlow.css";
import { LocalizedText } from '../../i18n/LocalizedText'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [formError, setFormError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail) {
      setEmailError("Email is required.");
      return;
    }

    if (!emailPattern.test(trimmedEmail)) {
      setEmailError("Enter a valid email address.");
      return;
    }

    setEmailError("");
    setFormError("");

    try {
      setIsLoading(true);

      const response = await AuthAPI.get<User[]>("/users", {
        params: { email: trimmedEmail },
      });

      const account = response.data.find(
        (user) => user.email.toLowerCase() === trimmedEmail,
      );

      if (account && account.status === "active") {
        const token = crypto.randomUUID();
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        await AuthAPI.patch(`/users/${encodeURIComponent(account.id)}`, {
          resetToken: token,
          resetTokenExpiresAt: expiresAt,
        });

        const actionUrl = `${window.location.origin}/reset-password/${token}`;
        await queueMailPreview({
          to: account.email,
          subject: "Reset your MDMS password",
          body: "Use the link below to choose a new password. This link expires in one hour and can be used once.",
          actionUrl,
        });
      }

      navigate("/check-your-email", { replace: true });
    } catch {
      setFormError(
        "Unable to process your request. Please check whether the API server is running.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="auth-flow-page">
      <section className="auth-flow-card" aria-labelledby="forgot-title">
        <div className="auth-flow-icon" aria-hidden="true">
          M
        </div>
        <p className="auth-flow-eyebrow"><LocalizedText text={"Password recovery"} /></p>
        <h1 id="forgot-title"><LocalizedText text={"Forgot password?"} /></h1>
        <p className="auth-flow-description">
          <LocalizedText text={"Enter your registered email address to continue with password recovery."} /></p>

        <form className="auth-flow-form" noValidate onSubmit={handleSubmit}>
          <Input
            id="recovery-email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            error={emailError}
            required
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError("");
              setFormError("");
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
            {isLoading ? <LocalizedText text={"Sending request..."} /> : <LocalizedText text={"Continue"} />}
          </button>
        </form>

        <Link className="auth-flow-back-link" to="/login">
          <LocalizedText text={"Back to Login"} /></Link>
      </section>
    </main>
  );
}
