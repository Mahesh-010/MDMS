import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { clearMailPreviewMessages, getMailPreviewMessages } from "../services/mailPreview";
import type { MailPreviewMessage } from "../services/mailPreview";
import "./AuthFlow.css";

export default function MailPreviewPage() {
  const [messages, setMessages] = useState<MailPreviewMessage[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void getMailPreviewMessages().then(setMessages).catch(() => setError("Unable to load mail preview. Make sure JSON Server is running."));
  }, []);

  return (
    <main className="auth-flow-page">
      <section className="auth-flow-card" aria-labelledby="mail-preview-title">
        <p className="auth-flow-eyebrow">Development only</p>
        <h1 id="mail-preview-title">Local mail preview</h1>
        <p className="auth-flow-description">
          Messages are stored in the JSON Server database for development. No email is sent.
        </p>
        {error && <p className="auth-flow-notice" role="alert">{error}</p>}
        {messages.length === 0 ? (
          <p className="auth-flow-description">There are no preview messages.</p>
        ) : (
          <div className="auth-mail-list">
            {messages.map((message) => (
              <article className="auth-mail-item" key={message.id}>
                <p><strong>To:</strong> {message.to}</p>
                <p><strong>Subject:</strong> {message.subject}</p>
                <p>{message.body}</p>
                {message.actionUrl && (
                  <a className="auth-flow-primary auth-flow-link-button" href={message.actionUrl}>
                    {message.subject.toLowerCase().includes("reset") ? "Reset password" : "Open account details"}
                  </a>
                )}
              </article>
            ))}
          </div>
        )}
        {messages.length > 0 && (
          <button
            className="auth-flow-secondary"
            type="button"
            onClick={() => {
              void clearMailPreviewMessages().then(() => setMessages([])).catch(() => setError("Unable to clear preview messages."));
            }}
          >
            Clear preview messages
          </button>
        )}
        <Link className="auth-flow-back-link" to="/login">Back to Login</Link>
      </section>
    </main>
  );
}
