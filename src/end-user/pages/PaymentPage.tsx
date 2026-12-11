import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader } from '../../shared/components/Loader'
import { PageHeader } from '../../shared/components/PageHeader'
import { formatCurrency } from '../../shared/utils/formatCurrency'
import { tariff } from '../../shared/config/tariff'
import type { PaymentMethod } from '../../shared/types'
import {
  DEMO_NET_BANKING_BANKS,
  getPaymentBillSummary,
  processMockPayment,
  validateDemoCardNumber,
  validateNetBankingBank,
  validateUpiId,
  type PaymentBillSummary,
} from '../services/paymentService'
import './PaymentPage.css'
import { LocalizedText } from '../../i18n/LocalizedText'

type PaymentFormErrors = Partial<Record<'upiId' | 'cardNumber' | 'cardExpiry' | 'cardCvv' | 'bank', string>>

function formatMonth(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unable to load payment details.'
}

export default function PaymentPage() {
  const { billId = '' } = useParams<{ billId: string }>()
  const navigate = useNavigate()
  const [summary, setSummary] = useState<PaymentBillSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('upi')
  const [upiId, setUpiId] = useState('')
  const [cardNumber, setCardNumber] = useState('')
  const [cardExpiry, setCardExpiry] = useState('')
  const [cardCvv, setCardCvv] = useState('')
  const [bank, setBank] = useState('')
  const [errors, setErrors] = useState<PaymentFormErrors>({})
  const [paymentError, setPaymentError] = useState<string | null>(null)
  const [processing, setProcessing] = useState(false)
  const [hasSucceeded, setHasSucceeded] = useState(false)
  const requestInFlight = useRef(false)

  const loadSummary = useCallback(async () => {
    setLoadError(null)
    setLoading(true)
    try {
      const result = await getPaymentBillSummary(billId)
      if (result.existingPayment) {
        navigate(
          `/user/payment-result/${encodeURIComponent(result.existingPayment.id)}`,
          {
            replace: true,
            state: result.billUpdateError
              ? { billUpdateError: result.billUpdateError }
              : null,
          },
        )
        return
      }
      setSummary(result)
    } catch (error: unknown) {
      setLoadError(getErrorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [billId, navigate])

  useEffect(() => {
    void Promise.resolve().then(() => loadSummary())
  }, [loadSummary])

  function validate(): PaymentFormErrors {
    const next: PaymentFormErrors = {}
    if (method === 'upi' && !validateUpiId(upiId)) {
      next.upiId = 'Enter a valid demo UPI ID ending in @demo.'
    }
    if (method === 'card' && !validateDemoCardNumber(cardNumber)) {
      next.cardNumber = 'Enter a 16-digit demo card number beginning with 9999.'
    }
    if (method === 'card' && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry)) {
      next.cardExpiry = 'Enter a valid expiry date (MM/YY).'
    }
    if (method === 'card' && !/^\d{3}$/.test(cardCvv)) {
      next.cardCvv = 'Enter a valid 3-digit CVV.'
    }
    if (method === 'netBanking' && !validateNetBankingBank(bank)) {
      next.bank = 'Select a bank to continue.'
    }
    return next
  }

  async function submitPayment(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    if (requestInFlight.current || hasSucceeded || !summary) return

    const nextErrors = validate()
    setErrors(nextErrors)
    setPaymentError(null)
    if (Object.keys(nextErrors).length > 0) return

    const paymentReference =
      method === 'upi'
        ? upiId.trim()
        : method === 'card'
          ? cardNumber.replace(/\s/g, '').slice(-4)
          : bank

    requestInFlight.current = true
    setProcessing(true)
    try {
      const result = await processMockPayment({
        billId: summary.bill.id,
        method,
        paymentReference,
      })
      setHasSucceeded(true)
      setCardNumber('')
      setCardExpiry('')
      setCardCvv('')
      setUpiId('')
      setBank('')
      navigate(`/user/payment-result/${encodeURIComponent(result.id)}`, {
        replace: true,
      })
    } catch (error: unknown) {
      setPaymentError(
        error instanceof Error ? error.message : 'Payment could not be completed.',
      )
    } finally {
      requestInFlight.current = false
      setProcessing(false)
    }
  }

  if (loading) {
    return (
      <div className="payment-loading">
        <Loader label="Loading bill payment..." size="large" />
      </div>
    )
  }

  if (loadError || !summary) {
    return (
      <div className="payment-page">
        <PageHeader title="Pay bill" subtitle="Review and pay an outstanding bill." />
        <div className="payment-error" role="alert">
          <h2><LocalizedText text={"Payment unavailable"} /></h2>
          <p>{loadError ?? 'Bill payment information is unavailable.'}</p>
          <Link className="ui-button ui-button--secondary" to="/user/bills">
            <LocalizedText text={"Back to bills"} /></Link>
        </div>
      </div>
    )
  }

  const { bill, amountDue } = summary

  return (
    <div className="payment-page">
      <PageHeader
        title="Pay bill"
        subtitle="Review the amount and choose a mock payment method."
      />

      <div className="payment-back">
        <Link to={`/user/bills/${encodeURIComponent(bill.id)}`}>
          <LocalizedText text={"← Back to bill details"} /></Link>
      </div>

      <div className="payment-layout">
        <section className="payment-summary-card" aria-labelledby="payment-summary-title">
          <h2 id="payment-summary-title"><LocalizedText text={"Bill summary"} /></h2>
          <dl>
            <div>
              <dt><LocalizedText text={"Billing month"} /></dt>
              <dd>{formatMonth(bill.periodStart)}</dd>
            </div>
            <div>
              <dt><LocalizedText text={"Units consumed"} /></dt>
              <dd>{bill.unitsConsumedKwh.toLocaleString('en-IN')} kWh</dd>
            </div>
            <div>
              <dt><LocalizedText text={"Bill amount"} /></dt>
              <dd>{formatCurrency(bill.amount, bill.currency)}</dd>
            </div>
            <div>
              <dt><LocalizedText text={"Late fee"} /></dt>
              <dd>
                {formatCurrency(
                  bill.status === 'overdue' ? tariff.lateFee : 0,
                  bill.currency,
                )}
              </dd>
            </div>
            <div className="payment-summary-total">
              <dt><LocalizedText text={"Amount to pay"} /></dt>
              <dd>{formatCurrency(amountDue, bill.currency)}</dd>
            </div>
          </dl>
          <p className="payment-demo-note">
            <LocalizedText text={"Demo only: no real payment is made. Never enter real card details. Card numbers are used only for local format validation; only the last four digits reach the mock processor and they are not saved."} /></p>
        </section>

        <section className="payment-form-card" aria-labelledby="payment-method-title">
          <h2 id="payment-method-title"><LocalizedText text={"Payment method"} /></h2>

          <div className="payment-methods" role="radiogroup" aria-label="Payment method">
            {([
              ['upi', 'UPI'],
              ['card', 'Card'],
              ['netBanking', 'Net banking'],
            ] as const).map(([value, label]) => (
              <label className={method === value ? 'is-selected' : ''} key={value}>
                <input
                  type="radio"
                  name="payment-method"
                  value={value}
                  checked={method === value}
                  disabled={processing || hasSucceeded}
                  onChange={() => {
                    setMethod(value)
                    if (value !== 'card') {
                      setCardNumber('')
                      setCardExpiry('')
                      setCardCvv('')
                    }
                    setErrors({})
                    setPaymentError(null)
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <form id="payment-form" onSubmit={(event) => void submitPayment(event)} noValidate>
            {method === 'upi' && (
              <label className="payment-field">
                <span><LocalizedText text={"UPI ID"} /></span>
                <input
                  autoComplete="off"
                  disabled={processing || hasSucceeded}
                  value={upiId}
                  onChange={(event) => setUpiId(event.target.value)}
                  aria-invalid={Boolean(errors.upiId)}
                  aria-describedby={errors.upiId ? 'payment-upi-error' : 'payment-upi-help'}
                  placeholder="name@demo"
                />
                <small id="payment-upi-help"><LocalizedText text={"Use decline@demo to test a declined payment."} /></small>
                {errors.upiId && <small className="payment-field-error" id="payment-upi-error">{errors.upiId}</small>}
              </label>
            )}

            {method === 'card' && (
              <>
                <label className="payment-field">
                  <span><LocalizedText text={"Demo card number"} /></span>
                  <input
                    autoComplete="off"
                    disabled={processing || hasSucceeded}
                    inputMode="numeric"
                    maxLength={19}
                    value={cardNumber.replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ')}
                    onChange={(event) => setCardNumber(event.target.value.replace(/\D/g, '').slice(0, 16))}
                    aria-invalid={Boolean(errors.cardNumber)}
                    aria-describedby={errors.cardNumber ? 'payment-card-error' : 'payment-card-help'}
                    placeholder="9999 1234 5678 9012"
                  />
                  <small id="payment-card-help"><LocalizedText text={"Use a fake number beginning 9999. Enter 9999 0000 0000 0000 to test decline."} /></small>
                  {errors.cardNumber && <small className="payment-field-error" id="payment-card-error">{errors.cardNumber}</small>}
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <label className="payment-field">
                    <span><LocalizedText text={"Expiry (MM/YY)"} /></span>
                    <input
                      autoComplete="off"
                      disabled={processing || hasSucceeded}
                      inputMode="numeric"
                      maxLength={5}
                      value={cardExpiry}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
                        setCardExpiry(digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits)
                      }}
                      aria-invalid={Boolean(errors.cardExpiry)}
                      aria-describedby={errors.cardExpiry ? 'payment-expiry-error' : undefined}
                      placeholder="12/28"
                    />
                    {errors.cardExpiry && <small className="payment-field-error" id="payment-expiry-error">{errors.cardExpiry}</small>}
                  </label>

                  <label className="payment-field">
                    <span><LocalizedText text={"CVV"} /></span>
                    <input
                      autoComplete="off"
                      disabled={processing || hasSucceeded}
                      inputMode="numeric"
                      maxLength={3}
                      type="password"
                      value={cardCvv}
                      onChange={(event) => setCardCvv(event.target.value.replace(/\D/g, '').slice(0, 3))}
                      aria-invalid={Boolean(errors.cardCvv)}
                      aria-describedby={errors.cardCvv ? 'payment-cvv-error' : undefined}
                      placeholder="123"
                    />
                    {errors.cardCvv && <small className="payment-field-error" id="payment-cvv-error">{errors.cardCvv}</small>}
                  </label>
                </div>
              </>
            )}

            {method === 'netBanking' && (
              <label className="payment-field">
                <span><LocalizedText text={"Bank"} /></span>
                <select
                  disabled={processing || hasSucceeded}
                  value={bank}
                  onChange={(event) => setBank(event.target.value)}
                  aria-invalid={Boolean(errors.bank)}
                  aria-describedby={errors.bank ? 'payment-bank-error' : undefined}
                >
                  <option value=""><LocalizedText text={"Select a bank"} /></option>
                  {DEMO_NET_BANKING_BANKS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {errors.bank && <small className="payment-field-error" id="payment-bank-error">{errors.bank}</small>}
              </label>
            )}

            {paymentError && (
              <div className="payment-failure" role="alert">
                <strong><LocalizedText text={"Payment failed"} /></strong>
                <p>{paymentError}</p>
                <button
                  className="ui-button ui-button--secondary"
                  type="button"
                  disabled={processing || hasSucceeded}
                  onClick={() => void submitPayment()}
                >
                  <LocalizedText text={"Retry payment"} /></button>
              </div>
            )}

            {processing && (
              <Loader label="Processing mock payment..." size="small" />
            )}

            <button
              className="ui-button ui-button--primary payment-submit"
              type="submit"
              disabled={processing || hasSucceeded}
            >
              {processing ? <LocalizedText text={"Processing..."} /> : `Pay ${formatCurrency(amountDue, bill.currency)}`}
            </button>
          </form>
        </section>
      </div>
    </div>
  )
}
