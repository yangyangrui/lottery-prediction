import type { PlwRecord } from '@/api/history'
import {
  isLineHit,
  PORTFOLIO_METAS,
  type ComboPortfolioMode,
  type PositionedBetLine,
  type PyramidHistoryRow,
  type PyramidHistorySummary,
} from '@/utils/fourDigitEngine'

/**
 * 7天周期分层资金管理节奏：
 * 核心原则：组数始终 <=30 不变；
 * 仅对【二字定】做温和保盈追倍，【三字定 & 四字定】全程保持 1 倍最小成本平挂（绝不翻倍烧钱！）
 */
export type StakePace = 'smart_tiered' | 'gentle_tiered' | 'flat_all'

export interface StakePaceMeta {
  id: StakePace
  name: string
  /** 二字定第 1..7 天倍数 */
  m2: readonly [number, number, number, number, number, number, number]
  /** 三字定 & 四字定第 1..7 天倍数（恒 1 倍） */
  m34: readonly [number, number, number, number, number, number, number]
  desc: string
}

export const STAKE_PACES: Record<StakePace, StakePaceMeta> = {
  smart_tiered: {
    id: 'smart_tiered',
    name: '分层智能保盈（推荐 · 二字定1-1-1-2-3-4-6倍 / 三四字恒1倍）',
    m2: [1, 1, 1, 2, 3, 4, 6],
    m34: [1, 1, 1, 1, 1, 1, 1],
    desc: '前3天1倍平打；若未中，第4~7天仅对二字定温和加倍，确保第1~7天任意一天中出二字定都能覆盖整周全部成本并净赚，三/四字定全程1倍平挂不浪费本金。',
  },
  gentle_tiered: {
    id: 'gentle_tiered',
    name: '轻度分层追盈（二字定1-1-1-2-2-3-4倍 / 三四字恒1倍）',
    m2: [1, 1, 1, 2, 2, 3, 4],
    m34: [1, 1, 1, 1, 1, 1, 1],
    desc: '进一步压低单周极端最大投入，前5天内命中二字定即盈利。',
  },
  flat_all: {
    id: 'flat_all',
    name: '全程1倍平投（永不加倍）',
    m2: [1, 1, 1, 1, 1, 1, 1],
    m34: [1, 1, 1, 1, 1, 1, 1],
    desc: '每天固定1倍投入，前3天命中二字定即盈利，依靠三字定/四字定爆发拉升总收益。',
  },
}

/** 7天周期内单日执行记录 */
export interface WeekDayStep {
  dayIndex: number
  period: string
  day: string
  actual4Str: string
  skippedByTakeProfit: boolean
  m2: number
  m34: number
  n2: number
  n3: number
  n4: number
  totalLines: number
  cost: number
  prize: number
  dayProfit: number
  weekCumProfit: number
  hit2Count: number
  hit3Count: number
  hit4Count: number
  matchedCodes5: string[]
}

/** 单周（7期）汇总 */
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
  hit2Total: number
  hit3Total: number
  hit4Total: number
  days: WeekDayStep[]
}

/** 多周 7天周期模拟总报告 */
export interface WeeklySimReport {
  mode: ComboPortfolioMode
  maxLines: number
  /** 基础单组金额（元，如 1元 或 2元） */
  unitPrice: number
  /** 赔率倍数（1元中多少元，常见 95 / 950 / 9500 或 97 / 970 / 9700） */
  odds2: number
  odds3: number
  odds4: number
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
  hit2Total: number
  hit3Total: number
  hit4Total: number
  weeksNewestFirst: WeeklyCycleSummary[]
  curvePoints: Array<{ period: string; cumProfit: number; dayProfit: number }>
}

/**
 * 按每 7 期（1周）切分历史数据，运行「二字定+三字定+四字定 (<=30组) 分层止盈」实战回测
 */
export function runWeeklyPyramidSim(
  evalSummary: PyramidHistorySummary,
  options: {
    unitPrice: number
    odds2: number
    odds3: number
    odds4: number
    pace: StakePace
    stopOnWeekProfit: boolean
  },
): WeeklySimReport {
  const chronoRows: PyramidHistoryRow[] = [...evalSummary.rowsNewestFirst].reverse()
  const paceCfg = STAKE_PACES[options.pace]

  const remainder = chronoRows.length % 7
  const aligned = remainder === 0 ? chronoRows : chronoRows.slice(remainder)

  const weeksChrono: WeeklyCycleSummary[] = []
  const curvePoints: Array<{ period: string; cumProfit: number; dayProfit: number }> = []
  let globalCumProfit = 0
  let totalCost = 0
  let totalPrize = 0
  let hit2Total = 0
  let hit3Total = 0
  let hit4Total = 0

  const numWeeks = Math.floor(aligned.length / 7)
  for (let w = 0; w < numWeeks; w += 1) {
    const slice = aligned.slice(w * 7, w * 7 + 7)
    let weekCost = 0
    let weekPrize = 0
    let weekCumProfit = 0
    let stoppedEarlyOnDay: number | null = null
    let activeDays = 0
    let wkH2 = 0
    let wkH3 = 0
    let wkH4 = 0
    const days: WeekDayStep[] = []

    for (let d = 0; d < 7; d += 1) {
      const row = slice[d]
      const alreadyStopped = options.stopOnWeekProfit && stoppedEarlyOnDay !== null

      if (alreadyStopped) {
        days.push({
          dayIndex: d + 1,
          period: row.period,
          day: row.day,
          actual4Str: row.actual4Str,
          skippedByTakeProfit: true,
          m2: 0,
          m34: 0,
          n2: 0,
          n3: 0,
          n4: 0,
          totalLines: 0,
          cost: 0,
          prize: 0,
          dayProfit: 0,
          weekCumProfit,
          hit2Count: 0,
          hit3Count: 0,
          hit4Count: 0,
          matchedCodes5: [],
        })
        curvePoints.push({
          period: row.period,
          cumProfit: globalCumProfit,
          dayProfit: 0,
        })
        continue
      }

      activeDays += 1
      const m2 = paceCfg.m2[d]
      const m34 = paceCfg.m34[d]
      const n2 = row.prediction.lines2.length
      const n3 = row.prediction.lines3.length
      const n4 = row.prediction.lines4.length
      const totalLines = n2 + n3 + n4

      const cost = Number(((n2 * m2 + (n3 + n4) * m34) * options.unitPrice).toFixed(2))
      const prize = Number(
        (
          (row.hit2Count * options.odds2 * m2 +
            row.hit3Count * options.odds3 * m34 +
            row.hit4Count * options.odds4 * m34) *
          options.unitPrice
        ).toFixed(2),
      )
      const dayProfit = Number((prize - cost).toFixed(2))

      wkH2 += row.hit2Count
      wkH3 += row.hit3Count
      wkH4 += row.hit4Count
      hit2Total += row.hit2Count
      hit3Total += row.hit3Count
      hit4Total += row.hit4Count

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
        actual4Str: row.actual4Str,
        skippedByTakeProfit: false,
        m2,
        m34,
        n2,
        n3,
        n4,
        totalLines,
        cost,
        prize,
        dayProfit,
        weekCumProfit,
        hit2Count: row.hit2Count,
        hit3Count: row.hit3Count,
        hit4Count: row.hit4Count,
        matchedCodes5: row.matchedCodes5,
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
      hit2Total: wkH2,
      hit3Total: wkH3,
      hit4Total: wkH4,
      days,
    })
  }

  const profitableWeeks = weeksChrono.filter((w) => w.profitable).length
  const totalWeeks = weeksChrono.length
  const netProfit = Number((totalPrize - totalCost).toFixed(2))
  const weekCosts = weeksChrono.map((w) => w.weekCost)

  return {
    mode: evalSummary.mode,
    maxLines: evalSummary.maxLines,
    unitPrice: options.unitPrice,
    odds2: options.odds2,
    odds3: options.odds3,
    odds4: options.odds4,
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
    hit2Total,
    hit3Total,
    hit4Total,
    weeksNewestFirst: [...weeksChrono].reverse(),
    curvePoints,
  }
}

/** 用户手动保存的 <=30 组二/三/四字定实战单 */
export interface UserSimTicket {
  id: string
  createdAt: string
  targetPeriod: string
  modeName: string
  lines: PositionedBetLine[]
  totalLines: number
  unitPrice: number
  /** 二字定倍数（如处于周内第几天追盈） */
  m2: number
  odds2: number
  odds3: number
  odds4: number
  cost: number
}

export interface SettledSimTicket extends UserSimTicket {
  status: 'pending' | 'won' | 'lost'
  actual4Str?: string
  matchedCodes5: string[]
  hit2Count: number
  hit3Count: number
  hit4Count: number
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
      matchedCodes5: [],
      hit2Count: 0,
      hit3Count: 0,
      hit4Count: 0,
      prize: 0,
      profit: 0,
    }
  }

  const actual4: readonly [number, number, number, number] = [
    rec.digits[0],
    rec.digits[1],
    rec.digits[2],
    rec.digits[3],
  ]

  let hit2Count = 0
  let hit3Count = 0
  let hit4Count = 0
  const matchedCodes5: string[] = []

  for (const l of ticket.lines ?? []) {
    if (isLineHit(l, actual4)) {
      matchedCodes5.push(l.code5)
      if (l.tier === 2) hit2Count += 1
      else if (l.tier === 3) hit3Count += 1
      else if (l.tier === 4) hit4Count += 1
    }
  }

  const m2 = ticket.m2 || 1
  const prize = Number(
    (
      (hit2Count * ticket.odds2 * m2 + hit3Count * ticket.odds3 + hit4Count * ticket.odds4) *
      ticket.unitPrice
    ).toFixed(2),
  )
  const profit = Number((prize - ticket.cost).toFixed(2))

  return {
    ...ticket,
    status: prize > 0 ? 'won' : 'lost',
    actual4Str: actual4.join(''),
    matchedCodes5,
    hit2Count,
    hit3Count,
    hit4Count,
    prize,
    profit,
  }
}

export { PORTFOLIO_METAS }
