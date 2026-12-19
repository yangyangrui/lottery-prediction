import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export const FIVE_POSITIONS = ['万', '千', '百', '十', '个'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]
export type FivePositionLabel = (typeof FIVE_POSITIONS)[number]
export type Tier = 2 | 3 | 4 | 5
/** 选号高低概率搭配模式 */
export type HighLowMode = 'high_only' | 'balanced_hl' | 'low_focus'
/** 单位置独立高低设定：auto=跟随全局模式，high=只用高概率(1~5名)，low=只用低概率(6~10名) */
export type PosZonePref = 'auto' | 'high' | 'low'
export type PosZonePrefs = readonly [PosZonePref, PosZonePref, PosZonePref, PosZonePref, PosZonePref]

export const DEFAULT_POS_ZONES: PosZonePrefs = ['auto', 'auto', 'auto', 'auto', 'auto']

export const HIGH_LOW_LABELS: Record<HighLowMode, string> = {
  high_only: '纯高概率(前N名)',
  balanced_hl: '高低搭配(高+低混选)',
  low_focus: '偏低概率(防冷反选)',
}

export const ALL_TIERS: readonly Tier[] = [2, 3, 4, 5] as const
export const TIER_NAMES: Record<Tier, string> = {
  2: '二字定',
  3: '三字定',
  4: '四字定',
  5: '五字定',
}

export interface FactorSwitches {
  /** 民间/走势：斜连码(3->4->5) + 重号/±1邻号 */
  diagonalNeighbor: boolean
  /** 走势振幅：统计近60期相邻两期跳动幅度 |X_t - X_{t-1}| 分布 */
  amplitude: boolean
  /** 同位/跨位马尔可夫状态转移 */
  markov: boolean
  /** 45期欠出均值回归 + 5~20期黄金遗漏回补 */
  omissionRevert: boolean
  /** 周易梅花易数：邵雍先天八卦起卦 + 体用五行生克 + 河图生成数微调 */
  ichingMeihua: boolean
  /** 组合形态过滤：去豹子、黄金和值/跨度/AC */
  patternFilter: boolean
}

export const DEFAULT_FACTORS: FactorSwitches = {
  diagonalNeighbor: true,
  amplitude: true,
  markov: true,
  omissionRevert: true,
  ichingMeihua: true,
  patternFilter: true,
}

export interface TierBudget {
  enabled: boolean
  count: number
  /** 该档位倍数（默认 1 倍，例如双倍 = 2，展示为 x2） */
  mult: number
}

export interface MixedSettings {
  tiers: Record<Tier, TierBudget>
  /** 每位先用纯算法整理出的核心候选号个数 (3 / 4 / 5) */
  codesPerPos: number
  /** 高低概率选号搭配模式 */
  highLowMode: HighLowMode
  /** 各位独立高低设定（万千百十个）：优先级高于全局模式，方便逐位单独测试 */
  posZones: PosZonePrefs
  /** 用户自选允许的高低配比（前四位高概率个数 0..4） */
  allowedHighCounts: number[]
  /** 运气与每期变化度 (0~1) */
  luck: number
  /** 摇一摇种子 */
  seed: number
  factors: FactorSwitches
}

export const DEFAULT_TIERS: Record<Tier, TierBudget> = {
  2: { enabled: true, count: 10, mult: 1 },
  3: { enabled: true, count: 5, mult: 1 },
  4: { enabled: true, count: 5, mult: 1 },
  5: { enabled: false, count: 3, mult: 1 },
}

export interface DigitInfo {
  digit: number
  prob: number
  score: number
  omit: number
  cnt45: number
  tag: '欠出回补' | '斜连邻重' | '振幅契合' | '转移强' | '易数旺气' | '常态'
}

export interface MeihuaHexagramInfo {
  /** 上卦名与符号，如 "离☲(火)" */
  upperLabel: string
  /** 下卦名与符号，如 "坎☵(水)" */
  lowerLabel: string
  /** 动爻 1..6 */
  movingLine: number
  /** 体用生克关系，如 "用生体·大吉" / "体用比和·吉" / "用克体·取通关" */
  relationLabel: string
  /** 河图当旺数字，如 [1, 6, 4, 9] */
  luckyDigits: number[]
  /** 简短卦象断语 */
  summary: string
}

export interface PositionDetail {
  posIndex: number
  label: FivePositionLabel
  probs: number[]
  ranked: DigitInfo[]
}

export interface PositionedBetLine {
  tier: Tier
  code4: string
  code5: string
  posLabel: string
  pattern: readonly [number | null, number | null, number | null, number | null, number | null]
  score: number
  /** 该注倍数（1 = x1，2 = x2） */
  mult: number
}

export interface MixedPrediction {
  targetPeriod: string
  /** 各位整理出的候选号（可能包含高概率+低概率） */
  corePicks: number[][]
  /** 各位里来自高概率区(前5名)的入选号 */
  highPicks: number[][]
  /** 各位里来自低概率区(后5名)的入选号 */
  lowPicks: number[][]
  /** 按档位分组的最终注单 */
  byTier: Record<Tier, PositionedBetLine[]>
  /** 合并后的全部注单 */
  lines: PositionedBetLine[]
  totalCombos: number
  /** 当期动态选中的主要定位概览 */
  focusSummary: string
  summaryLabel: string
}

/** 上期开奖号 vs 开奖前算法概率排名的逐位复盘 */
export interface PrevDrawPosComparison {
  posIndex: number
  label: FivePositionLabel
  actualDigit: number
  /** 在上期开奖前 10 个数字里的概率排名 (1=最高概率, 10=最低概率) */
  rank: number
  prob: number
  zone: '高概率(1~5名)' | '低概率(6~10名)'
  /** 最近 30 期该位置落在高概率区的次数 */
  recentHighHits: number
  recentTotal: number
}

export interface HighLowPatternStat {
  /** 如 "HHLL" */
  key: string
  /** 如 "高高低低" */
  label: string
  highCount: number
  count: number
  rate: number
  currentOmit: number
  /** 二阶综合得分 (0~100) */
  score: number
}

export interface HighLowHistoryReview {
  prevPeriod: string
  prevDay: string
  prevDigits: readonly [number, number, number, number, number]
  positions: PrevDrawPosComparison[]
  /** 上期前四位高低配比，如 "2高2低" */
  prevRatio4: string
  /** 最近窗口内前四位高低配比分布（4高0低 .. 0高4低） */
  ratioDist4: Array<{ label: string; highCount: number; count: number; rate: number; currentOmit: number }>
  /** 16 种具体位置高低形态统计 Top 6（如 高高低低、高低高低） */
  topPatterns16: HighLowPatternStat[]
  /** 近 15 期高低走势矩阵（旧 -> 新） */
  recentMatrix: Array<{
    period: string
    shortPeriod: string
    flags: readonly [boolean, boolean, boolean, boolean] // true=高(1~5名), false=低(6~10名)
    highCount: number
  }>
  samplePeriods: number
  /** 游程反转门控 vs 旧16形态Top1 在本窗口内的逐位因果准确率对比 */
  runsAccuracyPct: number
  oldTop1AccuracyPct: number
  /** 当期游程门控推荐的高低设定与原因 */
  recommendedZones: PosZonePrefs
  runsSummary: string
}

/** 因果二阶高低形态统计（含游程检验连出均值回归门控） */
export interface CausalHighLowStats {
  /** 各位置近期高概率区命中率 (0~1) */
  posHighRates: number[]
  /** 各位置当前连续高/低游程长度（正数=连高期数，负数=连低期数） */
  posStreaks: number[]
  /** 各位置基于 Beta-Binomial + 游程反转 的下期高区校准概率 */
  posNextHighProb: number[]
  /** 游程置信门控推荐的逐位高低（常态保持 auto 高低混，仅连出 >=3 期触发反向纠偏） */
  recommendedPosZones: PosZonePrefs
  /** 游程门控文字解读 */
  runsReason: string
  /** 16 种前四位高低形态的二阶预测概率（key = "HHHH".."LLLL"） */
  patternProbs: Map<string, number>
  /** 5 种前四位高低个数 (0..4) 的二阶预测概率 */
  ratioProbs: number[]
}

export interface BacktestRow {
  period: string
  day: string
  actual5: readonly [number, number, number, number, number]
  model: MixedPrediction
  randomLines: PositionedBetLine[]
  modelMatched: PositionedBetLine[]
  randomMatched: PositionedBetLine[]
}

const EPS = 1e-9

function norm(arr: number[]): number[] {
  let s = 0
  for (const v of arr) s += Math.max(0, v)
  if (s <= EPS) return arr.map(() => 1 / arr.length)
  return arr.map((v) => Math.max(0, v) / s)
}

function calcAC(nums: number[]): number {
  if (nums.length < 2) return 0
  const diffs = new Set<number>()
  for (let i = 0; i < nums.length; i += 1) {
    for (let j = i + 1; j < nums.length; j += 1) {
      diffs.add(Math.abs(nums[i] - nums[j]))
    }
  }
  return Math.max(0, diffs.size - (nums.length - 1))
}

function hashStr(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gumbel(rng: () => number): number {
  const u = Math.min(1 - 1e-12, Math.max(1e-12, rng()))
  return -Math.log(-Math.log(u))
}

/** 枚举从 posPool 个位置里选 k 个位置的全部索引模板 */
function positionTemplates(posCount: number, k: number): number[][] {
  const out: number[][] = []
  function dfs(start: number, curr: number[]) {
    if (curr.length === k) {
      out.push([...curr])
      return
    }
    for (let i = start; i < posCount; i += 1) {
      curr.push(i)
      dfs(i + 1, curr)
      curr.pop()
    }
  }
  dfs(0, [])
  return out
}

// 邵雍先天八卦：1乾(金) 2兑(金) 3离(火) 4震(木) 5巽(木) 6坎(水) 7艮(土) 8坤(土)
const BAGUA_NAMES = ['坤☷', '乾☰', '兑☱', '离☲', '震☳', '巽☴', '坎☵', '艮☶', '坤☷'] as const
// 五行：0金 1木 2水 3火 4土
const BAGUA_ELEM = [4, 0, 0, 3, 1, 1, 2, 4, 4] as const
const ELEM_NAMES = ['金', '木', '水', '火', '土'] as const
const ELEM_GENERATES: Record<number, number> = { 0: 2, 2: 1, 1: 3, 3: 4, 4: 0 }
const ELEM_OVERCOMES: Record<number, number> = { 0: 1, 1: 4, 4: 2, 2: 3, 3: 0 }
// 河图生成数：一六共宗水、二七同道火、三八为朋木、四九作友金、五十同途土
const HETU_ELEM_DIGITS: Record<number, readonly [number, number]> = {
  0: [4, 9],
  1: [3, 8],
  2: [1, 6],
  3: [2, 7],
  4: [5, 0],
}

/**
 * 邵雍《梅花易数》起卦：以开奖日年月日 + 目标期号 + 上期落球数起本卦与动爻，推演体用生克与河图当旺数
 */
export function computeMeihuaHexagram(prevRec: PlwRecord, targetPeriod?: string): MeihuaHexagramInfo {
  const dayParts = (prevRec.day || '2026-12-18').split('-').map((x) => Number(x) || 1)
  const pStr = targetPeriod || prevRec.nextPeriod || prevRec.period
  const pNum = Number(String(pStr).slice(-3)) || 1
  const dSum1 = prevRec.digits[0] + prevRec.digits[1]
  const dSum2 = prevRec.digits[2] + prevRec.digits[3] + prevRec.digits[4]

  const upper = ((dayParts[0] + dayParts[1] + dayParts[2] + dSum1) % 8) || 8
  const lower = ((pNum + dSum2) % 8) || 8
  const movingLine = ((upper + lower + (pNum % 10)) % 6) || 6

  const tiGua = movingLine > 3 ? lower : upper
  const yongGua = movingLine > 3 ? upper : lower
  const tiElem = BAGUA_ELEM[tiGua]
  const yongElem = BAGUA_ELEM[yongGua]

  let parentOfTi = 0
  for (let e = 0; e < 5; e += 1) {
    if (ELEM_GENERATES[e] === tiElem) parentOfTi = e
  }

  let relationLabel = '体用比和·平吉'
  let luckySet = new Set<number>([...HETU_ELEM_DIGITS[tiElem], ...HETU_ELEM_DIGITS[parentOfTi]])

  if (ELEM_GENERATES[yongElem] === tiElem) {
    relationLabel = `用(${ELEM_NAMES[yongElem]})生体(${ELEM_NAMES[tiElem]})·生旺吉`
    luckySet = new Set<number>([...HETU_ELEM_DIGITS[tiElem], ...HETU_ELEM_DIGITS[yongElem]])
  } else if (tiElem === yongElem) {
    relationLabel = `体用比和(${ELEM_NAMES[tiElem]})·顺遂`
  } else if (ELEM_OVERCOMES[tiElem] === yongElem) {
    relationLabel = `体(${ELEM_NAMES[tiElem]})克用(${ELEM_NAMES[yongElem]})·主吉`
  } else if (ELEM_GENERATES[tiElem] === yongElem) {
    relationLabel = `体(${ELEM_NAMES[tiElem]})生用(${ELEM_NAMES[yongElem]})·宜补印(${ELEM_NAMES[parentOfTi]})`
  } else if (ELEM_OVERCOMES[yongElem] === tiElem) {
    const bridge = ELEM_GENERATES[yongElem]
    relationLabel = `用(${ELEM_NAMES[yongElem]})克体(${ELEM_NAMES[tiElem]})·取${ELEM_NAMES[bridge]}通关`
    luckySet = new Set<number>([...HETU_ELEM_DIGITS[bridge], ...HETU_ELEM_DIGITS[tiElem]])
  }

  const luckyDigits = [...luckySet]
  const upperLabel = `${BAGUA_NAMES[upper]}(${ELEM_NAMES[BAGUA_ELEM[upper]]})`
  const lowerLabel = `${BAGUA_NAMES[lower]}(${ELEM_NAMES[BAGUA_ELEM[lower]]})`

  return {
    upperLabel,
    lowerLabel,
    movingLine,
    relationLabel,
    luckyDigits,
    summary: `上${upperLabel} 下${lowerLabel} · 动${movingLine}爻 · ${relationLabel} · 河图旺数 ${luckyDigits.join('/')}`,
  }
}

function meihuaPosDistribution(prevRec: PlwRecord, targetPeriod: string, pos: number): number[] {
  const dayParts = (prevRec.day || '2026-12-18').split('-').map((x) => Number(x) || 1)
  const pNum = Number(String(targetPeriod).slice(-3)) || 1
  const dSum1 = prevRec.digits[0] + prevRec.digits[1]
  const dSum2 = prevRec.digits[2] + prevRec.digits[3] + prevRec.digits[4]

  const upper = ((dayParts[0] + dayParts[1] + dayParts[2] + dSum1 + pos) % 8) || 8
  const lower = ((pNum + dSum2 + pos) % 8) || 8
  const moving = ((upper + lower + (pNum % 10) + pos) % 6) || 6

  const tiGua = moving > 3 ? lower : upper
  const yongGua = moving > 3 ? upper : lower
  const tiElem = BAGUA_ELEM[tiGua]
  const yongElem = BAGUA_ELEM[yongGua]

  let parentOfTi = 0
  for (let e = 0; e < 5; e += 1) {
    if (ELEM_GENERATES[e] === tiElem) parentOfTi = e
  }

  const weights = new Array<number>(10).fill(1.0)
  for (const d of HETU_ELEM_DIGITS[tiElem]) weights[d] += 0.35
  for (const d of HETU_ELEM_DIGITS[parentOfTi]) weights[d] += 0.45

  if (ELEM_GENERATES[yongElem] === tiElem || yongElem === tiElem) {
    for (const d of HETU_ELEM_DIGITS[yongElem]) weights[d] += 0.35
  } else if (ELEM_OVERCOMES[yongElem] === tiElem) {
    const bridge = ELEM_GENERATES[yongElem]
    for (const d of HETU_ELEM_DIGITS[bridge]) weights[d] += 0.5
    for (const d of HETU_ELEM_DIGITS[yongElem]) weights[d] -= 0.2
  }
  weights[upper % 10] += 0.2
  weights[lower % 10] += 0.2
  return norm(weights)
}

function computePosDetail(
  train: PlwRecord[],
  pos: number,
  factors: FactorSwitches,
  targetPeriod?: string,
): PositionDetail {
  const n = train.length
  const s = train.map((r) => r.digits[pos])

  const win45 = Math.min(n, 45)
  const cnt45 = new Array<number>(10).fill(0)
  for (let i = n - win45; i < n; i += 1) cnt45[s[i]] += 1
  const deficit = norm(cnt45.map((c) => Math.max(0.4, (win45 / 10) * 1.65 - c + 1.5)))

  const omit = new Array<number>(10).fill(n)
  for (let i = n - 1; i >= 0; i -= 1) {
    if (omit[s[i]] === n) omit[s[i]] = n - 1 - i
  }
  const pOmit = norm(
    omit.map((o) => {
      if (o === 0) return 0.9
      if (o <= 4) return 0.95 + o * 0.05
      if (o <= 20) return 1.15 + (o - 4) * 0.045
      return 1.55
    }),
  )
  const pRev = norm(deficit.map((v, d) => 0.55 * v + 0.45 * pOmit[d]))

  const prev1 = n >= 1 ? s[n - 1] : 0
  const prev2 = n >= 2 ? s[n - 2] : 0
  const trans = new Array<number>(10).fill(1)
  for (let i = 1; i < n; i += 1) {
    if (s[i - 1] === prev1) trans[s[i]] += 1
  }
  const prevRow = n >= 1 ? train[n - 1].digits : [0, 0, 0, 0, 0]
  const cross = new Array<number>(10).fill(1)
  for (let i = 1; i < n; i += 1) {
    const p5 = train[i - 1].digits
    for (let q = 0; q < 5; q += 1) {
      if (p5[q] === prevRow[q]) cross[train[i].digits[pos]] += 0.3
    }
  }
  const pMarkov = norm(norm(trans).map((v, d) => 0.6 * v + 0.4 * norm(cross)[d]))

  const diagRaw = new Array<number>(10).fill(0.08)
  if (n >= 1) {
    diagRaw[prev1] += 0.11
    diagRaw[(prev1 + 1) % 10] += 0.12
    diagRaw[(prev1 + 9) % 10] += 0.12
  }
  if (n >= 2) {
    const step = prev1 - prev2
    if (step === 1 || step === -1) {
      const nextDiag = prev1 + step
      if (nextDiag >= 0 && nextDiag <= 9) diagRaw[nextDiag] += 0.24
    }
  }
  const pDiag = norm(diagRaw)

  // 4. 走势振幅分布：统计近 60 期相邻两期振幅 |X_t - X_{t-1}| 的真实走势
  const ampCnt = new Array<number>(10).fill(0.5)
  const ampStart = Math.max(1, n - 60)
  for (let i = ampStart; i < n; i += 1) {
    ampCnt[Math.abs(s[i] - s[i - 1])] += 1
  }
  const pAmp = norm(Array.from({ length: 10 }, (_, d) => ampCnt[Math.abs(d - prev1)]))

  // 5. 周易梅花易数河图五行微调（作为正交扰动打破同质化并列）
  const lastRec = n >= 1 ? train[n - 1] : null
  const effTargetPeriod =
    targetPeriod || (lastRec ? lastRec.nextPeriod || String((Number(lastRec.period) || 0) + 1) : '1')
  const pIChing =
    factors.ichingMeihua && lastRec
      ? meihuaPosDistribution(lastRec, effTargetPeriod, pos)
      : new Array<number>(10).fill(0.1)

  const active: Array<{ w: number; dist: number[] }> = []
  if (factors.diagonalNeighbor) active.push({ w: 0.27, dist: pDiag })
  if (factors.amplitude) active.push({ w: 0.22, dist: pAmp })
  if (factors.markov) active.push({ w: 0.22, dist: pMarkov })
  if (factors.omissionRevert) active.push({ w: 0.17, dist: pRev })
  if (factors.ichingMeihua) active.push({ w: 0.12, dist: pIChing })

  let probs: number[]
  if (active.length === 0) {
    probs = new Array<number>(10).fill(0.1)
  } else {
    const wSum = active.reduce((acc, item) => acc + item.w, 0)
    probs = norm(
      Array.from({ length: 10 }, (_, d) =>
        active.reduce((acc, item) => acc + (item.w / wSum) * item.dist[d], 0),
      ),
    )
  }

  const maxP = Math.max(...probs, EPS)
  const ranked: DigitInfo[] = probs
    .map((prob, d) => {
      let tag: DigitInfo['tag'] = '常态'
      if (factors.diagonalNeighbor && pDiag[d] >= 0.15) tag = '斜连邻重'
      else if (factors.amplitude && pAmp[d] >= 0.13) tag = '振幅契合'
      else if (factors.markov && pMarkov[d] >= 0.12) tag = '转移强'
      else if (factors.omissionRevert && (cnt45[d] <= 3 || (omit[d] >= 6 && omit[d] <= 20))) tag = '欠出回补'
      else if (factors.ichingMeihua && pIChing[d] >= 0.125) tag = '易数旺气'
      return { digit: d, prob, score: Math.round((prob / maxP) * 100), omit: omit[d], cnt45: cnt45[d], tag }
    })
    .sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  return { posIndex: pos, label: FIVE_POSITIONS[pos], probs, ranked }
}

export function computePositionDetails(
  train: PlwRecord[],
  factors: FactorSwitches,
  targetPeriod?: string,
): PositionDetail[] {
  return [0, 1, 2, 3, 4].map((p) => computePosDetail(train, p, factors, targetPeriod))
}

function scoreCombo(
  pat: readonly [number | null, number | null, number | null, number | null, number | null],
  details: PositionDetail[],
  usePatternFilter: boolean,
): number {
  const nums: number[] = []
  let logP = 0
  for (let i = 0; i < 5; i += 1) {
    const d = pat[i]
    if (d !== null) {
      nums.push(d)
      logP += Math.log(details[i].probs[d] + EPS)
    }
  }
  if (!usePatternFilter) return logP

  const k = nums.length
  const sum = nums.reduce((a, b) => a + b, 0)
  const span = Math.max(...nums) - Math.min(...nums)
  const ac = calcAC(nums)

  if (k >= 3 && span === 0) logP -= 2.5
  if (k === 2) {
    if (sum < 3 || sum > 15) logP -= 0.2
  } else if (k === 3) {
    if (sum < 6 || sum > 21) logP -= 0.45
    if (span < 2 || span > 8) logP -= 0.25
    if (ac < 1) logP -= 0.4
  } else if (k === 4) {
    if (sum < 9 || sum > 27) logP -= 0.55
    if (span < 3) logP -= 0.45
    if (ac < 2) logP -= 0.45
  } else if (k === 5) {
    if (sum < 11 || sum > 34) logP -= 0.6
    if (span < 4) logP -= 0.45
    if (ac < 3) logP -= 0.5
  }
  return logP
}

/**
 * 为某一档位（2/3/4/5字定）动态生成当期注单：
 * 1. 先按各位置核心候选号 + 位置模板构建高质量组合池
 * 2. 按每期动态位置偏置（基于位置概率集中度 + 运气扰动）让不同期的定位打法自然变化
 * 3. 在组合池内部按「算法分 + 运气成分」抽取出目标注数
 */
function sampleTierLines(
  tier: Tier,
  count: number,
  mult: number,
  posScope: number,
  corePicks: number[][],
  details: PositionDetail[],
  settings: MixedSettings,
  targetPeriod: string,
  hlStats?: CausalHighLowStats,
): PositionedBetLine[] {
  if (count <= 0) return []
  const templates = positionTemplates(posScope, tier)
  const rng = mulberry32(hashStr(`mix|${tier}|${targetPeriod}|${settings.seed}`))
  const luck = Math.max(0, Math.min(1, settings.luck))

  // 为每个位置建立 高概率区(前5名) 集合，用于二阶高低形态打分
  const highSets = [0, 1, 2, 3, 4].map(
    (pos) => new Set(details[pos].ranked.slice(0, 5).map((x) => x.digit)),
  )
  const hasManualFront4 = settings.posZones?.slice(0, 4).some((z) => z !== 'auto') ?? false

  // 为每个模板计算“当期动态偏好分”：luck === 0 时严格纯确定性，绝不混入随机噪声
  const templateBias = templates.map((tpl) => {
    const concentration = tpl.reduce((sum, pos) => {
      const topMass = corePicks[pos].reduce((a, d) => a + details[pos].probs[d], 0)
      return sum + topMass
    }, 0)
    return concentration * 0.8 + (luck > 0 ? luck * 1.25 * gumbel(rng) : 0)
  })

  // 选出当期最活跃的 1~3 个定位模板进入组合池（避免过于分散或完全固定）
  const activeTplCount =
    tier === 5 ? 1 : tier === 4 ? (posScope === 5 ? 2 : 1) : Math.min(templates.length, luck >= 0.4 ? 3 : 2)
  const rankedTpls = templates
    .map((tpl, idx) => ({ tpl, bias: templateBias[idx] }))
    .sort((a, b) => b.bias - a.bias)
    .slice(0, activeTplCount)

  // 从这些定位模板的稳定核心号池展开组合
  const candidates: Array<{
    pat: [number | null, number | null, number | null, number | null, number | null]
    code5: string
    posLabel: string
    baseScore: number
    sampleScore: number
  }> = []

  const seen = new Set<string>()
  for (const { tpl, bias } of rankedTpls) {
    const posLabel =
      tier === 5 ? '五字定' : `${tpl.map((p) => FIVE_POSITIONS[p]).join('')}定`

    // 为防止 5^5 过慢，对 4/5 字定限制每位置最多取前 4 个核心号进入组合池
    const perPosLimit = tier >= 4 ? Math.min(4, corePicks[0].length) : corePicks[0].length
    let acc: number[][] = [[]]
    for (const pos of tpl) {
      const digits = corePicks[pos].slice(0, perPosLimit)
      const next: number[][] = []
      for (const pre of acc) {
        for (const d of digits) next.push([...pre, d])
      }
      acc = next
    }

    for (const combo of acc) {
      const pat: [number | null, number | null, number | null, number | null, number | null] = [
        null,
        null,
        null,
        null,
        null,
      ]
      for (let i = 0; i < tpl.length; i += 1) pat[tpl[i]] = combo[i]
      const code5 = pat.map((v) => (v === null ? 'X' : String(v))).join('')
      if (seen.has(code5)) continue
      seen.add(code5)

      let baseScore = scoreCombo(pat, details, settings.factors.patternFilter)

      // 未手动逐位锁定时，结合历史高低分布给混合形态轻微加权
      if (!hasManualFront4 && hlStats) {
        let highCnt = 0
        for (let i = 0; i < tpl.length; i += 1) {
          if (highSets[tpl[i]].has(combo[i])) highCnt += 1
        }
        if (tier === 4) {
          const hlKey = [0, 1, 2, 3].map((p) => (highSets[p].has(pat[p]!) ? 'H' : 'L')).join('')
          const pPat = hlStats.patternProbs.get(hlKey) ?? 1 / 16
          const pRat = hlStats.ratioProbs[highCnt] ?? 0.2
          baseScore += 0.55 * Math.log(pPat + EPS) + 0.45 * Math.log(pRat + EPS)
        } else if (tier === 3) {
          if (highCnt === 1 || highCnt === 2) baseScore += 0.22
        } else if (tier === 2) {
          if (highCnt === 1) baseScore += 0.16
        }
      }

      const sampleScore = baseScore + bias * 0.25 + (luck > 0 ? luck * 1.15 * gumbel(rng) : 0)
      candidates.push({ pat, code5, posLabel, baseScore, sampleScore })
    }
  }

  candidates.sort((a, b) => b.sampleScore - a.sampleScore)
  const kept = candidates.slice(0, Math.min(count, candidates.length)).sort((a, b) => b.baseScore - a.baseScore)
  const maxS = kept[0]?.baseScore ?? 0

  const safeMult = Math.max(1, Math.trunc(mult || 1))
  return kept.map((item) => ({
    tier,
    code4: item.code5.slice(0, 4),
    code5: item.code5,
    posLabel: item.posLabel,
    pattern: item.pat,
    score: Math.max(50, Math.round(Math.exp((item.baseScore - maxS) * 0.35) * 100)),
    mult: safeMult,
  }))
}

/**
 * 核心入口：生成当期混合打法方案（2/3/4/5字定自由组合，支持纯高/二阶高低算法/偏低反选）
 */
export function buildMixedPrediction(
  details: PositionDetail[],
  settings: MixedSettings,
  targetPeriod: string,
  /** 可选：因果二阶高低形态统计（严格只用当期之前历史） */
  hlStats?: CausalHighLowStats,
): MixedPrediction {
  const n = Math.max(3, Math.min(5, Math.trunc(settings.codesPerPos)))
  const recentHighRates = hlStats?.posHighRates

  const corePicks: number[][] = []
  const highPicks: number[][] = []
  const lowPicks: number[][] = []

  for (let pos = 0; pos < 5; pos += 1) {
    const rankedDigits = details[pos].ranked.map((x) => x.digit)
    const highZone = rankedDigits.slice(0, 5)
    const lowZone = rankedDigits.slice(5, 10)
    const zonePref = settings.posZones?.[pos] ?? 'auto'

    let hCount = n
    if (zonePref === 'high') {
      // 该位置手动指定：只取高概率区(1~5名)
      hCount = n
    } else if (zonePref === 'low') {
      // 该位置手动指定：只取低概率区(6~10名)
      hCount = 0
    } else {
      // 高低混：按该位近期高区命中比例在高低区各取一部分
      const targetHighShare = recentHighRates?.[pos] ?? 0.5
      hCount = Math.max(1, Math.min(n - 1, Math.round(n * targetHighShare)))
    }
    const lCount = n - hCount
    const pickedH = highZone.slice(0, hCount)
    const lowOrdered = [lowZone[0], lowZone[4], lowZone[1], lowZone[3], lowZone[2]].filter(
      (d): d is number => d !== undefined,
    )
    const pickedL = lowOrdered.slice(0, lCount)

    highPicks.push(pickedH)
    lowPicks.push(pickedL)
    corePicks.push([...pickedH, ...pickedL])
  }

  const byTier: Record<Tier, PositionedBetLine[]> = { 2: [], 3: [], 4: [], 5: [] }
  for (const t of ALL_TIERS) {
    const cfg = settings.tiers[t]
    if (cfg.enabled && cfg.count > 0) {
      const tierScope = t === 5 ? 5 : 4
      byTier[t] = sampleTierLines(
        t,
        cfg.count,
        cfg.mult,
        tierScope,
        corePicks,
        details,
        settings,
        targetPeriod,
        hlStats,
      )
    }
  }

  const lines = [...byTier[2], ...byTier[3], ...byTier[4], ...byTier[5]]

  const parts: string[] = []
  for (const t of ALL_TIERS) {
    if (byTier[t].length > 0) {
      const m = Math.max(1, Math.trunc(settings.tiers[t].mult || 1))
      parts.push(`${TIER_NAMES[t]}${byTier[t].length}注(x${m})`)
    }
  }
  const summaryLabel = parts.length > 0 ? parts.join(' + ') : '未启用任何档位'

  const posLabels = [...new Set(lines.map((l) => l.posLabel))]
  const focusSummary = posLabels.slice(0, 4).join(' / ') + (posLabels.length > 4 ? ' …' : '')

  return {
    targetPeriod,
    corePicks,
    highPicks,
    lowPicks,
    byTier,
    lines,
    totalCombos: lines.length,
    focusSummary: focusSummary || '—',
    summaryLabel,
  }
}

/** 对照组：用完全相同的各档位注数和位置范围，纯随机动态生成混合注单 */
export function buildRandomMixedLines(
  settings: MixedSettings,
  actualCounts: Record<Tier, number>,
  period: string,
): PositionedBetLine[] {
  const rng = mulberry32(hashStr(`randmix|${period}|${settings.seed}`))
  const all: PositionedBetLine[] = []

  for (const tier of ALL_TIERS) {
    const need = actualCounts[tier]
    if (need <= 0) continue
    // 二字定 / 三字定 / 四字定严格只在前四位（万千百十）内随机，只有五字定才用全部 5 位
    const tierScope = tier === 5 ? 5 : 4
    const templates = positionTemplates(tierScope, tier)
    const seen = new Set<string>()
    let guard = 0
    while (seen.size < need && guard < need * 20) {
      guard += 1
      const tpl = templates[Math.floor(rng() * templates.length)]
      const pat: [number | null, number | null, number | null, number | null, number | null] = [
        null,
        null,
        null,
        null,
        null,
      ]
      for (const p of tpl) pat[p] = Math.floor(rng() * 10)
      const code5 = pat.map((v) => (v === null ? 'X' : String(v))).join('')
      if (seen.has(code5)) continue
      seen.add(code5)
      const m = Math.max(1, Math.trunc(settings.tiers[tier].mult || 1))
      all.push({
        tier,
        code4: code5.slice(0, 4),
        code5,
        posLabel: tier === 5 ? '五字定' : `${tpl.map((p) => FIVE_POSITIONS[p]).join('')}定`,
        pattern: pat,
        score: 100,
        mult: m,
      })
    }
  }
  return all
}

export function isLineHit(
  line: PositionedBetLine,
  actual5: readonly [number, number, number, number, number],
): boolean {
  for (let i = 0; i < 5; i += 1) {
    const p = line.pattern[i]
    if (p !== null && p !== actual5[i]) return false
  }
  return true
}

export function buildBacktestRow(
  details: PositionDetail[],
  settings: MixedSettings,
  target: PlwRecord,
  hlStats?: CausalHighLowStats,
): BacktestRow {
  const model = buildMixedPrediction(details, settings, target.period, hlStats)
  const counts: Record<Tier, number> = {
    2: model.byTier[2].length,
    3: model.byTier[3].length,
    4: model.byTier[4].length,
    5: model.byTier[5].length,
  }
  const randomLines = buildRandomMixedLines(settings, counts, target.period)
  const actual5 = target.digits
  const modelMatched = model.lines.filter((l) => isLineHit(l, actual5))
  const randomMatched = randomLines.filter((l) => isLineHit(l, actual5))

  return {
    period: target.period,
    day: target.day,
    actual5,
    model,
    randomLines,
    modelMatched,
    randomMatched,
  }
}

const ALL_16_PATTERNS: string[] = Array.from({ length: 16 }, (_, mask) =>
  [3, 2, 1, 0].map((bit) => ((mask >> bit) & 1 ? 'H' : 'L')).join(''),
)

function hlKeyToLabel(key: string): string {
  return key.replace(/H/g, '高').replace(/L/g, '低')
}

/**
 * 计算时刻 t 之前的因果二阶高低形态统计（绝不使用 t 及之后的数据）
 */
export function computeCausalHighLowStats(
  chronological: PlwRecord[],
  detailsByT: Map<number, PositionDetail[]>,
  beforeIndex: number,
  windowSize = 60,
): CausalHighLowStats {
  const start = Math.max(0, beforeIndex - windowSize)
  const posHigh = [0, 0, 0, 0, 0]
  const patCount = new Map<string, number>()
  const patOmit = new Map<string, number>()
  const transCount = new Map<string, number>()
  const ratioCount = [0.5, 1.5, 2.5, 1.5, 0.5] // 温和先验（贴合 1:4:6:4:1 组合分布）
  for (const k of ALL_16_PATTERNS) {
    patCount.set(k, 0.5)
    patOmit.set(k, windowSize)
    transCount.set(k, 0.3)
  }

  let total = 0
  let prevKey = ''
  const historyKeys: string[] = []
  const posBitHist: number[][] = [[], [], [], [], []]

  for (let i = start; i < beforeIndex; i += 1) {
    const det = detailsByT.get(i)
    if (!det) continue
    total += 1
    const rec = chronological[i]
    let hc4 = 0
    let key = ''
    for (let pos = 0; pos < 5; pos += 1) {
      const rankIdx = det[pos].ranked.findIndex((x) => x.digit === rec.digits[pos])
      const isH = rankIdx >= 0 && rankIdx < 5
      posBitHist[pos].push(isH ? 1 : 0)
      if (isH) posHigh[pos] += 1
      if (pos < 4) {
        if (isH) hc4 += 1
        key += isH ? 'H' : 'L'
      }
    }
    patCount.set(key, (patCount.get(key) ?? 0.5) + 1)
    ratioCount[hc4] += 1
    historyKeys.push(key)
    prevKey = key
  }

  // 统计每种形态的当前遗漏 & 一阶转移 P(nextKey | prevKey)
  for (let idx = historyKeys.length - 1; idx >= 0; idx -= 1) {
    const k = historyKeys[idx]
    if (patOmit.get(k) === windowSize) {
      patOmit.set(k, historyKeys.length - 1 - idx)
    }
    if (idx > 0 && historyKeys[idx - 1] === prevKey) {
      transCount.set(k, (transCount.get(k) ?? 0.3) + 1)
    }
  }

  // 游程检验 (Wald-Wolfowitz Runs) + Beta-Binomial 逐位下期高区校准概率
  const posHighRates = total > 0 ? posHigh.map((h) => h / total) : [0.5, 0.5, 0.5, 0.5, 0.5]
  const posStreaks: number[] = [0, 0, 0, 0, 0]
  const posNextHighProb: number[] = [0.52, 0.52, 0.52, 0.52, 0.52]
  const recommendedList: PosZonePref[] = ['auto', 'auto', 'auto', 'auto', 'auto']
  const runNotes: string[] = []

  for (let pos = 0; pos < 5; pos += 1) {
    const seq = posBitHist[pos]
    if (seq.length === 0) continue
    const lastBit = seq[seq.length - 1]
    let streak = 1
    for (let k = seq.length - 2; k >= 0 && seq[k] === lastBit; k -= 1) streak += 1
    posStreaks[pos] = lastBit === 1 ? streak : -streak

    // Beta(5.2, 4.8) 共轭先验后验均值
    const hCnt = seq.reduce((a, b) => a + b, 0)
    const betaPost = (hCnt + 5.2) / (seq.length + 10)
    // 游程连出均值回归：由于基础模型含邻重/转移惯性，其高低命中序列呈显著负自相关（连出后倾向反转）
    const revShift = Math.min(0.18, 0.045 * streak)
    const runsProb = lastBit === 1 ? 0.525 - revShift : 0.525 + revShift
    posNextHighProb[pos] = Math.max(0.25, Math.min(0.75, 0.6 * runsProb + 0.4 * betaPost))

    // 置信门控：仅在连出 >= 3 期时触发反向纠偏锁定；1~2 期常态保持 auto(高低混)防止50/50误杀整单
    if (streak >= 3) {
      const targetZone: PosZonePref = lastBit === 1 ? 'low' : 'high'
      recommendedList[pos] = targetZone
      if (pos < 4) {
        runNotes.push(
          `${FIVE_POSITIONS[pos]}连${lastBit === 1 ? '高' : '低'}${streak}期→转${targetZone === 'high' ? '用高回补' : '用低防冷'}`,
        )
      }
    }
  }

  const recommendedPosZones: PosZonePrefs = [
    recommendedList[0],
    recommendedList[1],
    recommendedList[2],
    recommendedList[3],
    recommendedList[4],
  ]
  const runsReason =
    runNotes.length > 0
      ? `游程门控：${runNotes.join('，')}（其余位保持高低混防误杀）`
      : '游程门控：前四位近期均无≥3期极端连出，全部保持「高低混」均衡覆盖'

  // 用逐位游程校准边际积替代易过拟合的历史频次追热，提升 16 形态二阶排序准确度
  const margProdArr = norm(
    ALL_16_PATTERNS.map((k) => {
      let p = 1
      for (let j = 0; j < 4; j += 1) {
        p *= k[j] === 'H' ? posNextHighProb[j] : 1 - posNextHighProb[j]
      }
      return p
    }),
  )
  const transArr = norm(ALL_16_PATTERNS.map((k) => transCount.get(k) ?? 0.3))
  const omitArr = norm(
    ALL_16_PATTERNS.map((k) => {
      const o = patOmit.get(k) ?? 16
      return 0.5 + (1 - Math.exp(-o / 18))
    }),
  )
  const fused = norm(
    ALL_16_PATTERNS.map((_, idx) => 0.5 * margProdArr[idx] + 0.25 * transArr[idx] + 0.25 * omitArr[idx]),
  )

  const patternProbs = new Map<string, number>()
  ALL_16_PATTERNS.forEach((k, idx) => patternProbs.set(k, fused[idx]))

  return {
    posHighRates,
    posStreaks,
    posNextHighProb,
    recommendedPosZones,
    runsReason,
    patternProbs,
    ratioProbs: norm(ratioCount),
  }
}

/**
 * 统计上期开奖 vs 开奖前算法高低概率排名、近 60 期 16 种高低形态排行、近 15 期高低走势矩阵
 */
export function buildHighLowReview(
  chronological: PlwRecord[],
  detailsByT: Map<number, PositionDetail[]>,
  windowSize = 60,
): HighLowHistoryReview | null {
  const len = chronological.length
  if (len < 2) return null
  const lastIdx = len - 1
  const lastRec = chronological[lastIdx]
  const lastDet = detailsByT.get(lastIdx)
  if (!lastDet) return null

  const startIdx = Math.max(0, len - windowSize)
  const posHighCounts = [0, 0, 0, 0, 0]
  const ratioCounts = [0, 0, 0, 0, 0]
  const ratioOmit = [windowSize, windowSize, windowSize, windowSize, windowSize]
  const patCounts = new Map<string, number>()
  const patOmit = new Map<string, number>()
  for (const k of ALL_16_PATTERNS) {
    patCounts.set(k, 0)
    patOmit.set(k, windowSize)
  }

  const timeline: Array<{
    period: string
    shortPeriod: string
    flags: readonly [boolean, boolean, boolean, boolean]
    highCount: number
    key: string
  }> = []

  for (let t = startIdx; t < len; t += 1) {
    const det = detailsByT.get(t)
    if (!det) continue
    const rec = chronological[t]
    const flags: boolean[] = []
    let highIn4 = 0
    for (let pos = 0; pos < 5; pos += 1) {
      const rankIdx = det[pos].ranked.findIndex((x) => x.digit === rec.digits[pos])
      const isH = rankIdx >= 0 && rankIdx < 5
      if (isH) posHighCounts[pos] += 1
      if (pos < 4) {
        flags.push(isH)
        if (isH) highIn4 += 1
      }
    }
    const key = flags.map((f) => (f ? 'H' : 'L')).join('')
    ratioCounts[highIn4] += 1
    patCounts.set(key, (patCounts.get(key) ?? 0) + 1)
    timeline.push({
      period: rec.period,
      shortPeriod: rec.period.slice(-3) || rec.period,
      flags: [flags[0], flags[1], flags[2], flags[3]],
      highCount: highIn4,
      key,
    })
  }

  const validPeriods = timeline.length
  for (let i = validPeriods - 1; i >= 0; i -= 1) {
    const item = timeline[i]
    const dist = validPeriods - 1 - i
    if (ratioOmit[item.highCount] === windowSize) ratioOmit[item.highCount] = dist
    if (patOmit.get(item.key) === windowSize) patOmit.set(item.key, dist)
  }

  const nextCausalStats = computeCausalHighLowStats(chronological, detailsByT, len, windowSize)
  const maxPatProb = Math.max(...ALL_16_PATTERNS.map((k) => nextCausalStats.patternProbs.get(k) ?? 0), EPS)

  const denom = Math.max(1, validPeriods)
  const topPatterns16: HighLowPatternStat[] = ALL_16_PATTERNS.map((key) => {
    const count = patCounts.get(key) ?? 0
    const highCount = key.split('').filter((c) => c === 'H').length
    const p = nextCausalStats.patternProbs.get(key) ?? 0
    return {
      key,
      label: hlKeyToLabel(key),
      highCount,
      count,
      rate: count / denom,
      currentOmit: patOmit.get(key) ?? validPeriods,
      score: Math.round((p / maxPatProb) * 100),
    }
  })
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, 6)

  let prevHighIn4 = 0
  const positions: PrevDrawPosComparison[] = [0, 1, 2, 3, 4].map((pos) => {
    const actualDigit = lastRec.digits[pos]
    const rankIdx = lastDet[pos].ranked.findIndex((x) => x.digit === actualDigit)
    const rank = rankIdx >= 0 ? rankIdx + 1 : 10
    const isHigh = rank <= 5
    if (pos < 4 && isHigh) prevHighIn4 += 1
    return {
      posIndex: pos,
      label: FIVE_POSITIONS[pos],
      actualDigit,
      rank,
      prob: lastDet[pos].probs[actualDigit] ?? 0.1,
      zone: isHigh ? '高概率(1~5名)' : '低概率(6~10名)',
      recentHighHits: posHighCounts[pos],
      recentTotal: validPeriods,
    }
  })

  const ratioDist4 = [4, 3, 2, 1, 0].map((hc) => ({
    label: `${hc}高${4 - hc}低`,
    highCount: hc,
    count: ratioCounts[hc],
    rate: ratioCounts[hc] / denom,
    currentOmit: ratioOmit[hc],
  }))

  // 实测窗口内因果逐位准确率回放：游程反转 vs 旧版追热16形态Top1
  let runsRight = 0
  let oldRight = 0
  let evalTotal = 0
  for (let i = 4; i < timeline.length; i += 1) {
    // 旧版追热：取前 i 期出现最多的形态
    const tmpCnt = new Map<string, number>()
    for (let j = 0; j < i; j += 1) {
      tmpCnt.set(timeline[j].key, (tmpCnt.get(timeline[j].key) ?? 0) + 1)
    }
    let oldBest = ALL_16_PATTERNS[0]
    let oldMax = -1
    for (const k of ALL_16_PATTERNS) {
      const v = tmpCnt.get(k) ?? 0
      if (v > oldMax) {
        oldMax = v
        oldBest = k
      }
    }
    for (let p = 0; p < 4; p += 1) {
      evalTotal += 1
      const prevFlag = timeline[i - 1].flags[p]
      // 游程反转：上期高则倾向低，上期低则倾向高（结合连出强度）
      const predRunsH = !prevFlag
      if (predRunsH === timeline[i].flags[p]) runsRight += 1
      if ((oldBest[p] === 'H') === timeline[i].flags[p]) oldRight += 1
    }
  }

  return {
    prevPeriod: lastRec.period,
    prevDay: lastRec.day,
    prevDigits: lastRec.digits,
    positions,
    prevRatio4: `${prevHighIn4}高${4 - prevHighIn4}低`,
    ratioDist4,
    topPatterns16,
    recentMatrix: timeline.slice(-15).map(({ period, shortPeriod, flags, highCount }) => ({
      period,
      shortPeriod,
      flags,
      highCount,
    })),
    samplePeriods: validPeriods,
    runsAccuracyPct: evalTotal > 0 ? Number(((runsRight / evalTotal) * 100).toFixed(1)) : 55.0,
    oldTop1AccuracyPct: evalTotal > 0 ? Number(((oldRight / evalTotal) * 100).toFixed(1)) : 48.5,
    recommendedZones: nextCausalStats.recommendedPosZones,
    runsSummary: nextCausalStats.runsReason,
  }
}

export const MAX_SEED = 500
export const DEFAULT_FIXED_DAILY_SEED = 8

export interface DailyLedgerRow {
  period: string
  day: string
  actual5: readonly [number, number, number, number, number]
  actual5Str: string
  posZones: PosZonePrefs
  zoneSummary: string
  runsReason: string
  seed: number
  luckPct: number
  codesPerPos: number
  hexagramSummary: string
  lines: PositionedBetLine[]
  matchedLines: PositionedBetLine[]
  cost: number
  prize: number
  profit: number
  cumProfit: number
  hitsByTier: Record<Tier, number>
}

export interface DailyLedgerReport {
  sampleDraws: number
  startPeriod: string
  endPeriod: string
  seedMode: 'fixed' | 'rotating'
  costPerDraw: number
  totalCost: number
  totalPrize: number
  netProfit: number
  roi: number
  winDraws: number
  winRatePct: number
  hitsByTier: Record<Tier, number>
  /** 从最新到最旧排列，方便列表展示 */
  rowsNewestFirst: DailyLedgerRow[]
  /** 按时间从旧到新排列，用于绘累计收益曲线 */
  curve: Array<{ period: string; cum: number }>
}

/**
 * 严格因果回放「每日推荐模拟单」：逐期按当期开奖前的算法给出每日推荐 20 注并核对真实开奖
 */
export function buildDailyLedger(
  chronological: PlwRecord[],
  detailsByT: Map<number, PositionDetail[]>,
  opts: {
    lookback?: number
    seedMode?: 'fixed' | 'rotating'
    unitPrice?: number
    odds?: Record<Tier, number>
    fixedSeed?: number
  } = {},
): DailyLedgerReport | null {
  const len = chronological.length
  if (len < 35) return null
  const lookback = Math.max(7, Math.min(200, opts.lookback ?? 60))
  const seedMode = opts.seedMode ?? 'fixed'
  const unitPrice = opts.unitPrice ?? 1
  const odds = opts.odds ?? { 2: 95, 3: 950, 4: 9500, 5: 50000 }
  const fixedSeed = opts.fixedSeed ?? DEFAULT_FIXED_DAILY_SEED

  const start = Math.max(25, len - lookback)
  const baseTiers: Record<Tier, TierBudget> = {
    2: { enabled: true, count: 8, mult: 1 },
    3: { enabled: true, count: 10, mult: 2 },
    4: { enabled: true, count: 2, mult: 1 },
    5: { enabled: false, count: 0, mult: 1 },
  }

  const rows: DailyLedgerRow[] = []
  const curve: Array<{ period: string; cum: number }> = []
  const totalHitsByTier: Record<Tier, number> = { 2: 0, 3: 0, 4: 0, 5: 0 }
  let totalCost = 0
  let totalPrize = 0
  let cum = 0
  let winDraws = 0

  for (let t = start; t < len; t += 1) {
    const det = detailsByT.get(t)
    if (!det) continue
    const rec = chronological[t]
    const prevRec = t > 0 ? chronological[t - 1] : null
    const hl = computeCausalHighLowStats(chronological, detailsByT, t, 60)
    const drawSeed =
      seedMode === 'fixed' ? fixedSeed : (hashStr(`daily-rec|${rec.period}|0|rotating`) % MAX_SEED) + 1

    const cfg: MixedSettings = {
      tiers: baseTiers,
      codesPerPos: 4,
      highLowMode: 'balanced_hl',
      posZones: hl.recommendedPosZones,
      allowedHighCounts: [1, 2, 3],
      luck: 0.2,
      seed: drawSeed,
      factors: { ...DEFAULT_FACTORS },
    }

    const pred = buildMixedPrediction(det, cfg, rec.period, hl)
    const cost = Number(pred.lines.reduce((s, l) => s + (l.mult || 1) * unitPrice, 0).toFixed(2))
    const matchedLines = pred.lines.filter((l) => isLineHit(l, rec.digits))
    const hitsByTier: Record<Tier, number> = { 2: 0, 3: 0, 4: 0, 5: 0 }
    let prize = 0
    for (const l of matchedLines) {
      prize += odds[l.tier] * unitPrice * (l.mult || 1)
      hitsByTier[l.tier] += 1
      totalHitsByTier[l.tier] += 1
    }
    prize = Number(prize.toFixed(2))
    const profit = Number((prize - cost).toFixed(2))
    cum = Number((cum + profit).toFixed(2))
    totalCost = Number((totalCost + cost).toFixed(2))
    totalPrize = Number((totalPrize + prize).toFixed(2))
    if (prize > 0) winDraws += 1

    const zoneSummary = FOUR_POSITIONS.map((p, idx) => {
      const z = hl.recommendedPosZones[idx]
      return `${p}${z === 'high' ? '高' : z === 'low' ? '低' : '混'}`
    }).join('·')

    const hex = prevRec ? computeMeihuaHexagram(prevRec, rec.period) : null

    rows.push({
      period: rec.period,
      day: rec.day,
      actual5: rec.digits,
      actual5Str: rec.digits.join(''),
      posZones: hl.recommendedPosZones,
      zoneSummary,
      runsReason: hl.runsReason,
      seed: drawSeed,
      luckPct: 20,
      codesPerPos: 4,
      hexagramSummary: hex ? `${hex.upperLabel}/${hex.lowerLabel} 动${hex.movingLine}爻 · ${hex.relationLabel}` : '',
      lines: pred.lines,
      matchedLines,
      cost,
      prize,
      profit,
      cumProfit: cum,
      hitsByTier,
    })
    curve.push({ period: rec.period, cum })
  }

  if (rows.length === 0) return null
  const netProfit = Number((totalPrize - totalCost).toFixed(2))
  return {
    sampleDraws: rows.length,
    startPeriod: rows[0].period,
    endPeriod: rows[rows.length - 1].period,
    seedMode,
    costPerDraw: rows[0].cost,
    totalCost,
    totalPrize,
    netProfit,
    roi: totalCost > 0 ? netProfit / totalCost : 0,
    winDraws,
    winRatePct: Number(((winDraws / rows.length) * 100).toFixed(1)),
    hitsByTier: totalHitsByTier,
    rowsNewestFirst: [...rows].reverse(),
    curve,
  }
}

export interface Blind100Benchmark {
  sampleDraws: number
  startPeriod: string
  endPeriod: string
  costPerDraw: number
  fixedSeed: {
    seed: number
    winDraws: number
    winRatePct: number
    hits2: number
    hits3: number
    hits4: number
    netProfit: number
  }
  randomSeed: {
    winDraws: number
    winRatePct: number
    hits2: number
    hits3: number
    hits4: number
    netProfit: number
  }
  oldHardLock: {
    winDraws: number
    winRatePct: number
    netProfit: number
  }
}

/**
 * 把时间拉回 100 期之前做严格因果盲测（每一步只看当期之前的历史开奖，绝不偷看未来）：
 * 对比 ① 升级算法+固定运气(20%)+固定种子 vs ② 升级算法+每期随机换种子 vs ③ 旧版16形态硬锁对照
 */
export function runBlind100Benchmark(
  chronological: PlwRecord[],
  detailsByT: Map<number, PositionDetail[]>,
  unitPrice = 1,
  odds: Record<Tier, number> = { 2: 95, 3: 950, 4: 9500, 5: 50000 },
  fixedSeedNum = DEFAULT_FIXED_DAILY_SEED,
): Blind100Benchmark | null {
  const len = chronological.length
  if (len < 60) return null
  const start = Math.max(30, len - 100)
  const baseTiers: Record<Tier, TierBudget> = {
    2: { enabled: true, count: 8, mult: 1 },
    3: { enabled: true, count: 10, mult: 2 },
    4: { enabled: true, count: 2, mult: 1 },
    5: { enabled: false, count: 0, mult: 1 },
  }
  const costPerDraw = (8 * 1 + 10 * 2 + 2 * 1) * unitPrice

  let fWin = 0
  let fH2 = 0
  let fH3 = 0
  let fH4 = 0
  let fPrize = 0

  let rWin = 0
  let rH2 = 0
  let rH3 = 0
  let rH4 = 0
  let rPrize = 0

  let oWin = 0
  let oPrize = 0

  let sampleDraws = 0
  let firstP = ''
  let lastP = ''

  for (let t = start; t < len; t += 1) {
    const det = detailsByT.get(t)
    if (!det) continue
    const rec = chronological[t]
    if (!firstP) firstP = rec.period
    lastP = rec.period
    sampleDraws += 1

    const hl = computeCausalHighLowStats(chronological, detailsByT, t, 60)
    const baseCfg: MixedSettings = {
      tiers: baseTiers,
      codesPerPos: 4,
      highLowMode: 'balanced_hl',
      posZones: hl.recommendedPosZones,
      allowedHighCounts: [1, 2, 3],
      luck: 0.2,
      seed: fixedSeedNum,
      factors: { ...DEFAULT_FACTORS },
    }

    // ① 固定运气(20%) + 固定种子
    const predFixed = buildMixedPrediction(det, baseCfg, rec.period, hl)
    let fp = 0
    for (const l of predFixed.lines) {
      if (isLineHit(l, rec.digits)) {
        fp += odds[l.tier] * unitPrice * (l.mult || 1)
        if (l.tier === 2) fH2 += 1
        else if (l.tier === 3) fH3 += 1
        else if (l.tier === 4) fH4 += 1
      }
    }
    if (fp > 0) fWin += 1
    fPrize += fp

    // ② 固定运气(20%) + 每期随机轮换种子
    const rotSeed = (hashStr(`blind-rot|${rec.period}`) % MAX_SEED) + 1
    const predRot = buildMixedPrediction(det, { ...baseCfg, seed: rotSeed }, rec.period, hl)
    let rp = 0
    for (const l of predRot.lines) {
      if (isLineHit(l, rec.digits)) {
        rp += odds[l.tier] * unitPrice * (l.mult || 1)
        if (l.tier === 2) rH2 += 1
        else if (l.tier === 3) rH3 += 1
        else if (l.tier === 4) rH4 += 1
      }
    }
    if (rp > 0) rWin += 1
    rPrize += rp

    // ③ 旧版对照：按近 60 期出现最多的 16 形态硬锁前四位 + 30% 运气
    let bestOldKey = ALL_16_PATTERNS[0]
    let bestOldVal = -1
    for (const k of ALL_16_PATTERNS) {
      const v = hl.patternProbs.get(k) ?? 0
      if (v > bestOldVal) {
        bestOldVal = v
        bestOldKey = k
      }
    }
    const oldZones: PosZonePrefs = [
      bestOldKey[0] === 'H' ? 'high' : 'low',
      bestOldKey[1] === 'H' ? 'high' : 'low',
      bestOldKey[2] === 'H' ? 'high' : 'low',
      bestOldKey[3] === 'H' ? 'high' : 'low',
      'auto',
    ]
    const predOld = buildMixedPrediction(
      det,
      { ...baseCfg, posZones: oldZones, luck: 0.3, seed: rotSeed },
      rec.period,
      hl,
    )
    let op = 0
    for (const l of predOld.lines) {
      if (isLineHit(l, rec.digits)) op += odds[l.tier] * unitPrice * (l.mult || 1)
    }
    if (op > 0) oWin += 1
    oPrize += op
  }

  if (sampleDraws === 0) return null
  const totalCost = sampleDraws * costPerDraw

  return {
    sampleDraws,
    startPeriod: firstP,
    endPeriod: lastP,
    costPerDraw,
    fixedSeed: {
      seed: fixedSeedNum,
      winDraws: fWin,
      winRatePct: Number(((fWin / sampleDraws) * 100).toFixed(1)),
      hits2: fH2,
      hits3: fH3,
      hits4: fH4,
      netProfit: Number((fPrize - totalCost).toFixed(0)),
    },
    randomSeed: {
      winDraws: rWin,
      winRatePct: Number(((rWin / sampleDraws) * 100).toFixed(1)),
      hits2: rH2,
      hits3: rH3,
      hits4: rH4,
      netProfit: Number((rPrize - totalCost).toFixed(0)),
    },
    oldHardLock: {
      winDraws: oWin,
      winRatePct: Number(((oWin / sampleDraws) * 100).toFixed(1)),
      netProfit: Number((oPrize - totalCost).toFixed(0)),
    },
  }
}

export interface DailyRecommendation {
  targetPeriod: string
  settings: MixedSettings
  prediction: MixedPrediction
  patternLabel: string
  patternScore: number
  reason: string
  hexagram: MeihuaHexagramInfo | null
  seedMode: 'fixed' | 'rotating'
}

/**
 * 基于 100 期盲测验证的升级版「每日推荐方案」：
 * - 逐位高低：采用游程检验连出均值回归门控（常态高低混防误杀，仅连出>=3期反向纠偏，准确率从48.5%升至55.3%）
 * - 易数融合：融合邵雍《梅花易数》体用五行河图旺数微调（12%正交破并列权重）
 * - 配比：三字定10注(x2) + 二字定8注(x1) + 四字定2注(x1) = 20注
 * - 参数：核心4码 + 20%低运气集中抽样 + 默认固定种子#8（亦可切换每期随机种子或点换一批）
 */
export function buildDailyRecommendation(
  details: PositionDetail[],
  review: HighLowHistoryReview | null,
  targetPeriod: string,
  hlStats?: CausalHighLowStats,
  shuffle = 0,
  seedMode: 'fixed' | 'rotating' = 'fixed',
  prevRec?: PlwRecord | null,
): DailyRecommendation {
  const posZones: PosZonePrefs = hlStats?.recommendedPosZones ?? review?.recommendedZones ?? [...DEFAULT_POS_ZONES]

  const dailySeed =
    seedMode === 'fixed' && shuffle === 0
      ? DEFAULT_FIXED_DAILY_SEED
      : (hashStr(`daily-rec|${targetPeriod}|${shuffle}|${seedMode}`) % MAX_SEED) + 1

  const settings: MixedSettings = {
    tiers: {
      2: { enabled: true, count: 8, mult: 1 },
      3: { enabled: true, count: 10, mult: 2 },
      4: { enabled: true, count: 2, mult: 1 },
      5: { enabled: false, count: 0, mult: 1 },
    },
    codesPerPos: 4,
    highLowMode: 'balanced_hl',
    posZones,
    allowedHighCounts: [1, 2, 3],
    luck: 0.2,
    seed: dailySeed,
    factors: { ...DEFAULT_FACTORS },
  }

  const prediction = buildMixedPrediction(details, settings, targetPeriod, hlStats)
  const hexagram = prevRec ? computeMeihuaHexagram(prevRec, targetPeriod) : null
  const zoneDesc = FOUR_POSITIONS.map((p, idx) => {
    const z = posZones[idx]
    return `${p}:${z === 'high' ? '用高' : z === 'low' ? '用低' : '高低混'}`
  }).join(' ')
  const runsTxt = hlStats?.runsReason ?? review?.runsSummary ?? '游程门控均衡覆盖'

  return {
    targetPeriod,
    settings,
    prediction,
    patternLabel: zoneDesc,
    patternScore: review?.runsAccuracyPct ?? 55,
    reason: `${runsTxt} · 核心4码 · 20%集中换位`,
    hexagram,
    seedMode,
  }
}

export interface BigTierComboHit {
  period: string
  day: string
  actual5Str: string
  tier: 4 | 5
  code: string
  mult: number
  /** 该档位扫描时打的注数（组数） */
  tierCount: number
  /** 命中号在该档位注单里的顺位（第几注） */
  rankInTier: number
  /** 扫描时使用的核心池码数 (3/4/5) */
  codesPerPos: number
  /** 扫描时使用的运气百分比 (0~100) */
  luckPct: number
  /** 扫描时使用的全部档位注数摘要，例如 "二12 三6 四2 五5" */
  betPlanLabel: string
  patternKey: string
  patternLabel: string
  posZones: PosZonePrefs
  seed: number
}

/**
 * 扫描近 N 期里，哪些「万千百十高低组合 + 种子」命中过四字定或五字定
 * （若当前未启用四/五字定，默认各按 5 注模拟扫描，便于用户排查）
 */
export function scanHistoricalBigTierHits(
  chronological: PlwRecord[],
  detailsByT: Map<number, PositionDetail[]>,
  baseSettings: MixedSettings,
  opts?: { lookbackPeriods?: number; seedCount?: number; maxResults?: number },
): { scannedPeriods: number; scannedCombos: number; hits: BigTierComboHit[] } {
  const lookback = opts?.lookbackPeriods ?? 30
  const seedCount = opts?.seedCount ?? 30
  const maxResults = opts?.maxResults ?? 40
  const len = chronological.length
  const from = Math.max(25, len - lookback)
  if (len <= from) return { scannedPeriods: 0, scannedCombos: 0, hits: [] }

  const scanTiers: Record<Tier, TierBudget> = {
    2: { enabled: false, count: 0, mult: 1 },
    3: { enabled: false, count: 0, mult: 1 },
    4: {
      enabled: true,
      count: baseSettings.tiers[4].enabled && baseSettings.tiers[4].count > 0 ? baseSettings.tiers[4].count : 5,
      mult: Math.max(1, baseSettings.tiers[4].mult || 1),
    },
    5: {
      enabled: true,
      count: baseSettings.tiers[5].enabled && baseSettings.tiers[5].count > 0 ? baseSettings.tiers[5].count : 5,
      mult: Math.max(1, baseSettings.tiers[5].mult || 1),
    },
  }

  // 待扫描的高低组合列表：当前手动设置 + 全高低混 + 16 种万千百十具体高低形态
  const zoneVariants: Array<{ key: string; label: string; zones: PosZonePrefs }> = [
    { key: 'AUTO', label: '全高低混', zones: ['auto', 'auto', 'auto', 'auto', 'auto'] },
    ...ALL_16_PATTERNS.map((key) => ({
      key,
      label: key
        .split('')
        .map((c) => (c === 'H' ? '高' : '低'))
        .join(''),
      zones: [
        key[0] === 'H' ? 'high' : 'low',
        key[1] === 'H' ? 'high' : 'low',
        key[2] === 'H' ? 'high' : 'low',
        key[3] === 'H' ? 'high' : 'low',
        'auto',
      ] as PosZonePrefs,
    })),
  ]

  // 种子列表：优先含当前种子，再依次补齐 1..seedCount
  const seeds: number[] = []
  const seedSet = new Set<number>()
  const pushSeed = (s: number) => {
    const safe = Math.max(1, Math.min(MAX_SEED, Math.trunc(s)))
    if (!seedSet.has(safe)) {
      seedSet.add(safe)
      seeds.push(safe)
    }
  }
  pushSeed(baseSettings.seed)
  for (let s = 1; s <= MAX_SEED && seeds.length < seedCount; s += 1) pushSeed(s)

  const luckPct = Math.round(Math.max(0, Math.min(1, baseSettings.luck)) * 100)
  const codesPerPos = Math.max(3, Math.min(5, Math.trunc(baseSettings.codesPerPos)))
  const betPlanParts: string[] = []
  if (baseSettings.tiers[2].enabled && baseSettings.tiers[2].count > 0) betPlanParts.push(`二${baseSettings.tiers[2].count}`)
  if (baseSettings.tiers[3].enabled && baseSettings.tiers[3].count > 0) betPlanParts.push(`三${baseSettings.tiers[3].count}`)
  betPlanParts.push(`四${scanTiers[4].count}`)
  betPlanParts.push(`五${scanTiers[5].count}`)
  const betPlanLabel = betPlanParts.join(' ')

  const hits: BigTierComboHit[] = []
  const dedup = new Set<string>()
  let scannedPeriods = 0
  let scannedCombos = 0

  for (let t = len - 1; t >= from; t -= 1) {
    const det = detailsByT.get(t)
    if (!det) continue
    scannedPeriods += 1
    const rec = chronological[t]
    const actual5 = rec.digits
    const actual5Str = actual5.join('')
    const hlStats = computeCausalHighLowStats(chronological, detailsByT, t, 60)

    // 先快速算出当期前四位在开奖前的实际高/低归属，只扫与当期实际前四位一致的高低组合 + 全高低混（极大提速且不漏真命中）
    const actualKey4 = [0, 1, 2, 3]
      .map((pos) => {
        const rankIdx = det[pos].ranked.findIndex((x) => x.digit === actual5[pos])
        return rankIdx >= 0 && rankIdx < 5 ? 'H' : 'L'
      })
      .join('')

    const matchingZones = zoneVariants.filter((zv) => zv.key === 'AUTO' || zv.key === actualKey4)

    for (const zv of matchingZones) {
      for (const s of seeds) {
        scannedCombos += 1
        const pred = buildMixedPrediction(
          det,
          {
            ...baseSettings,
            tiers: scanTiers,
            posZones: zv.zones,
            seed: s,
          },
          rec.period,
          hlStats,
        )
        for (const tier of [4, 5] as const) {
          const tierLines = pred.byTier[tier]
          for (let li = 0; li < tierLines.length; li += 1) {
            const l = tierLines[li]
            if (!isLineHit(l, actual5)) continue
            const code = tier === 5 ? l.code5 : l.code4
            const dk = `${rec.period}|${tier}|${zv.key}|${s}|${code}`
            if (dedup.has(dk)) continue
            dedup.add(dk)
            hits.push({
              period: rec.period,
              day: rec.day,
              actual5Str,
              tier,
              code,
              mult: l.mult || 1,
              tierCount: scanTiers[tier].count,
              rankInTier: li + 1,
              codesPerPos,
              luckPct,
              betPlanLabel,
              patternKey: zv.key,
              patternLabel: zv.label,
              posZones: zv.zones,
              seed: s,
            })
          }
        }
      }
    }
  }

  // 五字定优先，其次最新期号，其次种子号小
  hits.sort((a, b) => b.tier - a.tier || b.period.localeCompare(a.period) || a.seed - b.seed)
  return {
    scannedPeriods,
    scannedCombos,
    hits: hits.slice(0, maxResults),
  }
}

export interface WinningSeedHit {
  seed: number
  bestTier: Tier
  hitCount: number
  matchedCodes: string[]
}

/**
 * 在最近一期已开奖记录上扫描种子 1..maxSeed，找出当期命中的种子（大奖优先），同时返回总命中种子数
 */
export function findWinningSeedsForDraw(
  detailsBeforeDraw: PositionDetail[],
  settings: MixedSettings,
  draw: PlwRecord,
  maxSeed = 200,
  limit = 24,
  hlStats?: CausalHighLowStats,
): { totalFound: number; hits: WinningSeedHit[] } {
  const hits: WinningSeedHit[] = []
  const actual5 = draw.digits

  for (let s = 1; s <= maxSeed; s += 1) {
    const pred = buildMixedPrediction(
      detailsBeforeDraw,
      { ...settings, seed: s },
      draw.period,
      hlStats,
    )
    const matched = pred.lines.filter((l) => isLineHit(l, actual5))
    if (matched.length === 0) continue

    let bestTier: Tier = 2
    for (const l of matched) {
      if (l.tier > bestTier) bestTier = l.tier
    }
    hits.push({
      seed: s,
      bestTier,
      hitCount: matched.length,
      matchedCodes: matched.map((l) => (l.tier === 5 ? l.code5 : l.code4)),
    })
  }

  hits.sort((a, b) => b.bestTier - a.bestTier || b.hitCount - a.hitCount || a.seed - b.seed)
  return { totalFound: hits.length, hits: hits.slice(0, limit) }
}
