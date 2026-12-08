import { describe, expect, it } from 'vitest'
import type { Bill } from '../../shared/types'
import {
  calculatePaymentAmount,
  isMockPaymentDeclined,
  validateDemoCardNumber,
  validateUpiId,
} from './paymentService'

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
