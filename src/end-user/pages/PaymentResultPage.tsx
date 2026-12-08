import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader } from '../../shared/components/Loader'
import { PageHeader } from '../../shared/components/PageHeader'
import type { Bill, Payment } from '../../shared/types'
import { getBillDetails } from '../services/billsService'
import { getCustomerPayment } from '../services/paymentService'
import { downloadPaymentReceipt } from '../services/paymentReceiptService'
import './PaymentPage.css'

interface PaymentResult {
  payment: Payment
  bill: Bill
}

function formatCurrency(value: number, currency: string): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

export default function PaymentResultPage() {
  const { paymentId = '' } = useParams<{ paymentId: string }>()
  const [result, setResult] = useState<PaymentResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [receiptError, setReceiptError] = useState<string | null>(null)

  const loadResult = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const payment = await getCustomerPayment(paymentId)
      const billDetails = await getBillDetails(payment.billId)
      setResult({ payment, bill: billDetails.bill })
    } catch (loadError: unknown) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Unable to load payment receipt.',
      )
    } finally {
      setLoading(false)
    }
  }, [paymentId])

  useEffect(() => {
    void Promise.resolve().then(() => loadResult())
  }, [loadResult])

  if (loading) {
    return (
      <div className="payment-loading">
        <Loader label="Loading payment receipt..." size="large" />
      </div>
    )
  }

  if (error || !result) {
    return (
      <div className="payment-page">
        <PageHeader title="Payment result" subtitle="Your payment receipt." />
        <div className="payment-error" role="alert">
          <h2>Unable to load payment result</h2>
          <p>{error ?? 'Payment information is unavailable.'}</p>
          <Link className="ui-button ui-button--secondary" to="/user/bills">
            Back to bills
          </Link>
        </div>
      </div>
    )
  }

  const { payment, bill } = result

  return (
    <div className="payment-page">
      <PageHeader
        title="Payment successful"
        subtitle="Your mock payment has been recorded."
      />
      <section className="payment-result-card" aria-labelledby="payment-result-heading">
        <span className="payment-result-icon" aria-hidden="true">✓</span>
        <h2 id="payment-result-heading">Payment complete</h2>
        <dl>
          <div>
            <dt>Transaction ID</dt>
            <dd>{payment.transactionId}</dd>
          </div>
          <div>
            <dt>Amount paid</dt>
            <dd>{formatCurrency(payment.amount, bill.currency)}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{formatDate(payment.createdAt)}</dd>
          </div>
          <div>
            <dt>Bill</dt>
            <dd>{bill.id}</dd>
          </div>
          <div>
            <dt>Method</dt>
            <dd>{payment.method === 'netBanking' ? 'Net banking' : payment.method.toUpperCase()}</dd>
          </div>
        </dl>
        {receiptError && <p className="payment-field-error" role="alert">{receiptError}</p>}
        <div className="payment-result-actions">
          <button
            type="button"
            className="ui-button ui-button--primary"
            onClick={() => {
              setReceiptError(null)
              try {
                downloadPaymentReceipt(payment, bill)
              } catch (receiptIssue: unknown) {
                setReceiptError(
                  receiptIssue instanceof Error
                    ? receiptIssue.message
                    : 'Unable to download the receipt.',
                )
              }
            }}
          >
            Download receipt (PDF)
          </button>
          <Link className="ui-button ui-button--secondary" to="/user/bills">
            Back to bills
          </Link>
        </div>
      </section>
    </div>
  )
}
