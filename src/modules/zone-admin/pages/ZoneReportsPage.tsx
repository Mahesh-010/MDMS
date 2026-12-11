import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { Bill, Meter } from "../../../shared/types";
import {
  calculateZoneMeterConsumptionSeries,
  sumConsumptionSeries,
} from "../../../shared/services/consumptionAnalytics";
import { PageHeader } from "../../../shared/components/PageHeader";
import { formatCurrency } from "../../../shared/utils/formatCurrency";
import { formatDate } from "../../../shared/utils/formatDate";
import { StatCard } from "../../../shared/components/StatCard";
import { Loader } from "../../../shared/components/Loader";
import { getZoneReportData } from "../services/zoneAdminService";
import type { ZoneReportData } from "../services/zoneAdminService";
import "./ZoneAdminPages.css";
import { LocalizedText } from '../../../i18n/LocalizedText'

const chartColors = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#9333ea",
  "#d97706",
  "#0891b2",
  "#db2777",
  "#4f46e5",
];
const EMPTY_BILLS: Bill[] = [];

interface ChartRow {
  periodStart: string;
  label: string;
  [meterId: string]: number | string;
}

interface ConsumptionTrendChartProps {
  data: ChartRow[];
  meters: Meter[];
}

const ConsumptionTrendChart = lazy(async () => {
  const {
    CartesianGrid,
    Legend,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
  } = await import("recharts");

  function TrendChart({ data, meters }: ConsumptionTrendChartProps) {
    return (
      <div className="zone-report-chart" aria-label="Consumption trend chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 20, bottom: 5, left: 5 }}>
            <CartesianGrid stroke="var(--color-border)" strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
              minTickGap={24}
            />
            <YAxis
              tick={{ fill: "var(--color-text-muted)", fontSize: 11 }}
              width={55}
            />
            <Tooltip
              formatter={(value, name) => [
                `${formatNumber(Number(value))} kWh`,
                meters.find((meter) => meter.id === name)?.serialNumber ?? String(name),
              ]}
              labelFormatter={(label) => formatDate(String(label))}
            />
            <Legend
              formatter={(value) =>
                meters.find((meter) => meter.id === value)?.serialNumber ?? value
              }
            />
            {meters.map((meter, index) => (
              <Line
                key={meter.id}
                type="monotone"
                dataKey={meter.id}
                name={meter.id}
                stroke={chartColors[index % chartColors.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return { default: TrendChart };
});

function formatNumber(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(amount);
}

function defaultDateRange(data: ZoneReportData): { start: string; end: string } {
  const end =
    data.dailyReadings.reduce(
      (latest, point) =>
        point.periodStart > latest ? point.periodStart : latest,
      "",
    ) || new Date().toISOString().slice(0, 10);
  const endDate = new Date(`${end}T00:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() - 29);
  return { start: endDate.toISOString().slice(0, 10), end };
}

function escapeCsv(value: string | number): string {
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadCsv(
  data: ZoneReportData,
  startDate: string,
  endDate: string,
  points: ReturnType<typeof calculateZoneMeterConsumptionSeries>,
  selectedMeters: Meter[],
): void {
  const summaryByMeter = new Map<string, number>();
  for (const point of points) {
    summaryByMeter.set(
      point.meterId,
      (summaryByMeter.get(point.meterId) ?? 0) + point.unitsKwh,
    );
  }
  const rows: (string | number)[][] = [
    ["Zone consumption report", data.zone.name],
    ["Period", `${formatDate(startDate)} to ${formatDate(endDate)}`],
    [],
    ["Meter ID", "Serial number", "Customer", "Total consumption (kWh)"],
    ...selectedMeters.map((meter) => [
      meter.id,
      meter.serialNumber,
      data.customers.find((customer) => customer.id === meter.ownerId)?.name ??
        "Unknown customer",
      Number((summaryByMeter.get(meter.id) ?? 0).toFixed(2)),
    ]),
    [],
    ["Date", "Meter ID", "Serial number", "Consumption (kWh)"],
    ...points.map((point) => [
      formatDate(point.periodStart),
      point.meterId,
      selectedMeters.find((meter) => meter.id === point.meterId)
        ?.serialNumber ?? point.meterId,
      point.unitsKwh,
    ]),
  ];
  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `zone-${data.zone.code}-consumption-${startDate}-to-${endDate}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadPdf(
  data: ZoneReportData,
  startDate: string,
  endDate: string,
  points: ReturnType<typeof calculateZoneMeterConsumptionSeries>,
  selectedMeters: Meter[],
): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  const totals = new Map<string, number>();
  for (const point of points) {
    totals.set(point.meterId, (totals.get(point.meterId) ?? 0) + point.unitsKwh);
  }
  let y = 18;
  const ensureSpace = (height: number) => {
    if (y + height > 280) {
      pdf.addPage();
      y = 18;
    }
  };

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(18);
  pdf.text("Zone Consumption Report", 15, y);
  y += 9;
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10);
  pdf.text(`Zone: ${data.zone.name} (${data.zone.code})`, 15, y);
  y += 6;
  pdf.text(`Period: ${formatDate(startDate)} to ${formatDate(endDate)}`, 15, y);
  y += 10;

  pdf.setFont("helvetica", "bold");
  pdf.text("Consumption summary", 15, y);
  y += 7;
  pdf.setFont("helvetica", "normal");
  for (const meter of selectedMeters) {
    ensureSpace(7);
    const owner =
      data.customers.find((customer) => customer.id === meter.ownerId)?.name ??
      "Unknown customer";
    pdf.text(
      `${meter.serialNumber} - ${owner}: ${formatNumber(totals.get(meter.id) ?? 0)} kWh`,
      15,
      y,
    );
    y += 6;
  }

  y += 5;
  pdf.setFont("helvetica", "bold");
  pdf.text("Daily readings", 15, y);
  y += 7;
  pdf.setFontSize(9);
  pdf.text("Date", 15, y);
  pdf.text("Meter", 60, y);
  pdf.text("Consumption (kWh)", 190, y, { align: "right" });
  y += 2;
  pdf.line(15, y, 195, y);
  y += 6;
  pdf.setFont("helvetica", "normal");
  for (const point of points) {
    ensureSpace(7);
    const serial =
      selectedMeters.find((meter) => meter.id === point.meterId)?.serialNumber ??
      point.meterId;
    pdf.text(formatDate(point.periodStart), 15, y);
    pdf.text(serial.slice(0, 30), 60, y);
    pdf.text(formatNumber(point.unitsKwh), 190, y, { align: "right" });
    y += 6;
  }

  pdf.save(
    `zone-${data.zone.code}-consumption-${startDate}-to-${endDate}.pdf`,
  );
}

export default function ZoneReportsPage() {
  const [data, setData] = useState<ZoneReportData | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedMeterIds, setSelectedMeterIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getZoneReportData()
      .then((result) => {
        if (!active) return;
        setData(result);
        const range = defaultDateRange(result);
        setStartDate(range.start);
        setEndDate(range.end);
        setSelectedMeterIds([
          ...new Set(result.dailyReadings.map((reading) => reading.meterId)),
        ]);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load zone reports.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const bills = data?.bills ?? EMPTY_BILLS;
  const billingSummary = useMemo(() => {
    const paid = bills.filter((bill) => bill.status === "paid");
    const pending = bills.filter((bill) => bill.status === "pending");
    const overdue = bills.filter((bill) => bill.status === "overdue");

    return {
      totalBilled: bills.reduce((sum, bill) => sum + bill.amount, 0),
      collected: paid.reduce((sum, bill) => sum + bill.amount, 0),
      pending: pending.reduce((sum, bill) => sum + bill.amount, 0),
      overdue: overdue.reduce((sum, bill) => sum + bill.amount, 0),
      paidCount: paid.length,
      pendingCount: pending.length,
      overdueCount: overdue.length,
    };
  }, [bills]);

  const selectedMeters = useMemo(
    () =>
      (data?.meters ?? []).filter((meter) =>
        selectedMeterIds.includes(meter.id),
      ),
    [data?.meters, selectedMeterIds],
  );

  const rangeError =
    startDate && endDate && startDate > endDate
      ? "Start date must be on or before end date."
      : "";

  const consumption = useMemo(() => {
    if (!data || !startDate || !endDate || rangeError) return [];
    return calculateZoneMeterConsumptionSeries(
      data.dailyReadings,
      data.zone.id,
      startDate,
      endDate,
      selectedMeterIds,
    );
  }, [data, startDate, endDate, selectedMeterIds, rangeError]);

  const chartData = useMemo(() => {
    const grouped = new Map<string, ChartRow>();
    for (const point of consumption) {
      let row = grouped.get(point.periodStart);
      if (!row) {
        row = { periodStart: point.periodStart, label: point.label };
        grouped.set(point.periodStart, row);
      }
      row[point.meterId] = point.unitsKwh;
    }
    return [...grouped.values()];
  }, [consumption]);

  const summaryRows = useMemo(
    () =>
      selectedMeters.map((meter) => {
        const meterReadings = consumption.filter(
          (point) => point.meterId === meter.id,
        );
        return {
          meter,
          customerName:
            data?.customers.find((customer) => customer.id === meter.ownerId)
              ?.name ?? "Unknown customer",
          units: sumConsumptionSeries(meterReadings),
          daysRecorded: meterReadings.filter((point) => point.unitsKwh > 0)
            .length,
        };
      }),
    [consumption, data?.customers, selectedMeters],
  );

  const totalUnits = sumConsumptionSeries(consumption);
  const canExport =
    Boolean(data && selectedMeters.length && startDate && endDate) &&
    !rangeError;

  async function handlePdfDownload() {
    if (!data) return;
    try {
      await downloadPdf(data, startDate, endDate, consumption, selectedMeters);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Unable to generate the PDF report: ${err.message}`
          : "Unable to generate the PDF report.",
      );
    }
  }

  if (loading) return <Loader size="large" />;

  return (
    <div className="zone-admin-page">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Review consumption and billing performance for your zone."
      />

      {error && <div className="zone-error-message" role="alert">{error}</div>}

      {data && (
        <div className="zone-report-context">
          <strong>{data.zone.name}</strong>
          <span><LocalizedText text={"Zone code:"} />{' '}{data.zone.code}</span>
          <span>{data.customers.length} <LocalizedText text={"customers"} /></span>
        </div>
      )}

      <div className="zone-stats-grid">
        <StatCard
          label="Total Billed"
          value={formatCurrency(billingSummary.totalBilled)}
          hint="Across all available bills"
        />
        <StatCard
          label="Amount Collected"
          value={formatCurrency(billingSummary.collected)}
          hint={`${billingSummary.paidCount} paid bills`}
        />
        <StatCard
          label="Pending Amount"
          value={formatCurrency(billingSummary.pending)}
          hint={`${billingSummary.pendingCount} pending bills`}
        />
        <StatCard
          label="Overdue Amount"
          value={formatCurrency(billingSummary.overdue)}
          hint={`${billingSummary.overdueCount} overdue bills`}
        />
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Consumption report"} /></h2>
            <p><LocalizedText text={"Choose an inclusive date range and one or more zone meters."} /></p>
          </div>
          <div className="zone-report-export-actions">
            <button
              className="ui-button ui-button--secondary"
              type="button"
              disabled={!canExport}
              onClick={() =>
                data &&
                downloadCsv(data, startDate, endDate, consumption, selectedMeters)
              }
            >
              <LocalizedText text={"Download CSV"} /></button>
            <button
              className="ui-button ui-button--primary"
              type="button"
              disabled={!canExport}
              onClick={() => void handlePdfDownload()}
            >
              <LocalizedText text={"Download PDF"} /></button>
          </div>
        </div>

        <div className="zone-report-controls">
          <label>
            <LocalizedText text={"From"} /><input
              aria-label="Report start date"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>
          <label>
            <LocalizedText text={"To"} /><input
              aria-label="Report end date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
          <fieldset className="zone-report-meter-select">
            <legend><LocalizedText text={"Meters"} /></legend>
            <div className="zone-report-meter-options">
              {(data?.meters ?? []).map((meter) => {
                const customerName =
                  data?.customers.find(
                    (customer) => customer.id === meter.ownerId,
                  )?.name ?? "Unknown customer";
                return (
                  <label key={meter.id}>
                    <input
                      type="checkbox"
                      checked={selectedMeterIds.includes(meter.id)}
                      onChange={(event) =>
                        setSelectedMeterIds((current) =>
                          event.target.checked
                            ? [...current, meter.id]
                            : current.filter((id) => id !== meter.id),
                        )
                      }
                    />
                    <span>{meter.serialNumber} · {customerName}</span>
                  </label>
                );
              })}
            </div>
            <div className="zone-report-meter-actions">
              <button
                type="button"
                onClick={() =>
                  setSelectedMeterIds((current) => [
                    ...new Set([...current, ...(data?.meters ?? []).map((meter) => meter.id)]),
                  ])
                }
              >
                <LocalizedText text={"Select all"} /></button>
              <button type="button" onClick={() => setSelectedMeterIds([])}>
                <LocalizedText text={"Clear"} /></button>
            </div>
          </fieldset>
        </div>

        {rangeError && <p className="zone-error-message" role="alert">{rangeError}</p>}

        <div className="zone-report-consumption-summary">
          <strong>{formatNumber(totalUnits)} kWh</strong>
          <span>
            <LocalizedText text={"Total consumption ·"} />{' '}{formatDate(startDate)} – {formatDate(endDate)}
          </span>
        </div>

        {selectedMeters.length ? (
          <Suspense fallback={<Loader size="large" />}>
            <ConsumptionTrendChart data={chartData} meters={selectedMeters} />
          </Suspense>
        ) : (
          <div className="zone-empty-state">
            <LocalizedText text={"Select at least one meter to display consumption."} /></div>
        )}

        <div className="zone-table-wrapper">
          <table className="zone-table">
            <thead>
              <tr>
                <th><LocalizedText text={"Meter"} /></th>
                <th><LocalizedText text={"Customer"} /></th>
                <th><LocalizedText text={"Days recorded"} /></th>
                <th><LocalizedText text={"Total consumption (kWh)"} /></th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map((row) => (
                <tr key={row.meter.id}>
                  <td>{row.meter.serialNumber}</td>
                  <td>{row.customerName}</td>
                  <td>{row.daysRecorded}</td>
                  <td>{formatNumber(row.units)}</td>
                </tr>
              ))}
              {!summaryRows.length && (
                <tr>
                  <td colSpan={4} className="zone-empty-state">
                    <LocalizedText text={"No meters selected."} /></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="zone-report-grid">
        <section className="zone-panel">
          <div className="zone-panel-header">
            <div>
              <h2><LocalizedText text={"Billing Overview"} /></h2>
              <p><LocalizedText text={"Breakdown by bill status."} /></p>
            </div>
          </div>

          {[
            {
              label: "Paid",
              count: billingSummary.paidCount,
              amount: billingSummary.collected,
              className: "paid",
            },
            {
              label: "Pending",
              count: billingSummary.pendingCount,
              amount: billingSummary.pending,
              className: "pending",
            },
            {
              label: "Overdue",
              count: billingSummary.overdueCount,
              amount: billingSummary.overdue,
              className: "overdue",
            },
          ].map((item) => (
            <div className="zone-report-metric" key={item.label}>
              <div className="zone-report-metric-heading">
                <span>{item.label}</span>
                <strong>{formatCurrency(item.amount)}</strong>
              </div>
              <div className="zone-report-track">
                <div
                  className={`zone-report-fill ${item.className}`}
                  style={{
                    width: `${billingSummary.totalBilled > 0 ? (item.amount / billingSummary.totalBilled) * 100 : 0}%`,
                  }}
                />
              </div>
              <small>{item.count} <LocalizedText text={"bills"} /></small>
            </div>
          ))}
        </section>

        <section className="zone-panel">
          <div className="zone-panel-header">
            <div>
              <h2><LocalizedText text={"Zone Summary"} /></h2>
              <p><LocalizedText text={"Billing totals for this zone."} /></p>
            </div>
          </div>
          <div className="zone-report-detail">
            <span><LocalizedText text={"Total bills"} /></span>
            <strong>{bills.length}</strong>
          </div>
          <div className="zone-report-detail">
            <span><LocalizedText text={"Total customers"} /></span>
            <strong>{data?.customers.length ?? 0}</strong>
          </div>
          <div className="zone-report-detail">
            <span><LocalizedText text={"Average bill amount"} /></span>
            <strong>
              {formatCurrency(bills.length ? billingSummary.totalBilled / bills.length : 0)}
            </strong>
          </div>
        </section>
      </div>

      <section className="zone-panel">
        <div className="zone-panel-header">
          <div>
            <h2><LocalizedText text={"Recent Billing Records"} /></h2>
            <p><LocalizedText text={"Latest bills generated for customers in this zone."} /></p>
          </div>
        </div>

        <div className="zone-table-wrapper">
          <table className="zone-table">
            <thead>
              <tr>
                <th><LocalizedText text={"Bill ID"} /></th>
                <th><LocalizedText text={"Customer ID"} /></th>
                <th><LocalizedText text={"Units (kWh)"} /></th>
                <th><LocalizedText text={"Amount"} /></th>
                <th><LocalizedText text={"Due Date"} /></th>
                <th><LocalizedText text={"Status"} /></th>
              </tr>
            </thead>
            <tbody>
              {[...bills]
                .sort(
                  (a: Bill, b: Bill) =>
                    new Date(b.issuedAt).getTime() -
                    new Date(a.issuedAt).getTime(),
                )
                .slice(0, 15)
                .map((bill) => (
                  <tr key={bill.id}>
                    <td>{bill.id}</td>
                    <td>{bill.ownerId}</td>
                    <td>{bill.unitsConsumedKwh.toLocaleString("en-IN")}</td>
                    <td>{formatCurrency(bill.amount, { currency: bill.currency })}</td>
                    <td>{formatDate(bill.dueAt)}</td>
                    <td>
                      <span className={`zone-status-badge ${bill.status}`}>
                        {bill.status}
                      </span>
                    </td>
                  </tr>
                ))}

              {bills.length === 0 && (
                <tr>
                  <td colSpan={6} className="zone-empty-state">
                    <LocalizedText text={"No billing records available."} /></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
