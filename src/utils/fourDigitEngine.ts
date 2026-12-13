import type { PlwRecord } from '@/api/history'

export const FOUR_POSITIONS = ['万', '千', '百', '十'] as const
export type FourPositionLabel = (typeof FOUR_POSITIONS)[number]
export type PosMask = readonly [boolean, boolean, boolean, boolean]
export type Tier = 2 | 3 | 4

export interface DigitInfo {
  digit: number
  prob: number
  score: number
  omit: number
  cnt45: number
  tag: '欠出回补' | '黄金遗漏' | '转移强' | '常态'
}

export interface PositionDetail {
  posIndex: number
  label: FourPositionLabel
  /** 按数字 0~9 索引的概率 */
  probs: number[]
  /** 按概率降序 */
  ranked: DigitInfo[]
}

export interface PositionedBetLine {
  tier: Tier
  /** 4 位格式，如 38XX */
  code4: string
  /** 5 位排五快译格式，如 38XXX（个位恒为 X） */
  code5: string
  posLabel: string
  pattern: readonly [number | null, number | null, number | null, number | null]
}

export interface DuplexSettings {
  mask: PosMask
  /** 每个定位选几个号（3/4/5） */
  codesPerPos: number
  /** 运气成分 0~1：0=纯算法，1=接近随机 */
  luck: number
  /** 摇号种子，点「摇一摇」会变 */
  seed: number
}

export interface DuplexPrediction {
  targetPeriod: string
  tier: Tier
  mask: PosMask
  playLabel: string
  /** 每位最终选号（未定位的位置为空数组） */
  picks: number[][]
  /** 运气为 0 时的纯算法选号，用来标出哪些号是运气换进来的 */
  algoPicks: number[][]
  lines: PositionedBetLine[]
  combos: number
}

export interface BacktestRow {
  period: string
  day: string
  actual4: readonly [number, number, number, number]
  actual5th: number
  model: DuplexPrediction
  randomPicks: number[][]
  modelHit: boolean
  randomHit: boolean
  /** 每位模型是否包含开奖号（未定位为 null） */
  posHits: Array<boolean | null>
  randomPosHits: Array<boolean | null>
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

/** 单位置四个子模型：45期欠出、遗漏回补、同位转移、跨位转移 */
function scorePosSubModels(train: PlwRecord[], pos: number) {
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
      return 1.6
    }),
  )

  const last = n > 0 ? s[n - 1] : 0
  const trans = new Array<number>(10).fill(1)
  for (let i = 1; i < n; i += 1) {
    if (s[i - 1] === last) trans[s[i]] += 1
  }
  const pTrans = norm(trans)

  const prev = n > 0 ? train[n - 1].digits : [0, 0, 0, 0, 0]
  const cross = new Array<number>(10).fill(1)
  for (let i = 1; i < n; i += 1) {
    const p4 = train[i - 1].digits
    for (let q = 0; q < 4; q += 1) {
      if (p4[q] === prev[q]) cross[train[i].digits[pos]] += 0.35
    }
  }
  const pCross = norm(cross)

  return { deficit, pOmit, pTrans, pCross, omit, cnt45 }
}

function computePosDetail(train: PlwRecord[], pos: number): PositionDetail {
  const base = scorePosSubModels(train, pos)
  let w = [0.34, 0.3, 0.2, 0.16]
  if (train.length >= 60) {
    const sc = [0.1, 0.1, 0.1, 0.1]
    for (let k = train.length - 25; k < train.length; k += 1) {
      const sub = scorePosSubModels(train.slice(0, k), pos)
      const act = train[k].digits[pos]
      sc[0] += sub.deficit[act]
      sc[1] += sub.pOmit[act]
      sc[2] += sub.pTrans[act]
      sc[3] += sub.pCross[act]
    }
    w = norm(sc)
  }
  const probs = norm(
    Array.from(
      { length: 10 },
      (_, d) => w[0] * base.deficit[d] + w[1] * base.pOmit[d] + w[2] * base.pTrans[d] + w[3] * base.pCross[d],
    ),
  )
  const maxP = Math.max(...probs, EPS)
  const ranked: DigitInfo[] = probs
    .map((prob, d) => {
      let tag: DigitInfo['tag'] = '常态'
      if (base.cnt45[d] <= 3) tag = '欠出回补'
      else if (base.omit[d] >= 6 && base.omit[d] <= 20) tag = '黄金遗漏'
      else if (base.pTrans[d] >= 0.125) tag = '转移强'
      return { digit: d, prob, score: Math.round((prob / maxP) * 100), omit: base.omit[d], cnt45: base.cnt45[d], tag }
    })
    .sort((a, b) => b.prob - a.prob || a.digit - b.digit)

  return { posIndex: pos, label: FOUR_POSITIONS[pos], probs, ranked }
}

/** 计算万千百十四个位置的算法概率（只用 train 里的历史，无未来函数） */
export function computePositionDetails(train: PlwRecord[]): PositionDetail[] {
  return [0, 1, 2, 3].map((p) => computePosDetail(train, p))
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

/** 算法分 + Gumbel 运气噪声，取前 n 个 */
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

export function expandLines(mask: PosMask, picks: number[][]): PositionedBetLine[] {
  const tier = tierOf(mask) as Tier
  const label = playLabelOf(mask)
  let acc: Array<Array<number | null>> = [[]]
  for (let pos = 0; pos < 4; pos += 1) {
    const next: Array<Array<number | null>> = []
    for (const pre of acc) {
      if (!mask[pos]) next.push([...pre, null])
      else for (const d of picks[pos]) next.push([...pre, d])
    }
    acc = next
  }
  return acc.map((pat) => {
    const code4 = pat.map((v) => (v === null ? 'X' : String(v))).join('')
    return {
      tier,
      code4,
      code5: `${code4}X`,
      posLabel: label,
      pattern: [pat[0], pat[1], pat[2], pat[3]] as const,
    }
  })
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
  const lines = expandLines(settings.mask, picks)
  return {
    targetPeriod,
    tier: tierOf(settings.mask) as Tier,
    mask: settings.mask,
    playLabel: playLabelOf(settings.mask),
    picks,
    algoPicks,
    lines,
    combos: lines.length,
  }
}

/** 对照组：每位纯随机选同样个数 */
export function buildRandomPicks(settings: DuplexSettings, period: string): number[][] {
  const n = Math.max(2, Math.min(6, Math.trunc(settings.codesPerPos)))
  const rng = mulberry32(hashStr(`rand|${period}|${settings.seed}`))
  const out: number[][] = [[], [], [], []]
  for (let pos = 0; pos < 4; pos += 1) {
    if (!settings.mask[pos]) continue
    const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
    for (let i = digits.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1))
      ;[digits[i], digits[j]] = [digits[j], digits[i]]
    }
    out[pos] = digits.slice(0, n).sort((a, b) => a - b)
  }
  return out
}

export function isPicksHit(
  mask: PosMask,
  picks: number[][],
  actual4: readonly [number, number, number, number],
): boolean {
  for (let pos = 0; pos < 4; pos += 1) {
    if (mask[pos] && !picks[pos].includes(actual4[pos])) return false
  }
  return true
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
  const randomPicks = buildRandomPicks(settings, target.period)
  const actual4 = [target.digits[0], target.digits[1], target.digits[2], target.digits[3]] as const
  const posHits = [0, 1, 2, 3].map((p) => (settings.mask[p] ? model.picks[p].includes(actual4[p]) : null))
  const randomPosHits = [0, 1, 2, 3].map((p) => (settings.mask[p] ? randomPicks[p].includes(actual4[p]) : null))
  return {
    period: target.period,
    day: target.day,
    actual4,
    actual5th: target.digits[4],
    model,
    randomPicks,
    modelHit: isPicksHit(settings.mask, model.picks, actual4),
    randomHit: isPicksHit(settings.mask, randomPicks, actual4),
    posHits,
    randomPosHits,
  }
}
