import type { PlwRecord } from '@/api/history'
import { isLineHit, type BacktestRow, type PosMask, type Tier } from '@/utils/fourDigitEngine'

export type OddsTable = Record<Tier, number>

export interface SideStats {
  hits: number
  totalCost: number
  totalPrize: number
  net: number
  roi: number
  profitableWeeks: number
  maxDrawdown: number
  longestLoseStreak: number
  /** 本金不够下一期成本的第一期（破产点），没破产为 null */
  bustPeriod: string | null
  finalBalance: number
  minBalance: number
}

export interface DaySim {
  dayIndex: number
  period: string
  day: string
  actual4Str: string
  cost: number
  modelHit: boolean
  randomHit: boolean
  modelPrize: number
  randomPrize: number
  modelWeekCum: number
  randomWeekCum: number
  /** 当期模型实际打的号码列表 */
  modelCodes5: string[]
  /** 当期随机对照打的号码列表 */
  randomCodes5: string[]
  /** 命中的号码（未中为 null） */
  matchedModelCode5: string | null
  matchedRandomCode5: string | null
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
  modelHits: number
  randomHits: number
  days: DaySim[]
}

export interface FlatSimReport {
  totalPeriods: number
  totalWeeks: number
  combos: number
  costPerPeriod: number
  prizePerHit: number
  theoryHitRate: number
  theoryExpectedHits: number
  breakEvenHits: number
  bankroll: number
  model: SideStats
  random: SideStats
  weeksNewestFirst: WeekSim[]
  curve: Array<{ period: string; model: number; random: number }>
}

function round2(v: number) {
  return Number(v.toFixed(2))
}

function sideStats(
  periods: string[],
  profits: number[],
  hits: boolean[],
  weekProfits: number[],
  cost: number,
  bankroll: number,
): SideStats {
  let cum = 0
  let peak = 0
  let maxDD = 0
  let streak = 0
  let longest = 0
  let bust: string | null = null
  let minBal = bankroll
  let totalPrize = 0
  for (let i = 0; i < profits.length; i += 1) {
    if (bust === null && bankroll + cum < cost) bust = periods[i]
    cum += profits[i]
    totalPrize += profits[i] + cost
    peak = Math.max(peak, cum)
    maxDD = Math.max(maxDD, peak - cum)
    minBal = Math.min(minBal, bankroll + cum)
    if (hits[i]) streak = 0
    else {
      streak += 1
      longest = Math.max(longest, streak)
    }
  }
  const totalCost = cost * profits.length
  return {
    hits: hits.filter(Boolean).length,
    totalCost: round2(totalCost),
    totalPrize: round2(totalPrize),
    net: round2(cum),
    roi: totalCost > 0 ? cum / totalCost : 0,
    profitableWeeks: weekProfits.filter((p) => p > 0).length,
    maxDrawdown: round2(maxDD),
    longestLoseStreak: longest,
    bustPeriod: bust,
    finalBalance: round2(bankroll + cum),
    minBalance: round2(minBal),
  }
}

/** 每期都打、平投、不止盈，按 7 期一周统计；模型和随机对照同时算 */
export function runFlatWeeklySim(
  rowsChrono: BacktestRow[],
  opts: { unitPrice: number; odds: OddsTable; bankroll: number },
): FlatSimReport | null {
  const aligned = rowsChrono.slice(rowsChrono.length % 7)
  if (aligned.length === 0) return null
  const first = aligned[0].model
  const combos = first.combos
  const tier = first.tier
  const cost = round2(combos * opts.unitPrice)
  const prize = round2(opts.odds[tier] * opts.unitPrice)
  const theoryHitRate = combos / Math.pow(10, tier)

  const weeks: WeekSim[] = []
  const curve: FlatSimReport['curve'] = []
  const mProfits: number[] = []
  const rProfits: number[] = []
  const mHits: boolean[] = []
  const rHits: boolean[] = []
  const periods: string[] = []
  let mCum = 0
  let rCum = 0

  for (let w = 0; w < aligned.length / 7; w += 1) {
    const slice = aligned.slice(w * 7, w * 7 + 7)
    const days: DaySim[] = []
    let mWeek = 0
    let rWeek = 0
    let mP = 0
    let rP = 0
    slice.forEach((row, d) => {
      const mp = row.modelHit ? prize : 0
      const rp = row.randomHit ? prize : 0
      mWeek = round2(mWeek + mp - cost)
      rWeek = round2(rWeek + rp - cost)
      mP += mp
      rP += rp
      mCum = round2(mCum + mp - cost)
      rCum = round2(rCum + rp - cost)
      mProfits.push(mp - cost)
      rProfits.push(rp - cost)
      mHits.push(row.modelHit)
      rHits.push(row.randomHit)
      periods.push(row.period)
      curve.push({ period: row.period, model: mCum, random: rCum })
      const matchedModel = row.model.lines.find((l) => isLineHit(l, row.actual5))?.code5 ?? null
      const matchedRand = row.randomLines.find((l) => isLineHit(l, row.actual5))?.code5 ?? null
      days.push({
        dayIndex: d + 1,
        period: row.period,
        day: row.day,
        actual4Str: row.actual5.join(''),
        cost,
        modelHit: row.modelHit,
        randomHit: row.randomHit,
        modelPrize: mp,
        randomPrize: rp,
        modelWeekCum: mWeek,
        randomWeekCum: rWeek,
        modelCodes5: row.model.lines.map((l) => l.code5),
        randomCodes5: row.randomLines.map((l) => l.code5),
        matchedModelCode5: matchedModel,
        matchedRandomCode5: matchedRand,
      })
    })
    weeks.push({
      weekIndex: w + 1,
      label: `第 ${w + 1} 周`,
      startPeriod: slice[0].period,
      endPeriod: slice[slice.length - 1].period,
      cost: round2(cost * slice.length),
      modelPrize: round2(mP),
      randomPrize: round2(rP),
      modelProfit: mWeek,
      randomProfit: rWeek,
      modelHits: days.filter((x) => x.modelHit).length,
      randomHits: days.filter((x) => x.randomHit).length,
      days,
    })
  }

  return {
    totalPeriods: aligned.length,
    totalWeeks: weeks.length,
    combos,
    costPerPeriod: cost,
    prizePerHit: prize,
    theoryHitRate,
    theoryExpectedHits: round2(theoryHitRate * aligned.length),
    breakEvenHits: Math.ceil((cost * aligned.length) / Math.max(prize, 0.01)),
    bankroll: opts.bankroll,
    model: sideStats(periods, mProfits, mHits, weeks.map((x) => x.modelProfit), cost, opts.bankroll),
    random: sideStats(periods, rProfits, rHits, weeks.map((x) => x.randomProfit), cost, opts.bankroll),
    weeksNewestFirst: [...weeks].reverse(),
    curve,
  }
}

/** 手动记下来的模拟单 */
export interface UserSimTicket {
  id: string
  createdAt: string
  targetPeriod: string
  playLabel: string
  mask: boolean[]
  picks: number[][]
  combos: number
  unitPrice: number
  prizePerHit: number
  cost: number
}

export interface SettledSimTicket extends UserSimTicket {
  status: 'pending' | 'won' | 'lost'
  actual4Str?: string
  prize: number
  profit: number
}

export function settleUserTicket(ticket: UserSimTicket, map: Map<string, PlwRecord>): SettledSimTicket {
  const rec = map.get(ticket.targetPeriod)
  if (!rec) return { ...ticket, status: 'pending', prize: 0, profit: 0 }
  let hit = true
  const len = Math.min(5, ticket.mask.length)
  for (let p = 0; p < len; p += 1) {
    if (ticket.mask[p] && !ticket.picks[p].includes(rec.digits[p])) hit = false
  }
  const prize = hit ? ticket.prizePerHit : 0
  return {
    ...ticket,
    status: hit ? 'won' : 'lost',
    actual4Str: rec.digits.join(''),
    prize,
    profit: round2(prize - ticket.cost),
  }
}

export type { PosMask }
