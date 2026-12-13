import type { PlwRecord } from '@/api/history'
import {
  STRATEGY_METAS,
  type BudgetStrategy,
  type HistoryEvalRow,
  type HistoryEvalSummary,
} from '@/utils/fourDigitEngine'

/** 7天周期倍投节奏（组数始终 <=30 不变，仅调整单组倍数） */
export type StakePace = 'flat' | 'gentle_step'

export const STAKE_PACES: Record<
  StakePace,
  { id: StakePace; name: string; multipliers: readonly [number, number, number, number, number, number, number]; desc: string }
> = {
  flat: {
    id: 'flat',
    name: '全程平投（最小成本）',
    multipliers: [1, 1, 1, 1, 1, 1, 1],
    desc: '第1~7天全部1倍投入，成本最低、风险极小',
  },
  gentle_step: {
    id: 'gentle_step',
    name: '后程温和保盈（1-1-1-1-2-2-2倍）',
    multipliers: [1, 1, 1, 1, 2, 2, 2],
    desc: '前4天1倍试探，若未中后3天2倍，确保第5~7天命中排三也能覆盖整周成本并净赚',
  },
}

/** 7天周期内单日执行记录 */
export interface WeekDayStep {
  dayIndex: number // 1..7
  period: string
  day: string
  actual3: string
  actual4: string
  skippedByTakeProfit: boolean
  multiplier: number
  p3Lines: number
  p4Lines: number
  totalLines: number
  cost: number
  prize: number
  dayProfit: number
  weekCumProfit: number
  hitP3: boolean
  hitP4: boolean
}

/** 单个 7天（一周）周期汇总 */
export interface WeeklyCycleSummary {
  weekIndex: number
  label: string
  startPeriod: string
  endPeriod: string
  activeDays: number
  stoppedEarlyOnDay: number | null
  weekCost: number
  weekPrize: number
  weekProfit: number
  profitable: boolean
  hitP3Count: number
  hitP4Count: number
  days: WeekDayStep[]
}

/** 多周 7天周期模拟总报告 */
export interface WeeklySimReport {
  strategy: BudgetStrategy
  maxLines: number
  unitPrice: number
  p3PrizePerUnit: number
  p4PrizePerUnit: number
  pace: StakePace
  stopOnWeekProfit: boolean
  totalWeeks: number
  profitableWeeks: number
  weekWinRate: number
  avgWeekCost: number
  minWeekCost: number
  totalCost: number
  totalPrize: number
  netProfit: number
  roi: number
  /** 最新的一周在前 */
  weeksNewestFirst: WeeklyCycleSummary[]
  /** 按期累计资金曲线（旧 -> 新） */
  curvePoints: Array<{ period: string; cumProfit: number; dayProfit: number }>
}

/** 按单注金额（基准2元）给出排三与前四默认奖金 */
export function defaultPrizesForUnit(unitPrice: number) {
  return {
    p3Prize: Number(((1040 * unitPrice) / 2).toFixed(2)),
    p4Prize: Number(((10000 * unitPrice) / 2).toFixed(2)),
  }
}

/**
 * 将历史回测记录按每 7 期（1周）切分，模拟「每期 <=30 组 + 7天周期止盈」实战表现
 */
export function runWeeklyCycleSim(
  evalSummary: HistoryEvalSummary,
  options: {
    unitPrice: number
    p3PrizePerUnit: number
    p4PrizePerUnit: number
    pace: StakePace
    stopOnWeekProfit: boolean
  },
): WeeklySimReport {
  const chronoRows: HistoryEvalRow[] = [...evalSummary.rowsNewestFirst].reverse()
  const mults = STAKE_PACES[options.pace].multipliers

  // 从旧到新每 7 期切分为一周（优先保证最近几周完整对齐）
  const remainder = chronoRows.length % 7
  const aligned = remainder === 0 ? chronoRows : chronoRows.slice(remainder)

  const weeksChrono: WeeklyCycleSummary[] = []
  const curvePoints: Array<{ period: string; cumProfit: number; dayProfit: number }> = []
  let globalCumProfit = 0
  let totalCost = 0
  let totalPrize = 0

  const numWeeks = Math.floor(aligned.length / 7)
  for (let w = 0; w < numWeeks; w += 1) {
    const slice = aligned.slice(w * 7, w * 7 + 7)
    let weekCost = 0
    let weekPrize = 0
    let weekCumProfit = 0
    let stoppedEarlyOnDay: number | null = null
    let activeDays = 0
    let hitP3Count = 0
    let hitP4Count = 0
    const days: WeekDayStep[] = []

    for (let d = 0; d < 7; d += 1) {
      const row = slice[d]
      const alreadyStopped = options.stopOnWeekProfit && stoppedEarlyOnDay !== null

      if (alreadyStopped) {
        days.push({
          dayIndex: d + 1,
          period: row.period,
          day: row.day,
          actual3: row.actual3,
          actual4: row.actual4,
          skippedByTakeProfit: true,
          multiplier: 0,
          p3Lines: 0,
          p4Lines: 0,
          totalLines: 0,
          cost: 0,
          prize: 0,
          dayProfit: 0,
          weekCumProfit,
          hitP3: false,
          hitP4: false,
        })
        curvePoints.push({
          period: row.period,
          cumProfit: globalCumProfit,
          dayProfit: 0,
        })
        continue
      }

      activeDays += 1
      const m = mults[d]
      const p3Lines = row.prediction.funnel.p3LineCount
      const p4Lines = row.prediction.funnel.p4LineCount
      const totalLines = row.prediction.activeLines.length

      const cost = Number((totalLines * options.unitPrice * m).toFixed(2))
      let prize = 0
      if (row.hitP3InActive) {
        prize += options.p3PrizePerUnit * m
        hitP3Count += 1
      }
      if (row.hitP4InActive) {
        prize += options.p4PrizePerUnit * m
        hitP4Count += 1
      }
      prize = Number(prize.toFixed(2))
      const dayProfit = Number((prize - cost).toFixed(2))

      weekCost = Number((weekCost + cost).toFixed(2))
      weekPrize = Number((weekPrize + prize).toFixed(2))
      weekCumProfit = Number((weekCumProfit + dayProfit).toFixed(2))

      totalCost = Number((totalCost + cost).toFixed(2))
      totalPrize = Number((totalPrize + prize).toFixed(2))
      globalCumProfit = Number((globalCumProfit + dayProfit).toFixed(2))

      if (options.stopOnWeekProfit && weekCumProfit > 0) {
        stoppedEarlyOnDay = d + 1
      }

      days.push({
        dayIndex: d + 1,
        period: row.period,
        day: row.day,
        actual3: row.actual3,
        actual4: row.actual4,
        skippedByTakeProfit: false,
        multiplier: m,
        p3Lines,
        p4Lines,
        totalLines,
        cost,
        prize,
        dayProfit,
        weekCumProfit,
        hitP3: row.hitP3InActive,
        hitP4: row.hitP4InActive,
      })

      curvePoints.push({
        period: row.period,
        cumProfit: globalCumProfit,
        dayProfit,
      })
    }

    weeksChrono.push({
      weekIndex: w + 1,
      label: `第 ${w + 1} 周`,
      startPeriod: slice[0].period,
      endPeriod: slice[6].period,
      activeDays,
      stoppedEarlyOnDay,
      weekCost,
      weekPrize,
      weekProfit: weekCumProfit,
      profitable: weekCumProfit > 0,
      hitP3Count,
      hitP4Count,
      days,
    })
  }

  const profitableWeeks = weeksChrono.filter((w) => w.profitable).length
  const totalWeeks = weeksChrono.length
  const netProfit = Number((totalPrize - totalCost).toFixed(2))
  const weekCosts = weeksChrono.map((w) => w.weekCost)

  return {
    strategy: evalSummary.strategy,
    maxLines: evalSummary.maxLines,
    unitPrice: options.unitPrice,
    p3PrizePerUnit: options.p3PrizePerUnit,
    p4PrizePerUnit: options.p4PrizePerUnit,
    pace: options.pace,
    stopOnWeekProfit: options.stopOnWeekProfit,
    totalWeeks,
    profitableWeeks,
    weekWinRate: totalWeeks > 0 ? profitableWeeks / totalWeeks : 0,
    avgWeekCost: totalWeeks > 0 ? Number((totalCost / totalWeeks).toFixed(2)) : 0,
    minWeekCost: weekCosts.length > 0 ? Math.min(...weekCosts) : 0,
    totalCost,
    totalPrize,
    netProfit,
    roi: totalCost > 0 ? netProfit / totalCost : 0,
    weeksNewestFirst: [...weeksChrono].reverse(),
    curvePoints,
  }
}

/** 用户手动记入的 <=30 组实战模拟单 */
export interface UserSimTicket {
  id: string
  createdAt: string
  targetPeriod: string
  strategyName: string
  /** 前三位直选号码列表（3位） */
  p3Codes: string[]
  /** 前四位直选号码列表（4位） */
  p4Codes: string[]
  totalLines: number
  unitPrice: number
  p3Prize: number
  p4Prize: number
  cost: number
}

export interface SettledSimTicket extends UserSimTicket {
  status: 'pending' | 'won' | 'lost'
  actual3?: string
  actual4?: string
  hitP3: boolean
  hitP4: boolean
  prize: number
  profit: number
}

export function settleUserTicket(
  ticket: UserSimTicket,
  recordByPeriod: Map<string, PlwRecord>,
): SettledSimTicket {
  const rec = recordByPeriod.get(ticket.targetPeriod)
  if (!rec) {
    return {
      ...ticket,
      status: 'pending',
      hitP3: false,
      hitP4: false,
      prize: 0,
      profit: 0,
    }
  }

  const [w, q, b, s] = rec.digits
  const actual3 = `${w}${q}${b}`
  const actual4 = `${w}${q}${b}${s}`

  const p3Matched = (ticket.p3Codes ?? []).filter((c) => c === actual3).length
  const p4Matched = (ticket.p4Codes ?? []).filter((c) => c === actual4).length

  const prize = Number((p3Matched * ticket.p3Prize + p4Matched * ticket.p4Prize).toFixed(2))
  const profit = Number((prize - ticket.cost).toFixed(2))

  return {
    ...ticket,
    status: prize > 0 ? 'won' : 'lost',
    actual3,
    actual4,
    hitP3: p3Matched > 0,
    hitP4: p4Matched > 0,
    prize,
    profit,
  }
}

export { STRATEGY_METAS }
