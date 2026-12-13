import { computed, readonly, ref } from 'vue'

import type { PlwRecord } from '@/api/history'
import {
  settleUserTicket,
  type BetPlayType,
  type SettledSimTicket,
  type UserSimTicket,
} from '@/utils/betSimulator'

const STORAGE_KEY = 'plw_sim_tickets_v1'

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
    // ignore storage quota error
  }
}

const tickets = ref<UserSimTicket[]>(loadFromStorage())

export interface AddTicketInput {
  targetPeriod: string
  playType: BetPlayType
  positions?: [number[], number[], number[], number[]]
  directCodes?: string[]
  bets: number
  unitPrice: number
  prizePerBet: number
  note?: string
}

function addTicket(input: AddTicketInput): UserSimTicket {
  const cost = Number((input.bets * input.unitPrice).toFixed(2))
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const createdAt = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`

  const ticket: UserSimTicket = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt,
    targetPeriod: input.targetPeriod,
    playType: input.playType,
    positions: input.positions,
    directCodes: input.directCodes,
    bets: input.bets,
    unitPrice: input.unitPrice,
    prizePerBet: input.prizePerBet,
    cost,
    note: input.note || '',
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

/** 模拟打码账本（自动持久化到 localStorage 并随开奖记录核对盈亏） */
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
