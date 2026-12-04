import { Link } from "react-router-dom";
import "./AuthFlow.css";

export default function CheckYourEmailPage() {
  return (
    <main className="auth-flow-page">
      <section className="auth-flow-card" aria-labelledby="check-email-title">
        <div className="auth-flow-icon" aria-hidden="true">@</div>
        <p className="auth-flow-eyebrow">Password recovery</p>
        <h1 id="check-email-title">Check your email</h1>
        <p className="auth-flow-description">
          If an account matches that address, you’ll receive a password reset
          link shortly. The link expires in one hour and can only be used once.
        </p>
        <Link className="auth-flow-secondary" to="/mail-preview">
          Open local mail preview
        </Link>
        <Link className="auth-flow-back-link" to="/login">
          Back to Login
        </Link>
      </section>
    </main>
  );
}
