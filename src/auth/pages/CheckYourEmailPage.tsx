import { Link } from "react-router-dom";
import "./AuthFlow.css";
import { LocalizedText } from '../../i18n/LocalizedText'

export default function CheckYourEmailPage() {
  return (
    <main className="auth-flow-page">
      <section className="auth-flow-card" aria-labelledby="check-email-title">
        <div className="auth-flow-icon" aria-hidden="true">@</div>
        <p className="auth-flow-eyebrow"><LocalizedText text={"Password recovery"} /></p>
        <h1 id="check-email-title"><LocalizedText text={"Check your email"} /></h1>
        <p className="auth-flow-description">
          <LocalizedText text={"If an account matches that address, you’ll receive a password reset link shortly. The link expires in one hour and can only be used once."} /></p>
        <Link className="auth-flow-secondary" to="/mail-preview">
          <LocalizedText text={"Open local mail preview"} /></Link>
        <Link className="auth-flow-back-link" to="/login">
          <LocalizedText text={"Back to Login"} /></Link>
      </section>
    </main>
  );
}
