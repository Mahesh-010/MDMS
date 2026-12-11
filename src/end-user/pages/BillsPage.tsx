import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PageHeader } from "../../shared/components/PageHeader";
import { StatCard } from "../../shared/components/StatCard";
import { StatusBadge } from "../../shared/components/StatusBadge";
import { Pagination } from "../../shared/components/Pagination";
import { Loader } from "../../shared/components/Loader";
import { EmptyState } from "../../shared/components/EmptyState";
import { formatCurrency } from "../../shared/utils/formatCurrency";
import { formatDate, formatDateTime } from "../../shared/utils/formatDate";
import {
  getCustomerBills,
  type BillSortOrder,
} from "../services/billsService";
import type { Bill, BillStatus } from "../../shared/types";
import type { Payment } from "../../shared/types";
import { getCustomerPaymentHistory } from "../services/paymentService";
import "./BillsPage.css";
import { LocalizedText } from '../../i18n/LocalizedText'

type StatusFilter = "all" | BillStatus;

const PAGE_SIZE = 8;
const PAYMENT_PAGE_SIZE = 8;

const EMPTY_SUMMARY = {
  total: 0,
  paid: 0,
  pending: 0,
  overdue: 0,
  outstanding: 0,
};

function getStatusLabel(status: BillStatus): "Paid" | "Pending" | "Overdue" {
  if (status === "paid") return "Paid";
  if (status === "pending") return "Pending";
  return "Overdue";
}

function parsePage(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

function parseStatus(value: string | null): StatusFilter {
  return value === "paid" || value === "pending" || value === "overdue"
    ? value
    : "all";
}

function parseSort(value: string | null): BillSortOrder {
  return value === "oldest" ? "oldest" : "newest";
}

export default function BillsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearch = searchParams.get("search") ?? "";
  const currentPage = parsePage(searchParams.get("page"));
  const statusFilter = parseStatus(searchParams.get("status"));
  const sortOrder = parseSort(searchParams.get("sort"));
  const [bills, setBills] = useState<Bill[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [activeTab, setActiveTab] = useState<"bills" | "payments">("bills");
  const [payments, setPayments] = useState<Payment[]>([]);
  const [paymentPage, setPaymentPage] = useState(1);
  const [paymentTotal, setPaymentTotal] = useState(0);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentReloadToken, setPaymentReloadToken] = useState(0);

  const billCurrencyById = useMemo(
    () => new Map(bills.map((bill) => [bill.id, bill.currency])),
    [bills]
  );

  const updateQuery = useCallback(
    (updates: Record<string, string | null>, replace = false) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(updates)) {
            if (value === null) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace },
      );
      setLoading(true);
      setError(null);
    },
    [setSearchParams],
  );

  useEffect(() => {
    let active = true;

    void Promise.resolve()
      .then(() => {
        if (!active) return undefined;
        setLoading(true);
        setError(null);
        return getCustomerBills({
          search: urlSearch,
          status: statusFilter,
          sort: sortOrder,
          page: currentPage,
          pageSize: PAGE_SIZE,
        });
      })
      .then((response) => {
        if (!active || !response) return;
        setBills(response.bills);
        setCustomerName(response.customerName);
        setSummary(response.summary);
        setTotalItems(response.totalItems);
        setHasLoaded(true);
        if (
          (response.totalPages === 0 && currentPage !== 1) ||
          (response.totalPages > 0 && currentPage > response.totalPages)
        ) {
          updateQuery({ page: response.totalPages > 0 ? String(response.totalPages) : "1" });
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load billing information.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [urlSearch, statusFilter, sortOrder, currentPage, reloadToken, updateQuery]);

  useEffect(() => {
    if (activeTab !== "payments") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      setPaymentLoading(true);
      setPaymentError(null);
      return getCustomerPaymentHistory(paymentPage, PAYMENT_PAGE_SIZE)
        .then((response) => {
          if (!active) return;
          setPayments(response.payments);
          setPaymentTotal(response.totalItems);
        })
        .catch((err: unknown) => {
          if (active) {
            setPaymentError(
              err instanceof Error
                ? err.message
                : "Unable to load payment history.",
            );
          }
        })
        .finally(() => {
          if (active) setPaymentLoading(false);
        });
    });

    return () => {
      active = false;
    };
  }, [activeTab, paymentPage, paymentReloadToken]);

  function handleStatusChange(value: StatusFilter) {
    updateQuery({ status: value === "all" ? null : value, page: "1" });
  }

  function handleSortChange(value: BillSortOrder) {
    updateQuery({ sort: value === "newest" ? null : value, page: "1" });
  }

  function handlePageChange(page: number) {
    updateQuery({ page: String(page) });
  }

  function retry() {
    setLoading(true);
    setError(null);
    setReloadToken((token) => token + 1);
  }

  if (loading && !hasLoaded) {
    return (
      <div className="bills-loading">
        <Loader label="Loading bills and payments..." size="large" />
      </div>
    );
  }

  if (error && !hasLoaded) {
    return (
      <div className="bills-page">
        <PageHeader
          title="Bills & Payments"
          subtitle="View your electricity bills and payment history."
        />
        <div className="bills-error" role="alert">
          <h2><LocalizedText text={"Unable to load bills"} /></h2>
          <p>{error}</p>
          <button
            className="ui-button ui-button--primary"
            type="button"
            onClick={retry}
          >
            <LocalizedText text={"Try again"} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="bills-page">
      <PageHeader
        title="Bills & Payments"
        subtitle={`View and track your electricity bills${customerName ? `, ${customerName}` : ""}.`}
      />

      <section className="bills-summary">
        <StatCard label="Total Bills" value={summary.total} hint="All billing records" />
        <StatCard
          label="Paid Bills"
          value={summary.paid}
          hint="Successfully paid"
        />
        <StatCard
          label="Pending Bills"
          value={summary.pending}
          hint="Awaiting payment"
        />
        <StatCard
          label="Overdue Bills"
          value={summary.overdue}
          hint="Past their due date"
        />
      </section>

      <section className="bills-outstanding">
        <div>
          <span className="bills-outstanding-label">
            <LocalizedText text={"Total Outstanding Balance"} /></span>
          <h2>{formatCurrency(summary.outstanding)}</h2>
          <p><LocalizedText text={"Combined amount of pending and overdue bills"} /></p>
        </div>
        <div className="bills-outstanding-icon" aria-hidden="true">
        </div>
      </section>

      <div className="bills-tabs" role="tablist" aria-label="Billing records">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "bills"}
          className={activeTab === "bills" ? "is-active" : ""}
          onClick={() => setActiveTab("bills")}
        >
          <LocalizedText text={"Bills"} /></button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "payments"}
          className={activeTab === "payments" ? "is-active" : ""}
          onClick={() => {
            setPaymentPage(1);
            setActiveTab("payments");
          }}
        >
          <LocalizedText text={"Payment history"} /></button>
      </div>

      {activeTab === "payments" ? (
        <section className="bills-table-section" aria-busy={paymentLoading}>
          <div className="bills-section-heading">
            <div>
              <h2><LocalizedText text={"Payment History"} /></h2>
              <p><LocalizedText text={"Successful payments recorded for your account."} /></p>
            </div>
            <span className="bills-record-count">{paymentTotal} <LocalizedText text={"records"} /></span>
          </div>
          {paymentLoading ? (
            <Loader label="Loading payment history..." />
          ) : paymentError ? (
            <div className="bills-inline-error" role="alert">
              <p>{paymentError}</p>
              <button
                type="button"
                onClick={() => setPaymentReloadToken((token) => token + 1)}
              >
                <LocalizedText text={"Retry"} /></button>
            </div>
          ) : payments.length > 0 ? (
            <>
              <div className="bills-table-wrapper">
                <table className="bills-table">
                  <thead>
                    <tr>
                      <th><LocalizedText text={"Transaction ID"} /></th>
                      <th><LocalizedText text={"Bill"} /></th>
                      <th><LocalizedText text={"Date"} /></th>
                      <th><LocalizedText text={"Method"} /></th>
                      <th><LocalizedText text={"Amount"} /></th>
                      <th><LocalizedText text={"Receipt"} /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((payment) => (
                      <tr key={payment.id}>
                        <td>{payment.transactionId}</td>
                        <td>
                          <Link
                            className="bills-id-link"
                            to={`/user/bills/${encodeURIComponent(payment.billId)}`}
                          >
                            {payment.billId}
                          </Link>
                        </td>
                        <td>{formatDateTime(payment.createdAt)}</td>
                        <td>
                          {payment.method === "netBanking"
                            ? <LocalizedText text={"Net banking"} />
                            : payment.method.toUpperCase()}
                        </td>
                        <td className="bills-amount">
                          {formatCurrency(payment.amount, { currency: billCurrencyById.get(payment.billId) })}
                        </td>
                        <td>
                          <Link
                            className="bills-id-link"
                            to={`/user/payment-result/${encodeURIComponent(payment.id)}`}
                          >
                            <LocalizedText text={"View receipt"} /></Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="bills-pagination">
                <Pagination
                  page={paymentPage}
                  pageSize={PAYMENT_PAGE_SIZE}
                  total={paymentTotal}
                  onPageChange={setPaymentPage}
                  disabled={paymentLoading}
                />
              </div>
            </>
          ) : (
            <EmptyState
              title="No payments yet"
              description="Successful bill payments will appear here."
            />
          )}
        </section>
      ) : (
      <section className="bills-table-section" aria-busy={loading}>
        <div className="bills-section-heading">
          <div>
            <h2><LocalizedText text={"Billing History"} /></h2>
            <p><LocalizedText text={"All your electricity billing records"} /></p>
          </div>
          <span className="bills-record-count">{totalItems} <LocalizedText text={"records"} /></span>
        </div>

        <div className="bills-toolbar">
          <div className="bills-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search by bill ID or meter ID..."
              value={urlSearch}
              onChange={(event) =>
                updateQuery(
                  { search: event.target.value || null, page: "1" },
                  true,
                )
              }
              aria-label="Search bills"
            />
          </div>
          <div className="bills-filters">
            <select
              value={statusFilter}
              onChange={(event) =>
                handleStatusChange(event.target.value as StatusFilter)
              }
              aria-label="Filter by payment status"
            >
              <option value="all"><LocalizedText text={"All statuses"} /></option>
              <option value="paid"><LocalizedText text={"Paid"} /></option>
              <option value="pending"><LocalizedText text={"Pending"} /></option>
              <option value="overdue"><LocalizedText text={"Overdue"} /></option>
            </select>
            <select
              value={sortOrder}
              onChange={(event) =>
                handleSortChange(event.target.value as BillSortOrder)
              }
              aria-label="Sort bills"
            >
              <option value="newest"><LocalizedText text={"Newest first"} /></option>
              <option value="oldest"><LocalizedText text={"Oldest first"} /></option>
            </select>
          </div>
        </div>

        {error && (
          <div className="bills-inline-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={retry}>
              <LocalizedText text={"Retry"} /></button>
          </div>
        )}

        {bills.length > 0 ? (
          <>
            <div className="bills-table-wrapper">
              <table className="bills-table">
                <thead>
                  <tr>
                    <th><LocalizedText text={"Bill ID"} /></th>
                    <th><LocalizedText text={"Billing Period"} /></th>
                    <th><LocalizedText text={"Issue Date"} /></th>
                    <th><LocalizedText text={"Due Date"} /></th>
                    <th><LocalizedText text={"Consumption"} /></th>
                    <th><LocalizedText text={"Amount"} /></th>
                    <th><LocalizedText text={"Status"} /></th>
                    <th><LocalizedText text={"Action"} /></th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((bill) => (
                    <tr key={bill.id}>
                      <td>
                        <Link
                          className="bills-id-link"
                          to={`/user/bills/${encodeURIComponent(bill.id)}`}
                        >
                          {bill.id}
                        </Link>
                        <span className="bills-meter-id">{bill.meterId}</span>
                      </td>
                      <td>
                        <span className="bills-period">
                          {formatDate(bill.periodStart)}
                        </span>
                        <span className="bills-subtext">
                          <LocalizedText text={"to"} />{' '}{formatDate(bill.periodEnd)}
                        </span>
                      </td>
                      <td>{formatDate(bill.issuedAt)}</td>
                      <td>{formatDate(bill.dueAt)}</td>
                      <td>
                        {bill.unitsConsumedKwh.toLocaleString("en-IN")} kWh
                      </td>
                      <td className="bills-amount">
                        {formatCurrency(bill.amount, { currency: bill.currency })}
                      </td>
                      <td>
                        <StatusBadge status={getStatusLabel(bill.status)} />
                      </td>
                      <td>
                        {bill.status === "paid" ? (
                          <Link
                            className="bills-id-link"
                            to={`/user/bills/${encodeURIComponent(bill.id)}`}
                          >
                            <LocalizedText text={"View details"} /></Link>
                        ) : (
                          <Link
                            className="bills-action-pay"
                            to={`/user/bills/${encodeURIComponent(bill.id)}/pay`}
                          >
                            <LocalizedText text={"Pay now"} /></Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bills-pagination">
              <Pagination
                page={currentPage}
                pageSize={PAGE_SIZE}
                total={totalItems}
                onPageChange={handlePageChange}
                disabled={loading}
              />
            </div>
          </>
        ) : (
          <div className="bills-empty">
            <span aria-hidden="true">▤</span>
            <h3><LocalizedText text={"No bills found"} /></h3>
            <p><LocalizedText text={"Try changing your search or payment status filter."} /></p>
            <button
              type="button"
              className="ui-button ui-button--secondary"
              onClick={() => {
                updateQuery({ search: null, status: null, page: "1" });
              }}
            >
              <LocalizedText text={"Clear filters"} /></button>
          </div>
        )}
      </section>
      )}

      <div className="bills-footer-note">
        <span aria-hidden="true">ⓘ</span>
        <p>
          <LocalizedText text={"This demo uses a local mock payment processor. Never enter real card details."} /></p>
      </div>
    </div>
  );
}
