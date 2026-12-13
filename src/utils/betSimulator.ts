import type { PlwRecord } from '@/api/history'
import type { BacktestItem, BacktestSummary } from '@/utils/fourDigitEngine'

/** 支持的模拟打码玩法 */
export type BetPlayType = 'four_duplex' | 'three_duplex' | 'four_direct' | 'pos_dan'

export interface PlayPreset {
  id: BetPlayType
  name: string
  shortName: string
  desc: string
  defaultUnitPrice: number
  /** 默认单注中奖奖金（按单注 2 元为基准，实际按 unitPrice / 2 等比例缩放，也可直接自定义） */
  defaultPrizePer2Yuan: number
}

export const PLAY_PRESETS: Record<BetPlayType, PlayPreset> = {
  four_duplex: {
    id: 'four_duplex',
    name: '前四位定位复式',
    shortName: '前四复式',
    desc: '万、千、百、十位各选若干号，四位全中即中奖',
    defaultUnitPrice: 2,
    defaultPrizePer2Yuan: 10000,
  },
  three_duplex: {
    id: 'three_duplex',
    name: '前三位直选复式（排三）',
    shortName: '前三复式',
    desc: '万、千、百位各选若干号，前三位全中即中奖',
    defaultUnitPrice: 2,
    defaultPrizePer2Yuan: 1040,
  },
  four_direct: {
    id: 'four_direct',
    name: '前四位精选直选',
    shortName: '前四直选',
    desc: '直接投注具体 4 位数号码，完全一致即中奖',
    defaultUnitPrice: 2,
    defaultPrizePer2Yuan: 10000,
  },
  pos_dan: {
    id: 'pos_dan',
    name: '前四位定位胆',
    shortName: '定位胆',
    desc: '万/千/百/十任意一位猜中即按位派奖',
    defaultUnitPrice: 2,
    defaultPrizePer2Yuan: 19.6,
  },
}

/** 单期历史模拟盈亏明细 */
export interface SimPeriodRow {
  period: string
  day: string
  actual4: string
  actual5th: number
  /** 本期模拟打码方案简要文字 */
  betLabel: string
  bets: number
  cost: number
  prize: number
  /** 本期净盈亏 (prize - cost) */
  profit: number
  /** 截至本期的累计净盈亏 */
  cumProfit: number
  won: boolean
  /** 命中位数（用于定位胆或展示） */
  hitCount: number
}

/** 历史自动模拟盈亏汇总 */
export interface AutoSimReport {
  playType: BetPlayType
  unitPrice: number
  prizePerBet: number
  totalPeriods: number
  winPeriods: number
  winRate: number
  totalBets: number
  totalCost: number
  totalPrize: number
  netProfit: number
  /** 投资回报率 (netProfit / totalCost) */
  roi: number
  maxDrawdown: number
  maxPeak: number
  /** 新的在前（表格展示用） */
  rowsNewestFirst: SimPeriodRow[]
  /** 旧的在前（资金曲线用） */
  curvePoints: Array<{ period: string; cumProfit: number; profit: number }>
}

/** 根据单注金额计算默认单注奖金 */
export function defaultPrizeForUnit(playType: BetPlayType, unitPrice: number): number {
  const base = PLAY_PRESETS[playType].defaultPrizePer2Yuan
  return Number(((base * unitPrice) / 2).toFixed(2))
}

/**
 * 基于历史回测结果，按指定玩法、单注金额与单注奖金，模拟过去 N 期连续打码并计算逐期与累计盈亏。
 */
export function runAutoSimPnL(
  summary: BacktestSummary,
  playType: BetPlayType,
  unitPrice: number,
  prizePerBet: number,
): AutoSimReport {
  // 按时间升序（旧 -> 新）累计盈亏
  const chronoItems: BacktestItem[] = [...summary.items].reverse()

  let cumProfit = 0
  let totalBets = 0
  let totalCost = 0
  let totalPrize = 0
  let winPeriods = 0
  let peak = 0
  let maxDrawdown = 0

  const rowsChrono: SimPeriodRow[] = chronoItems.map((item) => {
    const d = item.prediction.final.duplex
    let bets = 0
    let prize = 0
    let betLabel = ''
    let won = false

    if (playType === 'four_duplex') {
      bets = d[0].length * d[1].length * d[2].length * d[3].length
      won = item.all4DuplexHit
      prize = won ? prizePerBet : 0
      betLabel = `万${d[0].join('')} / 千${d[1].join('')} / 百${d[2].join('')} / 十${d[3].join('')}`
    } else if (playType === 'three_duplex') {
      bets = d[0].length * d[1].length * d[2].length
      won = item.stage1DuplexHit
      prize = won ? prizePerBet : 0
      betLabel = `万${d[0].join('')} / 千${d[1].join('')} / 百${d[2].join('')}`
    } else if (playType === 'four_direct') {
      const combos = item.prediction.final.directCombos
      bets = combos.length
      won = item.directAll4Hit
      prize = won ? prizePerBet : 0
      betLabel = `精选直选 ${combos.length} 注 (${combos
        .slice(0, 3)
        .map((c) => c.code)
        .join(' ')}…)`
    } else {
      // 定位胆：万/千/百/十所选号码总个数即为注数，中几位派几注奖
      bets = d[0].length + d[1].length + d[2].length + d[3].length
      prize = item.hitCount * prizePerBet
      won = prize > bets * unitPrice
      betLabel = `万${d[0].join('')} 千${d[1].join('')} 百${d[2].join('')} 十${d[3].join('')}`
    }

    const cost = Number((bets * unitPrice).toFixed(2))
    const roundedPrize = Number(prize.toFixed(2))
    const profit = Number((roundedPrize - cost).toFixed(2))

    cumProfit = Number((cumProfit + profit).toFixed(2))
    totalBets += bets
    totalCost = Number((totalCost + cost).toFixed(2))
    totalPrize = Number((totalPrize + roundedPrize).toFixed(2))
    if (roundedPrize > 0 && (playType !== 'pos_dan' || profit > 0)) {
      winPeriods += 1
    }

    if (cumProfit > peak) peak = cumProfit
    const dd = peak - cumProfit
    if (dd > maxDrawdown) maxDrawdown = dd

    return {
      period: item.period,
      day: item.day,
      actual4: item.actual4.join(''),
      actual5th: item.actual5th,
      betLabel,
      bets,
      cost,
      prize: roundedPrize,
      profit,
      cumProfit,
      won: playType === 'pos_dan' ? profit > 0 : roundedPrize > 0,
      hitCount: item.hitCount,
    }
  })

  const netProfit = Number((totalPrize - totalCost).toFixed(2))
  const totalPeriods = rowsChrono.length

  return {
    playType,
    unitPrice,
    prizePerBet,
    totalPeriods,
    winPeriods,
    winRate: totalPeriods > 0 ? winPeriods / totalPeriods : 0,
    totalBets,
    totalCost,
    totalPrize,
    netProfit,
    roi: totalCost > 0 ? netProfit / totalCost : 0,
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    maxPeak: Number(peak.toFixed(2)),
    rowsNewestFirst: [...rowsChrono].reverse(),
    curvePoints: rowsChrono.map((r) => ({
      period: r.period,
      cumProfit: r.cumProfit,
      profit: r.profit,
    })),
  }
}

/** 用户手动提交的模拟打码单 */
export interface UserSimTicket {
  id: string
  createdAt: string
  targetPeriod: string
  playType: BetPlayType
  /** 复式/定位胆选号 [万, 千, 百, 十] */
  positions?: [number[], number[], number[], number[]]
  /** 直选号码列表（如 ["1234", "5678"]） */
  directCodes?: string[]
  bets: number
  unitPrice: number
  prizePerBet: number
  cost: number
  note: string
}

/** 核对后的模拟打码单状态 */
export interface SettledSimTicket extends UserSimTicket {
  status: 'pending' | 'won' | 'lost'
  actual4?: string
  hitCount?: number
  prize: number
  profit: number
}

/** 根据最新开奖记录自动核对用户的模拟打码单 */
export function settleUserTicket(
  ticket: UserSimTicket,
  recordByPeriod: Map<string, PlwRecord>,
): SettledSimTicket {
  const rec = recordByPeriod.get(ticket.targetPeriod)
  if (!rec) {
    return {
      ...ticket,
      status: 'pending',
      prize: 0,
      profit: 0,
    }
  }

  const a = [rec.digits[0], rec.digits[1], rec.digits[2], rec.digits[3]] as const
  const actual4 = a.join('')
  let prize = 0
  let hitCount = 0

  if (ticket.playType === 'four_direct' && ticket.directCodes) {
    const matched = ticket.directCodes.filter((c) => c === actual4).length
    hitCount = matched > 0 ? 4 : 0
    prize = matched * ticket.prizePerBet
  } else if (ticket.positions) {
    const p = ticket.positions
    const h0 = p[0].includes(a[0])
    const h1 = p[1].includes(a[1])
    const h2 = p[2].includes(a[2])
    const h3 = p[3].includes(a[3])
    hitCount = (h0 ? 1 : 0) + (h1 ? 1 : 0) + (h2 ? 1 : 0) + (h3 ? 1 : 0)

    if (ticket.playType === 'four_duplex') {
      prize = h0 && h1 && h2 && h3 ? ticket.prizePerBet : 0
    } else if (ticket.playType === 'three_duplex') {
      prize = h0 && h1 && h2 ? ticket.prizePerBet : 0
    } else if (ticket.playType === 'pos_dan') {
      prize = hitCount * ticket.prizePerBet
    }
  }

  const roundedPrize = Number(prize.toFixed(2))
  const profit = Number((roundedPrize - ticket.cost).toFixed(2))
  const won = ticket.playType === 'pos_dan' ? profit > 0 : roundedPrize > 0

  return {
    ...ticket,
    status: won ? 'won' : 'lost',
    actual4,
    hitCount,
    prize: roundedPrize,
    profit,
  }
}
