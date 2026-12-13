import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]

/** 三种严格 <= 30 组的低成本方案模式 */
export type BudgetStrategy = 'hybrid_weekly' | 'p3_wheel' | 'p4_sniper'

export interface StrategyMeta {
  id: BudgetStrategy
  name: string
  badge: string
  summary: string
}

export const STRATEGY_METAS: Record<BudgetStrategy, StrategyMeta> = {
  hybrid_weekly: {
    id: 'hybrid_weekly',
    name: '周盈稳健（排三回血 + 前四冲奖）',
    badge: '推荐 · 易周盈',
    summary: '把 ≤30 组拆成「60% 排三直选防守 + 40% 前四直选冲奖」：7天内中1次排三即覆盖整周成本并盈利，同时保留万元大奖机会。',
  },
  p3_wheel: {
    id: 'p3_wheel',
    name: '高命中周回血（纯前三位旋转缩水）',
    badge: '最高命中率',
    summary: '≤30 组全部集中打前三位（排列三直选），利用旋转覆盖分散铺开，7天内命中1次拿 1040 元即可止盈收工。',
  },
  p4_sniper: {
    id: 'p4_sniper',
    name: '小成本博万元（纯前四位两步缩水）',
    badge: '以小博大',
    summary: '先缩水锁定核心前三位，再按每组配 2 个高关联第四位，严格控制在 ≤30 组前四直选，单次命中奖金 10000 元。',
  },
}

/** 单个位置 0~9 综合评分与定胆/杀号 */
export interface PositionScoreInfo {
  posIndex: number
  label: FourPositionLabel
  /** 全部 0~9 按概率降序 */
  ranked: Array<{
    digit: number
    prob: number
    score: number
    currentOmit: number
    recentCount: number
    road: 0 | 1 | 2
    tag: '热胆' | '回补' | '斜连/转移' | '温号' | '杀号候选'
  }>
  /** 核心胆码（Top 4） */
  corePicks: number[]
  /** 建议杀码（末尾 2 个极冷/低转移死码） */
  killDigits: number[]
}

/** 单注缩水输出条目（前三位或前四位） */
export interface ShrunkLine {
  /** 'p3' = 前三位直选(3位), 'p4' = 前四位直选(4位) */
  kind: 'p3' | 'p4'
  code: string
  stage1Code: string
  fourthDigit: number | null
  score: number
  sum: number
  span: number
  ac: number
  roadPattern: string
}

/** 七维缩水过滤漏斗统计 */
export interface ShrinkFunnel {
  rawTotal: number
  afterKillAndFilter: number
  stage1CoreCount: number
  finalTotalLines: number
  p3LineCount: number
  p4LineCount: number
  sumRange3: readonly [number, number]
  spanRange3: readonly [number, number]
  hotRoads3: string[]
  acMin3: number
}

/** 一次完整 <=30 组两阶段缩水预测结果 */
export interface LowCostPrediction {
  targetPeriod: string
  sampleSize: number
  /** 严格每期组数上限 (10 ~ 30) */
  maxLines: number
  strategy: BudgetStrategy
  positions: readonly [PositionScoreInfo, PositionScoreInfo, PositionScoreInfo, PositionScoreInfo]
  /** 第一步：旋转缩水后的排列三前三位核心池 */
  stage1Pool: ShrunkLine[]
  /** 第二步：针对前三位配出的前四位直选池 */
  stage2Pool: ShrunkLine[]
  /** 最终严格 <= maxLines (<=30) 的实际出单列表 */
  activeLines: ShrunkLine[]
  funnel: ShrinkFunnel
}

/** 单期历史对比项 */
export interface HistoryEvalRow {
  period: string
  day: string
  actual3: string
  actual4: string
  actual5th: number
  prediction: LowCostPrediction
  /** 各位杀号是否成功（没杀到开奖号即为杀对） */
  killSuccess: readonly [boolean, boolean, boolean, boolean]
  /** 各位核心胆码是否命中 */
  coreHits: readonly [boolean, boolean, boolean, boolean]
  /** 本期实际出单中的排三是否命中 */
  hitP3InActive: boolean
  /** 本期实际出单中的前四是否命中 */
  hitP4InActive: boolean
  /** 纯排三缩水池（Top maxLines）是否命中 */
  hitP3Pool: boolean
  /** 纯前四缩水池（Top maxLines）是否命中 */
  hitP4Pool: boolean
}

export interface HistoryEvalSummary {
  total: number
  maxLines: number
  strategy: BudgetStrategy
  killAccuracy: readonly [number, number, number, number]
  p3ActiveHits: number
  p4ActiveHits: number
  p3PoolHits: number
  p4PoolHits: number
  /** 任一命中（排三或前四）期数 */
  anyWinCount: number
  rowsNewestFirst: HistoryEvalRow[]
}

const EPS = 1e-9

function normalize(arr: number[]): number[] {
  let s = 0
  for (let i = 0; i < arr.length; i += 1) s += Math.max(0, arr[i])
  if (s <= EPS) return arr.map(() => 1 / arr.length)
  return arr.map((v) => Math.max(0, v) / s)
}

function nextPeriodString(period: string): string {
  if (!/^\d+$/.test(period)) return '下一期'
  return String(BigInt(period) + 1n)
}

/** 计算一组数字的 AC 值（数字复杂度） */
export function calcAC(digits: readonly number[]): number {
  const diffs = new Set<number>()
  for (let i = 0; i < digits.length; i += 1) {
    for (let j = i + 1; j < digits.length; j += 1) {
      diffs.add(Math.abs(digits[i] - digits[j]))
    }
  }
  return Math.max(0, diffs.size - (digits.length - 1))
}

/**
 * 单位置六维概率建模：
 * 1. EWMA 指数衰减冷温热
 * 2. 遗漏周期回补曲线（钟形回补：在平均遗漏 7~16 期区间达到峰值，超过 26 期极冷降权防死追冷码）
 * 3. 一阶马尔可夫转移 P(d | prev1)
 * 4. 二阶马尔可夫转移 P(d | prev2, prev1)
 * 5. 斜连码 / 邻重码信号（如前两期 3->4，则本期 5 或 2 斜连增权）
 * 6. 012 路短周期均衡回补
 */
function scoreSinglePosition(series: number[], posIndex: number): PositionScoreInfo {
  const n = series.length
  const heatRaw = new Array<number>(10).fill(0)
  const recentCount = new Array<number>(10).fill(0)
  const currentOmit = new Array<number>(10).fill(0)

  // 1. EWMA 近期热度
  let w = 1
  const heatWin = Math.min(n, 120)
  for (let i = n - 1; i >= n - heatWin; i -= 1) {
    heatRaw[series[i]] += w
    w *= 0.94
  }
  const win30 = Math.min(n, 30)
  for (let i = n - win30; i < n; i += 1) {
    recentCount[series[i]] += 1
  }

  // 2. 遗漏周期钟形回补（避免无脑死追 30+ 期极冷死号，重点抓温热回补 4~18 期）
  const seen = new Array<boolean>(10).fill(false)
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = series[i]
    if (!seen[d]) {
      seen[d] = true
      currentOmit[d] = n - 1 - i
    }
  }
  for (let d = 0; d < 10; d += 1) {
    if (!seen[d]) currentOmit[d] = n
  }
  const omitRaw = currentOmit.map((o) => {
    if (o <= 2) return 0.95 // 刚出过的重号/隔期号在排三排五非常高频
    if (o <= 15) return 1.0 + 0.35 * Math.sin(((o - 2) / 13) * Math.PI)
    if (o <= 24) return 0.92
    return 0.58 // 超长极冷号适当降权作为杀码候选
  })

  // 3 & 4. 一阶 + 二阶马尔可夫转移
  const prev1 = n >= 1 ? series[n - 1] : 0
  const prev2 = n >= 2 ? series[n - 2] : 0
  const m1 = new Array<number>(10).fill(0.5)
  const m2 = new Array<number>(10).fill(0.35)

  for (let i = 1; i < n; i += 1) {
    const boost = i >= n - 60 ? 1.35 : 1.0
    if (series[i - 1] === prev1) {
      m1[series[i]] += boost
    }
    if (i >= 2 && series[i - 2] === prev2 && series[i - 1] === prev1) {
      m2[series[i]] += boost * 1.6
    }
  }

  // 5. 斜连码 / 邻号 / 重号走势特征
  const trendRaw = new Array<number>(10).fill(0.08)
  if (n >= 1) {
    trendRaw[prev1] += 0.12 // 重号
    trendRaw[(prev1 + 1) % 10] += 0.13 // 右邻
    trendRaw[(prev1 + 9) % 10] += 0.13 // 左邻
  }
  if (n >= 2) {
    const step = prev1 - prev2
    if (step === 1 || step === -1) {
      const diag = prev1 + step
      if (diag >= 0 && diag <= 9) trendRaw[diag] += 0.22 // 标准三连斜连码（如 3->4->5）
    }
    if (prev1 === prev2) {
      // 前两期重号后分叉邻号
      trendRaw[(prev1 + 1) % 10] += 0.08
      trendRaw[(prev1 + 9) % 10] += 0.08
    }
  }

  // 6. 012 路近 12 期缺路回补
  const roadCounts = [0.5, 0.5, 0.5]
  const win12 = Math.min(n, 12)
  for (let i = n - win12; i < n; i += 1) {
    roadCounts[series[i] % 3] += 1
  }
  // 0路有4个号(40%)，1路2路各3个号(30%)，计算期望比值做温和纠偏
  const expectedRoad = [0.4, 0.3, 0.3]
  const totalR = roadCounts[0] + roadCounts[1] + roadCounts[2]
  const roadBoost = [0, 1, 2].map((r) => {
    const actualShare = roadCounts[r] / totalR
    return Math.max(0.75, Math.min(1.3, expectedRoad[r] / Math.max(0.08, actualShare)))
  })
  const roadRaw = Array.from({ length: 10 }, (_, d) => roadBoost[d % 3])

  const pHeat = normalize(heatRaw)
  const pOmit = normalize(omitRaw)
  const pM1 = normalize(m1)
  const pM2 = normalize(m2)
  const pTrend = normalize(trendRaw)
  const pRoad = normalize(roadRaw)

  const combined = Array.from(
    { length: 10 },
    (_, d) =>
      0.27 * pHeat[d] +
      0.20 * pOmit[d] +
      0.19 * pM1[d] +
      0.11 * pM2[d] +
      0.14 * pTrend[d] +
      0.09 * pRoad[d],
  )
  const probs = normalize(combined)
  const maxP = Math.max(...probs, EPS)

  const ranked: PositionScoreInfo['ranked'] = Array.from({ length: 10 }, (_, d) => {
    const score = Math.round((probs[d] / maxP) * 100)
    let tag: PositionScoreInfo['ranked'][number]['tag'] = '温号'
    if (pTrend[d] >= 0.16) tag = '斜连/转移'
    else if (pHeat[d] >= 0.125) tag = '热胆'
    else if (currentOmit[d] >= 7 && currentOmit[d] <= 18) tag = '回补'

    return {
      digit: d,
      prob: probs[d],
      score,
      currentOmit: currentOmit[d],
      recentCount: recentCount[d],
      road: (d % 3) as 0 | 1 | 2,
      tag,
    }
  }).sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  // 末尾 2 个标记为杀号候选
  ranked[8].tag = '杀号候选'
  ranked[9].tag = '杀号候选'

  return {
    posIndex,
    label: FOUR_POSITIONS[posIndex],
    ranked,
    corePicks: ranked.slice(0, 4).map((x) => x.digit),
    killDigits: [ranked[8].digit, ranked[9].digit],
  }
}

/** 统计前三位形态分布与容错过滤区间 */
function analyzeStage1Filters(chronological: PlwRecord[]) {
  const sumCounts = new Array<number>(28).fill(0.4)
  const spanCounts = new Array<number>(10).fill(0.5)
  const roadPatternCounts = new Map<string, number>()

  const recent = chronological.slice(-160)
  for (let i = 0; i < recent.length; i += 1) {
    const [w, q, b] = recent[i].digits
    const boost = i >= recent.length - 40 ? 1.3 : 1.0
    sumCounts[w + q + b] += boost
    spanCounts[Math.max(w, q, b) - Math.min(w, q, b)] += boost
    const rp = `${w % 3}${q % 3}${b % 3}`
    roadPatternCounts.set(rp, (roadPatternCounts.get(rp) ?? 0.3) + boost)
  }

  const sumProb = normalize(sumCounts)
  const spanProb = normalize(spanCounts)

  // 取覆盖约 80% 概率质量的最优和值区间（宽 13，通常为 7~19 或 8~20）
  let bestSumStart = 7
  let bestMass = -1
  for (let start = 5; start <= 12; start += 1) {
    let mass = 0
    for (let s = start; s <= start + 12; s += 1) mass += sumProb[s]
    if (mass > bestMass) {
      bestMass = mass
      bestSumStart = start
    }
  }
  const sumRange3: readonly [number, number] = [bestSumStart, bestSumStart + 12]
  const spanRange3: readonly [number, number] = [2, 8]

  const sortedRoads = [...roadPatternCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map((e) => e[0])

  // 检查上一期是否刚开过全奇/全偶/全大/全小，避免连续死追同一极端
  const last = chronological.at(-1)
  let lastExtremeOdd = -1
  let lastExtremeBig = -1
  if (last) {
    const [w, q, b] = last.digits
    const odd = (w % 2) + (q % 2) + (b % 2)
    const big = (w >= 5 ? 1 : 0) + (q >= 5 ? 1 : 0) + (b >= 5 ? 1 : 0)
    if (odd === 0 || odd === 3) lastExtremeOdd = odd
    if (big === 0 || big === 3) lastExtremeBig = big
  }

  return {
    sumProb,
    spanProb,
    sumRange3,
    spanRange3,
    hotRoads3: sortedRoads,
    lastExtremeOdd,
    lastExtremeBig,
  }
}

/** 第二步：前三位 -> 第四位（十位）条件概率引擎 */
function buildFourthConditionals(chronological: PlwRecord[]) {
  const byBai: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.45))
  const bySumTail: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.45))
  const bySpan: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.45))
  const byDiff = new Array<number>(10).fill(0.5)

  for (let i = 0; i < chronological.length; i += 1) {
    const [w, q, b, s] = chronological[i].digits
    const boost = i >= chronological.length - 60 ? 1.35 : 1.0
    const sumTail = (w + q + b) % 10
    const span3 = Math.max(w, q, b) - Math.min(w, q, b)
    byBai[b][s] += boost
    bySumTail[sumTail][s] += boost
    bySpan[span3][s] += boost
    byDiff[(s - b + 10) % 10] += boost
  }

  const pBai = byBai.map(normalize)
  const pTail = bySumTail.map(normalize)
  const pSpan = bySpan.map(normalize)
  const pDiff = normalize(byDiff)

  return function scoreFourthGivenTriple(
    w: number,
    q: number,
    b: number,
    selfProb4: number[],
    killSet4: Set<number>,
  ): Array<{ digit: number; prob: number; ac4: number }> {
    const tail = (w + q + b) % 10
    const sp = Math.max(w, q, b) - Math.min(w, q, b)
    const raw = new Array<number>(10)

    for (let d4 = 0; d4 < 10; d4 += 1) {
      const cond =
        0.34 * pBai[b][d4] +
        0.28 * pTail[tail][d4] +
        0.20 * pSpan[sp][d4] +
        0.18 * pDiff[(d4 - b + 10) % 10]
      let fused = 0.54 * selfProb4[d4] + 0.46 * cond

      // 四位 AC 复杂度修正：剔除四同/低复杂度废号
      const ac4 = calcAC([w, q, b, d4])
      if (ac4 <= 1) fused *= 0.35
      if (killSet4.has(d4)) fused *= 0.52

      raw[d4] = fused
    }

    const probs = normalize(raw)
    return Array.from({ length: 10 }, (_, digit) => ({
      digit,
      prob: probs[digit],
      ac4: calcAC([w, q, b, digit]),
    })).sort((a, c) => c.prob - a.prob)
  }
}

/**
 * 旋转矩阵思想 · 最大覆盖分散抽样（Max-Coverage Diversity Wheel）：
 * 从按概率排序的候选池中抽取 targetCount 组，
 * 每选入一组，对相同万/千/百位数字与相同两两数对施加覆盖衰减惩罚，
 * 避免 30 组全部挤在两三个号上，最大化单期覆盖面。
 */
function selectWheeledStage1<
  T extends { digits: [number, number, number]; rawScore: number },
>(pool: T[], targetCount: number): T[] {
  if (pool.length <= targetCount) return [...pool]

  const chosen: T[] = []
  const used = new Array<boolean>(pool.length).fill(false)
  const posUsage = [new Array<number>(10).fill(0), new Array<number>(10).fill(0), new Array<number>(10).fill(0)]
  const pairUsage = new Map<string, number>()

  for (let step = 0; step < targetCount; step += 1) {
    let bestIdx = -1
    let bestAdjusted = -Infinity

    for (let i = 0; i < pool.length; i += 1) {
      if (used[i]) continue
      const [w, q, b] = pool[i].digits
      const singleOverlap = posUsage[0][w] + posUsage[1][q] + posUsage[2][b]
      const p01 = pairUsage.get(`01:${w}${q}`) ?? 0
      const p12 = pairUsage.get(`12:${q}${b}`) ?? 0
      const p02 = pairUsage.get(`02:${w}${b}`) ?? 0
      const pairOverlap = p01 + p12 + p02

      // 两两重复超过 1 次时显著惩罚（旋转矩阵“保二争三”核心：减少无效重叠数对）
      const penalty = 0.055 * singleOverlap + 0.24 * pairOverlap
      const adjusted = pool[i].rawScore - penalty

      if (adjusted > bestAdjusted) {
        bestAdjusted = adjusted
        bestIdx = i
      }
    }

    if (bestIdx < 0) break
    used[bestIdx] = true
    const pick = pool[bestIdx]
    chosen.push(pick)

    const [w, q, b] = pick.digits
    posUsage[0][w] += 1
    posUsage[1][q] += 1
    posUsage[2][b] += 1
    pairUsage.set(`01:${w}${q}`, (pairUsage.get(`01:${w}${q}`) ?? 0) + 1)
    pairUsage.set(`12:${q}${b}`, (pairUsage.get(`12:${q}${b}`) ?? 0) + 1)
    pairUsage.set(`02:${w}${b}`, (pairUsage.get(`02:${w}${b}`) ?? 0) + 1)
  }

  return chosen
}

/**
 * 核心入口：两步缩水 + 旋转覆盖分散，严格生成 <= 30 组低成本方案
 */
export function predictLowCostLines(
  historyChronological: PlwRecord[],
  maxLines = 30,
  strategy: BudgetStrategy = 'hybrid_weekly',
  explicitTargetPeriod?: string,
): LowCostPrediction {
  const cap = Math.max(6, Math.min(30, Math.trunc(maxLines)))
  const lastRecord = historyChronological.at(-1)
  const targetPeriod =
    explicitTargetPeriod ||
    lastRecord?.nextPeriod ||
    (lastRecord ? nextPeriodString(lastRecord.period) : '下一期')

  const pos0 = scoreSinglePosition(historyChronological.map((r) => r.digits[0]), 0)
  const pos1 = scoreSinglePosition(historyChronological.map((r) => r.digits[1]), 1)
  const pos2 = scoreSinglePosition(historyChronological.map((r) => r.digits[2]), 2)
  const pos3 = scoreSinglePosition(historyChronological.map((r) => r.digits[3]), 3)

  const prob0 = new Array<number>(10).fill(0.1)
  const prob1 = new Array<number>(10).fill(0.1)
  const prob2 = new Array<number>(10).fill(0.1)
  const prob3 = new Array<number>(10).fill(0.1)
  for (const x of pos0.ranked) prob0[x.digit] = x.prob
  for (const x of pos1.ranked) prob1[x.digit] = x.prob
  for (const x of pos2.ranked) prob2[x.digit] = x.prob
  for (const x of pos3.ranked) prob3[x.digit] = x.prob

  const kill0 = new Set(pos0.killDigits)
  const kill1 = new Set(pos1.killDigits)
  const kill2 = new Set(pos2.killDigits)
  const kill3 = new Set(pos3.killDigits)

  const filters = analyzeStage1Filters(historyChronological)
  const hotRoadSet = new Set(filters.hotRoads3)

  // === 第一步：遍历排列三全集 000~999，执行「七维容错缩水过滤」 ===
  interface Candidate3 {
    digits: [number, number, number]
    code: string
    rawScore: number
    sum: number
    span: number
    ac: number
    roadPattern: string
  }

  const filteredPool: Candidate3[] = []
  for (let w = 0; w < 10; w += 1) {
    for (let q = 0; q < 10; q += 1) {
      for (let b = 0; b < 10; b += 1) {
        // 硬过滤 1：剔除豹子号（000~999 概率仅 1%，长期性价比极低）
        if (w === q && q === b) continue

        const sum = w + q + b
        const span = Math.max(w, q, b) - Math.min(w, q, b)
        const ac = calcAC([w, q, b])
        const roadPattern = `${w % 3}${q % 3}${b % 3}`
        const odd = (w % 2) + (q % 2) + (b % 2)
        const big = (w >= 5 ? 1 : 0) + (q >= 5 ? 1 : 0) + (b >= 5 ? 1 : 0)

        // 统计违反了多少个软过滤条件（允许容错 1 项，≥2 项直接缩水剔除！）
        let violations = 0
        const killHits = (kill0.has(w) ? 1 : 0) + (kill1.has(q) ? 1 : 0) + (kill2.has(b) ? 1 : 0)
        if (killHits >= 2) continue // 同时踩中2个杀码直接剔除
        if (killHits === 1) violations += 1

        if (sum < filters.sumRange3[0] || sum > filters.sumRange3[1]) violations += 1
        if (span < filters.spanRange3[0] || span > filters.spanRange3[1]) violations += 1
        if (ac < 2) violations += 1 // 组三对子号记 1 次软偏离（配合其他条件容错保留热门组三，剔除冷组三）
        if (!hotRoadSet.has(roadPattern)) violations += 1
        if (odd === filters.lastExtremeOdd || big === filters.lastExtremeBig) violations += 1

        if (violations > 1) continue

        const rawScore =
          Math.log(prob0[w] + EPS) +
          Math.log(prob1[q] + EPS) +
          Math.log(prob2[b] + EPS) +
          0.30 * Math.log(filters.sumProb[sum] + EPS) +
          0.20 * Math.log(filters.spanProb[span] + EPS) -
          0.14 * violations

        filteredPool.push({
          digits: [w, q, b],
          code: `${w}${q}${b}`,
          rawScore,
          sum,
          span,
          ac,
          roadPattern,
        })
      }
    }
  }

  filteredPool.sort((a, b) => b.rawScore - a.rawScore)
  // 取高分前 120 组进入旋转覆盖抽样池
  const topCandidatePool = filteredPool.slice(0, 120)
  const wheeled30 = selectWheeledStage1(topCandidatePool, cap)

  const maxRaw3 = wheeled30[0]?.rawScore ?? 0
  const stage1Pool: ShrunkLine[] = wheeled30.map((c) => ({
    kind: 'p3',
    code: c.code,
    stage1Code: c.code,
    fourthDigit: null,
    score: Math.max(60, Math.round(Math.exp((c.rawScore - maxRaw3) * 0.35) * 100)),
    sum: c.sum,
    span: c.span,
    ac: c.ac,
    roadPattern: c.roadPattern,
  }))

  // === 第二步：在前三位旋转核心池基础上，条件匹配定第四位（十位），生成 <= cap 组前四直选 ===
  const scoreFourth = buildFourthConditionals(historyChronological)

  // 为了覆盖均衡：前 halfPairs 组每组配 2 个最佳第四位，确保总组数精确等于 cap (<=30)
  const baseCountForP4 = Math.max(1, Math.ceil(cap / 2))
  const stage2Candidates: Array<ShrunkLine & { jointScore: number }> = []
  const fourthUsage = new Array<number>(10).fill(0)

  for (let i = 0; i < Math.min(wheeled30.length, baseCountForP4); i += 1) {
    const t = wheeled30[i]
    const [w, q, b] = t.digits
    const ranked4 = scoreFourth(w, q, b, prob3, kill3)

    // 每组前三位挑 2 个第四位（带轻微分散度激励，避免所有组都挂同一个第四位）
    const need = stage2Candidates.length + 2 <= cap ? 2 : 1
    const picked4: Array<{ digit: number; prob: number; ac4: number }> = []

    for (let step = 0; step < need; step += 1) {
      let bestItem = ranked4[0]
      let bestVal = -Infinity
      for (const item of ranked4.slice(0, 6)) {
        if (picked4.some((p) => p.digit === item.digit)) continue
        const val = Math.log(item.prob + EPS) - 0.06 * fourthUsage[item.digit]
        if (val > bestVal) {
          bestVal = val
          bestItem = item
        }
      }
      picked4.push(bestItem)
      fourthUsage[bestItem.digit] += 1
    }

    for (const f of picked4) {
      const d4 = f.digit
      const code4 = `${t.code}${d4}`
      const sum4 = w + q + b + d4
      const span4 = Math.max(w, q, b, d4) - Math.min(w, q, b, d4)
      const joint = t.rawScore + Math.log(f.prob + EPS)
      stage2Candidates.push({
        kind: 'p4',
        code: code4,
        stage1Code: t.code,
        fourthDigit: d4,
        score: 0,
        sum: sum4,
        span: span4,
        ac: f.ac4,
        roadPattern: `${t.roadPattern}${d4 % 3}`,
        jointScore: joint,
      })
      if (stage2Candidates.length >= cap) break
    }
    if (stage2Candidates.length >= cap) break
  }

  stage2Candidates.sort((a, b) => b.jointScore - a.jointScore)
  const maxJoint = stage2Candidates[0]?.jointScore ?? 0
  const stage2Pool: ShrunkLine[] = stage2Candidates.slice(0, cap).map((item) => ({
    kind: 'p4',
    code: item.code,
    stage1Code: item.stage1Code,
    fourthDigit: item.fourthDigit,
    score: Math.max(60, Math.round(Math.exp((item.jointScore - maxJoint) * 0.3) * 100)),
    sum: item.sum,
    span: item.span,
    ac: item.ac,
    roadPattern: item.roadPattern,
  }))

  // === 按用户选择的低成本策略组装最终 <= cap (<=30) 组打码单 ===
  let activeLines: ShrunkLine[] = []
  if (strategy === 'p3_wheel') {
    activeLines = stage1Pool.slice(0, cap)
  } else if (strategy === 'p4_sniper') {
    activeLines = stage2Pool.slice(0, cap)
  } else {
    // hybrid_weekly: 60% 排三回血防守 + 40% 前四冲奖，总组数严格 == cap (<=30)
    // 例如 cap=30 -> 18 组排三 + 12 组前四（由前 6 组排三各配 2 个最佳第四位）
    const p3Count = Math.round(cap * 0.6)
    const p4Count = cap - p3Count
    activeLines = [...stage1Pool.slice(0, p3Count), ...stage2Pool.slice(0, p4Count)]
  }

  const p3LineCount = activeLines.filter((x) => x.kind === 'p3').length
  const p4LineCount = activeLines.filter((x) => x.kind === 'p4').length

  return {
    targetPeriod,
    sampleSize: historyChronological.length,
    maxLines: cap,
    strategy,
    positions: [pos0, pos1, pos2, pos3],
    stage1Pool,
    stage2Pool,
    activeLines,
    funnel: {
      rawTotal: 10000,
      afterKillAndFilter: filteredPool.length,
      stage1CoreCount: stage1Pool.length,
      finalTotalLines: activeLines.length,
      p3LineCount,
      p4LineCount,
      sumRange3: filters.sumRange3,
      spanRange3: filters.spanRange3,
      hotRoads3: filters.hotRoads3.slice(0, 5),
      acMin3: 2,
    },
  }
}

/**
 * 历史滚动实测评估（严格无未来函数：第 i 期只用 i 之前的历史开奖）
 */
export function evaluateHistoryLowCost(
  recordsNewestFirst: PlwRecord[],
  evalPeriods = 56,
  maxLines = 30,
  strategy: BudgetStrategy = 'hybrid_weekly',
): HistoryEvalSummary {
  const chrono = [...recordsNewestFirst].reverse()
  const minTrain = 45
  const actualEval = Math.min(evalPeriods, Math.max(0, chrono.length - minTrain))

  const rowsNewestFirst: HistoryEvalRow[] = []
  const killOkCounts = [0, 0, 0, 0]
  let p3ActiveHits = 0
  let p4ActiveHits = 0
  let p3PoolHits = 0
  let p4PoolHits = 0
  let anyWinCount = 0

  for (let i = chrono.length - 1; i >= chrono.length - actualEval; i -= 1) {
    const target = chrono[i]
    const train = chrono.slice(0, i)
    const pred = predictLowCostLines(train, maxLines, strategy, target.period)

    const [w, q, b, s, fifth] = target.digits
    const actual3 = `${w}${q}${b}`
    const actual4 = `${w}${q}${b}${s}`

    const k0 = !pred.positions[0].killDigits.includes(w)
    const k1 = !pred.positions[1].killDigits.includes(q)
    const k2 = !pred.positions[2].killDigits.includes(b)
    const k3 = !pred.positions[3].killDigits.includes(s)
    if (k0) killOkCounts[0] += 1
    if (k1) killOkCounts[1] += 1
    if (k2) killOkCounts[2] += 1
    if (k3) killOkCounts[3] += 1

    const coreHits: readonly [boolean, boolean, boolean, boolean] = [
      pred.positions[0].corePicks.includes(w),
      pred.positions[1].corePicks.includes(q),
      pred.positions[2].corePicks.includes(b),
      pred.positions[3].corePicks.includes(s),
    ]

    const hitP3InActive = pred.activeLines.some((l) => l.kind === 'p3' && l.code === actual3)
    const hitP4InActive = pred.activeLines.some((l) => l.kind === 'p4' && l.code === actual4)
    const hitP3Pool = pred.stage1Pool.some((l) => l.code === actual3)
    const hitP4Pool = pred.stage2Pool.some((l) => l.code === actual4)

    if (hitP3InActive) p3ActiveHits += 1
    if (hitP4InActive) p4ActiveHits += 1
    if (hitP3Pool) p3PoolHits += 1
    if (hitP4Pool) p4PoolHits += 1
    if (hitP3InActive || hitP4InActive) anyWinCount += 1

    rowsNewestFirst.push({
      period: target.period,
      day: target.day,
      actual3,
      actual4,
      actual5th: fifth,
      prediction: pred,
      killSuccess: [k0, k1, k2, k3],
      coreHits,
      hitP3InActive,
      hitP4InActive,
      hitP3Pool,
      hitP4Pool,
    })
  }

  const denom = Math.max(1, rowsNewestFirst.length)
  return {
    total: rowsNewestFirst.length,
    maxLines,
    strategy,
    killAccuracy: [
      killOkCounts[0] / denom,
      killOkCounts[1] / denom,
      killOkCounts[2] / denom,
      killOkCounts[3] / denom,
    ],
    p3ActiveHits,
    p4ActiveHits,
    p3PoolHits,
    p4PoolHits,
    anyWinCount,
    rowsNewestFirst,
  }
}
