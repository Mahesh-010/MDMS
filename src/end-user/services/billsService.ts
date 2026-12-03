import API from '../../services/http'
import type {
  Bill,
  BillDay,
  BillStatus,
  Meter,
  User,
  Zone,
} from '../../shared/types'

interface JsonServerPage<T> {
  first: number
  prev: number | null
  next: number | null
  last: number
  pages: number
  items: number
  data: T[]
}

interface BillWhere {
  ownerId: { eq: string }
  status?: { eq: BillStatus } | { in: BillStatus[] }
  or?: Array<{ [field: string]: { contains: string } }>
}

export type BillSortOrder = 'newest' | 'oldest'

export interface BillsQuery {
  search: string
  status: BillStatus | 'all'
  sort: BillSortOrder
  page: number
  pageSize: number
}

export interface BillsSummary {
  total: number
  paid: number
  pending: number
  overdue: number
  outstanding: number
}

export interface BillsPageData {
  customerName: string
  bills: Bill[]
  summary: BillsSummary
  totalItems: number
  totalPages: number
}

export interface BillDetailsData {
  bill: Bill
  customer: User
  meter: Meter
  zone: Zone
  billDays: BillDay[]
}

async function getDemoCustomer(): Promise<User> {
  const response = await API.get<JsonServerPage<User>>('/users', {
    params: {
      role: 'customer',
      _page: 1,
      _per_page: 1,
    },
  })

  const customer = response.data.data[0]

  if (!customer) {
    throw new Error('No customer found in the database.')
  }

  return customer
}

async function getBillCount(where: BillWhere): Promise<number> {
  const response = await API.get<JsonServerPage<Bill>>('/bills', {
    params: {
      _where: JSON.stringify(where),
      _page: 1,
      _per_page: 1,
    },
  })

  return response.data.items
}

async function getOutstandingAmount(ownerId: string): Promise<number> {
  const where: BillWhere = {
    ownerId: { eq: ownerId },
    status: { in: ['pending', 'overdue'] },
  }
  const firstPage = await API.get<JsonServerPage<Bill>>('/bills', {
    params: {
      _where: JSON.stringify(where),
      _page: 1,
      _per_page: 1000,
    },
  })
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.data.pages - 1) }, (_, index) =>
      API.get<JsonServerPage<Bill>>('/bills', {
        params: {
          _where: JSON.stringify(where),
          _page: index + 2,
          _per_page: 1000,
        },
      }),
    ),
  )
  const outstandingBills = [
    ...firstPage.data.data,
    ...remainingPages.flatMap((page) => page.data.data),
  ]

  return outstandingBills.reduce((total, bill) => total + bill.amount, 0)
}

export async function getCustomerBills(
  query: BillsQuery,
): Promise<BillsPageData> {
  const customer = await getDemoCustomer()
  const where: BillWhere = { ownerId: { eq: customer.id } }

  if (query.status !== 'all') {
    where.status = { eq: query.status }
  }

  const search = query.search.trim()
  if (search) {
    where.or = ['id', 'meterId', 'periodStart', 'periodEnd'].map((field) => ({
      [field]: { contains: search },
    }))
  }

  const [pageResponse, total, paid, pending, overdue, outstanding] =
    await Promise.all([
    API.get<JsonServerPage<Bill>>('/bills', {
      params: {
        _where: JSON.stringify(where),
        _sort: query.sort === 'newest' ? '-issuedAt' : 'issuedAt',
        _page: query.page,
        _per_page: query.pageSize,
      },
    }),
    getBillCount({ ownerId: { eq: customer.id } }),
    getBillCount({ ownerId: { eq: customer.id }, status: { eq: 'paid' } }),
    getBillCount({ ownerId: { eq: customer.id }, status: { eq: 'pending' } }),
    getBillCount({ ownerId: { eq: customer.id }, status: { eq: 'overdue' } }),
    getOutstandingAmount(customer.id),
  ])

  return {
    customerName: customer.name,
    bills: pageResponse.data.data,
    summary: { total, paid, pending, overdue, outstanding },
    totalItems: pageResponse.data.items,
    totalPages: pageResponse.data.pages,
  }
}

export async function getBillDetails(
  billId: string,
): Promise<BillDetailsData> {
  if (!billId.trim()) {
    throw new Error('Invalid bill ID.')
  }

  const customer = await getDemoCustomer()
  const billResponse = await API.get<JsonServerPage<Bill>>('/bills', {
    params: {
      id: billId,
      ownerId: customer.id,
      _page: 1,
      _per_page: 1,
    },
  })

  const bill = billResponse.data.data[0]

  if (!bill) {
    throw new Error('Bill not found or you do not have access to it.')
  }

  const [meterResponse, zoneResponse, daysResponse] = await Promise.all([
    API.get<Meter>(`/meters/${encodeURIComponent(bill.meterId)}`),
    API.get<Zone>(`/zones/${encodeURIComponent(bill.zoneId)}`),
    API.get<JsonServerPage<BillDay>>('/billDays', {
      params: {
        billId: bill.id,
        _sort: 'date',
        _page: 1,
        _per_page: 100,
      },
    }),
  ])

  return {
    bill,
    customer,
    meter: meterResponse.data,
    zone: zoneResponse.data,
    billDays: daysResponse.data.data,
  }
}
