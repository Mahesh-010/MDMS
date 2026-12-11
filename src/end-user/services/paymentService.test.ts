import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import API from '../../services/http'
import { getDemoUser } from '../../shared/services/userProfileService'
import type { Bill, Payment } from '../../shared/types'
import {
  calculatePaymentAmount,
  getCustomerPayment,
  getCustomerPaymentHistory,
  getPaymentBillSummary,
  isMockPaymentDeclined,
  processMockPayment,
  validateDemoCardNumber,
  validateNetBankingBank,
  validateUpiId,
} from './paymentService'

vi.mock('../../services/http', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

vi.mock('../../shared/services/userProfileService', () => ({
  getDemoUser: vi.fn(),
}))

const mockApi = vi.mocked(API)
const mockGetDemoUser = vi.mocked(getDemoUser)

const bill: Bill = {
  id: 'bill-test',
  ownerId: 'customer-test',
  meterId: 'meter-test',
  zoneId: 'zone-test',
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  issuedAt: '2026-12-01',
  dueAt: '2026-12-12',
  amount: 1250,
  currency: 'INR',
  unitsConsumedKwh: 100,
  status: 'pending',
}

describe('payment form validation', () => {
  it('accepts a syntactically valid demo UPI ID and rejects malformed values', () => {
    expect(validateUpiId('demo.user@demo')).toBe(true)
    expect(validateUpiId('decline@demo')).toBe(true)
    expect(validateUpiId('demo.user@bank')).toBe(false)
    expect(validateUpiId('not-a-upi-id')).toBe(false)
  })

  it('accepts 16-digit demo card formats without using a Luhn check', () => {
    expect(validateDemoCardNumber('9999 5678 9012 3456')).toBe(true)
    expect(validateDemoCardNumber('1234 5678 9012 3456')).toBe(false)
    expect(validateDemoCardNumber('123456789012')).toBe(false)
    expect(validateDemoCardNumber('1234 5678 9012 345X')).toBe(false)
  })

  it('validates supported net banking selections', () => {
    expect(validateNetBankingBank('sbi')).toBe(true)
    expect(validateNetBankingBank('demo-decline')).toBe(true)
    expect(validateNetBankingBank('')).toBe(false)
    expect(validateNetBankingBank('unknown-bank')).toBe(false)
  })

  it('adds the configured flat late fee only to overdue bill amounts', () => {
    expect(calculatePaymentAmount(bill)).toBe(1250)
    expect(calculatePaymentAmount({ ...bill, status: 'overdue' })).toBe(1275)
  })

  it('exposes explicit demo-only decline cases for retry testing', () => {
    expect(
      isMockPaymentDeclined({
        billId: bill.id,
        method: 'upi',
        paymentReference: 'decline@demo',
      }),
    ).toBe(true)
    expect(
      isMockPaymentDeclined({
        billId: bill.id,
        method: 'card',
        paymentReference: '0000',
      }),
    ).toBe(true)
    expect(
      isMockPaymentDeclined({
        billId: bill.id,
        method: 'netBanking',
        paymentReference: 'sbi',
      }),
    ).toBe(false)
  })
})

describe('payment service flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    mockGetDemoUser.mockResolvedValue({
      id: 'customer-test',
      name: 'Test Customer',
      email: 'test@mdms.example',
      role: 'customer',
      zoneId: 'zone-test',
      status: 'active',
      address: {
        street: '1 Main Rd',
        city: 'Mangalore',
        state: 'Karnataka',
        postalCode: '575001',
        country: 'India',
      },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('prevents opening an already-paid bill for payment', async () => {
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [{ ...bill, status: 'paid' }] },
      })
      .mockResolvedValueOnce({
        data: { items: 0, pages: 0, data: [] },
      })

    await expect(getPaymentBillSummary(bill.id)).rejects.toThrow(
      'This bill is already paid.',
    )
  })

  it('reopens the receipt and repairs bill status for an existing successful payment', async () => {
    const existingPayment: Payment = {
      id: 'payment-existing',
      billId: bill.id,
      userId: 'customer-test',
      amount: bill.amount,
      method: 'netBanking',
      status: 'succeeded',
      transactionId: 'MDMS-EXISTING',
      createdAt: '2026-12-10T09:00:00.000Z',
    }
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [bill] },
      })
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [existingPayment] },
      })
    mockApi.patch.mockResolvedValue({ data: { ...bill, status: 'paid' } })

    const result = await getPaymentBillSummary(bill.id)

    expect(result.existingPayment).toEqual(existingPayment)
    expect(mockApi.patch).toHaveBeenCalledWith(
      `/bills/${encodeURIComponent(bill.id)}`,
      { status: 'paid', paidAt: existingPayment.createdAt },
    )
  })

  it('returns bill summary including late fee for overdue bills', async () => {
    const overdueBill = { ...bill, status: 'overdue' as const }
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [overdueBill] },
      })
      .mockResolvedValueOnce({
        data: { items: 0, pages: 0, data: [] },
      })

    const summary = await getPaymentBillSummary(bill.id)
    expect(summary.amountDue).toBe(1275)
  })

  it('saves payment, notification, audit log, and marks bill paid on success', async () => {
    const overdueBill = { ...bill, status: 'overdue' as const }
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [overdueBill] },
      })
      .mockResolvedValueOnce({
        data: { items: 0, pages: 0, data: [] },
      })
    mockApi.post.mockResolvedValue({ data: {} })
    mockApi.patch.mockResolvedValue({ data: { ...overdueBill, status: 'paid' } })

    const paymentPromise = processMockPayment({
      billId: bill.id,
      method: 'upi',
      paymentReference: 'user@demo',
    })
    await vi.advanceTimersByTimeAsync(750)
    const payment = await paymentPromise

    expect(payment.amount).toBe(1275)
    expect(payment.status).toBe('succeeded')
    expect(payment.transactionId).toMatch(/^MDMS-/)
    expect(mockApi.post).toHaveBeenNthCalledWith(
      1,
      '/payments',
      expect.objectContaining({ billId: bill.id, amount: 1275, status: 'succeeded' }),
    )
    expect(mockApi.post).toHaveBeenNthCalledWith(
      2,
      '/notifications',
      expect.objectContaining({ userId: 'customer-test', readAt: null }),
    )
    expect(mockApi.post).toHaveBeenNthCalledWith(
      3,
      '/auditLogs',
      expect.objectContaining({
        userId: 'customer-test',
        action: 'payment_succeeded',
        entityType: 'Payment',
      }),
    )
    expect(mockApi.patch).toHaveBeenCalledWith(
      `/bills/${encodeURIComponent(bill.id)}`,
      expect.objectContaining({ status: 'paid' }),
    )
  })

  it('rejects concurrent duplicate payment calls for the same bill', async () => {
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [bill] },
      })
      .mockResolvedValueOnce({
        data: { items: 0, pages: 0, data: [] },
      })
    mockApi.post.mockResolvedValue({ data: {} })
    mockApi.patch.mockResolvedValue({ data: { ...bill, status: 'paid' } })

    const first = processMockPayment({
      billId: bill.id,
      method: 'upi',
      paymentReference: 'user@demo',
    })
    const second = processMockPayment({
      billId: bill.id,
      method: 'upi',
      paymentReference: 'user@demo',
    })

    await expect(second).rejects.toThrow(
      'A payment for this bill is already being processed.',
    )

    await vi.advanceTimersByTimeAsync(750)
    await expect(first).resolves.toMatchObject({ billId: bill.id, status: 'succeeded' })
    expect(mockApi.patch).toHaveBeenCalledTimes(1)
  })

  it('leaves bill unpaid and rolls back records on failure', async () => {
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [bill] },
      })
      .mockResolvedValueOnce({
        data: { items: 0, pages: 0, data: [] },
      })

    const declinedPromise = processMockPayment({
      billId: bill.id,
      method: 'upi',
      paymentReference: 'decline@demo',
    })
    const declinedRejection = expect(declinedPromise).rejects.toThrow(
      'The mock payment was declined',
    )
    await vi.advanceTimersByTimeAsync(750)
    await declinedRejection
    expect(mockApi.post).not.toHaveBeenCalled()
    expect(mockApi.patch).not.toHaveBeenCalled()

    vi.clearAllMocks()
    mockApi.get
      .mockResolvedValueOnce({
        data: { items: 1, pages: 1, data: [bill] },
      })
      .mockResolvedValueOnce({
        data: { items: 0, pages: 0, data: [] },
      })
    mockApi.post
      .mockResolvedValueOnce({ data: {} })
      .mockRejectedValueOnce(new Error('Notification write failed'))
    mockApi.delete.mockResolvedValue({ data: {} })

    const failedSavePromise = processMockPayment({
      billId: bill.id,
      method: 'netBanking',
      paymentReference: 'sbi',
    })
    const failedSaveRejection = expect(failedSavePromise).rejects.toThrow(
      'Notification write failed No payment was recorded; please retry.',
    )
    await vi.advanceTimersByTimeAsync(750)
    await failedSaveRejection
    expect(mockApi.delete).toHaveBeenCalledTimes(1)
    expect(mockApi.patch).not.toHaveBeenCalled()
  })

  it('queries payment history with server-side pagination parameters', async () => {
    const samplePayment: Payment = {
      id: 'payment-1',
      billId: bill.id,
      userId: 'customer-test',
      amount: 1250,
      method: 'upi',
      status: 'succeeded',
      transactionId: 'MDMS-123456',
      createdAt: '2026-12-08T09:00:00.000Z',
    }
    mockApi.get.mockResolvedValueOnce({
      data: { items: 12, pages: 2, data: [samplePayment] },
    })

    const result = await getCustomerPaymentHistory(2, 8)
    expect(mockApi.get).toHaveBeenCalledWith('/payments', {
      params: {
        userId: 'customer-test',
        _sort: '-createdAt',
        _page: 2,
        _per_page: 8,
      },
    })
    expect(result).toEqual({
      payments: [samplePayment],
      totalItems: 12,
      totalPages: 2,
    })

    it('loads a receipt directly by payment ID and verifies its account owner', async () => {
      const samplePayment: Payment = {
        id: 'payment-receipt',
        billId: bill.id,
        userId: 'customer-test',
        amount: 1250,
        method: 'netBanking',
        status: 'succeeded',
        transactionId: 'MDMS-RECEIPT',
        createdAt: '2026-12-08T09:00:00.000Z',
      }
      mockApi.get.mockResolvedValueOnce({ data: samplePayment })

      await expect(getCustomerPayment(samplePayment.id)).resolves.toEqual(
        samplePayment,
      )
      expect(mockApi.get).toHaveBeenCalledWith('/payments/payment-receipt')

      mockApi.get.mockResolvedValueOnce({
        data: { ...samplePayment, userId: 'another-customer' },
      })
      await expect(getCustomerPayment(samplePayment.id)).rejects.toThrow(
        'Payment receipt not found for this account.',
      )
    })
  })
})
