import API from '../../services/http'
import { tariff } from '../../shared/config/tariff'
import type {
  AuditLog,
  Bill,
  Notification,
  Payment,
  PaymentMethod,
} from '../../shared/types'
import { getDemoUser } from '../../shared/services/userProfileService'

interface JsonServerPage<T> {
  pages: number
  items: number
  data: T[]
}

export interface PaymentPage {
  payments: Payment[]
  totalItems: number
  totalPages: number
}

export interface PaymentBillSummary {
  bill: Bill
  amountDue: number
  existingPayment?: Payment
  billUpdateError?: string
}

export interface PaymentRequest {
  billId: string
  method: PaymentMethod
  paymentReference: string
}

export interface MockProcessorResult {
  transactionId: string
  processedAt: string
}

export interface DemoBankOption {
  id: string
  label: string
}

export const DEMO_NET_BANKING_BANKS: readonly DemoBankOption[] = [
  { id: 'sbi', label: 'State Bank of India' },
  { id: 'hdfc', label: 'HDFC Bank' },
  { id: 'icici', label: 'ICICI Bank' },
  { id: 'demo-decline', label: 'Demo bank (declines)' },
]

const VALID_BANK_IDS = new Set(DEMO_NET_BANKING_BANKS.map((bank) => bank.id))

const activeBillPayments = new Set<string>()

function roundAmount(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

async function getOwnedBill(billId: string, userId: string): Promise<Bill> {
  const response = await API.get<JsonServerPage<Bill>>('/bills', {
    params: {
      id: billId,
      ownerId: userId,
      _page: 1,
      _per_page: 1,
    },
  })
  const bill = response.data.data.find(
    (candidate) => candidate.id === billId && candidate.ownerId === userId,
  )

  if (!bill) throw new Error('Bill not found for this customer account.')
  return bill
}

export function calculatePaymentAmount(bill: Bill): number {
  return roundAmount(
    bill.amount + (bill.status === 'overdue' ? tariff.lateFee : 0),
  )
}

export function validateUpiId(value: string): boolean {
  return /^[a-zA-Z0-9._-]{2,}@demo$/i.test(value.trim())
}

export function validateDemoCardNumber(value: string): boolean {
  return /^9999\d{12}$/.test(value.replace(/\s/g, ''))
}

export function validateNetBankingBank(value: string): boolean {
  return VALID_BANK_IDS.has(value)
}

export function isMockPaymentDeclined(request: PaymentRequest): boolean {
  return (
    (request.method === 'upi' && request.paymentReference === 'decline@demo') ||
    (request.method === 'card' && request.paymentReference === '0000') ||
    (request.method === 'netBanking' &&
      request.paymentReference === 'demo-decline')
  )
}

async function getExistingSucceededPayment(
  billId: string,
  userId: string,
): Promise<Payment | undefined> {
  const existing = await API.get<JsonServerPage<Payment>>('/payments', {
    params: {
      billId,
      userId,
      status: 'succeeded',
      _sort: '-createdAt',
      _page: 1,
      _per_page: 1,
    },
  })
  return existing.data.data.find(
    (payment) =>
      payment.billId === billId &&
      payment.userId === userId &&
      payment.status === 'succeeded',
  )
}

export async function getPaymentBillSummary(
  billId: string,
): Promise<PaymentBillSummary> {
  const customer = await getDemoUser('customer')
  const bill = await getOwnedBill(billId, customer.id)

  const existingPayment = await getExistingSucceededPayment(bill.id, customer.id)
  if (existingPayment) {
    let billUpdateError: string | undefined
    if (bill.status !== 'paid') {
      try {
        await API.patch<Bill>(`/bills/${encodeURIComponent(bill.id)}`, {
          status: 'paid',
          paidAt: existingPayment.createdAt,
        })
      } catch (error: unknown) {
        billUpdateError =
          error instanceof Error
            ? error.message
            : 'The bill status could not be updated.'
      }
    }

    return {
      bill,
      amountDue: existingPayment.amount,
      existingPayment,
      billUpdateError,
    }
  }

  if (bill.status === 'paid') {
    throw new Error('This bill is already paid.')
  }

  return { bill, amountDue: calculatePaymentAmount(bill) }
}

export async function processMockPayment(
  request: PaymentRequest,
): Promise<Payment> {
  if (
    (request.method === 'upi' && !validateUpiId(request.paymentReference)) ||
    (request.method === 'card' && !/^\d{4}$/.test(request.paymentReference)) ||
    (request.method === 'netBanking' &&
      !validateNetBankingBank(request.paymentReference))
  ) {
    throw new Error('Payment details are invalid. Review the selected method.')
  }

  if (activeBillPayments.has(request.billId)) {
    throw new Error('A payment for this bill is already being processed.')
  }
  activeBillPayments.add(request.billId)
  try {
    const customer = await getDemoUser('customer')
    const bill = await getOwnedBill(request.billId, customer.id)
    if (bill.status === 'paid') {
      throw new Error('This bill has already been paid.')
    }

    if (await getExistingSucceededPayment(bill.id, customer.id)) {
      throw new Error('A successful payment already exists for this bill.')
    }

    const processorResult = await runMockProcessor(request)
    const payment: Payment = {
      id: `payment-${crypto.randomUUID()}`,
      billId: bill.id,
      userId: customer.id,
      amount: calculatePaymentAmount(bill),
      method: request.method,
      status: 'succeeded',
      transactionId: processorResult.transactionId,
      createdAt: processorResult.processedAt,
    }
    const notification: Notification = {
      id: `notification-${crypto.randomUUID()}`,
      userId: customer.id,
      billId: bill.id,
      title: 'Bill payment successful',
      message: `Payment of ${bill.currency} ${payment.amount.toFixed(2)} for bill ${bill.id} was successful.`,
      createdAt: processorResult.processedAt,
      readAt: null,
    }
    const audit: AuditLog = {
      id: `audit-${crypto.randomUUID()}`,
      userId: customer.id,
      zoneId: bill.zoneId,
      action: 'payment_succeeded',
      entityType: 'Payment',
      entityId: payment.id,
      details: `Payment ${payment.transactionId} settled bill ${bill.id} for ${bill.currency} ${payment.amount.toFixed(2)} via ${payment.method}.`,
      createdAt: processorResult.processedAt,
    }

    const createdRecords: Array<{ endpoint: string; id: string }> = []
    try {
      await API.post<Payment>('/payments', payment)
      createdRecords.push({ endpoint: '/payments', id: payment.id })
      await API.post<Notification>('/notifications', notification)
      createdRecords.push({ endpoint: '/notifications', id: notification.id })
      await API.post<AuditLog>('/auditLogs', audit)
      createdRecords.push({ endpoint: '/auditLogs', id: audit.id })
      await API.patch<Bill>(`/bills/${encodeURIComponent(bill.id)}`, {
        status: 'paid',
        paidAt: processorResult.processedAt,
      })
    } catch (error: unknown) {
      const rollbackErrors: string[] = []
      for (const record of createdRecords.reverse()) {
        try {
          await API.delete(`${record.endpoint}/${encodeURIComponent(record.id)}`)
        } catch (rollbackError: unknown) {
          rollbackErrors.push(
            rollbackError instanceof Error
              ? rollbackError.message
              : `Unable to remove ${record.endpoint} record.`,
          )
        }
      }

      const cause =
        error instanceof Error ? error.message : 'Payment records could not be saved.'
      if (rollbackErrors.length > 0) {
        throw new Error(
          `${cause} Rollback was incomplete: ${rollbackErrors.join('; ')}`,
          { cause: error },
        )
      }
      throw new Error(`${cause} No payment was recorded; please retry.`, {
        cause: error,
      })
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('mdms:notifications-changed'))
    }

    return payment
  } finally {
    activeBillPayments.delete(request.billId)
  }
}

async function runMockProcessor(
  request: PaymentRequest,
): Promise<MockProcessorResult> {
  await new Promise<void>((resolve) => setTimeout(resolve, 700))

  if (isMockPaymentDeclined(request)) {
    throw new Error(
      'The mock payment was declined. Correct the demo details and retry.',
    )
  }

  return {
    transactionId: `MDMS-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
    processedAt: new Date().toISOString(),
  }
}

export async function getCustomerPaymentHistory(
  page: number,
  pageSize: number,
): Promise<PaymentPage> {
  const customer = await getDemoUser('customer')
  const response = await API.get<JsonServerPage<Payment>>('/payments', {
    params: {
      userId: customer.id,
      _sort: '-createdAt',
      _page: page,
      _per_page: pageSize,
    },
  })
  return {
    payments: response.data.data.filter(
      (payment) => payment.userId === customer.id,
    ),
    totalItems: response.data.items,
    totalPages: response.data.pages,
  }
}

export async function getCustomerPayment(
  paymentId: string,
): Promise<Payment> {
  const customer = await getDemoUser('customer')
  const response = await API.get<Payment>(
    `/payments/${encodeURIComponent(paymentId)}`,
  )
  const payment = response.data
  if (payment.id !== paymentId || payment.userId !== customer.id) {
    throw new Error('Payment receipt not found for this account.')
  }
  return payment
}
