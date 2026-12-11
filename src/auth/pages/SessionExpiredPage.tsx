import { Link } from "react-router-dom";
import "../../shared/pages/StatusPage.css";
import { LocalizedText } from '../../i18n/LocalizedText'

export function SessionExpiredPage() {
  return (
    <main className="status-page">
      <div className="status-card">
        <p className="status-code">401</p>
        <h1><LocalizedText text={"Session expired"} /></h1>
        <p className="status-message">
          <LocalizedText text={"Your session has timed out due to inactivity. Please sign in again to continue."} /></p>
        <div className="status-actions">
          <Link to="/login" className="status-primary-link">
            <LocalizedText text={"Sign in again"} /></Link>
        </div>
      </div>
    </main>
  );
}

export default SessionExpiredPage;
