import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Loader } from '../../shared/components/Loader'
import { PageHeader } from '../../shared/components/PageHeader'
import { formatCurrency } from '../../shared/utils/formatCurrency'
import { formatDateTime } from '../../shared/utils/formatDate'
import type { Bill, Payment } from '../../shared/types'
import { getBillDetails } from '../services/billsService'
import { getCustomerPayment } from '../services/paymentService'
import { downloadPaymentReceipt } from '../services/paymentReceiptService'
import './PaymentPage.css'
import { LocalizedText } from '../../i18n/LocalizedText'

interface PaymentResult {
  payment: Payment
  bill: Bill
}

function getBillUpdateError(state: unknown): string | null {
  if (
    typeof state === 'object' &&
    state !== null &&
    'billUpdateError' in state &&
    typeof state.billUpdateError === 'string'
  ) {
    return state.billUpdateError
  }
  return null
}

export default function PaymentResultPage() {
  const { paymentId = '' } = useParams<{ paymentId: string }>()
  const location = useLocation()
  const [result, setResult] = useState<PaymentResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [receiptError, setReceiptError] = useState<string | null>(null)
  const billUpdateError = getBillUpdateError(location.state)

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
          <h2><LocalizedText text={"Unable to load payment result"} /></h2>
          <p>{error ?? 'Payment information is unavailable.'}</p>
          <Link className="ui-button ui-button--secondary" to="/user/bills">
            <LocalizedText text={"Back to bills"} /></Link>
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
        <h2 id="payment-result-heading"><LocalizedText text={"Payment complete"} /></h2>
        {billUpdateError && (
          <p className="payment-field-error" role="alert">
            Payment succeeded, but the bill status could not be updated: {billUpdateError}
          </p>
        )}
        <dl>
          <div>
            <dt><LocalizedText text={"Transaction ID"} /></dt>
            <dd>{payment.transactionId}</dd>
          </div>
          <div>
            <dt><LocalizedText text={"Amount paid"} /></dt>
            <dd>{formatCurrency(payment.amount, bill.currency)}</dd>
          </div>
          <div>
            <dt><LocalizedText text={"Date"} /></dt>
            <dd>{formatDateTime(payment.createdAt)}</dd>
          </div>
          <div>
            <dt><LocalizedText text={"Bill"} /></dt>
            <dd>{bill.id}</dd>
          </div>
          <div>
            <dt><LocalizedText text={"Method"} /></dt>
            <dd>{payment.method === 'netBanking' ? <LocalizedText text={"Net banking"} /> : payment.method.toUpperCase()}</dd>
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
            <LocalizedText text={"Download receipt (PDF)"} /></button>
          <Link className="ui-button ui-button--secondary" to="/user/bills">
            <LocalizedText text={"Back to bills"} /></Link>
        </div>
      </section>
    </div>
  )
}
