import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]

/** 单个数字在某一位置的打分明细 */
export interface DigitScore {
  digit: number
  /** 综合概率 (0~1) */
  prob: number
  /** 百分比展示分 (0~100) */
  score: number
  /** 各因子得分 (0~100) */
  factors: {
    /** 指数衰减近期热度 */
    heat: number
    /** 遗漏回补压力 */
    omission: number
    /** 一阶马尔可夫状态转移 */
    markov: number
    /** 重号/邻号倾向 */
    neighbor: number
  }
  /** 当前连续遗漏期数 */
  currentOmit: number
  /** 近 50 期出现次数 */
  recentCount: number
  /** 主要标签 */
  tag: '热号' | '回补' | '转移强' | '邻重' | '均衡'
}

/** 单位置预测结果 */
export interface PositionForecast {
  posIndex: number
  label: FourPositionLabel
  /** 全部 0~9 按得分降序 */
  ranked: DigitScore[]
  /** 推荐定位胆码（Top K） */
  picks: number[]
}

/** 第一阶段：排列三（前三位）精选组合 */
export interface Stage1Combo {
  digits: readonly [number, number, number]
  code: string
  /** 综合得分 (0~100 相对分) */
  score: number
  /** 归一化权重 */
  weight: number
  sum: number
  span: number
  oddCount: number
  bigCount: number
}

/** 第二阶段：第四位（十位）融合打分明细 */
export interface FourthDigitScore extends DigitScore {
  /** 第四位自身多因子得分 (0~100) */
  selfScore: number
  /** 前三位条件关联得分 (0~100) */
  condScore: number
  /** 关联说明 */
  condHint: string
}

/** 最终前四位精选直选组合 */
export interface FourDigitCombo {
  digits: readonly [number, number, number, number]
  code: string
  stage1Code: string
  fourthDigit: number
  /** 综合置信分 (0~100 相对分) */
  score: number
  /** 第四位在该前三位下的条件概率 (0~1) */
  condProb: number
  sum4: number
  sum3: number
  span4: number
  oddCount: number
  bigCount: number
}

/** 一次完整两阶段预测输出 */
export interface TwoStagePrediction {
  /** 目标期号 */
  targetPeriod: string
  /** 所用历史数据条数 */
  sampleSize: number
  /** 定位胆码数量 (3/4/5) */
  topK: number
  /** 各因子自适应权重 */
  weights: {
    heat: number
    omission: number
    markov: number
    neighbor: number
  }
  /** 第一阶段：排列三（万、千、百位） */
  stage1: {
    positions: readonly [PositionForecast, PositionForecast, PositionForecast]
    topCombos: Stage1Combo[]
    preferredSumRange: readonly [number, number]
    preferredSpanRange: readonly [number, number]
    preferredOddRatio: string
    preferredBigRatio: string
  }
  /** 第二阶段：定第四位（十位） */
  stage2: {
    ranked: FourthDigitScore[]
    picks: number[]
    /** 前三位主推组合各自对应的最佳第四位 */
    perStage1TopFourth: Array<{
      stage1Code: string
      topFourth: Array<{ digit: number; prob: number }>
    }>
  }
  /** 最终输出：前四位定位复式 + 精选直选 */
  final: {
    /** 四位定位胆码 [万[], 千[], 百[], 十[]] */
    duplex: readonly [number[], number[], number[], number[]]
    /** 定位复式总注数 */
    duplexBets: number
    /** 精选直选前四位 Top 10 */
    directCombos: FourDigitCombo[]
  }
}

/** 单期历史回测记录 */
export interface BacktestItem {
  period: string
  day: string
  actual4: readonly [number, number, number, number]
  actual5th: number
  prediction: TwoStagePrediction
  /** 各位是否命中定位胆码 */
  posHits: readonly [boolean, boolean, boolean, boolean]
  /** 定位胆码命中位数 (0~4) */
  hitCount: number
  /** 前三位定位复式全中 */
  stage1DuplexHit: boolean
  /** 前四位定位复式全中 */
  all4DuplexHit: boolean
  /** 精选直选 Top 10 命中前三位 */
  directStage1Hit: boolean
  /** 精选直选 Top 10 命中前四位 */
  directAll4Hit: boolean
}

/** 历史回测汇总 */
export interface BacktestSummary {
  total: number
  topK: number
  posHitRates: readonly [number, number, number, number]
  stage1DuplexHitCount: number
  stage1DuplexHitRate: number
  all4DuplexHitCount: number
  all4DuplexHitRate: number
  directStage1HitCount: number
  directAll4HitCount: number
  avgHitCount: number
  /** 新的在前 */
  items: BacktestItem[]
}

const EPS = 1e-9

function normalize(arr: number[]): number[] {
  let sum = 0
  for (let i = 0; i < arr.length; i += 1) sum += Math.max(0, arr[i])
  if (sum <= EPS) return arr.map(() => 1 / arr.length)
  return arr.map((v) => Math.max(0, v) / sum)
}

function nextPeriodString(period: string): string {
  if (!/^\d+$/.test(period)) return '下一期'
  return String(BigInt(period) + 1n)
}

/** 计算某个位置 0~9 的四维因子分布（均归一化为概率分布） */
function computePositionFactors(series: number[]) {
  const n = series.length
  const heatRaw = new Array<number>(10).fill(0)
  const recentCount = new Array<number>(10).fill(0)
  const currentOmit = new Array<number>(10).fill(0)

  // 1. EWMA 指数衰减热度（近期权重更高）
  const decay = 0.945
  let weight = 1
  const heatWindow = Math.min(n, 140)
  for (let i = n - 1; i >= n - heatWindow; i -= 1) {
    const d = series[i]
    heatRaw[d] += weight
    weight *= decay
  }
  // 近 50 期频次
  const recentWindow = Math.min(n, 50)
  for (let i = n - recentWindow; i < n; i += 1) {
    recentCount[series[i]] += 1
  }

  // 2. 遗漏回补压力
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
  // 平均遗漏约 9 期，平滑饱和函数避免极端值主导
  const omitRaw = currentOmit.map((o) => 0.15 + (1 - Math.exp(-o / 10.5)))

  // 3. 一阶马尔可夫状态转移 P(X_t = d | X_{t-1} = last)
  const lastDigit = n > 0 ? series[n - 1] : 0
  const transCount = new Array<number>(10).fill(0.55) // Laplace smoothing
  for (let i = 1; i < n; i += 1) {
    if (series[i - 1] === lastDigit) {
      // 近期转移略微加权
      const recencyBoost = i > n - 60 ? 1.35 : 1.0
      transCount[series[i]] += recencyBoost
    }
  }

  // 4. 重号 / 邻号倾向（统计近期重号与±1邻号实际发生率）
  let repeatHits = 0
  let neighborHits = 0
  const relWindow = Math.min(n - 1, 60)
  for (let i = n - relWindow; i < n; i += 1) {
    const prev = series[i - 1]
    const curr = series[i]
    if (curr === prev) repeatHits += 1
    else if (Math.abs(curr - prev) === 1 || (curr === 0 && prev === 9) || (curr === 9 && prev === 0)) {
      neighborHits += 1
    }
  }
  const repeatRate = relWindow > 0 ? (repeatHits + 1) / (relWindow + 10) : 0.1
  const neighborRate = relWindow > 0 ? (neighborHits + 2) / (relWindow + 10) : 0.2
  const otherRate = Math.max(0.05, (1 - repeatRate - neighborRate) / 7)
  const neighborRaw = new Array<number>(10).fill(otherRate)
  if (n > 0) {
    neighborRaw[lastDigit] = repeatRate
    neighborRaw[(lastDigit + 1) % 10] = neighborRate / 2
    neighborRaw[(lastDigit + 9) % 10] = neighborRate / 2
  }

  return {
    heat: normalize(heatRaw),
    omission: normalize(omitRaw),
    markov: normalize(transCount),
    neighbor: normalize(neighborRaw),
    currentOmit,
    recentCount,
  }
}

/** 轻量滚动验证，根据最近 24 期表现自适应微调四个因子权重 */
function calibrateWeights(chronological: PlwRecord[]) {
  const base = { heat: 0.34, omission: 0.24, markov: 0.26, neighbor: 0.16 }
  if (chronological.length < 55) return base

  const evalSpan = Math.min(24, chronological.length - 35)
  const scores = { heat: 0, omission: 0, markov: 0, neighbor: 0 }

  for (let offset = evalSpan; offset >= 1; offset -= 1) {
    const idx = chronological.length - offset
    const target = chronological[idx]
    for (let pos = 0; pos < 4; pos += 1) {
      const series = chronological.slice(0, idx).map((r) => r.digits[pos])
      const f = computePositionFactors(series)
      const actual = target.digits[pos]
      scores.heat += f.heat[actual]
      scores.omission += f.omission[actual]
      scores.markov += f.markov[actual]
      scores.neighbor += f.neighbor[actual]
    }
  }

  const total = scores.heat + scores.omission + scores.markov + scores.neighbor
  if (total <= EPS) return base

  // 70% 先验基础权重 + 30% 近期自适应，防止过拟合噪声
  const blend = (prior: number, empirical: number) => 0.7 * prior + 0.3 * empirical
  const wHeat = blend(base.heat, scores.heat / total)
  const wOmit = blend(base.omission, scores.omission / total)
  const wMarkov = blend(base.markov, scores.markov / total)
  const wNeighbor = blend(base.neighbor, scores.neighbor / total)
  const wSum = wHeat + wOmit + wMarkov + wNeighbor

  return {
    heat: Number((wHeat / wSum).toFixed(3)),
    omission: Number((wOmit / wSum).toFixed(3)),
    markov: Number((wMarkov / wSum).toFixed(3)),
    neighbor: Number((wNeighbor / wSum).toFixed(3)),
  }
}

/** 根据四维因子生成单位置 0~9 排名 */
function scorePosition(
  series: number[],
  posIndex: number,
  topK: number,
  weights: { heat: number; omission: number; markov: number; neighbor: number },
): PositionForecast {
  const f = computePositionFactors(series)
  const combined = new Array<number>(10)
  for (let d = 0; d < 10; d += 1) {
    combined[d] =
      weights.heat * f.heat[d] +
      weights.omission * f.omission[d] +
      weights.markov * f.markov[d] +
      weights.neighbor * f.neighbor[d]
  }
  const probs = normalize(combined)
  const maxProb = Math.max(...probs, EPS)

  const maxH = Math.max(...f.heat, EPS)
  const maxO = Math.max(...f.omission, EPS)
  const maxM = Math.max(...f.markov, EPS)
  const maxN = Math.max(...f.neighbor, EPS)

  const ranked: DigitScore[] = Array.from({ length: 10 }, (_, d) => {
    const heat = Math.round((f.heat[d] / maxH) * 100)
    const omission = Math.round((f.omission[d] / maxO) * 100)
    const markov = Math.round((f.markov[d] / maxM) * 100)
    const neighbor = Math.round((f.neighbor[d] / maxN) * 100)

    let tag: DigitScore['tag'] = '均衡'
    const topFactor = Math.max(heat, omission, markov, neighbor)
    if (topFactor >= 78) {
      if (heat === topFactor) tag = '热号'
      else if (omission === topFactor) tag = '回补'
      else if (markov === topFactor) tag = '转移强'
      else tag = '邻重'
    }

    return {
      digit: d,
      prob: probs[d],
      score: Math.round((probs[d] / maxProb) * 100),
      factors: { heat, omission, markov, neighbor },
      currentOmit: f.currentOmit[d],
      recentCount: f.recentCount[d],
      tag,
    }
  }).sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  return {
    posIndex,
    label: FOUR_POSITIONS[posIndex],
    ranked,
    picks: ranked.slice(0, topK).map((x) => x.digit),
  }
}

/** 统计前三位形态（和值、跨度、奇偶、大小）概率分布 */
function computeStage1Patterns(chronological: PlwRecord[]) {
  const sumCounts = new Array<number>(28).fill(0.4)
  const spanCounts = new Array<number>(10).fill(0.5)
  const oddCounts = new Array<number>(4).fill(0.6)
  const bigCounts = new Array<number>(4).fill(0.6)

  const window = chronological.slice(-150)
  for (let i = 0; i < window.length; i += 1) {
    const [w, q, b] = window[i].digits
    const recency = i >= window.length - 40 ? 1.35 : 1.0
    const s = w + q + b
    const sp = Math.max(w, q, b) - Math.min(w, q, b)
    const odd = (w % 2) + (q % 2) + (b % 2)
    const big = (w >= 5 ? 1 : 0) + (q >= 5 ? 1 : 0) + (b >= 5 ? 1 : 0)
    sumCounts[s] += recency
    spanCounts[sp] += recency
    oddCounts[odd] += recency
    bigCounts[big] += recency
  }

  const sumProb = normalize(sumCounts)
  const spanProb = normalize(spanCounts)
  const oddProb = normalize(oddCounts)
  const bigProb = normalize(bigCounts)

  // 找到最集中的和值区间（宽 7）和跨度区间（宽 4）
  let bestSumStart = 10
  let bestSumMass = -1
  for (let s = 3; s <= 19; s += 1) {
    let mass = 0
    for (let k = s; k <= s + 7; k += 1) mass += sumProb[k]
    if (mass > bestSumMass) {
      bestSumMass = mass
      bestSumStart = s
    }
  }

  let bestSpanStart = 3
  let bestSpanMass = -1
  for (let sp = 1; sp <= 6; sp += 1) {
    let mass = 0
    for (let k = sp; k <= sp + 3; k += 1) mass += spanProb[k]
    if (mass > bestSpanMass) {
      bestSpanMass = mass
      bestSpanStart = sp
    }
  }

  const bestOdd = oddProb.indexOf(Math.max(...oddProb))
  const bestBig = bigProb.indexOf(Math.max(...bigProb))

  return {
    sumProb,
    spanProb,
    oddProb,
    bigProb,
    preferredSumRange: [bestSumStart, bestSumStart + 7] as const,
    preferredSpanRange: [bestSpanStart, bestSpanStart + 3] as const,
    preferredOddRatio: `${bestOdd}:${3 - bestOdd}`,
    preferredBigRatio: `${bestBig}:${3 - bestBig}`,
  }
}

/** 构建第二阶段条件统计表：前三位特征 -> 第四位（十位）条件分布 */
function buildStage2Conditionals(chronological: PlwRecord[]) {
  // 1. P(D4 | D3 = bai)
  const byBai: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.5))
  // 2. P(D4 | (D1+D2+D3) % 10 = sumTail)
  const bySumTail: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.5))
  // 3. P((D4 - D3 + 10) % 10 = diff)
  const byDiff = new Array<number>(10).fill(0.6)
  // 4. D4 是否与前三位有重号
  let repeatWithStage1 = 1
  let totalCount = 3

  for (let i = 0; i < chronological.length; i += 1) {
    const [w, q, b, s] = chronological[i].digits
    const boost = i >= chronological.length - 60 ? 1.3 : 1.0
    byBai[b][s] += boost
    bySumTail[(w + q + b) % 10][s] += boost
    byDiff[(s - b + 10) % 10] += boost
    if (s === w || s === q || s === b) repeatWithStage1 += boost
    totalCount += boost
  }

  const pByBai = byBai.map(normalize)
  const pBySumTail = bySumTail.map(normalize)
  const pByDiff = normalize(byDiff)
  const pRepeat = repeatWithStage1 / totalCount

  /** 给定一组前三位 (w, q, b)，输出第四位 0~9 的条件关联概率分布 */
  function condProbForTriple(w: number, q: number, b: number): number[] {
    const sumTail = (w + q + b) % 10
    const raw = new Array<number>(10)
    const uniqueStage1 = new Set([w, q, b])
    const repeatPerDigit = pRepeat / Math.max(1, uniqueStage1.size)
    const nonRepeatPerDigit = (1 - pRepeat) / Math.max(1, 10 - uniqueStage1.size)

    for (let d4 = 0; d4 < 10; d4 += 1) {
      const p1 = pByBai[b][d4]
      const p2 = pBySumTail[sumTail][d4]
      const p3 = pByDiff[(d4 - b + 10) % 10]
      const p4 = uniqueStage1.has(d4) ? repeatPerDigit : nonRepeatPerDigit
      raw[d4] = 0.36 * p1 + 0.30 * p2 + 0.22 * p3 + 0.12 * p4
    }
    return normalize(raw)
  }

  return { condProbForTriple, pByBai, pBySumTail }
}

/**
 * 核心入口：两阶段前四位预测
 * @param historyChronological 严格按时间升序排列的历史开奖（旧 -> 新）
 * @param topK 每位输出胆码个数（3 / 4 / 5，默认 4）
 * @param explicitTargetPeriod 指定目标期号（回测时传入实际期号）
 */
export function predictFourDigits(
  historyChronological: PlwRecord[],
  topK = 4,
  explicitTargetPeriod?: string,
): TwoStagePrediction {
  const safeTopK = Math.max(2, Math.min(6, Math.trunc(topK)))
  const lastRecord = historyChronological.at(-1)
  const targetPeriod =
    explicitTargetPeriod ||
    lastRecord?.nextPeriod ||
    (lastRecord ? nextPeriodString(lastRecord.period) : '下一期')

  const weights = calibrateWeights(historyChronological)

  // === 第一阶段：排列三（万、千、百位） ===
  const s0 = historyChronological.map((r) => r.digits[0])
  const s1 = historyChronological.map((r) => r.digits[1])
  const s2 = historyChronological.map((r) => r.digits[2])
  const s3 = historyChronological.map((r) => r.digits[3])

  const pos0 = scorePosition(s0, 0, safeTopK, weights)
  const pos1 = scorePosition(s1, 1, safeTopK, weights)
  const pos2 = scorePosition(s2, 2, safeTopK, weights)
  const patterns = computeStage1Patterns(historyChronological)

  // 取万、千、百各自 Top 5 候选组合排列三前三位
  const cand0 = pos0.ranked.slice(0, 5)
  const cand1 = pos1.ranked.slice(0, 5)
  const cand2 = pos2.ranked.slice(0, 5)

  interface RawStage1 {
    digits: [number, number, number]
    logScore: number
    sum: number
    span: number
    oddCount: number
    bigCount: number
  }
  const rawTriples: RawStage1[] = []
  for (const a of cand0) {
    for (const b of cand1) {
      for (const c of cand2) {
        const sum = a.digit + b.digit + c.digit
        const span = Math.max(a.digit, b.digit, c.digit) - Math.min(a.digit, b.digit, c.digit)
        const oddCount = (a.digit % 2) + (b.digit % 2) + (c.digit % 2)
        const bigCount = (a.digit >= 5 ? 1 : 0) + (b.digit >= 5 ? 1 : 0) + (c.digit >= 5 ? 1 : 0)
        const logScore =
          Math.log(a.prob + EPS) +
          Math.log(b.prob + EPS) +
          Math.log(c.prob + EPS) +
          0.32 * Math.log(patterns.sumProb[sum] + EPS) +
          0.22 * Math.log(patterns.spanProb[span] + EPS) +
          0.16 * Math.log(patterns.oddProb[oddCount] + EPS) +
          0.16 * Math.log(patterns.bigProb[bigCount] + EPS)
        rawTriples.push({
          digits: [a.digit, b.digit, c.digit],
          logScore,
          sum,
          span,
          oddCount,
          bigCount,
        })
      }
    }
  }
  rawTriples.sort((x, y) => y.logScore - x.logScore)

  const topStage1Raw = rawTriples.slice(0, 12)
  const maxLog1 = topStage1Raw[0]?.logScore ?? 0
  const expWeights = topStage1Raw.map((t) => Math.exp((t.logScore - maxLog1) * 1.1))
  const normWeights = normalize(expWeights)

  const stage1Combos: Stage1Combo[] = topStage1Raw.slice(0, 8).map((t, idx) => ({
    digits: t.digits,
    code: t.digits.join(''),
    score: Math.round(Math.exp((t.logScore - maxLog1) * 0.45) * 100),
    weight: normWeights[idx],
    sum: t.sum,
    span: t.span,
    oddCount: t.oddCount,
    bigCount: t.bigCount,
  }))

  // === 第二阶段：基于前三位条件关联定第四位（十位） ===
  const pos3Base = scorePosition(s3, 3, safeTopK, weights)
  const selfProbByDigit = new Array<number>(10).fill(0.1)
  const selfScoreByDigit = new Array<number>(10).fill(50)
  const baseMap = new Map<number, DigitScore>()
  for (const item of pos3Base.ranked) {
    selfProbByDigit[item.digit] = item.prob
    selfScoreByDigit[item.digit] = item.score
    baseMap.set(item.digit, item)
  }

  const { condProbForTriple } = buildStage2Conditionals(historyChronological)

  // 对前三位 Top 12 组合按权重边缘化，得到第四位总体条件关联分布
  const marginalizedCond = new Array<number>(10).fill(0)
  const perStage1TopFourth: TwoStagePrediction['stage2']['perStage1TopFourth'] = []

  interface RawFourCombo {
    digits: [number, number, number, number]
    stage1Code: string
    fourthDigit: number
    jointLog: number
    condProb: number
    sum3: number
  }
  const rawFourCombos: RawFourCombo[] = []

  for (let i = 0; i < topStage1Raw.length; i += 1) {
    const triple = topStage1Raw[i]
    const wTriple = normWeights[i]
    const [w, q, b] = triple.digits
    const condDist = condProbForTriple(w, q, b)

    // 融合第四位自身走势 (58%) + 前三位条件关联 (42%)
    const fusedForTriple = normalize(
      condDist.map((cp, d4) => 0.58 * selfProbByDigit[d4] + 0.42 * cp),
    )

    for (let d4 = 0; d4 < 10; d4 += 1) {
      marginalizedCond[d4] += wTriple * condDist[d4]
    }

    const sortedFourth = fusedForTriple
      .map((prob, digit) => ({ digit, prob }))
      .sort((a, c) => c.prob - a.prob)

    if (i < 6) {
      perStage1TopFourth.push({
        stage1Code: triple.digits.join(''),
        topFourth: sortedFourth.slice(0, 3),
      })
    }

    // 每个前三位取其最佳 3 个第四位，构成候选前四位
    for (const fItem of sortedFourth.slice(0, 3)) {
      const d4 = fItem.digit
      rawFourCombos.push({
        digits: [w, q, b, d4],
        stage1Code: triple.digits.join(''),
        fourthDigit: d4,
        jointLog: triple.logScore + 1.15 * Math.log(fItem.prob + EPS),
        condProb: fItem.prob,
        sum3: triple.sum,
      })
    }
  }

  const normCond = normalize(marginalizedCond)
  const maxCond = Math.max(...normCond, EPS)

  const finalFourthProb = normalize(
    Array.from({ length: 10 }, (_, d4) => 0.58 * selfProbByDigit[d4] + 0.42 * normCond[d4]),
  )
  const maxFourthProb = Math.max(...finalFourthProb, EPS)

  const stage2Ranked: FourthDigitScore[] = Array.from({ length: 10 }, (_, d4) => {
    const base = baseMap.get(d4)!
    const condScore = Math.round((normCond[d4] / maxCond) * 100)
    const selfScore = selfScoreByDigit[d4]
    let condHint = '走势与关联均衡'
    if (condScore >= 82 && selfScore >= 75) condHint = '自身走势+前三位强共振'
    else if (condScore >= 82) condHint = '与前三位主推高度契合'
    else if (selfScore >= 82) condHint = '第四位自身走势占优'
    else if (base.currentOmit >= 14) condHint = `遗漏 ${base.currentOmit} 期回补信号`

    return {
      ...base,
      prob: finalFourthProb[d4],
      score: Math.round((finalFourthProb[d4] / maxFourthProb) * 100),
      selfScore,
      condScore,
      condHint,
    }
  }).sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  const stage2Picks = stage2Ranked.slice(0, safeTopK).map((x) => x.digit)

  // === 最终前四位精选直选 Top 10（去重） ===
  rawFourCombos.sort((a, b) => b.jointLog - a.jointLog)
  const seen4 = new Set<string>()
  const uniqueFour: RawFourCombo[] = []
  for (const item of rawFourCombos) {
    const code = item.digits.join('')
    if (seen4.has(code)) continue
    seen4.add(code)
    uniqueFour.push(item)
    if (uniqueFour.length >= 10) break
  }

  const maxJoint = uniqueFour[0]?.jointLog ?? 0
  const directCombos: FourDigitCombo[] = uniqueFour.map((item) => {
    const [w, q, b, s] = item.digits
    return {
      digits: item.digits,
      code: item.digits.join(''),
      stage1Code: item.stage1Code,
      fourthDigit: item.fourthDigit,
      score: Math.round(Math.exp((item.jointLog - maxJoint) * 0.4) * 100),
      condProb: item.condProb,
      sum4: w + q + b + s,
      sum3: item.sum3,
      span4: Math.max(w, q, b, s) - Math.min(w, q, b, s),
      oddCount: (w % 2) + (q % 2) + (b % 2) + (s % 2),
      bigCount: (w >= 5 ? 1 : 0) + (q >= 5 ? 1 : 0) + (b >= 5 ? 1 : 0) + (s >= 5 ? 1 : 0),
    }
  })

  const duplex: readonly [number[], number[], number[], number[]] = [
    pos0.picks,
    pos1.picks,
    pos2.picks,
    stage2Picks,
  ]

  return {
    targetPeriod,
    sampleSize: historyChronological.length,
    topK: safeTopK,
    weights,
    stage1: {
      positions: [pos0, pos1, pos2],
      topCombos: stage1Combos,
      preferredSumRange: patterns.preferredSumRange,
      preferredSpanRange: patterns.preferredSpanRange,
      preferredOddRatio: patterns.preferredOddRatio,
      preferredBigRatio: patterns.preferredBigRatio,
    },
    stage2: {
      ranked: stage2Ranked,
      picks: stage2Picks,
      perStage1TopFourth,
    },
    final: {
      duplex,
      duplexBets: duplex[0].length * duplex[1].length * duplex[2].length * duplex[3].length,
      directCombos,
    },
  }
}

/**
 * 严格无未来函数滚动回测：
 * 预测第 i 期时，只使用 chronological.slice(0, i) 的历史数据。
 * @param recordsNewestFirst 接口返回的降序历史（新的在前）
 * @param evalCount 回测最近多少期（如 30 / 50）
 * @param topK 每位胆码数（3 / 4 / 5）
 */
export function runBacktest(
  recordsNewestFirst: PlwRecord[],
  evalCount = 30,
  topK = 4,
): BacktestSummary {
  const chronological = [...recordsNewestFirst].reverse()
  const minTrain = 50
  const maxEval = Math.max(0, chronological.length - minTrain)
  const actualEval = Math.min(evalCount, maxEval)

  const items: BacktestItem[] = []
  const posHitTotals = [0, 0, 0, 0]
  let stage1DuplexHitCount = 0
  let all4DuplexHitCount = 0
  let directStage1HitCount = 0
  let directAll4HitCount = 0
  let totalHits = 0

  for (let i = chronological.length - 1; i >= chronological.length - actualEval; i -= 1) {
    const target = chronological[i]
    const trainSlice = chronological.slice(0, i)
    const prediction = predictFourDigits(trainSlice, topK, target.period)

    const actual4: readonly [number, number, number, number] = [
      target.digits[0],
      target.digits[1],
      target.digits[2],
      target.digits[3],
    ]
    const h0 = prediction.final.duplex[0].includes(actual4[0])
    const h1 = prediction.final.duplex[1].includes(actual4[1])
    const h2 = prediction.final.duplex[2].includes(actual4[2])
    const h3 = prediction.final.duplex[3].includes(actual4[3])
    const posHits: readonly [boolean, boolean, boolean, boolean] = [h0, h1, h2, h3]

    const hitCount = (h0 ? 1 : 0) + (h1 ? 1 : 0) + (h2 ? 1 : 0) + (h3 ? 1 : 0)
    const stage1DuplexHit = h0 && h1 && h2
    const all4DuplexHit = stage1DuplexHit && h3

    const actual3Code = `${actual4[0]}${actual4[1]}${actual4[2]}`
    const actual4Code = `${actual3Code}${actual4[3]}`
    const directStage1Hit =
      prediction.stage1.topCombos.some((c) => c.code === actual3Code) ||
      prediction.final.directCombos.some((c) => c.stage1Code === actual3Code)
    const directAll4Hit = prediction.final.directCombos.some((c) => c.code === actual4Code)

    if (h0) posHitTotals[0] += 1
    if (h1) posHitTotals[1] += 1
    if (h2) posHitTotals[2] += 1
    if (h3) posHitTotals[3] += 1
    if (stage1DuplexHit) stage1DuplexHitCount += 1
    if (all4DuplexHit) all4DuplexHitCount += 1
    if (directStage1Hit) directStage1HitCount += 1
    if (directAll4Hit) directAll4HitCount += 1
    totalHits += hitCount

    items.push({
      period: target.period,
      day: target.day,
      actual4,
      actual5th: target.digits[4],
      prediction,
      posHits,
      hitCount,
      stage1DuplexHit,
      all4DuplexHit,
      directStage1Hit,
      directAll4Hit,
    })
  }

  const denom = Math.max(1, items.length)
  return {
    total: items.length,
    topK,
    posHitRates: [
      posHitTotals[0] / denom,
      posHitTotals[1] / denom,
      posHitTotals[2] / denom,
      posHitTotals[3] / denom,
    ],
    stage1DuplexHitCount,
    stage1DuplexHitRate: stage1DuplexHitCount / denom,
    all4DuplexHitCount,
    all4DuplexHitRate: all4DuplexHitCount / denom,
    directStage1HitCount,
    directAll4HitCount,
    avgHitCount: totalHits / denom,
    items,
  }
}
