import { computed, readonly, ref } from 'vue'

import type { PlwRecord } from '@/api/history'
import { settleUserTicket, type OddsTable, type SettledSimTicket, type UserSimTicket } from '@/utils/betSimulator'
import { FIVE_POSITIONS, TIER_NAMES, type PositionedBetLine, type Tier } from '@/utils/fourDigitEngine'

const STORAGE_KEY = 'plw_mixed_tickets_v5'
const PLAYERS_KEY = 'plw_sim_players_v1'

export interface SimPlayer {
  id: string
  name: string
  color: string
  note?: string
}

const DEFAULT_PLAYERS: SimPlayer[] = [
  { id: 'default', name: '我（主号）', color: '#f59e0b', note: '主力跟踪账户' },
  { id: 'daily_bot', name: '每日推荐号', color: '#38bdf8', note: '严格跟打每日推荐' },
  { id: 'partner_a', name: '搭档A', color: '#10b981', note: '对照策略账户' },
]

export const PLAYER_PALETTE = ['#f59e0b', '#38bdf8', '#10b981', '#a78bfa', '#f472b6', '#fb923c', '#2dd4bf'] as const

function loadTickets(): UserSimTicket[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveTickets(list: UserSimTicket[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

function loadPlayers(): SimPlayer[] {
  try {
    const raw = localStorage.getItem(PLAYERS_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (Array.isArray(parsed) && parsed.length > 0) return parsed
  } catch {
    // ignore
  }
  return [...DEFAULT_PLAYERS]
}

function savePlayers(list: SimPlayer[]) {
  try {
    localStorage.setItem(PLAYERS_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

const tickets = ref<UserSimTicket[]>(loadTickets())
const players = ref<SimPlayer[]>(loadPlayers())

export interface AddTicketInput {
  playerId?: string
  playerName?: string
  source?: 'daily' | 'lab' | 'manual'
  note?: string
  targetPeriod: string
  summaryLabel: string
  lines: PositionedBetLine[]
  unitPrice: number
  odds: OddsTable
}

/**
 * 解析手动输入的号码文本（支持格式如：
 * "973X x2 475X x2 XX54 x1 9734" 或 "三字定 x2 973X 475X" 或每行一注）
 */
export function parseManualBetText(rawText: string, defaultMult = 1): PositionedBetLine[] {
  const lines: PositionedBetLine[] = []
  const seen = new Set<string>()
  const text = rawText.replace(/，/g, ' ').replace(/,/g, ' ').replace(/\t/g, ' ')
  const rawRows = text.split(/\r?\n/)

  for (const row of rawRows) {
    const tokens = row.trim().split(/\s+/).filter(Boolean)
    let rowMult = Math.max(1, Math.trunc(defaultMult || 1))

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i].toUpperCase()
      // 支持行前缀如 "x2" 或 "X2" 设置整行倍数
      const multPrefix = /^X(\d+)$/.exec(tok)
      if (multPrefix && i < 2) {
        rowMult = Math.max(1, Math.min(100, Number(multPrefix[1]) || 1))
        continue
      }
      // 匹配 4 位或 5 位号码（含 X / * / _ 作为占位符）
      const clean = tok.replace(/[*_?]/g, 'X')
      if (!/^[0-9X]{4,5}$/.test(clean)) continue

      const padded5 = clean.length === 4 ? `${clean}X` : clean
      const pat: [number | null, number | null, number | null, number | null, number | null] = [
        null,
        null,
        null,
        null,
        null,
      ]
      let filled = 0
      const filledIdx: number[] = []
      for (let p = 0; p < 5; p += 1) {
        if (padded5[p] !== 'X') {
          pat[p] = Number(padded5[p])
          filled += 1
          filledIdx.push(p)
        }
      }
      if (filled < 2 || filled > 5) continue
      const tier = filled as Tier
      // 若不是五字定但个位填了数字，也保持准确 pattern，但标准 2/3/4 字定为前四位
      let mult = rowMult
      const nextTok = tokens[i + 1]?.toUpperCase()
      if (nextTok && /^X(\d+)$/.test(nextTok)) {
        mult = Math.max(1, Math.min(100, Number(nextTok.slice(1)) || 1))
        i += 1
      }
      const dedupKey = `${padded5}|${mult}`
      if (seen.has(dedupKey)) continue
      seen.add(dedupKey)

      const posLabel =
        tier === 5 ? '五字定' : `${filledIdx.map((idx) => FIVE_POSITIONS[idx]).join('')}定`

      lines.push({
        tier,
        code4: padded5.slice(0, 4),
        code5: padded5,
        posLabel,
        pattern: pat,
        score: 100,
        mult,
      })
    }
  }
  return lines
}

export function buildLinesSummaryLabel(lines: PositionedBetLine[]): string {
  const parts: string[] = []
  for (const tier of [2, 3, 4, 5] as Tier[]) {
    const grp = lines.filter((l) => l.tier === tier)
    if (grp.length === 0) continue
    const mults = [...new Set(grp.map((l) => l.mult || 1))]
    const mStr = mults.length === 1 ? `x${mults[0]}` : '多倍'
    parts.push(`${TIER_NAMES[tier]}${grp.length}注(${mStr})`)
  }
  return parts.length > 0 ? parts.join(' + ') : '自定义单'
}

function addPlayer(name: string, color?: string, note?: string): SimPlayer {
  const cleanName = name.trim() || `玩家${players.value.length + 1}`
  const pickedColor = color || PLAYER_PALETTE[players.value.length % PLAYER_PALETTE.length]
  const player: SimPlayer = {
    id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    color: pickedColor,
    note: note?.trim() || '',
  }
  players.value = [...players.value, player]
  savePlayers(players.value)
  return player
}

function removePlayer(id: string) {
  if (id === 'default') return
  players.value = players.value.filter((p) => p.id !== id)
  savePlayers(players.value)
}

function hasTicketForPlayerPeriod(playerId: string, targetPeriod: string, source?: 'daily' | 'lab' | 'manual'): boolean {
  return tickets.value.some(
    (t) =>
      (t.playerId || 'default') === playerId &&
      t.targetPeriod === targetPeriod &&
      (!source || t.source === source),
  )
}

function addTicketsBatch(inputs: AddTicketInput[]) {
  if (inputs.length === 0) return 0
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`
  const created: UserSimTicket[] = []
  for (const input of inputs) {
    const pid = input.playerId || 'default'
    const pObj = players.value.find((p) => p.id === pid)
    created.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${created.length}`,
      createdAt: stamp,
      playerId: pid,
      playerName: input.playerName || pObj?.name || '我（主号）',
      source: input.source || 'lab',
      note: input.note || '',
      targetPeriod: input.targetPeriod,
      summaryLabel: input.summaryLabel,
      lines: input.lines,
      totalCombos: input.lines.length,
      unitPrice: input.unitPrice,
      odds: { ...input.odds },
      cost: Number(
        input.lines.reduce((sum, l) => sum + (l.mult || 1) * input.unitPrice, 0).toFixed(2),
      ),
    })
  }
  tickets.value = [...created, ...tickets.value].slice(0, 600)
  saveTickets(tickets.value)
  return created.length
}

function addTicket(input: AddTicketInput) {
  addTicketsBatch([input])
}

function removeTicket(id: string) {
  tickets.value = tickets.value.filter((t) => t.id !== id)
  saveTickets(tickets.value)
}

function clearTickets(playerId?: string) {
  if (playerId) {
    tickets.value = tickets.value.filter((t) => (t.playerId || 'default') !== playerId)
  } else {
    tickets.value = []
  }
  saveTickets(tickets.value)
}

export interface PlayerLeaderboardRow {
  player: SimPlayer
  total: number
  pending: number
  settled: number
  wins: number
  winRatePct: number
  totalCost: number
  settledCost: number
  totalPrize: number
  net: number
  roi: number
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

  const leaderboard = computed<PlayerLeaderboardRow[]>(() => {
    return players.value
      .map((player) => {
        const list = settledTickets.value.filter((t) => (t.playerId || 'default') === player.id)
        let totalCost = 0
        let settledCost = 0
        let totalPrize = 0
        let pending = 0
        let wins = 0
        for (const t of list) {
          totalCost += t.cost
          if (t.status === 'pending') pending += 1
          else {
            settledCost += t.cost
            totalPrize += t.prize
            if (t.status === 'won') wins += 1
          }
        }
        const settled = list.length - pending
        const net = Number((totalPrize - settledCost).toFixed(2))
        return {
          player,
          total: list.length,
          pending,
          settled,
          wins,
          winRatePct: settled > 0 ? Number(((wins / settled) * 100).toFixed(1)) : 0,
          totalCost: Number(totalCost.toFixed(2)),
          settledCost: Number(settledCost.toFixed(2)),
          totalPrize: Number(totalPrize.toFixed(2)),
          net,
          roi: settledCost > 0 ? net / settledCost : 0,
        }
      })
      .sort((a, b) => b.net - a.net || b.wins - a.wins)
  })

  return {
    tickets: readonly(tickets),
    players: readonly(players),
    settledTickets,
    summary,
    leaderboard,
    addPlayer,
    removePlayer,
    hasTicketForPlayerPeriod,
    addTicket,
    addTicketsBatch,
    removeTicket,
    clearTickets,
  }
}
