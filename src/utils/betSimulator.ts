import type { PlwRecord } from '@/api/history'
import {
  ALL_TIERS,
  isLineHit,
  type BacktestRow,
  type PositionedBetLine,
  type Tier,
} from '@/utils/fourDigitEngine'

export type OddsTable = Record<Tier, number>

export interface SideStats {
  /** 有中奖的期数 */
  winPeriods: number
  /** 各档位累计命中注数 */
  hitsByTier: Record<Tier, number>
  totalCost: number
  totalPrize: number
  net: number
  roi: number
  profitableWeeks: number
  maxDrawdown: number
  longestLoseStreak: number
  bustPeriod: string | null
  finalBalance: number
  minBalance: number
}

export interface BigHitItem {
  period: string
  day: string
  weekdayLabel: string
  weekIndex: number
  actual5Str: string
  source: 'model' | 'random'
  tier: 4 | 5
  code: string
  mult: number
  prize: number
}

export interface DaySim {
  dayIndex: number
  /** 星期标签，如 周一 / 周二 / ... / 周日 */
  weekdayLabel: string
  period: string
  day: string
  actual5Str: string
  cost: number
  focusSummary: string
  modelHit: boolean
  randomHit: boolean
  modelPrize: number
  randomPrize: number
  modelWeekCum: number
  randomWeekCum: number
  modelLines: PositionedBetLine[]
  randomLines: PositionedBetLine[]
  matchedModelLines: PositionedBetLine[]
  matchedRandomLines: PositionedBetLine[]
  matchedModelCodes5: string[]
  matchedRandomCodes5: string[]
}

export interface WeekSim {
  weekIndex: number
  label: string
  /** 该自然周日期范围，如 12/07~12/13 */
  dateRange: string
  startPeriod: string
  endPeriod: string
  cost: number
  modelPrize: number
  randomPrize: number
  modelProfit: number
  randomProfit: number
  modelWinDays: number
  randomWinDays: number
  bigHits: BigHitItem[]
  days: DaySim[]
}

export interface FlatSimReport {
  totalPeriods: number
  totalWeeks: number
  combosPerPeriod: number
  costPerPeriod: number
  /** 理论每期期望净盈亏（负值即为抽水） */
  theoryExpectedPerPeriod: number
  bankroll: number
  model: SideStats
  random: SideStats
  /** 当前测试期内所有四字定 / 五字定命中组合明细（按最新期优先） */
  bigHits: BigHitItem[]
  weeksNewestFirst: WeekSim[]
  curve: Array<{ period: string; model: number; random: number }>
}

function round2(v: number) {
  return Number(v.toFixed(2))
}

function computeSideStats(
  periods: string[],
  costs: number[],
  prizes: number[],
  hitsByTier: Record<Tier, number>,
  weekProfits: number[],
  bankroll: number,
): SideStats {
  let cum = 0
  let peak = 0
  let maxDD = 0
  let streak = 0
  let longest = 0
  let bust: string | null = null
  let minBal = bankroll
  let totalCost = 0
  let totalPrize = 0
  let winPeriods = 0

  for (let i = 0; i < periods.length; i += 1) {
    const c = costs[i]
    const p = prizes[i]
    if (bust === null && bankroll + cum < c) bust = periods[i]
    cum = round2(cum + p - c)
    totalCost += c
    totalPrize += p
    peak = Math.max(peak, cum)
    maxDD = Math.max(maxDD, peak - cum)
    minBal = Math.min(minBal, bankroll + cum)
    if (p > 0) {
      winPeriods += 1
      streak = 0
    } else {
      streak += 1
      longest = Math.max(longest, streak)
    }
  }

  return {
    winPeriods,
    hitsByTier,
    totalCost: round2(totalCost),
    totalPrize: round2(totalPrize),
    net: round2(cum),
    roi: totalCost > 0 ? cum / totalCost : 0,
    profitableWeeks: weekProfits.filter((v) => v > 0).length,
    maxDrawdown: round2(maxDD),
    longestLoseStreak: longest,
    bustPeriod: bust,
    finalBalance: round2(bankroll + cum),
    minBalance: round2(minBal),
  }
}

const WEEKDAY_CN = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] as const

function parseDayInfo(dayStr: string): { weekKey: string; dateRange: string; monToSunIndex: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dayStr.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const d = new Date(year, month - 1, day)
  if (Number.isNaN(d.getTime())) return null

  const monToSunIndex = (d.getDay() + 6) % 7 // 0=周一 .. 6=周日
  const mon = new Date(year, month - 1, day - monToSunIndex)
  const sun = new Date(year, month - 1, day - monToSunIndex + 6)
  const pad = (n: number) => String(n).padStart(2, '0')
  const weekKey = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`
  const dateRange = `${pad(mon.getMonth() + 1)}/${pad(mon.getDate())}~${pad(sun.getMonth() + 1)}/${pad(sun.getDate())}`
  return { weekKey, dateRange, monToSunIndex }
}

/** 每期都打、平投 1 倍、不止盈的混合打法自然周（周一到周日）对比回测 */
export function runFlatWeeklySim(
  rowsChrono: BacktestRow[],
  opts: { unitPrice: number; odds: OddsTable; bankroll: number; maxWeeks?: number },
): FlatSimReport | null {
  if (rowsChrono.length === 0) return null

  // 按自然周（周一到周日）分组
  const groupOrder: string[] = []
  const groups = new Map<string, { dateRange: string; rows: Array<{ row: BacktestRow; monToSunIndex: number }> }>()

  rowsChrono.forEach((row, idx) => {
    const info = parseDayInfo(row.day)
    const key = info ? info.weekKey : `chunk-${Math.floor(idx / 7)}`
    const dateRange = info ? info.dateRange : ''
    const monToSunIndex = info ? info.monToSunIndex : idx % 7
    let bucket = groups.get(key)
    if (!bucket) {
      bucket = { dateRange, rows: [] }
      groups.set(key, bucket)
      groupOrder.push(key)
    }
    bucket.rows.push({ row, monToSunIndex })
  })

  // 只取最近 maxWeeks 个自然周
  const selectedKeys =
    opts.maxWeeks && opts.maxWeeks > 0 ? groupOrder.slice(-opts.maxWeeks) : groupOrder
  if (selectedKeys.length === 0) return null

  const firstRow = groups.get(selectedKeys[0])!.rows[0].row
  const first = firstRow.model
  const combosPerPeriod = first.totalCombos
  const costPerPeriod = round2(
    first.lines.reduce((s, l) => s + (l.mult || 1) * opts.unitPrice, 0),
  )

  let theoryReturn = 0
  for (const t of ALL_TIERS) {
    const tierLines = first.byTier[t]
    const multSum = tierLines.reduce((s, l) => s + (l.mult || 1), 0)
    theoryReturn += (multSum / Math.pow(10, t)) * opts.odds[t] * opts.unitPrice
  }
  const theoryExpectedPerPeriod = round2(theoryReturn - costPerPeriod)

  const weeks: WeekSim[] = []
  const allBigHits: BigHitItem[] = []
  const curve: FlatSimReport['curve'] = []
  const periods: string[] = []
  const costs: number[] = []
  const mPrizes: number[] = []
  const rPrizes: number[] = []
  const mHitsByTier: Record<Tier, number> = { 2: 0, 3: 0, 4: 0, 5: 0 }
  const rHitsByTier: Record<Tier, number> = { 2: 0, 3: 0, 4: 0, 5: 0 }

  let mCum = 0
  let rCum = 0

  selectedKeys.forEach((key, wIdx) => {
    const bucket = groups.get(key)!
    const days: DaySim[] = []
    const wkBigHits: BigHitItem[] = []
    let wkCost = 0
    let mWkPrize = 0
    let rWkPrize = 0
    let mWkCum = 0
    let rWkCum = 0

    bucket.rows.forEach(({ row, monToSunIndex }) => {
      const c = round2(row.model.lines.reduce((s, l) => s + (l.mult || 1) * opts.unitPrice, 0))
      const weekdayLabel = WEEKDAY_CN[monToSunIndex] ?? `第${monToSunIndex + 1}天`
      const actual5Str = row.actual5.join('')
      let mp = 0
      for (const l of row.modelMatched) {
        const linePrize = round2(opts.odds[l.tier] * opts.unitPrice * (l.mult || 1))
        mp += linePrize
        mHitsByTier[l.tier] += 1
        if (l.tier === 4 || l.tier === 5) {
          const item: BigHitItem = {
            period: row.period,
            day: row.day,
            weekdayLabel,
            weekIndex: wIdx + 1,
            actual5Str,
            source: 'model',
            tier: l.tier,
            code: l.tier === 5 ? l.code5 : l.code4,
            mult: l.mult || 1,
            prize: linePrize,
          }
          wkBigHits.push(item)
          allBigHits.push(item)
        }
      }
      let rp = 0
      for (const l of row.randomMatched) {
        const linePrize = round2(opts.odds[l.tier] * opts.unitPrice * (l.mult || 1))
        rp += linePrize
        rHitsByTier[l.tier] += 1
        if (l.tier === 4 || l.tier === 5) {
          const item: BigHitItem = {
            period: row.period,
            day: row.day,
            weekdayLabel,
            weekIndex: wIdx + 1,
            actual5Str,
            source: 'random',
            tier: l.tier,
            code: l.tier === 5 ? l.code5 : l.code4,
            mult: l.mult || 1,
            prize: linePrize,
          }
          wkBigHits.push(item)
          allBigHits.push(item)
        }
      }
      mp = round2(mp)
      rp = round2(rp)

      wkCost = round2(wkCost + c)
      mWkPrize = round2(mWkPrize + mp)
      rWkPrize = round2(rWkPrize + rp)
      mWkCum = round2(mWkCum + mp - c)
      rWkCum = round2(rWkCum + rp - c)
      mCum = round2(mCum + mp - c)
      rCum = round2(rCum + rp - c)

      periods.push(row.period)
      costs.push(c)
      mPrizes.push(mp)
      rPrizes.push(rp)
      curve.push({ period: row.period, model: mCum, random: rCum })

      days.push({
        dayIndex: monToSunIndex + 1,
        weekdayLabel,
        period: row.period,
        day: row.day,
        actual5Str,
        cost: c,
        focusSummary: row.model.focusSummary,
        modelHit: mp > 0,
        randomHit: rp > 0,
        modelPrize: mp,
        randomPrize: rp,
        modelWeekCum: mWkCum,
        randomWeekCum: rWkCum,
        modelLines: row.model.lines,
        randomLines: row.randomLines,
        matchedModelLines: row.modelMatched,
        matchedRandomLines: row.randomMatched,
        matchedModelCodes5: row.modelMatched.map((l) => l.code5),
        matchedRandomCodes5: row.randomMatched.map((l) => l.code5),
      })
    })

    weeks.push({
      weekIndex: wIdx + 1,
      label: `第 ${wIdx + 1} 周`,
      dateRange: bucket.dateRange,
      startPeriod: bucket.rows[0].row.period,
      endPeriod: bucket.rows[bucket.rows.length - 1].row.period,
      cost: wkCost,
      modelPrize: mWkPrize,
      randomPrize: rWkPrize,
      modelProfit: mWkCum,
      randomProfit: rWkCum,
      modelWinDays: days.filter((x) => x.modelHit).length,
      randomWinDays: days.filter((x) => x.randomHit).length,
      bigHits: wkBigHits,
      days,
    })
  })

  allBigHits.sort((a, b) => b.tier - a.tier || b.period.localeCompare(a.period))

  return {
    totalPeriods: periods.length,
    totalWeeks: weeks.length,
    combosPerPeriod,
    costPerPeriod,
    theoryExpectedPerPeriod,
    bankroll: opts.bankroll,
    model: computeSideStats(periods, costs, mPrizes, mHitsByTier, weeks.map((x) => x.modelProfit), opts.bankroll),
    random: computeSideStats(periods, costs, rPrizes, rHitsByTier, weeks.map((x) => x.randomProfit), opts.bankroll),
    bigHits: allBigHits,
    weeksNewestFirst: [...weeks].reverse(),
    curve,
  }
}

/** 用户手动记入的混合模拟单（支持多人角色） */
export interface UserSimTicket {
  id: string
  createdAt: string
  /** 所属模拟玩家 ID（旧数据缺省时归入 'default'） */
  playerId?: string
  /** 所属模拟玩家名称 */
  playerName?: string
  /** 模拟单来源：daily=每日推荐，lab=策略实验室，manual=手动录入 */
  source?: 'daily' | 'lab' | 'manual'
  /** 打法备注（如 "万高千混 · 种子#8 · 运气20%"） */
  note?: string
  targetPeriod: string
  summaryLabel: string
  lines: PositionedBetLine[]
  totalCombos: number
  unitPrice: number
  odds: OddsTable
  cost: number
}

export interface SettledSimTicket extends UserSimTicket {
  status: 'pending' | 'won' | 'lost'
  actual5Str?: string
  matchedCodes5: string[]
  prize: number
  profit: number
}

export function settleUserTicket(ticket: UserSimTicket, map: Map<string, PlwRecord>): SettledSimTicket {
  const rec = map.get(ticket.targetPeriod)
  if (!rec) return { ...ticket, status: 'pending', matchedCodes5: [], prize: 0, profit: 0 }

  const matched = (ticket.lines ?? []).filter((l) => isLineHit(l, rec.digits))
  let prize = 0
  for (const l of matched) prize += (ticket.odds[l.tier] ?? 0) * ticket.unitPrice * (l.mult || 1)
  prize = round2(prize)

  return {
    ...ticket,
    status: prize > 0 ? 'won' : 'lost',
    actual5Str: rec.digits.join(''),
    matchedCodes5: matched.map((l) => l.code5),
    prize,
    profit: round2(prize - ticket.cost),
  }
}
