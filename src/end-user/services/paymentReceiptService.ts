import { jsPDF } from 'jspdf'
import type { Bill, Payment } from '../../shared/types'

function formatAmount(value: number, currency: string): string {
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
  return `${currency} ${formatted}`
}

function formatMonth(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))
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

export function downloadPaymentReceipt(payment: Payment, bill: Bill): void {
  const pdf = new jsPDF()
  const left = 20
  let y = 24

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(20)
  pdf.text('Payment Receipt', left, y)
  y += 14
  pdf.setDrawColor(190)
  pdf.line(left, y, 190, y)
  y += 14

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(12)
  const lines = [
    `Status: Successful`,
    `Transaction ID: ${payment.transactionId}`,
    `Bill ID: ${bill.id}`,
    `Billing month: ${formatMonth(bill.periodStart)}`,
    `Units consumed: ${bill.unitsConsumedKwh.toLocaleString('en-IN')} kWh`,
    `Payment date: ${formatDate(payment.createdAt)}`,
    `Payment method: ${payment.method === 'netBanking' ? 'Net banking' : payment.method.toUpperCase()}`,
    `Amount: ${formatAmount(payment.amount, bill.currency)}`,
  ]

  for (const line of lines) {
    pdf.text(line, left, y)
    y += 10
  }

  pdf.setFontSize(9)
  pdf.setTextColor(100)
  pdf.text('This is a receipt for a simulated MDMS mock payment.', left, y + 8)
  pdf.save(`payment-receipt-${payment.transactionId}.pdf`)
}
