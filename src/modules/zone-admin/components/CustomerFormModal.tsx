import { useState, type FormEvent } from "react";
import { Input } from "../../../shared/components/Input";
import { Modal } from "../../../shared/components/Modal";
import type { User } from "../../../shared/types";
import type { ZoneCustomerInput } from "../services/zoneUserService";
import { LocalizedText } from '../../../i18n/LocalizedText'

interface CustomerFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer?: User | null;
  onSave: (values: ZoneCustomerInput) => Promise<void>;
}

type CustomerFormErrors = Partial<Record<keyof ZoneCustomerInput, string>>;

export function CustomerFormModal({
  open,
  onOpenChange,
  customer = null,
  onSave,
}: CustomerFormModalProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={customer ? "Edit customer" : "Create customer"}
      description="Customer accounts are assigned to your zone."
      closeOnBackdrop
    >
      {open && (
        <CustomerFormContent
          key={customer?.id ?? "new-customer"}
          customer={customer}
          onSave={onSave}
          onCancel={() => onOpenChange(false)}
        />
      )}
    </Modal>
  );
}

function CustomerFormContent({
  customer,
  onSave,
  onCancel,
}: {
  customer: User | null;
  onSave: (values: ZoneCustomerInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<ZoneCustomerInput>(() => ({
    name: customer?.name ?? "",
    email: customer?.email ?? "",
    phone: customer?.phone ?? "",
  }));
  const [errors, setErrors] = useState<CustomerFormErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  function updateValue(field: keyof ZoneCustomerInput, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setFormError("");
  }

  function validate(): CustomerFormErrors {
    const nextErrors: CustomerFormErrors = {};
    if (!values.name.trim()) nextErrors.name = "Name is required.";
    if (!values.email.trim()) {
      nextErrors.email = "Email is required.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!values.phone.trim()) {
      nextErrors.phone = "Phone number is required.";
    } else if (!/^\+?[0-9()\-\s]{7,20}$/.test(values.phone.trim())) {
      nextErrors.phone = "Enter a valid phone number.";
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
        name: values.name.trim(),
        email: values.email.trim(),
        phone: values.phone.trim(),
      });
      onCancel();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unable to save this customer.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="zone-customer-form"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      {formError && (
        <div className="zone-message zone-message--error" role="alert">
          {formError}
        </div>
      )}
      <Input
        id="customer-name"
        label="Name"
        value={values.name}
        required
        maxLength={100}
        error={errors.name}
        onChange={(event) => updateValue("name", event.target.value)}
      />
      <Input
        id="customer-email"
        label="Email"
        type="email"
        value={values.email}
        required
        maxLength={150}
        error={errors.email}
        onChange={(event) => updateValue("email", event.target.value)}
      />
      <Input
        id="customer-phone"
        label="Phone"
        type="tel"
        value={values.phone}
        required
        maxLength={20}
        error={errors.phone}
        onChange={(event) => updateValue("phone", event.target.value)}
      />
      {customer && (
        <p className="zone-customer-zone-note">
          <LocalizedText text={"Zone assignment cannot be changed here."} /></p>
      )}
      <div className="zone-customer-form-actions">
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
          {saving ? <LocalizedText text={"Saving..."} /> : customer ? <LocalizedText text={"Save changes"} /> : <LocalizedText text={"Create customer"} />}
        </button>
      </div>
    </form>
  );
}
