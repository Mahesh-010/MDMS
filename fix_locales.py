import json

bills_en = {
    "loading": "Loading bills and payments...",
    "subtitle": "View your electricity bills and payment history.",
    "unableToLoadBills": "Unable to load bills",
    "unableToLoadBillingInformation": "Unable to load billing information.",
    "unableToLoadPaymentHistory": "Unable to load payment history.",
    "billsTab": "Bills",
    "paymentHistoryTab": "Payment history",
    "billingHistory": "Billing History",
    "allBillingRecords": "All your electricity billing records",
    "paymentHistory": "Payment History",
    "successfulPayments": "Successful payments recorded for your account.",
    "noPaymentsYet": "No payments yet",
    "successfulPaymentsAppear": "Successful bill payments will appear here.",
    "noBillsFound": "No bills found",
    "tryChangingSearch": "Try changing your search or payment status filter.",
    "clearFiltersBtn": "Clear filters",
    "demoPaymentProcessor": "This demo uses a local mock payment processor. Never enter real card details.",
    "billId": "Bill ID",
    "billingPeriod": "Billing Period",
    "issueDate": "Issue Date",
    "dueDate": "Due Date",
    "consumption": "Consumption",
    "amount": "Amount",
    "status": "Status",
    "action": "Action",
    "viewDetails": "View details",
    "payNowShort": "Pay now",
    "transactionId": "Transaction ID",
    "method": "Method",
    "receipt": "Receipt",
    "netBanking": "Net banking",
    "viewReceiptShort": "View receipt",
    "newestFirst": "Newest first",
    "oldestFirst": "Oldest first",
    "allStatuses": "All statuses",
    "allSeverities": "All severities",
    "critical": "Critical",
    "warning": "Warning",
    "info": "Info",
    "open": "Open",
    "acknowledged": "Acknowledged",
    "resolved": "Resolved",
    "retry": "Try again"
}

with open('src/i18n/locales/en.json', 'r', encoding='utf-8') as f:
    en = json.load(f)
en['bills'] = bills_en
with open('src/i18n/locales/en.json', 'w', encoding='utf-8') as f:
    json.dump(en, f, ensure_ascii=False, indent=2)

print('en.json updated')