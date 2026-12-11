import { useState, type FormEvent } from "react";
import { Input } from "../../../shared/components/Input";
import { Modal } from "../../../shared/components/Modal";
import { Select } from "../../../shared/components/Select";
import type { Meter, User } from "../../../shared/types";
import type { ZoneMeterInput } from "../services/zoneMeterService";
import { LocalizedText } from '../../../i18n/LocalizedText'

interface MeterFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customers: User[];
  meter?: Meter | null;
  onSave: (values: ZoneMeterInput) => Promise<void>;
}

type MeterFormErrors = Partial<Record<keyof ZoneMeterInput, string>>;

const emptyValues: ZoneMeterInput = {
  serialNumber: "",
  ownerId: "",
  tariffCategory: "",
  address: "",
  installedAt: "",
};

function getValues(meter?: Meter | null): ZoneMeterInput {
  return meter
    ? {
        serialNumber: meter.serialNumber,
        ownerId: meter.ownerId,
        tariffCategory: meter.tariffCategory ?? "",
        address: meter.address ?? "",
        installedAt: meter.installedAt,
      }
    : emptyValues;
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

export function MeterFormModal({
  open,
  onOpenChange,
  customers,
  meter = null,
  onSave,
}: MeterFormModalProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={meter ? "Edit meter" : "Add meter"}
      description="Meter records can only be assigned to customers in your zone."
      closeOnBackdrop
    >
      {open && (
        <MeterFormContent
          key={meter?.id ?? "new-meter"}
          customers={customers}
          meter={meter}
          onSave={onSave}
          onCancel={() => onOpenChange(false)}
        />
      )}
    </Modal>
  );
}

function MeterFormContent({
  customers,
  meter,
  onSave,
  onCancel,
}: {
  customers: User[];
  meter: Meter | null;
  onSave: (values: ZoneMeterInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ZoneMeterInput>(() => getValues(meter));
  const [errors, setErrors] = useState<MeterFormErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  function updateValue(field: keyof ZoneMeterInput, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError("");
  }

  function validate(): MeterFormErrors {
    const nextErrors: MeterFormErrors = {};
    if (!values.serialNumber.trim()) {
      nextErrors.serialNumber = "Serial number is required.";
    }
    if (!values.ownerId) {
      nextErrors.ownerId = "Select a customer for this meter.";
    }
    if (!values.tariffCategory.trim()) {
      nextErrors.tariffCategory = "Tariff category is required.";
    }
    if (!values.address.trim()) {
      nextErrors.address = "Address is required.";
    }
    if (!values.installedAt) {
      nextErrors.installedAt = "Installation date is required.";
    } else if (!isValidDate(values.installedAt)) {
      nextErrors.installedAt = "Enter a valid installation date.";
    }
    return nextErrors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      await onSave({
        serialNumber: values.serialNumber.trim(),
        ownerId: values.ownerId,
        tariffCategory: values.tariffCategory.trim(),
        address: values.address.trim(),
        installedAt: values.installedAt,
      });
      onCancel();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save this meter.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      id="zone-meter-form"
      className="zone-meter-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      {formError && (
        <div className="zone-message zone-message--error" role="alert">
          {formError}
        </div>
      )}
      <Input
        id="meter-serial-number"
        label="Serial number"
        value={values.serialNumber}
        required
        error={errors.serialNumber}
        onChange={(event) => updateValue("serialNumber", event.target.value)}
      />
      <Select
        id="meter-owner"
        label="Owner"
        value={values.ownerId}
        required
        placeholder="Select a customer"
        error={errors.ownerId}
        options={customers.map((customer) => ({
          value: customer.id,
          label: `${customer.name} (${customer.id})`,
        }))}
        onChange={(event) => updateValue("ownerId", event.target.value)}
      />
      <Input
        id="meter-tariff-category"
        label="Tariff category"
        value={values.tariffCategory}
        required
        error={errors.tariffCategory}
        onChange={(event) => updateValue("tariffCategory", event.target.value)}
      />
      <Input
        id="meter-address"
        label="Address"
        value={values.address}
        required
        error={errors.address}
        onChange={(event) => updateValue("address", event.target.value)}
      />
      <div className="form-field">
        <label className="form-field-label" htmlFor="meter-installed-date">
          <LocalizedText text={"Installed date"} />{' '}<span aria-hidden="true">*</span>
        </label>
        <input
          id="meter-installed-date"
          className={`form-control${errors.installedAt ? " has-error" : ""}`}
          type="date"
          required
          value={values.installedAt}
          aria-invalid={Boolean(errors.installedAt)}
          aria-describedby={
            errors.installedAt ? "meter-installed-date-error" : undefined
          }
          onChange={(event) => updateValue("installedAt", event.target.value)}
        />
        {errors.installedAt && (
          <p className="form-field-error" id="meter-installed-date-error">
            {errors.installedAt}
          </p>
        )}
      </div>
      <div className="zone-meter-form-actions">
        <button
          type="button"
          className="ui-button ui-button--secondary"
          disabled={saving}
          onClick={onCancel}
        >
          <LocalizedText text={"Cancel"} /></button>
        <button
          type="submit"
          className="ui-button ui-button--primary"
          disabled={saving}
        >
          {saving ? <LocalizedText text={"Saving..."} /> : meter ? <LocalizedText text={"Save changes"} /> : <LocalizedText text={"Add meter"} />}
        </button>
      </div>
    </form>
  );
}
