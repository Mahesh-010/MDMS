import { useEffect, useState } from "react";
import { useAuth } from "../../../auth/context/useAuth";
import type { Setting } from "../../../shared/types";
import { PageHeader } from "../../../shared/components/PageHeader";
import { Loader } from "../../../shared/components/Loader";
import { Input } from "../../../shared/components/Input";
import { createAuditLog } from "../../enterprise-admin/services/enterpriseOperationsService";
import {
  getZoneSettings,
  updateZoneSetting,
} from "../services/zoneAdminService";
import type { ZoneSettingsData } from "../services/zoneAdminService";
import "./ZoneAdminPages.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

const DAILY_THRESHOLD_KEY = "alert.dailyUsageThresholdKwh";

export default function ZoneSettingsPage() {
  const [data, setData] = useState<ZoneSettingsData | null>(null);
  const [threshold, setThreshold] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const { user: actor } = useAuth();

  useEffect(() => {
    let active = true;

    getZoneSettings()
      .then((result) => {
        if (!active) return;

        setData(result);

        const thresholdSetting = result.settings.find(
          (setting) => setting.key === DAILY_THRESHOLD_KEY,
        );

        setThreshold(thresholdSetting ? String(thresholdSetting.value) : "");
      })
      .catch(() => {
        if (active) setError("Unable to load zone settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSave() {
    const numericValue = Number(threshold.trim());

    if (!threshold.trim() || !Number.isFinite(numericValue) || numericValue <= 0) {
      setError("Enter a valid daily threshold greater than zero.");
      setSuccess("");
      return;
    }

    const setting = data?.settings.find(
      (item) => item.key === DAILY_THRESHOLD_KEY,
    );

    if (!setting) {
      setError("The daily usage threshold setting was not found.");
      setSuccess("");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const updated: Setting = await updateZoneSetting(
        setting.id,
        numericValue,
      );

      setData((current) =>
        current
          ? {
              ...current,
              settings: current.settings.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : current,
      );

      setThreshold(String(updated.value));
      if (actor) {
        try {
          await createAuditLog({
            userId: actor.id,
            zoneId: updated.zoneId,
            action: "UPDATE_ZONE_SETTING",
            entityType: "Setting",
            entityId: updated.id,
            details: `${updated.key} changed from "${setting.value}" to "${updated.value}".`,
          });
          setSuccess("Zone settings updated and recorded in the audit log.");
        } catch (auditError) {
          console.error("Failed to record zone setting update:", auditError);
          setSuccess("Zone settings updated, but its audit entry could not be saved.");
        }
      } else {
        setSuccess("Zone settings updated.");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save settings. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loader size="large" />;

  const thresholdExists = data?.settings.some(
    (setting) => setting.key === DAILY_THRESHOLD_KEY,
  );

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Zone Settings"
        subtitle="Manage configuration settings for your zone."
      />

      {error && <div className="zone-error-message">{error}</div>}
      {success && <div className="zone-success-message">{success}</div>}

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Zone Information"} /></h2>
            <p><LocalizedText text={"Details of the zone assigned to this administrator."} /></p>
          </div>
        </div>

        <div className="zone-settings-info">
          <div>
            <span><LocalizedText text={"Zone Name"} /></span>
            <strong>{data?.zone.name ?? "—"}</strong>
          </div>
          <div>
            <span><LocalizedText text={"Zone Code"} /></span>
            <strong>{data?.zone.code ?? "—"}</strong>
          </div>
        </div>
      </section>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Alert Configuration"} /></h2>
            <p><LocalizedText text={"Configure the daily consumption alert threshold."} /></p>
          </div>
        </div>

        {thresholdExists ? (
          <div className="zone-setting-field">
            <label htmlFor="daily-threshold"><LocalizedText text={"Daily Usage Threshold (kWh)"} /></label>
            <p><LocalizedText text={"An alert threshold value used for daily usage monitoring."} /></p>

            <Input
              id="daily-threshold"
              label="Daily Usage Threshold (kWh)"
              type="number"
              min="0.01"
              step="0.01"
              required
              error={error}
              hint="An alert threshold value used for daily usage monitoring."
              value={threshold}
              onChange={(event) => {
                setThreshold(event.target.value);
                setError("");
                setSuccess("");
              }}
            />
            {error && <span className="zone-field-error" role="alert">{error}</span>}

            <button
              type="button"
              className="zone-save-button"
              disabled={saving || !thresholdExists}
              onClick={() => void handleSave()}
            >
              {saving ? <LocalizedText text={"Saving..."} /> : <LocalizedText text={"Save Settings"} />}
            </button>
          </div>
        ) : (
          <div className="zone-empty-state">
            <LocalizedText text={"The daily usage threshold setting is not configured for this zone."} /></div>
        )}
      </section>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Available Zone Settings"} /></h2>
            <p><LocalizedText text={"Settings currently stored for this zone."} /></p>
          </div>
        </div>

        <div className="zone-table-wrapper">
          <table className="zone-table">
            <thead>
              <tr>
                <th><LocalizedText text={"Setting"} /></th>
                <th><LocalizedText text={"Value"} /></th>
                <th><LocalizedText text={"Scope"} /></th>
              </tr>
            </thead>
            <tbody>
              {(data?.settings ?? []).map((setting) => (
                <tr key={setting.id}>
                  <td>{setting.key}</td>
                  <td>{String(setting.value)}</td>
                  <td>{setting.scope}</td>
                </tr>
              ))}

              {data?.settings.length === 0 && (
                <tr>
                  <td colSpan={3} className="zone-empty-state">
                    <LocalizedText text={"No zone settings available."} /></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
