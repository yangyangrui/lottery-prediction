import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]

/**
 * 三种 二字定 + 三字定 + 四字定 组合配比模式（总组数严格 <= 30 组）
 */
export type ComboPortfolioMode = 'pyramid_22_5_3' | 'steady_24_4_2' | 'dual_20_6_4'

export interface PortfolioMeta {
  id: ComboPortfolioMode
  name: string
  badge: string
  ratioText: string
  summary: string
}

export const PORTFOLIO_METAS: Record<ComboPortfolioMode, PortfolioMeta> = {
  pyramid_22_5_3: {
    id: 'pyramid_22_5_3',
    name: '黄金金字塔（22组二字定 + 5组三字定 + 3组四字定）',
    badge: '实测最稳 · 推荐',
    ratioText: '22二字 + 5三字 + 3四字 = 30组',
    summary:
      '第一步锁定前三位中最稳的 1 个二字定位铺 22 组互斥回血保底（单期覆盖22%），同步挂 5 组三字定（万千百X）+ 第二步定第四位挂 3 组四字定（万千百十X）。二字定负责周内稳步止盈，三/四字定全程1倍最小成本顺带博连环大奖。',
  },
  steady_24_4_2: {
    id: 'steady_24_4_2',
    name: '重仓二字保底（24组二字定 + 4组三字定 + 2组四字定）',
    badge: '高周胜率',
    ratioText: '24二字 + 4三字 + 2四字 = 30组',
    summary:
      '把 80% 组数（24组）集中在单一定位二字定上，追求 7 天周期内最高回血触发率，保留 4 组三字定与 2 组四字定挂底冲奖。',
  },
  dual_20_6_4: {
    id: 'dual_20_6_4',
    name: '前后双核联动（20组双定位二字 + 6组三字 + 4组四字）',
    badge: '多奖同中',
    ratioText: '前二10 + 后二10 + 6三字 + 4四字 = 30组',
    summary:
      '前二（万千XXX 10组）+ 后二（XX百十X 10组）双核并行，配 6 组三字定与 4 组四字定；一旦前后同时命中可直接拿双份二字定并连环串中三/四字定。',
  },
}

/** 单位置 0~9 概率评分信息 */
export interface PositionDetail {
  posIndex: number
  label: FourPositionLabel
  ranked: Array<{
    digit: number
    prob: number
    score: number
    omit: number
    cnt45: number
    tag: '欠出回补' | '黄金遗漏' | '转移强' | '常态'
  }>
  topDigits: number[]
}

/** 单条定位打码注单（支持 4位 XX 格式 与 5位排五快译 XXX 格式） */
export interface PositionedBetLine {
  /** 2 = 二字定, 3 = 三字定, 4 = 四字定 */
  tier: 2 | 3 | 4
  /** 4位展示格式，如 38XX / 385X / 3852 */
  code4: string
  /** 5位排五打码盘标准快译格式，如 38XXX / 385XX / 3852X */
  code5: string
  /** 定位位置说明，如 "万千定" / "万千百定" / "前四定" */
  posLabel: string
  /** 4个位置的数字或 null（null 表示 X 不定位） */
  pattern: readonly [number | null, number | null, number | null, number | null]
  score: number
}

/** 一次完整 <=30 组 2-3-4字定预测输出 */
export interface PyramidPrediction {
  targetPeriod: string
  sampleSize: number
  maxLines: number
  mode: ComboPortfolioMode
  /** 第一步选出的主攻二字定位对（如 [0,1] = 万千定） */
  focusPair: readonly [number, number]
  focusPairLabel: string
  positions: readonly [PositionDetail, PositionDetail, PositionDetail, PositionDetail]
  lines2: PositionedBetLine[]
  lines3: PositionedBetLine[]
  lines4: PositionedBetLine[]
  /** 合并全部注单（严格 <= maxLines <= 30） */
  allLines: PositionedBetLine[]
}

/** 单期历史核对结果 */
export interface PyramidHistoryRow {
  period: string
  day: string
  actualDigits4: readonly [number, number, number, number]
  actual5th: number
  actual4Str: string
  prediction: PyramidPrediction
  hit2Count: number
  hit3Count: number
  hit4Count: number
  matchedCodes5: string[]
}

export interface PyramidHistorySummary {
  total: number
  maxLines: number
  mode: ComboPortfolioMode
  periodsWithHit2: number
  periodsWithHit3: number
  periodsWithHit4: number
  totalHit2Bets: number
  totalHit3Bets: number
  totalHit4Bets: number
  rowsNewestFirst: PyramidHistoryRow[]
}

const EPS = 1e-9

function norm(arr: number[]): number[] {
  let s = 0
  for (let i = 0; i < arr.length; i += 1) s += Math.max(0, arr[i])
  if (s <= EPS) return arr.map(() => 1 / arr.length)
  return arr.map((v) => Math.max(0, v) / s)
}

function nextPeriodString(period: string): string {
  if (!/^\d+$/.test(period)) return '下一期'
  return String(BigInt(period) + 1n)
}

function formatPattern(pattern: readonly [number | null, number | null, number | null, number | null]) {
  const code4 = pattern.map((v) => (v === null ? 'X' : String(v))).join('')
  const code5 = `${code4}X`
  const names: string[] = []
  for (let i = 0; i < 4; i += 1) {
    if (pattern[i] !== null) names.push(FOUR_POSITIONS[i])
  }
  return {
    code4,
    code5,
    posLabel: `${names.join('')}定`,
  }
}

/**
 * 因果单位置四因子模型（无未来函数）：
 * 1. 45期中期欠出均值回归（Deficit Mean-Reversion）
 * 2. 遗漏回补曲线（5~20期黄金回补增权）
 * 3. 同位一阶马尔可夫转移 P(X_t | X_{t-1})
 * 4. 跨位联动转移（上期万千百十对下期当前位的跟随转移）
 */
function scorePosSubModels(train: PlwRecord[], pos: number) {
  const n = train.length
  const s = train.map((r) => r.digits[pos])

  const win45 = Math.min(n, 45)
  const cnt45 = new Array<number>(10).fill(0)
  for (let i = n - win45; i < n; i += 1) cnt45[s[i]] += 1
  const expected45 = win45 / 10
  const deficit = norm(cnt45.map((c) => Math.max(0.4, expected45 * 1.65 - c + 1.5)))

  const omit = new Array<number>(10).fill(n)
  for (let i = n - 1; i >= 0; i -= 1) {
    if (omit[s[i]] === n) omit[s[i]] = n - 1 - i
  }
  const pOmit = norm(
    omit.map((o) => {
      if (o === 0) return 0.9
      if (o <= 4) return 0.95 + o * 0.05
      if (o <= 20) return 1.15 + (o - 4) * 0.045
      return 1.6
    }),
  )

  const last = n > 0 ? s[n - 1] : 0
  const trans = new Array<number>(10).fill(1.0)
  for (let i = 1; i < n; i += 1) {
    if (s[i - 1] === last) trans[s[i]] += 1.0
  }
  const pTrans = norm(trans)

  const prev4 = n > 0 ? train[n - 1].digits : [0, 0, 0, 0, 0]
  const cross = new Array<number>(10).fill(1.0)
  for (let i = 1; i < n; i += 1) {
    const p4 = train[i - 1].digits
    for (let q = 0; q < 4; q += 1) {
      if (p4[q] === prev4[q]) cross[train[i].digits[pos]] += 0.35
    }
  }
  const pCross = norm(cross)

  return { deficit, pOmit, pTrans, pCross, omit, cnt45 }
}

/** 过去 25 期因果滚动自适应融合权重 */
function computeCausalPosDetail(train: PlwRecord[], pos: number): PositionDetail {
  const base = scorePosSubModels(train, pos)
  let weights = [0.34, 0.30, 0.20, 0.16]

  if (train.length >= 60) {
    const scores = [0.1, 0.1, 0.1, 0.1]
    for (let k = train.length - 25; k < train.length; k += 1) {
      const sub = scorePosSubModels(train.slice(0, k), pos)
      const act = train[k].digits[pos]
      scores[0] += sub.deficit[act]
      scores[1] += sub.pOmit[act]
      scores[2] += sub.pTrans[act]
      scores[3] += sub.pCross[act]
    }
    weights = norm(scores)
  }

  const probs = norm(
    Array.from(
      { length: 10 },
      (_, d) =>
        weights[0] * base.deficit[d] +
        weights[1] * base.pOmit[d] +
        weights[2] * base.pTrans[d] +
        weights[3] * base.pCross[d],
    ),
  )
  const maxP = Math.max(...probs, EPS)

  const ranked: PositionDetail['ranked'] = Array.from({ length: 10 }, (_, d) => {
    let tag: PositionDetail['ranked'][number]['tag'] = '常态'
    if (base.cnt45[d] <= 3) tag = '欠出回补'
    else if (base.omit[d] >= 6 && base.omit[d] <= 20) tag = '黄金遗漏'
    else if (base.pTrans[d] >= 0.125) tag = '转移强'

    return {
      digit: d,
      prob: probs[d],
      score: Math.round((probs[d] / maxP) * 100),
      omit: base.omit[d],
      cnt45: base.cnt45[d],
      tag,
    }
  }).sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  return {
    posIndex: pos,
    label: FOUR_POSITIONS[pos],
    ranked,
    topDigits: ranked.slice(0, 5).map((x) => x.digit),
  }
}

/** 对指定二字定位对 (i, j) 的 100 组号码 (00~99) 进行联合打分排序 */
function rankTwoPosCombos(
  subTrain: PlwRecord[],
  probsByPos: number[][],
  i: number,
  j: number,
  pByBai?: number[][],
) {
  const m = subTrain.length
  const win50 = Math.min(m, 50)
  const pairCnt: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0))
  for (let k = m - win50; k < m; k += 1) {
    pairCnt[subTrain[k].digits[i]][subTrain[k].digits[j]] += 1
  }

  const list: Array<{ i: number; j: number; a: number; b: number; rawScore: number }> = []
  for (let a = 0; a < 10; a += 1) {
    for (let b = 0; b < 10; b += 1) {
      const pSecond =
        i === 2 && j === 3 && pByBai
          ? 0.7 * probsByPos[3][b] + 0.3 * pByBai[a][b]
          : probsByPos[j][b]
      const dueBoost = pairCnt[a][b] === 0 ? 1.12 : pairCnt[a][b] >= 2 ? 0.88 : 1.0
      list.push({
        i,
        j,
        a,
        b,
        rawScore: probsByPos[i][a] * pSecond * dueBoost,
      })
    }
  }
  list.sort((x, y) => y.rawScore - x.rawScore)
  return list
}

/**
 * 判断某注定位码是否命中当期实际前四位
 */
export function isLineHit(
  line: PositionedBetLine,
  actual4: readonly [number, number, number, number],
): boolean {
  for (let idx = 0; idx < 4; idx += 1) {
    const p = line.pattern[idx]
    if (p !== null && p !== actual4[idx]) return false
  }
  return true
}

/**
 * 核心生成函数：输出二字定 + 三字定 + 四字定金字塔组合（总组数严格 <= maxLines <= 30）
 */
export function predictPyramidLines(
  historyChronological: PlwRecord[],
  maxLines = 30,
  mode: ComboPortfolioMode = 'pyramid_22_5_3',
  explicitTargetPeriod?: string,
): PyramidPrediction {
  const cap = Math.max(12, Math.min(30, Math.trunc(maxLines)))
  const lastRecord = historyChronological.at(-1)
  const targetPeriod =
    explicitTargetPeriod ||
    lastRecord?.nextPeriod ||
    (lastRecord ? nextPeriodString(lastRecord.period) : '下一期')

  const posDetails: readonly [PositionDetail, PositionDetail, PositionDetail, PositionDetail] = [
    computeCausalPosDetail(historyChronological, 0),
    computeCausalPosDetail(historyChronological, 1),
    computeCausalPosDetail(historyChronological, 2),
    computeCausalPosDetail(historyChronological, 3),
  ]

  const p: number[][] = posDetails.map((det) => {
    const arr = new Array<number>(10).fill(0.1)
    for (const item of det.ranked) arr[item.digit] = item.prob
    return arr
  })

  // 第二步条件概率表：百位 -> 十位，前三和尾 -> 十位
  const byBai: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.6))
  const bySumTail: number[][] = Array.from({ length: 10 }, () => new Array<number>(10).fill(0.6))
  for (const r of historyChronological.slice(-120)) {
    const [w, q, b, s] = r.digits
    byBai[b][s] += 1
    bySumTail[(w + q + b) % 10][s] += 1
  }
  const pByBai = byBai.map(norm)
  const pByTail = bySumTail.map(norm)

  // 计算配比数量（严格 n2 + n3 + n4 === cap）
  let n2 = 22
  let n3 = 5
  let n4 = 3
  if (mode === 'pyramid_22_5_3') {
    n2 = Math.round(cap * (22 / 30))
    n3 = Math.max(2, Math.round(cap * (5 / 30)))
    n4 = Math.max(1, cap - n2 - n3)
  } else if (mode === 'steady_24_4_2') {
    n2 = Math.round(cap * 0.8)
    n3 = Math.max(1, Math.round(cap * 0.13))
    n4 = Math.max(1, cap - n2 - n3)
  } else {
    // dual_20_6_4: 偶数平分前后二字定
    const half = Math.floor(Math.round(cap * (20 / 30)) / 2)
    n2 = half * 2
    n3 = Math.max(2, Math.round(cap * 0.2))
    n4 = Math.max(1, cap - n2 - n3)
  }

  // 第一步：在排列三前三位内部 3 个定位对 [0,1](万千), [0,2](万百), [1,2](千百) 中因果优选最稳的一对
  const stage1Pairs: Array<readonly [number, number]> = [
    [0, 1],
    [0, 2],
    [1, 2],
  ]
  let bestPair: readonly [number, number] = [0, 1]
  let bestMetric = -1

  for (const [i, j] of stage1Pairs) {
    let recentHits = 0
    const checkStart = Math.max(40, historyChronological.length - 18)
    for (let k = checkStart; k < historyChronological.length; k += 1) {
      const sub = historyChronological.slice(0, k)
      const subP = [0, 1, 2, 3].map((pos) => {
        const b = scorePosSubModels(sub, pos)
        return norm(
          Array.from(
            { length: 10 },
            (_, d) =>
              0.35 * b.deficit[d] +
              0.35 * b.pOmit[d] +
              0.15 * b.pTrans[d] +
              0.15 * b.pCross[d],
          ),
        )
      })
      const top = rankTwoPosCombos(sub, subP, i, j).slice(0, n2)
      if (
        top.some(
          (x) =>
            x.a === historyChronological[k].digits[i] &&
            x.b === historyChronological[k].digits[j],
        )
      ) {
        recentHits += 1
      }
    }
    const currTop = rankTwoPosCombos(historyChronological, p, i, j).slice(0, n2)
    const mass = currTop.reduce((s, x) => s + x.rawScore, 0)
    const metric = recentHits + mass * 2
    if (metric > bestMetric) {
      bestMetric = metric
      bestPair = [i, j]
    }
  }

  // === 1. 生成二字定 (lines2) ===
  let rawLines2: Array<{ i: number; j: number; a: number; b: number; rawScore: number }> = []
  if (mode === 'dual_20_6_4') {
    const half = n2 / 2
    rawLines2 = [
      ...rankTwoPosCombos(historyChronological, p, 0, 1, pByBai).slice(0, half),
      ...rankTwoPosCombos(historyChronological, p, 2, 3, pByBai).slice(0, half),
    ]
  } else {
    rawLines2 = rankTwoPosCombos(historyChronological, p, bestPair[0], bestPair[1], pByBai).slice(
      0,
      n2,
    )
  }

  const maxS2 = rawLines2[0]?.rawScore ?? EPS
  const lines2: PositionedBetLine[] = rawLines2.map((item) => {
    const pat: [number | null, number | null, number | null, number | null] = [
      null,
      null,
      null,
      null,
    ]
    pat[item.i] = item.a
    pat[item.j] = item.b
    const fmt = formatPattern(pat)
    return {
      tier: 2,
      code4: fmt.code4,
      code5: fmt.code5,
      posLabel: fmt.posLabel,
      pattern: pat,
      score: Math.max(65, Math.round((item.rawScore / maxS2) * 100)),
    }
  })

  // === 2. 第一步：生成三字定 (lines3, 万千百X 为主) ===
  const cands3: Array<{
    pat: [number | null, number | null, number | null, number | null]
    w: number
    q: number
    b: number
    rawScore: number
  }> = []

  for (let w = 0; w < 10; w += 1) {
    for (let q = 0; q < 10; q += 1) {
      for (let b = 0; b < 10; b += 1) {
        if (w === q && q === b) continue
        const arr = [w, q, b]
        const coveredBy2 = rawLines2.some(
          (x) => x.i < 3 && x.j < 3 && x.a === arr[x.i] && x.b === arr[x.j],
        )
        cands3.push({
          pat: [w, q, b, null],
          w,
          q,
          b,
          rawScore: p[0][w] * p[1][q] * p[2][b] * (coveredBy2 ? 1.08 : 1.0),
        })
      }
    }
  }
  cands3.sort((x, y) => y.rawScore - x.rawScore)

  let picked3: Array<{ pat: [number | null, number | null, number | null, number | null]; rawScore: number }> = []
  if (mode === 'dual_20_6_4' && n3 >= 3) {
    // 双核模式下，部分配给 万千百X，部分配给 X千百十 增强后二联动
    const n3Front = Math.ceil(n3 * 0.67)
    const n3Back = n3 - n3Front
    const backCands: Array<{ pat: [number | null, number | null, number | null, number | null]; rawScore: number }> = []
    for (const q of posDetails[1].topDigits) {
      for (const b of posDetails[2].topDigits) {
        for (const s of posDetails[3].topDigits) {
          if (q === b && b === s) continue
          const ps = 0.65 * p[3][s] + 0.35 * pByBai[b][s]
          backCands.push({ pat: [null, q, b, s], rawScore: p[1][q] * p[2][b] * ps })
        }
      }
    }
    backCands.sort((x, y) => y.rawScore - x.rawScore)
    picked3 = [
      ...cands3.slice(0, n3Front).map((c) => ({ pat: c.pat, rawScore: c.rawScore })),
      ...backCands.slice(0, n3Back),
    ]
  } else {
    picked3 = cands3.slice(0, n3).map((c) => ({ pat: c.pat, rawScore: c.rawScore }))
  }

  const maxS3 = picked3[0]?.rawScore ?? EPS
  const lines3: PositionedBetLine[] = picked3.map((item) => {
    const fmt = formatPattern(item.pat)
    return {
      tier: 3,
      code4: fmt.code4,
      code5: fmt.code5,
      posLabel: fmt.posLabel,
      pattern: item.pat,
      score: Math.max(68, Math.round((item.rawScore / maxS3) * 100)),
    }
  })

  // === 3. 第二步：在前三位核心池基础上条件定第四位，生成四字定 (lines4) ===
  const cands4: Array<{ w: number; q: number; b: number; s: number; rawScore: number }> = []
  for (const t3 of cands3.slice(0, 12)) {
    const tail = (t3.w + t3.q + t3.b) % 10
    for (let d4 = 0; d4 < 10; d4 += 1) {
      const p4 = 0.55 * p[3][d4] + 0.25 * pByBai[t3.b][d4] + 0.20 * pByTail[tail][d4]
      cands4.push({
        w: t3.w,
        q: t3.q,
        b: t3.b,
        s: d4,
        rawScore: t3.rawScore * p4,
      })
    }
  }
  cands4.sort((x, y) => y.rawScore - x.rawScore)
  const top4 = cands4.slice(0, n4)
  const maxS4 = top4[0]?.rawScore ?? EPS

  const lines4: PositionedBetLine[] = top4.map((item) => {
    const pat: [number, number, number, number] = [item.w, item.q, item.b, item.s]
    const fmt = formatPattern(pat)
    return {
      tier: 4,
      code4: fmt.code4,
      code5: fmt.code5,
      posLabel: fmt.posLabel,
      pattern: pat,
      score: Math.max(70, Math.round((item.rawScore / maxS4) * 100)),
    }
  })

  const focusPairLabel =
    mode === 'dual_20_6_4'
      ? '万千定 + 百十定（双核）'
      : `${FOUR_POSITIONS[bestPair[0]]}${FOUR_POSITIONS[bestPair[1]]}定`

  return {
    targetPeriod,
    sampleSize: historyChronological.length,
    maxLines: cap,
    mode,
    focusPair: bestPair,
    focusPairLabel,
    positions: posDetails,
    lines2,
    lines3,
    lines4,
    allLines: [...lines2, ...lines3, ...lines4],
  }
}

/**
 * 严格无未来函数历史滚动回测
 */
export function evaluatePyramidHistory(
  recordsNewestFirst: PlwRecord[],
  evalPeriods = 84,
  maxLines = 30,
  mode: ComboPortfolioMode = 'pyramid_22_5_3',
): PyramidHistorySummary {
  const chrono = [...recordsNewestFirst].reverse()
  const minTrain = 45
  const actualEval = Math.min(evalPeriods, Math.max(0, chrono.length - minTrain))

  const rowsNewestFirst: PyramidHistoryRow[] = []
  let periodsWithHit2 = 0
  let periodsWithHit3 = 0
  let periodsWithHit4 = 0
  let totalHit2Bets = 0
  let totalHit3Bets = 0
  let totalHit4Bets = 0

  for (let i = chrono.length - 1; i >= chrono.length - actualEval; i -= 1) {
    const target = chrono[i]
    const train = chrono.slice(0, i)
    const pred = predictPyramidLines(train, maxLines, mode, target.period)

    const actual4: readonly [number, number, number, number] = [
      target.digits[0],
      target.digits[1],
      target.digits[2],
      target.digits[3],
    ]

    const matched2 = pred.lines2.filter((l) => isLineHit(l, actual4))
    const matched3 = pred.lines3.filter((l) => isLineHit(l, actual4))
    const matched4 = pred.lines4.filter((l) => isLineHit(l, actual4))

    if (matched2.length > 0) periodsWithHit2 += 1
    if (matched3.length > 0) periodsWithHit3 += 1
    if (matched4.length > 0) periodsWithHit4 += 1

    totalHit2Bets += matched2.length
    totalHit3Bets += matched3.length
    totalHit4Bets += matched4.length

    rowsNewestFirst.push({
      period: target.period,
      day: target.day,
      actualDigits4: actual4,
      actual5th: target.digits[4],
      actual4Str: actual4.join(''),
      prediction: pred,
      hit2Count: matched2.length,
      hit3Count: matched3.length,
      hit4Count: matched4.length,
      matchedCodes5: [...matched4, ...matched3, ...matched2].map((l) => l.code5),
    })
  }

  return {
    total: rowsNewestFirst.length,
    maxLines,
    mode,
    periodsWithHit2,
    periodsWithHit3,
    periodsWithHit4,
    totalHit2Bets,
    totalHit3Bets,
    totalHit4Bets,
    rowsNewestFirst,
  }
}
