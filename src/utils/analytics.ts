import type { PlwRecord } from '@/api/history'
import { FOUR_POSITIONS, type FourPositionLabel } from '@/utils/fourDigitEngine'

export interface DigitStat {
  digit: number
  count: number
  rate: number
  currentOmit: number
  maxOmit: number
}

export interface PositionAnalytics {
  posIndex: number
  label: FourPositionLabel
  digits: DigitStat[]
  hotDigits: number[]
  coldDigits: number[]
  maxCount: number
  maxCurrentOmit: number
}

export interface RatioItem {
  label: string
  count: number
  rate: number
}

export interface AnalyticsSnapshot {
  windowSize: number
  positions: PositionAnalytics[]
  /** 前三位和值分布 (0..27) */
  stage1SumDist: Array<{ sum: number; count: number }>
  /** 前三位跨度分布 (0..9) */
  stage1SpanDist: Array<{ span: number; count: number }>
  /** 前三位奇偶比 */
  stage1OddDist: RatioItem[]
  /** 前三位大小比 */
  stage1BigDist: RatioItem[]
  /** 近 20 期前三位和值走势（旧 -> 新） */
  recentSumTrend: Array<{ period: string; sum3: number; sum4: number }>
  /** 百位(row 0..9) -> 十位(col 0..9) 共现矩阵 */
  baiToShiMatrix: number[][]
  baiToShiMax: number
  /** 前三位和值尾(row 0..9) -> 十位(col 0..9) 共现矩阵 */
  sumTailToShiMatrix: number[][]
  sumTailToShiMax: number
  /** 近 20 期前四位分位走势（旧 -> 新） */
  recentLineTrend: Array<{
    period: string
    shortPeriod: string
    digits: readonly [number, number, number, number]
  }>
}

/** 计算可视化数据分析快照 */
export function computeAnalytics(recordsNewestFirst: PlwRecord[], windowSize = 100): AnalyticsSnapshot {
  const slicedNewest = recordsNewestFirst.slice(0, windowSize)
  const chronological = [...slicedNewest].reverse()
  const n = chronological.length

  const positions: PositionAnalytics[] = FOUR_POSITIONS.map((label, posIndex) => {
    const counts = new Array<number>(10).fill(0)
    const currentOmit = new Array<number>(10).fill(0)
    const maxOmit = new Array<number>(10).fill(0)
    const runningOmit = new Array<number>(10).fill(0)

    for (let i = 0; i < n; i += 1) {
      const hit = chronological[i].digits[posIndex]
      counts[hit] += 1
      for (let d = 0; d < 10; d += 1) {
        if (d === hit) {
          runningOmit[d] = 0
        } else {
          runningOmit[d] += 1
          if (runningOmit[d] > maxOmit[d]) maxOmit[d] = runningOmit[d]
        }
      }
    }
    for (let d = 0; d < 10; d += 1) {
      currentOmit[d] = runningOmit[d]
    }

    const digits: DigitStat[] = Array.from({ length: 10 }, (_, d) => ({
      digit: d,
      count: counts[d],
      rate: n > 0 ? counts[d] / n : 0,
      currentOmit: currentOmit[d],
      maxOmit: maxOmit[d],
    }))

    const sortedByCount = [...digits].sort((a, b) => b.count - a.count || a.digit - b.digit)
    const hotDigits = sortedByCount.slice(0, 3).map((x) => x.digit)
    const coldDigits = sortedByCount.slice(-3).reverse().map((x) => x.digit)

    return {
      posIndex,
      label,
      digits,
      hotDigits,
      coldDigits,
      maxCount: Math.max(...counts, 1),
      maxCurrentOmit: Math.max(...currentOmit, 1),
    }
  })

  // 前三位形态
  const sumCounts = new Array<number>(28).fill(0)
  const spanCounts = new Array<number>(10).fill(0)
  const oddCounts = new Array<number>(4).fill(0)
  const bigCounts = new Array<number>(4).fill(0)

  const baiToShiMatrix: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0))
  const sumTailToShiMatrix: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0))

  for (const r of chronological) {
    const [w, q, b, s] = r.digits
    const sum3 = w + q + b
    const span3 = Math.max(w, q, b) - Math.min(w, q, b)
    const odd = (w % 2) + (q % 2) + (b % 2)
    const big = (w >= 5 ? 1 : 0) + (q >= 5 ? 1 : 0) + (b >= 5 ? 1 : 0)

    sumCounts[sum3] += 1
    spanCounts[span3] += 1
    oddCounts[odd] += 1
    bigCounts[big] += 1

    baiToShiMatrix[b][s] += 1
    sumTailToShiMatrix[sum3 % 10][s] += 1
  }

  let baiToShiMax = 1
  let sumTailToShiMax = 1
  for (let r = 0; r < 10; r += 1) {
    for (let c = 0; c < 10; c += 1) {
      if (baiToShiMatrix[r][c] > baiToShiMax) baiToShiMax = baiToShiMatrix[r][c]
      if (sumTailToShiMatrix[r][c] > sumTailToShiMax) sumTailToShiMax = sumTailToShiMatrix[r][c]
    }
  }

  const denom = Math.max(1, n)
  const stage1OddDist: RatioItem[] = [3, 2, 1, 0].map((odd) => ({
    label: `${odd}奇${3 - odd}偶`,
    count: oddCounts[odd],
    rate: oddCounts[odd] / denom,
  }))
  const stage1BigDist: RatioItem[] = [3, 2, 1, 0].map((big) => ({
    label: `${big}大${3 - big}小`,
    count: bigCounts[big],
    rate: bigCounts[big] / denom,
  }))

  const last20 = chronological.slice(-20)
  const recentSumTrend = last20.map((r) => {
    const [w, q, b, s] = r.digits
    return {
      period: r.period.slice(-3) || r.period,
      sum3: w + q + b,
      sum4: w + q + b + s,
    }
  })

  const recentLineTrend = last20.map((r) => ({
    period: r.period,
    shortPeriod: r.period.slice(-3) || r.period,
    digits: [r.digits[0], r.digits[1], r.digits[2], r.digits[3]] as const,
  }))

  return {
    windowSize: n,
    positions,
    stage1SumDist: sumCounts.map((count, sum) => ({ sum, count })),
    stage1SpanDist: spanCounts.map((count, span) => ({ span, count })),
    stage1OddDist,
    stage1BigDist,
    recentSumTrend,
    baiToShiMatrix,
    baiToShiMax,
    sumTailToShiMatrix,
    sumTailToShiMax,
    recentLineTrend,
  }
}
