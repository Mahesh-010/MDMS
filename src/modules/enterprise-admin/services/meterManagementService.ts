
import API from '../../../services/http'
import { getApiTablePage, type ApiTableQuery, type ApiTableResult } from './apiTableService'
import type { Meter, MeterStatus, User, Zone } from '../../../shared/types'

interface JsonServerPage<T> {
  pages: number
  data: T[]
}

export interface EnterpriseMeterRecord {
  meter: Meter
  owner: User | null
  zone: Zone | null
}

export interface MeterAssignmentOptions {
  customers: User[]
  zones: Zone[]
}

export interface UpdateMeterDetailsInput {
  serialNumber: string
  ownerId: string
  zoneId: string
}

async function getAllRecords<T>(endpoint: string): Promise<T[]> {
  const response = await API.get<JsonServerPage<T>>(endpoint, {
    params: { _page: 1, _per_page: 100 },
  })

  const firstPage = response.data

  if (firstPage.pages <= 1) return firstPage.data

  const remaining = await Promise.all(
    Array.from({ length: firstPage.pages - 1 }, (_, index) =>
      API.get<JsonServerPage<T>>(endpoint, {
        params: { _page: index + 2, _per_page: 100 },
      }),
    ),
  )

  return [
    ...firstPage.data,
    ...remaining.flatMap((page) => page.data.data),
  ]
}

export async function getEnterpriseMeters(): Promise<EnterpriseMeterRecord[]> {
  const [meters, users, zones] = await Promise.all([
    getAllRecords<Meter>('/meters'),
    getAllRecords<User>('/users'),
    getAllRecords<Zone>('/zones'),
  ])

  const usersById = new Map(users.map((user) => [user.id, user]))
  const zonesById = new Map(zones.map((zone) => [zone.id, zone]))

  return meters.map((meter) => ({
    meter,
    owner: usersById.get(meter.ownerId) ?? null,
    zone: zonesById.get(meter.zoneId) ?? null,
  }))
}

export async function getMeterAssignmentOptions(): Promise<MeterAssignmentOptions> {
  const [customers, zones] = await Promise.all([
    getAllRecords<User>('/users'),
    getAllRecords<Zone>('/zones'),
  ])

  return {
    customers: customers.filter((customer) => customer.role === 'customer'),
    zones,
  }
}

export async function getEnterpriseMetersPage(
  query: ApiTableQuery,
): Promise<ApiTableResult<EnterpriseMeterRecord>> {
  const [page, users, zones] = await Promise.all([
    getApiTablePage<Meter>('/meters', {
      ...query,
      searchFields: ['serialNumber', 'id', 'ownerId', 'zoneId'],
      filters: { status: query.filters?.status ?? '', zoneId: query.filters?.zoneId ?? '' },
    }),
    getAllRecords<User>('/users'),
    getAllRecords<Zone>('/zones'),
  ])
  const usersById = new Map(users.map((user) => [user.id, user]))
  const zonesById = new Map(zones.map((zone) => [zone.id, zone]))
  return {
    ...page,
    records: page.records.map((meter) => ({
      meter,
      owner: usersById.get(meter.ownerId) ?? null,
      zone: zonesById.get(meter.zoneId) ?? null,
    })),
  }
}

export async function updateMeterStatus(
  meterId: string,
  status: MeterStatus,
): Promise<Meter> {
  if (status === 'active') {
    const [meters, users, zones] = await Promise.all([
      getAllRecords<Meter>('/meters'),
      getAllRecords<User>('/users'),
      getAllRecords<Zone>('/zones'),
    ])
    const meter = meters.find((item) => item.id === meterId)
    if (!meter) throw new Error('The selected meter could not be found.')
    const owner = users.find((item) => item.id === meter.ownerId)
    if (!owner || owner.role !== 'customer' || owner.status !== 'active') {
      throw new Error('A meter can only be activated for an active customer.')
    }
    if (
      !zones.some((zone) => zone.id === meter.zoneId && zone.status === 'active')
    ) {
      throw new Error('A meter can only be activated in an active zone.')
    }
    if (owner.zoneId !== meter.zoneId) {
      throw new Error('The meter customer must belong to its assigned zone.')
    }
  }

  const response = await API.patch<Meter>(
    `/meters/${encodeURIComponent(meterId)}`,
    { status },
  )

  return response.data
}

export async function updateMeterDetails(
  meterId: string,
  input: UpdateMeterDetailsInput,
): Promise<Meter> {
  const [meters, users, zones] = await Promise.all([
    getAllRecords<Meter>('/meters'),
    getAllRecords<User>('/users'),
    getAllRecords<Zone>('/zones'),
  ])

  const currentMeter = meters.find((meter) => meter.id === meterId)
  if (!currentMeter) throw new Error('The selected meter could not be found.')

  const serialNumber = input.serialNumber.trim()
  const ownerId = input.ownerId.trim()
  const zoneId = input.zoneId.trim()

  if (!serialNumber || !ownerId || !zoneId) {
    throw new Error('Meter serial number, customer, and zone are required.')
  }

  const duplicateSerial = meters.some(
    (meter) =>
      meter.id !== meterId &&
      meter.serialNumber.trim().toLowerCase() === serialNumber.toLowerCase(),
  )
  if (duplicateSerial) {
    throw new Error('Another meter already uses this serial number.')
  }

  const zone = zones.find((item) => item.id === zoneId)
  if (!zone || zone.status !== 'active') {
    throw new Error('Select an active zone for this meter.')
  }

  const owner = users.find((item) => item.id === ownerId)
  if (!owner || owner.role !== 'customer') {
    throw new Error('Select a valid customer account.')
  }
  if (owner.status !== 'active') {
    throw new Error('Meters cannot be assigned to an inactive customer.')
  }
  if (owner.zoneId !== zoneId) {
    throw new Error('The selected customer must belong to the selected zone.')
  }

  const response = await API.patch<Meter>(
    `/meters/${encodeURIComponent(meterId)}`,
    { serialNumber, ownerId, zoneId },
  )

  return response.data
}
