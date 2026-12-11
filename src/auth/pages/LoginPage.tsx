import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Input } from "../../shared/components/Input";
import { PasswordField } from "../../shared/components/PasswordField";
import { useAuth } from "../context/useAuth";
import "./LoginPage.css";
import { LocalizedText } from '../../i18n/LocalizedText'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const minimumPasswordLength = 8;

interface LoginErrors {
  email?: string;
  password?: string;
}

function getEmailError(email: string): string | undefined {
  if (!email.trim()) return "Email is required.";
  if (!emailPattern.test(email.trim())) return "Enter a valid email address.";
  return undefined;
}

function getPasswordError(password: string): string | undefined {
  if (!password) return "Password is required.";
  if (password.length < minimumPasswordLength) {
    return `Password must be at least ${minimumPasswordLength} characters.`;
  }
  return undefined;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [formError, setFormError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const errors: LoginErrors = {
    email: emailTouched || submitted ? getEmailError(email) : undefined,
    password:
      passwordTouched || submitted ? getPasswordError(password) : undefined,
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    setFormError("");

    const emailError = getEmailError(email);
    const passwordError = getPasswordError(password);

    if (emailError || passwordError) {
      setFormError("Please correct the highlighted fields and try again.");
      return;
    }

    try {
      setIsLoading(true);

      await login({
        email,
        password,
        rememberMe,
      });

      // Get the authenticated user to decide their dashboard.
      const savedSession =
        localStorage.getItem("mdms-session") ??
        sessionStorage.getItem("mdms-session");

      if (!savedSession) {
        throw new Error("Login succeeded, but the session could not be found.");
      }

      const { user } = JSON.parse(savedSession);

      const requestedPath = (
        location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null
      )?.from;
      const redirectTo = requestedPath?.pathname?.startsWith("/")
        ? `${requestedPath.pathname}${requestedPath.search ?? ""}${requestedPath.hash ?? ""}`
        : null;

      if (redirectTo) {
        navigate(redirectTo, { replace: true });
        return;
      }

      if (user.role === "enterprise") {
        navigate("/enterprise/dashboard", { replace: true });
      } else if (user.role === "zoneAdmin") {
        navigate("/zone/dashboard", { replace: true });
      } else {
        navigate("/user/dashboard", { replace: true });
      }
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Unable to sign in. Please try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand-mark" aria-hidden="true">
          M
        </div>
        <p className="login-eyebrow"><LocalizedText text={"Meter Data Management System"} /></p>
        <h1 id="login-title"><LocalizedText text={"Welcome back"} /></h1>
        <p className="login-intro">
          <LocalizedText text={"Sign in to continue to your MDMS workspace."} /></p>

        {searchParams.get("passwordReset") === "1" && (
          <div className="login-inline-message" role="status">
            <LocalizedText text={"Your password was updated. Sign in with your new password."} /></div>
        )}

        <form className="login-form" noValidate onSubmit={handleSubmit}>
          <Input
            id="login-email"
            name="email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            error={errors.email}
            required
            onChange={(event) => {
              setEmail(event.target.value);
              setFormError("");
            }}
            onBlur={() => setEmailTouched(true)}
          />

          <PasswordField
            id="login-password"
            name="password"
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            error={errors.password}
            required
            onChange={(event) => {
              setPassword(event.target.value);
              setFormError("");
            }}
            onBlur={() => setPasswordTouched(true)}
          />

          <Link to="/forgot-password" className="login-forgot-link">
            <LocalizedText text={"Forgot password?"} /></Link>

          <label className="login-remember">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            <span><LocalizedText text={"Remember me"} /></span>
          </label>

          {formError && (
            <div className="login-inline-message is-error" role="alert">
              {formError}
            </div>
          )}

          <button type="submit" className="login-submit" disabled={isLoading}>
            {isLoading ? (
              <LocalizedText text="Signing in..." />
            ) : (
              <LocalizedText text="Sign in" />
            )}
          </button>
        </form>
      </section>
    </main>
  );
}
