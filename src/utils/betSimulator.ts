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

export interface DaySim {
  dayIndex: number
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
  matchedModelCodes5: string[]
  matchedRandomCodes5: string[]
}

export interface WeekSim {
  weekIndex: number
  label: string
  startPeriod: string
  endPeriod: string
  cost: number
  modelPrize: number
  randomPrize: number
  modelProfit: number
  randomProfit: number
  modelWinDays: number
  randomWinDays: number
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

/** 每期都打、平投 1 倍、不止盈的混合打法 7 天周期对比回测 */
export function runFlatWeeklySim(
  rowsChrono: BacktestRow[],
  opts: { unitPrice: number; odds: OddsTable; bankroll: number },
): FlatSimReport | null {
  const aligned = rowsChrono.slice(rowsChrono.length % 7)
  if (aligned.length === 0) return null

  const first = aligned[0].model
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
  const curve: FlatSimReport['curve'] = []
  const periods: string[] = []
  const costs: number[] = []
  const mPrizes: number[] = []
  const rPrizes: number[] = []
  const mHitsByTier: Record<Tier, number> = { 2: 0, 3: 0, 4: 0, 5: 0 }
  const rHitsByTier: Record<Tier, number> = { 2: 0, 3: 0, 4: 0, 5: 0 }

  let mCum = 0
  let rCum = 0

  for (let w = 0; w < aligned.length / 7; w += 1) {
    const slice = aligned.slice(w * 7, w * 7 + 7)
    const days: DaySim[] = []
    let wkCost = 0
    let mWkPrize = 0
    let rWkPrize = 0
    let mWkCum = 0
    let rWkCum = 0

    slice.forEach((row, d) => {
      const c = round2(row.model.lines.reduce((s, l) => s + (l.mult || 1) * opts.unitPrice, 0))
      let mp = 0
      for (const l of row.modelMatched) {
        mp += opts.odds[l.tier] * opts.unitPrice * (l.mult || 1)
        mHitsByTier[l.tier] += 1
      }
      let rp = 0
      for (const l of row.randomMatched) {
        rp += opts.odds[l.tier] * opts.unitPrice * (l.mult || 1)
        rHitsByTier[l.tier] += 1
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
        dayIndex: d + 1,
        period: row.period,
        day: row.day,
        actual5Str: row.actual5.join(''),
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
        matchedModelCodes5: row.modelMatched.map((l) => l.code5),
        matchedRandomCodes5: row.randomMatched.map((l) => l.code5),
      })
    })

    weeks.push({
      weekIndex: w + 1,
      label: `第 ${w + 1} 周`,
      startPeriod: slice[0].period,
      endPeriod: slice[slice.length - 1].period,
      cost: wkCost,
      modelPrize: mWkPrize,
      randomPrize: rWkPrize,
      modelProfit: mWkCum,
      randomProfit: rWkCum,
      modelWinDays: days.filter((x) => x.modelHit).length,
      randomWinDays: days.filter((x) => x.randomHit).length,
      days,
    })
  }

  return {
    totalPeriods: aligned.length,
    totalWeeks: weeks.length,
    combosPerPeriod,
    costPerPeriod,
    theoryExpectedPerPeriod,
    bankroll: opts.bankroll,
    model: computeSideStats(periods, costs, mPrizes, mHitsByTier, weeks.map((x) => x.modelProfit), opts.bankroll),
    random: computeSideStats(periods, costs, rPrizes, rHitsByTier, weeks.map((x) => x.randomProfit), opts.bankroll),
    weeksNewestFirst: [...weeks].reverse(),
    curve,
  }
}

/** 用户手动记入的混合模拟单 */
export interface UserSimTicket {
  id: string
  createdAt: string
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
