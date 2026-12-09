import { jsPDF } from 'jspdf'
import { formatCurrency } from '../../shared/utils/formatCurrency'
import { formatDate, formatDateTime } from '../../shared/utils/formatDate'
import type { Bill, Payment } from '../../shared/types'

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
    `Billing period: ${formatDate(bill.periodStart)} to ${formatDate(bill.periodEnd)}`,
    `Units consumed: ${bill.unitsConsumedKwh.toLocaleString('en-IN')} kWh`,
    `Payment date: ${formatDateTime(payment.createdAt)}`,
    `Payment method: ${payment.method === 'netBanking' ? 'Net banking' : payment.method.toUpperCase()}`,
    `Amount: ${formatCurrency(payment.amount, bill.currency)}`,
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
