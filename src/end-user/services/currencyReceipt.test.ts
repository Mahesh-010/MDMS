import { afterEach, describe, expect, it, vi } from "vitest";
import { formatCurrency, setConfiguredCurrencyCode } from "../../shared/utils/formatCurrency";
import type { Bill, Meter, User, Zone } from "../../shared/types";
import { downloadBillPdf } from "./billPdfService";
import { downloadPaymentReceipt } from "./paymentReceiptService";

const pdfState = vi.hoisted(() => ({ texts: [] as string[], filenames: [] as string[] }));
vi.mock("jspdf", () => ({
  jsPDF: class {
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    line() {}
    addPage() {}
    splitTextToSize(value: string) { return [value]; }
    text(value: string | string[]) { pdfState.texts.push(...(Array.isArray(value) ? value : [value])); }
    save(filename: string) { pdfState.filenames.push(filename); }
  },
}));

const bill: Bill = {
  id: "bill-eur-1", ownerId: "customer-1", meterId: "meter-1", zoneId: "zone-1",
  periodStart: "2026-01-01", periodEnd: "2026-01-31", issuedAt: "2026-02-01",
  dueAt: "2026-02-22", paidAt: "2026-02-05T10:00:00.000Z",
  amount: 120, currency: "EUR", unitsConsumedKwh: 10, status: "paid",
};
const customer: User = {
  id: "customer-1", name: "Customer", email: "customer@example.test", role: "customer",
  zoneId: "zone-1", status: "active", address: { street: "1 Main St", city: "Mangalore", state: "Karnataka", postalCode: "575001", country: "India" },
};
const meter: Meter = {
  id: "meter-1", serialNumber: "M-1", ownerId: customer.id, zoneId: "zone-1",
  status: "active", installedAt: "2026-01-01", latestReadingKwh: 10,
};
const zone: Zone = { id: "zone-1", name: "Mangalore", code: "MNG", status: "active", latitude: 12, longitude: 75 };

describe("historical currency in generated PDFs", () => {
  afterEach(() => vi.restoreAllMocks());

  it("downloads bill PDF with the bill's stored currency", () => {
    setConfiguredCurrencyCode("USD");
    pdfState.texts.length = 0;
    pdfState.filenames.length = 0;

    downloadBillPdf({ bill, customer, meter, zone, billDays: [] });

    expect(pdfState.filenames).toContain("bill-bill-eur-1.pdf");
    expect(pdfState.texts).toContain("Issued: 1 Feb 2026");
    expect(pdfState.texts).toContain("Due: 22 Feb 2026");
    expect(pdfState.texts).toContain("Paid: 5 Feb 2026, 3:30 pm");
    expect(pdfState.texts.some((line) => line.startsWith("Total: ") && line.includes("€"))).toBe(true);
    setConfiguredCurrencyCode("INR");
  });

  it("downloads payment receipt with the original bill currency", () => {
    setConfiguredCurrencyCode("USD");
    pdfState.texts.length = 0;
    pdfState.filenames.length = 0;
    const payment = {
      id: "payment-1", billId: bill.id, userId: customer.id, amount: 120,
      method: "upi" as const, status: "succeeded" as const,
      transactionId: "txn-1", createdAt: "2026-02-05T10:00:00.000Z",
    };

    downloadPaymentReceipt(payment, bill);

    expect(pdfState.filenames).toContain("payment-receipt-txn-1.pdf");
    expect(pdfState.texts).toContain("Billing period: 1 Jan 2026 to 31 Jan 2026");
    expect(pdfState.texts).toContain("Payment date: 5 Feb 2026, 3:30 pm");
    expect(pdfState.texts).toContain(`Amount: ${formatCurrency(120, { currency: "EUR" })}`);
    setConfiguredCurrencyCode("INR");
  });
});
