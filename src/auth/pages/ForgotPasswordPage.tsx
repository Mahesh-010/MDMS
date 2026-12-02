import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Input } from "../../shared/components/Input";
import API from "../../services/http";
import type { User } from "../../shared/types";
import "./AuthFlow.css";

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

      const response = await API.get<User[]>("/users", {
        params: { email: trimmedEmail },
      });

      const account = response.data.find(
        (user) => user.email.toLowerCase() === trimmedEmail,
      );

      if (!account) {
        setFormError("No account was found with this email address.");
        return;
      }

      const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

      sessionStorage.setItem(
        "mdms-password-reset",
        JSON.stringify({
          userId: account.id,
          token,
        }),
      );

      navigate(`/reset-password/${token}`);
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
        <p className="auth-flow-eyebrow">Password recovery</p>
        <h1 id="forgot-title">Forgot password?</h1>
        <p className="auth-flow-description">
          Enter your registered email address to continue with password
          recovery.
        </p>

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
            {isLoading ? "Checking account..." : "Continue"}
          </button>
        </form>

        <Link className="auth-flow-back-link" to="/login">
          Back to Login
        </Link>
      </section>
    </main>
  );
}
