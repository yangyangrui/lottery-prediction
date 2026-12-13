import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export const FIVE_POSITIONS = ['万', '千', '百', '十', '个'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]
export type FivePositionLabel = (typeof FIVE_POSITIONS)[number]
export type PosMask = readonly [boolean, boolean, boolean, boolean, boolean]
export type Tier = 2 | 3 | 4 | 5

/** 可自由开关的统计学 / 民间规律因子 */
export interface FactorSwitches {
  omissionRevert: boolean
  markov: boolean
  diagonalNeighbor: boolean
  mirrorPair: boolean
  patternFilter: boolean
}

export const DEFAULT_FACTORS: FactorSwitches = {
  omissionRevert: true,
  markov: true,
  diagonalNeighbor: true,
  mirrorPair: true,
  patternFilter: true,
}

export interface DigitInfo {
  digit: number
  prob: number
  score: number
  omit: number
  cnt45: number
  tag: '欠出回补' | '斜连邻重' | '对码信号' | '转移强' | '常态'
}

export interface PositionDetail {
  posIndex: number
  label: FivePositionLabel
  probs: number[]
  ranked: DigitInfo[]
}

export interface PositionedBetLine {
  tier: Tier
  /** 4 位前四简写（仅当未选个位时有意义） */
  code4: string
  /** 5 位标准排五快译格式（如 38XXX / 3852X / 38527） */
  code5: string
  posLabel: string
  pattern: readonly [number | null, number | null, number | null, number | null, number | null]
  score: number
}

export interface DuplexSettings {
  mask: PosMask
  codesPerPos: number
  /** 每期缩水上限：0 表示不缩水（全展开） */
  maxCombos: number
  luck: number
  seed: number
  factors: FactorSwitches
}

export interface DuplexPrediction {
  targetPeriod: string
  tier: Tier
  mask: PosMask
  playLabel: string
  picks: number[][]
  algoPicks: number[][]
  fullCombos: number
  combos: number
  lines: PositionedBetLine[]
}

export interface BacktestRow {
  period: string
  day: string
  actual5: readonly [number, number, number, number, number]
  model: DuplexPrediction
  randomLines: PositionedBetLine[]
  randomPicks: number[][]
  modelHit: boolean
  randomHit: boolean
  posHits: Array<boolean | null>
}

const EPS = 1e-9

function norm(arr: number[]): number[] {
  let s = 0
  for (const v of arr) s += Math.max(0, v)
  if (s <= EPS) return arr.map(() => 1 / arr.length)
  return arr.map((v) => Math.max(0, v) / s)
}

export function tierOf(mask: PosMask): number {
  return mask.filter(Boolean).length
}

export function playLabelOf(mask: PosMask): string {
  const k = tierOf(mask)
  if (k === 5) return '五字定（排列五直选）'
  const names = FIVE_POSITIONS.filter((_, i) => mask[i]).join('')
  return `${names}${['', '', '二', '三', '四', '五'][k] ?? ''}字定`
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

function computePosDetail(train: PlwRecord[], pos: number, factors: FactorSwitches): PositionDetail {
  const n = train.length
  const s = train.map((r) => r.digits[pos])

  // 1. 欠出均值回归 + 遗漏回补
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

  // 2. 同位 + 跨位马尔可夫转移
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

  // 3. 民间规律：斜连码 + 重号 + ±1 邻号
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

  // 4. 民间规律：对码（差5）+ 合10码
  const mirrorRaw = new Array<number>(10).fill(0.085)
  if (n >= 1) {
    mirrorRaw[(prev1 + 5) % 10] += 0.18
    mirrorRaw[(10 - prev1) % 10] += 0.11
    if (n >= 2) mirrorRaw[(prev1 + prev2) % 10] += 0.08
  }
  const pMirror = norm(mirrorRaw)

  const active: Array<{ w: number; dist: number[] }> = []
  if (factors.omissionRevert) active.push({ w: 0.38, dist: pRev })
  if (factors.markov) active.push({ w: 0.26, dist: pMarkov })
  if (factors.diagonalNeighbor) active.push({ w: 0.2, dist: pDiag })
  if (factors.mirrorPair) active.push({ w: 0.16, dist: pMirror })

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
      else if (factors.mirrorPair && pMirror[d] >= 0.15) tag = '对码信号'
      else if (factors.omissionRevert && (cnt45[d] <= 3 || (omit[d] >= 6 && omit[d] <= 20))) tag = '欠出回补'
      else if (factors.markov && pMarkov[d] >= 0.12) tag = '转移强'
      return { digit: d, prob, score: Math.round((prob / maxP) * 100), omit: omit[d], cnt45: cnt45[d], tag }
    })
    .sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  return { posIndex: pos, label: FIVE_POSITIONS[pos], probs, ranked }
}

export function computePositionDetails(train: PlwRecord[], factors: FactorSwitches): PositionDetail[] {
  return [0, 1, 2, 3, 4].map((p) => computePosDetail(train, p, factors))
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

function pickDigits(probs: number[], n: number, luck: number, rng: () => number): number[] {
  return probs
    .map((p, d) => {
      const u = Math.min(1 - 1e-12, Math.max(1e-12, rng()))
      const g = -Math.log(-Math.log(u))
      return { d, s: Math.log(p + EPS) + luck * 1.6 * g }
    })
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map((x) => x.d)
    .sort((a, b) => a - b)
}

function scoreComboPattern(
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

export function buildDuplex(
  details: PositionDetail[],
  settings: DuplexSettings,
  targetPeriod: string,
): DuplexPrediction {
  const n = Math.max(2, Math.min(6, Math.trunc(settings.codesPerPos)))
  const luck = Math.max(0, Math.min(1, settings.luck))

  // 第一步：纯算法稳稳整理出每个位置的高分候选号（不再在单位置阶段随机乱换）
  const picks: number[][] = [[], [], [], [], []]
  const algoPicks: number[][] = [[], [], [], [], []]
  for (let pos = 0; pos < 5; pos += 1) {
    if (!settings.mask[pos]) continue
    const pure = pickDigits(details[pos].probs, n, 0, () => 0.5)
    picks[pos] = pure
    algoPicks[pos] = pure
  }

  // 第二步：基于整理好的核心号展开全部组合，并按概率与形态过滤打分
  const tier = tierOf(settings.mask) as Tier
  const label = playLabelOf(settings.mask)
  let acc: Array<Array<number | null>> = [[]]
  for (let pos = 0; pos < 5; pos += 1) {
    const next: Array<Array<number | null>> = []
    for (const pre of acc) {
      if (!settings.mask[pos]) next.push([...pre, null])
      else for (const d of picks[pos]) next.push([...pre, d])
    }
    acc = next
  }

  const fullCombos = acc.length
  const rng = mulberry32(hashStr(`pool|${targetPeriod}|${settings.seed}`))
  const scored = acc.map((pat) => {
    const tuple = [pat[0], pat[1], pat[2], pat[3], pat[4]] as const
    const code5 = tuple.map((v) => (v === null ? 'X' : String(v))).join('')
    const baseScore = scoreComboPattern(tuple, details, settings.factors.patternFilter)
    // 第三步：做好组合后，在组合池内部按「算法得分 + 运气扰动」抽样
    const u = Math.min(1 - 1e-12, Math.max(1e-12, rng()))
    const g = -Math.log(-Math.log(u))
    const sampleScore = baseScore + luck * 1.15 * g
    return {
      tier,
      code4: code5.slice(0, 4),
      code5,
      posLabel: label,
      pattern: tuple,
      baseScore,
      sampleScore,
    }
  })

  scored.sort((a, b) => b.sampleScore - a.sampleScore)
  const cap = settings.maxCombos > 0 ? Math.min(settings.maxCombos, scored.length) : scored.length
  const kept = scored.slice(0, cap).sort((a, b) => b.baseScore - a.baseScore)
  const maxS = kept[0]?.baseScore ?? 0

  const lines: PositionedBetLine[] = kept.map((item) => ({
    tier: item.tier,
    code4: item.code4,
    code5: item.code5,
    posLabel: item.posLabel,
    pattern: item.pattern,
    score: Math.max(50, Math.round(Math.exp((item.baseScore - maxS) * 0.35) * 100)),
  }))

  return {
    targetPeriod,
    tier,
    mask: settings.mask,
    playLabel: label,
    picks,
    algoPicks,
    fullCombos,
    combos: lines.length,
    lines,
  }
}

export function buildRandomTicket(
  settings: DuplexSettings,
  targetCombos: number,
  period: string,
): { picks: number[][]; lines: PositionedBetLine[] } {
  const n = Math.max(2, Math.min(6, Math.trunc(settings.codesPerPos)))
  const rng = mulberry32(hashStr(`rand|${period}|${settings.seed}`))
  const picks: number[][] = [[], [], [], [], []]
  for (let pos = 0; pos < 5; pos += 1) {
    if (!settings.mask[pos]) continue
    const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    for (let i = digits.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1))
      ;[digits[i], digits[j]] = [digits[j], digits[i]]
    }
    picks[pos] = digits.slice(0, n).sort((a, b) => a - b)
  }

  const tier = tierOf(settings.mask) as Tier
  const label = playLabelOf(settings.mask)
  let acc: Array<Array<number | null>> = [[]]
  for (let pos = 0; pos < 5; pos += 1) {
    const next: Array<Array<number | null>> = []
    for (const pre of acc) {
      if (!settings.mask[pos]) next.push([...pre, null])
      else for (const d of picks[pos]) next.push([...pre, d])
    }
    acc = next
  }

  for (let i = acc.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[acc[i], acc[j]] = [acc[j], acc[i]]
  }
  const kept = acc.slice(0, targetCombos)
  const lines: PositionedBetLine[] = kept.map((pat) => {
    const tuple = [pat[0], pat[1], pat[2], pat[3], pat[4]] as const
    const code5 = tuple.map((v) => (v === null ? 'X' : String(v))).join('')
    return { tier, code4: code5.slice(0, 4), code5, posLabel: label, pattern: tuple, score: 100 }
  })

  return { picks, lines }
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
  settings: DuplexSettings,
  target: PlwRecord,
): BacktestRow {
  const model = buildDuplex(details, settings, target.period)
  const rand = buildRandomTicket(settings, model.combos, target.period)
  const actual5 = target.digits
  const posHits = [0, 1, 2, 3, 4].map((p) => (settings.mask[p] ? model.picks[p].includes(actual5[p]) : null))

  return {
    period: target.period,
    day: target.day,
    actual5,
    model,
    randomLines: rand.lines,
    randomPicks: rand.picks,
    modelHit: model.lines.some((l) => isLineHit(l, actual5)),
    randomHit: rand.lines.some((l) => isLineHit(l, actual5)),
    posHits,
  }
}
