import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]
export type PosMask = readonly [boolean, boolean, boolean, boolean]
export type Tier = 2 | 3 | 4

/** 可自由开关的统计学 / 民间规律因子 */
export interface FactorSwitches {
  /** 45期欠出均值回归 + 5~20期黄金遗漏回补 */
  omissionRevert: boolean
  /** 同位/跨位马尔可夫转移 */
  markov: boolean
  /** 民间规律：斜连码(如3->4->5) + 重号/±1邻号 */
  diagonalNeighbor: boolean
  /** 民间规律：对码(0-5/1-6/2-7/3-8/4-9) 与合10码 */
  mirrorPair: boolean
  /** 组合缩水形态加权：去豹子、黄金和值/跨度/AC复杂度 */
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
  label: FourPositionLabel
  probs: number[]
  ranked: DigitInfo[]
}

export interface PositionedBetLine {
  tier: Tier
  code4: string
  code5: string
  posLabel: string
  pattern: readonly [number | null, number | null, number | null, number | null]
  score: number
}

export interface DuplexSettings {
  mask: PosMask
  /** 每个定位选几个号（3/4/5） */
  codesPerPos: number
  /** 每期缩水上限：0 表示不缩水（全展开），如 10/20/30 表示从复式里缩水精选前 N 注 */
  maxCombos: number
  /** 运气成分 0~1 */
  luck: number
  /** 摇号种子 */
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
  /** 复式全展开总注数（如 4^4 = 256） */
  fullCombos: number
  /** 缩水后实际投注注数（如 30） */
  combos: number
  lines: PositionedBetLine[]
}

export interface BacktestRow {
  period: string
  day: string
  actual4: readonly [number, number, number, number]
  actual5th: number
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
  const names = FOUR_POSITIONS.filter((_, i) => mask[i]).join('')
  const k = tierOf(mask)
  return `${names}${['', '', '二', '三', '四'][k] ?? ''}字定`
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

/** 单位置多因子打分（可按开关自由启用） */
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
    const p4 = train[i - 1].digits
    for (let q = 0; q < 4; q += 1) {
      if (p4[q] === prevRow[q]) cross[train[i].digits[pos]] += 0.35
    }
  }
  const pMarkov = norm(norm(trans).map((v, d) => 0.6 * v + 0.4 * norm(cross)[d]))

  // 3. 民间规律：斜连码 (3->4->5 / 7->6->5) + 重号 + ±1 邻号
  const diagRaw = new Array<number>(10).fill(0.08)
  if (n >= 1) {
    diagRaw[prev1] += 0.11 // 重号
    diagRaw[(prev1 + 1) % 10] += 0.12 // 右邻
    diagRaw[(prev1 + 9) % 10] += 0.12 // 左邻
  }
  if (n >= 2) {
    const step = prev1 - prev2
    if (step === 1 || step === -1) {
      const nextDiag = prev1 + step
      if (nextDiag >= 0 && nextDiag <= 9) diagRaw[nextDiag] += 0.24 // 三连斜连码
    }
  }
  const pDiag = norm(diagRaw)

  // 4. 民间规律：对码（差5：0-5, 1-6, 2-7, 3-8, 4-9）+ 合10码（如 3<->7, 2<->8）
  const mirrorRaw = new Array<number>(10).fill(0.085)
  if (n >= 1) {
    mirrorRaw[(prev1 + 5) % 10] += 0.18 // 对码
    mirrorRaw[(10 - prev1) % 10] += 0.11 // 合10码
    // 近期上两期同位和尾的黄金分割偏移（+3 / +6）
    if (n >= 2) {
      mirrorRaw[(prev1 + prev2) % 10] += 0.08
    }
  }
  const pMirror = norm(mirrorRaw)

  // 按开关融合
  const active: Array<{ w: number; dist: number[] }> = []
  if (factors.omissionRevert) active.push({ w: 0.38, dist: pRev })
  if (factors.markov) active.push({ w: 0.26, dist: pMarkov })
  if (factors.diagonalNeighbor) active.push({ w: 0.20, dist: pDiag })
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

  return { posIndex: pos, label: FOUR_POSITIONS[pos], probs, ranked }
}

export function computePositionDetails(train: PlwRecord[], factors: FactorSwitches): PositionDetail[] {
  return [0, 1, 2, 3].map((p) => computePosDetail(train, p, factors))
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

/** 计算单注组合的综合得分（位置概率 + 可选形态过滤加权） */
function scoreComboPattern(
  pat: readonly [number | null, number | null, number | null, number | null],
  details: PositionDetail[],
  usePatternFilter: boolean,
): number {
  const nums: number[] = []
  let logP = 0
  for (let i = 0; i < 4; i += 1) {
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

  // 剔除/大幅降权全同豹子号与极端边缘和值
  if (k >= 3 && span === 0) logP -= 2.5
  if (k === 3) {
    if (sum < 6 || sum > 21) logP -= 0.45
    if (span < 2 || span > 8) logP -= 0.25
    if (ac < 1) logP -= 0.4
  } else if (k === 4) {
    if (sum < 9 || sum > 27) logP -= 0.55
    if (span < 3) logP -= 0.45
    if (ac < 2) logP -= 0.45
  } else if (k === 2) {
    if (sum < 3 || sum > 15) logP -= 0.2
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
  const picks: number[][] = [[], [], [], []]
  const algoPicks: number[][] = [[], [], [], []]
  for (let pos = 0; pos < 4; pos += 1) {
    if (!settings.mask[pos]) continue
    const rng = mulberry32(hashStr(`${targetPeriod}|${settings.seed}|${pos}`))
    picks[pos] = pickDigits(details[pos].probs, n, luck, rng)
    algoPicks[pos] = pickDigits(details[pos].probs, n, 0, () => 0.5)
  }

  const tier = tierOf(settings.mask) as Tier
  const label = playLabelOf(settings.mask)
  let acc: Array<Array<number | null>> = [[]]
  for (let pos = 0; pos < 4; pos += 1) {
    const next: Array<Array<number | null>> = []
    for (const pre of acc) {
      if (!settings.mask[pos]) next.push([...pre, null])
      else for (const d of picks[pos]) next.push([...pre, d])
    }
    acc = next
  }

  const fullCombos = acc.length
  const scored = acc.map((pat) => {
    const tuple = [pat[0], pat[1], pat[2], pat[3]] as const
    const code4 = tuple.map((v) => (v === null ? 'X' : String(v))).join('')
    return {
      tier,
      code4,
      code5: `${code4}X`,
      posLabel: label,
      pattern: tuple,
      rawScore: scoreComboPattern(tuple, details, settings.factors.patternFilter),
    }
  })

  scored.sort((a, b) => b.rawScore - a.rawScore)
  const cap = settings.maxCombos > 0 ? Math.min(settings.maxCombos, scored.length) : scored.length
  const kept = scored.slice(0, cap)
  const maxS = kept[0]?.rawScore ?? 0

  const lines: PositionedBetLine[] = kept.map((item) => ({
    tier: item.tier,
    code4: item.code4,
    code5: item.code5,
    posLabel: item.posLabel,
    pattern: item.pattern,
    score: Math.max(50, Math.round(Math.exp((item.rawScore - maxS) * 0.35) * 100)),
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

/** 对照组：随机选同样个数、并且缩水到完全相同的注数（保证公平对比） */
export function buildRandomTicket(
  settings: DuplexSettings,
  targetCombos: number,
  period: string,
): { picks: number[][]; lines: PositionedBetLine[] } {
  const n = Math.max(2, Math.min(6, Math.trunc(settings.codesPerPos)))
  const rng = mulberry32(hashStr(`rand|${period}|${settings.seed}`))
  const picks: number[][] = [[], [], [], []]
  for (let pos = 0; pos < 4; pos += 1) {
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
  for (let pos = 0; pos < 4; pos += 1) {
    const next: Array<Array<number | null>> = []
    for (const pre of acc) {
      if (!settings.mask[pos]) next.push([...pre, null])
      else for (const d of picks[pos]) next.push([...pre, d])
    }
    acc = next
  }

  // Fisher-Yates 洗牌后取前 targetCombos 注，确保随机对照组注数与模型 100% 一致
  for (let i = acc.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[acc[i], acc[j]] = [acc[j], acc[i]]
  }
  const kept = acc.slice(0, targetCombos)
  const lines: PositionedBetLine[] = kept.map((pat) => {
    const tuple = [pat[0], pat[1], pat[2], pat[3]] as const
    const code4 = tuple.map((v) => (v === null ? 'X' : String(v))).join('')
    return { tier, code4, code5: `${code4}X`, posLabel: label, pattern: tuple, score: 100 }
  })

  return { picks, lines }
}

export function isLineHit(line: PositionedBetLine, actual4: readonly [number, number, number, number]): boolean {
  for (let i = 0; i < 4; i += 1) {
    const p = line.pattern[i]
    if (p !== null && p !== actual4[i]) return false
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
  const actual4 = [target.digits[0], target.digits[1], target.digits[2], target.digits[3]] as const
  const posHits = [0, 1, 2, 3].map((p) => (settings.mask[p] ? model.picks[p].includes(actual4[p]) : null))

  return {
    period: target.period,
    day: target.day,
    actual4,
    actual5th: target.digits[4],
    model,
    randomLines: rand.lines,
    randomPicks: rand.picks,
    modelHit: model.lines.some((l) => isLineHit(l, actual4)),
    randomHit: rand.lines.some((l) => isLineHit(l, actual4)),
    posHits,
  }
}
