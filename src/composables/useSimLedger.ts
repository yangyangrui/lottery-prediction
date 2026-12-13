import { computed, readonly, ref } from 'vue'

import type { PlwRecord } from '@/api/history'
import {
  settleUserTicket,
  type SettledSimTicket,
  type UserSimTicket,
} from '@/utils/betSimulator'
import type { PositionedBetLine } from '@/utils/fourDigitEngine'

const STORAGE_KEY = 'plw_pyramid_234_tickets_v3'

function loadFromStorage(): UserSimTicket[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as UserSimTicket[]) : []
  } catch {
    return []
  }
}

function saveToStorage(list: UserSimTicket[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

const tickets = ref<UserSimTicket[]>(loadFromStorage())

export interface AddPyramidTicketInput {
  targetPeriod: string
  modeName: string
  lines: PositionedBetLine[]
  unitPrice: number
  m2: number
  odds2: number
  odds3: number
  odds4: number
}

function addTicket(input: AddPyramidTicketInput): UserSimTicket {
  // 硬性守护：单期绝不超过 30 组
  const safeLines = input.lines.slice(0, 30)
  const n2 = safeLines.filter((x) => x.tier === 2).length
  const n34 = safeLines.length - n2
  const m2 = Math.max(1, input.m2)
  const cost = Number(((n2 * m2 + n34) * input.unitPrice).toFixed(2))

  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const createdAt = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`

  const ticket: UserSimTicket = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt,
    targetPeriod: input.targetPeriod,
    modeName: input.modeName,
    lines: safeLines,
    totalLines: safeLines.length,
    unitPrice: input.unitPrice,
    m2,
    odds2: input.odds2,
    odds3: input.odds3,
    odds4: input.odds4,
    cost,
  }

  tickets.value = [ticket, ...tickets.value].slice(0, 200)
  saveToStorage(tickets.value)
  return ticket
}

function removeTicket(id: string) {
  tickets.value = tickets.value.filter((t) => t.id !== id)
  saveToStorage(tickets.value)
}

function clearTickets() {
  tickets.value = []
  saveToStorage([])
}

export function useSimLedger(recordsGetter: () => readonly PlwRecord[]) {
  const settledTickets = computed<SettledSimTicket[]>(() => {
    const map = new Map<string, PlwRecord>()
    for (const r of recordsGetter()) {
      if (r.period) map.set(r.period, r)
    }
    return tickets.value.map((t) => settleUserTicket(t, map))
  })

  const summary = computed(() => {
    let totalCost = 0
    let settledCost = 0
    let totalPrize = 0
    let pendingCount = 0
    let winCount = 0
    let settledCount = 0

    for (const t of settledTickets.value) {
      totalCost += t.cost
      if (t.status === 'pending') {
        pendingCount += 1
      } else {
        settledCount += 1
        settledCost += t.cost
        totalPrize += t.prize
        if (t.status === 'won') winCount += 1
      }
    }

    const netProfit = Number((totalPrize - settledCost).toFixed(2))
    return {
      totalTickets: settledTickets.value.length,
      pendingCount,
      settledCount,
      winCount,
      totalCost: Number(totalCost.toFixed(2)),
      settledCost: Number(settledCost.toFixed(2)),
      totalPrize: Number(totalPrize.toFixed(2)),
      netProfit,
      roi: settledCost > 0 ? netProfit / settledCost : 0,
    }
  })

  return {
    tickets: readonly(tickets),
    settledTickets,
    summary,
    addTicket,
    removeTicket,
    clearTickets,
  }
}
