import { jsPDF } from 'jspdf'
import type { BillDetailsData } from './billsService'

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))
}

function formatAmount(amount: number, currency: string): string {
  const formattedAmount = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)

  return `${currency} ${formattedAmount}`
}

export function downloadBillPdf(details: BillDetailsData): void {
  const { bill, customer, meter, zone } = details
  const pdf = new jsPDF()
  const left = 18
  const right = 192
  let y = 20

  const ensureSpace = (height: number) => {
    if (y + height > 280) {
      pdf.addPage()
      y = 20
    }
  }

  const addSection = (heading: string, lines: string[]) => {
    ensureSpace(14 + lines.length * 8)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(12)
    pdf.text(heading, left, y)
    y += 8
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(10)

    for (const line of lines) {
      const wrapped = pdf.splitTextToSize(line, right - left)
      ensureSpace(wrapped.length * 6 + 2)
      pdf.text(wrapped, left, y)
      y += wrapped.length * 6 + 2
    }

    y += 5
  }

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(20)
  pdf.text('Electricity Bill', left, y)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.text(`Generated ${formatDate(new Date().toISOString())}`, right, y, {
    align: 'right',
  })
  y += 12
  pdf.setDrawColor(190)
  pdf.line(left, y, right, y)
  y += 10

  addSection('Bill Information', [
    `Bill ID: ${bill.id}`,
    `Status: ${bill.status}`,
    `Issued: ${formatDate(bill.issuedAt)}`,
    `Due: ${formatDate(bill.dueAt)}`,
    `Paid: ${bill.paidAt ? formatDate(bill.paidAt) : 'Not recorded'}`,
  ])
  addSection('Customer Details', [
    `Name: ${customer.name}`,
    `Customer ID: ${customer.id}`,
    `Email: ${customer.email}`,
    `Phone: ${customer.phone ?? 'Not provided'}`,
    `Address: ${customer.address.street}, ${customer.address.city}, ${customer.address.state} ${customer.address.postalCode}`,
  ])
  addSection('Meter Details', [
    `Meter ID: ${meter.id}`,
    `Serial number: ${meter.serialNumber}`,
    `Status: ${meter.status}`,
    `Zone: ${zone.name} (${zone.code})`,
    `Installation date: ${formatDate(meter.installedAt)}`,
  ])
  addSection('Billing Period and Charges', [
    `Period: ${formatDate(bill.periodStart)} to ${formatDate(bill.periodEnd)}`,
    `Consumption: ${bill.unitsConsumedKwh.toLocaleString('en-IN')} kWh`,
    `Total amount: ${formatAmount(bill.amount, bill.currency)}`,
  ])

  pdf.save(`bill-${bill.id}.pdf`)
}
