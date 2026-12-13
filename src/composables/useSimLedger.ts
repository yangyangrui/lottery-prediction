import { computed, readonly, ref } from 'vue'

import type { PlwRecord } from '@/api/history'
import { settleUserTicket, type OddsTable, type SettledSimTicket, type UserSimTicket } from '@/utils/betSimulator'
import type { PositionedBetLine } from '@/utils/fourDigitEngine'

const STORAGE_KEY = 'plw_mixed_tickets_v5'

function load(): UserSimTicket[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function save(list: UserSimTicket[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

const tickets = ref<UserSimTicket[]>(load())

export interface AddTicketInput {
  targetPeriod: string
  summaryLabel: string
  lines: PositionedBetLine[]
  unitPrice: number
  odds: OddsTable
}

function addTicket(input: AddTicketInput) {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const ticket: UserSimTicket = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    targetPeriod: input.targetPeriod,
    summaryLabel: input.summaryLabel,
    lines: input.lines,
    totalCombos: input.lines.length,
    unitPrice: input.unitPrice,
    odds: { ...input.odds },
    cost: Number(
      input.lines.reduce((sum, l) => sum + (l.mult || 1) * input.unitPrice, 0).toFixed(2),
    ),
  }
  tickets.value = [ticket, ...tickets.value].slice(0, 300)
  save(tickets.value)
}

function removeTicket(id: string) {
  tickets.value = tickets.value.filter((t) => t.id !== id)
  save(tickets.value)
}

function clearTickets() {
  tickets.value = []
  save([])
}

export function useSimLedger(recordsGetter: () => readonly PlwRecord[]) {
  const settledTickets = computed<SettledSimTicket[]>(() => {
    const map = new Map<string, PlwRecord>()
    for (const r of recordsGetter()) if (r.period) map.set(r.period, r)
    return tickets.value.map((t) => settleUserTicket(t, map))
  })

  const summary = computed(() => {
    let totalCost = 0
    let settledCost = 0
    let totalPrize = 0
    let pending = 0
    let wins = 0
    for (const t of settledTickets.value) {
      totalCost += t.cost
      if (t.status === 'pending') pending += 1
      else {
        settledCost += t.cost
        totalPrize += t.prize
        if (t.status === 'won') wins += 1
      }
    }
    const net = Number((totalPrize - settledCost).toFixed(2))
    return {
      total: settledTickets.value.length,
      pending,
      settled: settledTickets.value.length - pending,
      wins,
      totalCost: Number(totalCost.toFixed(2)),
      totalPrize: Number(totalPrize.toFixed(2)),
      net,
      roi: settledCost > 0 ? net / settledCost : 0,
    }
  })

  return { tickets: readonly(tickets), settledTickets, summary, addTicket, removeTicket, clearTickets }
}
