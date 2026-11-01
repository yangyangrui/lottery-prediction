/**
 * 排列五各位数字的概率模型。开奖按从新到旧传入。
 * 每个模型单独给出 5 个位置、每位 10 个数字的概率，和为 1。
 * 选一个就只用它；选多个则同一位上做算术平均，得到混合模型。
 * 排列五是每位独立摇号，不是双色球那种不放回摸球，所以这里没有套超几何去偏向某个号码。
 */

/** 万千百十个 */
const POSITION_COUNT = 5

/** 每位 0–9 */
const DIGIT_COUNT = 10

/** 没见过的数字仍留 1 次先验，避免概率被收成 0 */
const PRIOR_ALPHA = 1

/** 近期衰减的半衰期，按期数计。越近的开奖权重越大 */
const DECAY_HALF_LIFE = 30

/** 卡方期望次数低于这个数时，检验不作数 */
export const MIN_EXPECTED_COUNT = 5

/** 皮尔逊残差达到这个绝对值，单元格才标出来 */
export const NOTABLE_RESIDUAL = 2

const CHI_SQUARE_DF = DIGIT_COUNT - 1

/** 标准正态 5% 上侧分位，用来判断卡方是否偏离均匀 */
const CHI_SQUARE_Z_95 = 1.6448536269514722

/** 标准正态双侧 5% 分位。游程统计超出这个绝对值才算明显偏离 */
const RUNS_Z_95 = 1.959963984540054

/** 独立均匀时，相邻两期数字不相同的概率 */
const INDEPENDENT_CHANGE_PROBABILITY = 1 - 1 / DIGIT_COUNT

/** 游程明显偏少时，把这么多权重放在「延续上一期那个数字」上 */
const CONTINUATION_MIX = 0.5

/** 游程明显偏多时，上一期那个数字的权重乘上这个数，再归一 */
const REVERSAL_WEIGHT = 0.5

/** 蒙特卡洛从次数后验里抽样的次数。种子由次数决定，同一段历史结果不变 */
const MONTE_CARLO_ROUNDS = 1000

/** 页面上可选的模型。顺序就是全选混合时的固定顺序 */
export const FORECAST_MODEL_LIST = [
  {
    id: 'uniform',
    name: '均匀分布',
    basis: '正确基准',
    detail: '每位独立开出 0–9 的概率都是 10%。排列五的中奖概率由这个相乘得到，模型本身不偏向任何号码。',
    exportLine: '均匀分布：每位 0–9 都是 10%，不偏向任何号码。',
  },
  {
    id: 'inference',
    name: '卡方游程',
    basis: '检验用',
    detail:
      '先检查这段历史像不像均匀随机。卡方没偏离时这一位保持 10%，偏离了才改用出现频率。游程明显偏少就提高延续上一期数字的权重，明显偏多就压低它。',
    exportLine:
      '卡方游程：卡方未偏离均匀则该位用 10%；偏离则用出现频率。游程偏少时把一半权重放在延续上一期数字上，偏多时把该数字权重减半后再归一。',
  },
  {
    id: 'monteCarlo',
    name: '蒙特卡洛',
    basis: '模拟',
    detail:
      '只使用每个数字的出现次数，从加 1 先验的后验里反复抽样，看谁更容易成为次数最多的数字，再换成概率。它模拟的是历史次数的波动，不是下一期的开奖机制。',
    exportLine: '蒙特卡洛：按出现次数的后验抽样 1000 次，用「成为次数最多的比例」当作概率。顺序不影响这个模型。',
  },
  {
    id: 'frequency',
    name: '出现频率',
    basis: '描述统计',
    detail: '概率 = (1+出现次数)/(10+样本期数)。只描述这段历史里谁出得多，不提高下一期的中奖概率。',
    exportLine: '出现频率：概率 = (1+出现次数)/(10+样本期数)。',
  },
  {
    id: 'omission',
    name: '遗漏回补',
    basis: '无预测依据',
    detail: '遗漏越长，权重越大，再归一成概率。独立开奖没有「该出了」这回事，这里只按这个规则给一份对照。',
    exportLine: '遗漏回补：权重 = 1+当前遗漏，再归一。遗漏越长权重越大。',
  },
  {
    id: 'markov',
    name: '马尔可夫',
    basis: '无预测依据',
    detail: '看历史上「这个数字的下一期」各数字占多少，用最新一期的数字去查这一行。这假设开奖有记忆。',
    exportLine: '马尔可夫：以最新一期该位数字为状态，转移概率 = (1+转到该数字的次数)/(10+这个状态出现后的转移次数)。',
  },
  {
    id: 'ewma',
    name: '近期衰减',
    basis: '无预测依据',
    detail: '越近的开奖权重越大，半衰期 30 期，再加 1 次先验。这是时间序列里「近期更重要」的算法。',
    exportLine: '近期衰减：半衰期 30 期，越近权重越大，概率 = (1+加权次数)/(10+权重总和)。',
  },
  {
    id: 'chartRule',
    name: '画规连线',
    basis: '民间画规',
    detail:
      '只看最近 12 期，不看更早的样本。顺序、斜线、对数、奇偶、叠加都要连上至少 3 期才给数字加权。对数把 0 和 5、1 和 6、2 和 7、3 和 8、4 和 9 当成可互换。没有连上时这一位保持 10%。',
    exportLine:
      '画规连线：最近 12 期里，顺序、斜线、对数（0-5、1-6、2-7、3-8、4-9）、奇偶、叠加，连上至少 3 期才加权。没有连上则该位 10%。',
  },
] as const

/** 模型编号 */
export type ForecastModelId = (typeof FORECAST_MODEL_LIST)[number]['id']

/** 一条开奖。digits 至少要有万千百十个，调用方按从新到旧传入 */
export interface ForecastDraw {
  digits: readonly number[]
}

/** 一个位置的游程检验 */
export interface RunsAssessment {
  /** (实际变化次数 - 独立均匀下的期望) / 标准差。小于 0 是粘连，大于 0 是来回跳 */
  z: number
  /** 超过双侧 5% 界限 */
  notable: boolean
}

const KNOWN_MODEL_IDS = new Set<string>(FORECAST_MODEL_LIST.map((model) => model.id))

/**
 * 核对选中的模型，并按页面上的固定顺序排好。
 * 重复的只留一个。一个都没有、或编号不存在时抛出。
 */
export function assertModelIds(modelIds: readonly string[]): ForecastModelId[] {
  if (modelIds.length === 0) throw new Error('至少要选一个概率模型')
  const picked = new Set<string>()
  for (const modelId of modelIds) {
    if (!KNOWN_MODEL_IDS.has(modelId)) throw new Error(`没有这个概率模型：${modelId}`)
    picked.add(modelId)
  }
  return FORECAST_MODEL_LIST.map((model) => model.id).filter((modelId) => picked.has(modelId))
}

/** 按编号取模型说明。编号必须来自模型列表 */
export function forecastModelMeta(modelId: ForecastModelId): (typeof FORECAST_MODEL_LIST)[number] {
  for (const model of FORECAST_MODEL_LIST) {
    if (model.id === modelId) return model
  }
  throw new Error(`没有这个概率模型：${modelId}`)
}

/**
 * 把选中模型的算法说明连成一段，给导出用。
 * 选了多个时补一句：混合是各位概率的算术平均。
 */
export function describeModelSelection(modelIds: readonly ForecastModelId[]): string {
  const ids = assertModelIds(modelIds)
  const lines: string[] = ids.map((modelId) => forecastModelMeta(modelId).exportLine)
  if (ids.length > 1) {
    lines.push('混合：同一位上，把这些模型的概率做算术平均，再归一成和为 1。')
  }
  return lines.join('')
}

/**
 * 选中模型在每一位上的平均概率。
 * 只选一个时就是那个模型自己的结果。
 */
export function mixDigitProbabilities(
  modelIds: readonly ForecastModelId[],
  draws: readonly ForecastDraw[],
): number[][] {
  const ids = assertModelIds(modelIds)
  const parts = ids.map((modelId) => digitProbabilities(modelId, draws))
  const mixed = Array.from({ length: POSITION_COUNT }, () => Array.from({ length: DIGIT_COUNT }, () => 0))
  for (const part of parts) {
    for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
      for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
        mixed[positionIndex][digit] += part[positionIndex][digit]
      }
    }
  }
  const modelCount = parts.length
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
      mixed[positionIndex][digit] /= modelCount
    }
  }
  return mixed.map((row) => normalize(row))
}

/**
 * 单个模型的 5×10 概率。
 * 样本为空、号码不是 0–9、或概率加总不是 1 时抛出。
 */
export function digitProbabilities(modelId: ForecastModelId, draws: readonly ForecastDraw[]): number[][] {
  assertDraws(draws)
  switch (modelId) {
    case 'uniform':
      return uniformProbabilities()
    case 'frequency':
      return frequencyProbabilities(draws)
    case 'omission':
      return omissionProbabilities(draws)
    case 'markov':
      return markovProbabilities(draws)
    case 'ewma':
      return ewmaProbabilities(draws)
    case 'inference':
      return inferenceProbabilities(draws)
    case 'monteCarlo':
      return monteCarloProbabilities(draws)
    case 'chartRule':
      return chartProbabilities(draws)
    default: {
      const neverModel: never = modelId
      throw new Error(`没有这个概率模型：${String(neverModel)}`)
    }
  }
}

/**
 * 当前遗漏。
 * 下标 0 是最新一期，第一次开出这个数字的下标就是遗漏；整段都没开出则等于样本期数。
 */
export function omissionLength(draws: readonly ForecastDraw[], positionIndex: number, digit: number): number {
  for (let index = 0; index < draws.length; index += 1) {
    if (draws[index].digits[positionIndex] === digit) return index
  }
  return draws.length
}

/** 皮尔逊卡方。期望次数为 0 时没有可比对象，返回 0 */
export function pearsonChiSquare(counts: readonly number[], expected: number): number {
  if (expected <= 0) return 0
  let total = 0
  for (const count of counts) {
    const gap = count - expected
    total += (gap * gap) / expected
  }
  return total
}

/**
 * 卡方是否超过自由度 9 的 5% 上侧界限。
 * 用威尔逊–希尔弗蒂近似把卡方换成标准正态，不再内置一张临界值表。
 */
export function exceedsUniformChiSquare(chiSquare: number): boolean {
  if (chiSquare <= 0) return false
  const cubeRoot = Math.cbrt(chiSquare / CHI_SQUARE_DF)
  const center = 1 - 2 / (9 * CHI_SQUARE_DF)
  const scale = Math.sqrt(2 / (9 * CHI_SQUARE_DF))
  return (cubeRoot - center) / scale > CHI_SQUARE_Z_95
}

/**
 * 游程检验。
 * 独立均匀时，相邻两期数字不同的概率是 0.9，变化次数服从二项分布。
 * 游程个数 = 变化次数 + 1，所以检验变化次数就是在做游程检验。
 */
export function assessRuns(draws: readonly ForecastDraw[], positionIndex: number): RunsAssessment {
  const sampleSize = draws.length
  if (sampleSize < 2) return { z: 0, notable: false }
  let changes = 0
  for (let index = 0; index < sampleSize - 1; index += 1) {
    if (draws[index].digits[positionIndex] !== draws[index + 1].digits[positionIndex]) changes += 1
  }
  const trials = sampleSize - 1
  const mean = trials * INDEPENDENT_CHANGE_PROBABILITY
  const deviation = Math.sqrt(trials * INDEPENDENT_CHANGE_PROBABILITY * (1 - INDEPENDENT_CHANGE_PROBABILITY))
  const z = deviation === 0 ? 0 : (changes - mean) / deviation
  return { z, notable: Math.abs(z) > RUNS_Z_95 }
}

/** 五位都要是 0–9 的整数，且至少有一期 */
function assertDraws(draws: readonly ForecastDraw[]) {
  if (draws.length === 0) throw new Error('没有开奖，无法计算模型概率')
  for (const draw of draws) {
    if (draw.digits.length !== POSITION_COUNT) throw new Error('排列五必须是 5 个数字')
    for (const digit of draw.digits) {
      if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
        throw new Error(`排列五号码超出 0 到 9：${digit}`)
      }
    }
  }
}

/** 每位 10 个数字的概率都是 10% */
function uniformProbabilities(): number[][] {
  const row = Array.from({ length: DIGIT_COUNT }, () => 1 / DIGIT_COUNT)
  return Array.from({ length: POSITION_COUNT }, () => row.slice())
}

/** 出现频率的后验均值：(1+次数)/(10+期数)。分母就是这些权重的和 */
function frequencyProbabilities(draws: readonly ForecastDraw[]): number[][] {
  return Array.from({ length: POSITION_COUNT }, (_, positionIndex) => {
    const counts = countsAt(draws, positionIndex)
    return normalize(counts.map((count) => PRIOR_ALPHA + count))
  })
}

/** 遗漏越长权重越大。权重 = 1+遗漏期数 */
function omissionProbabilities(draws: readonly ForecastDraw[]): number[][] {
  return Array.from({ length: POSITION_COUNT }, (_, positionIndex) => {
    const weights = Array.from({ length: DIGIT_COUNT }, (_, digit) => 1 + omissionLength(draws, positionIndex, digit))
    return normalize(weights)
  })
}

/**
 * 一阶马尔可夫。
 * 转移按时间从旧到新累计，再用最新一期的数字查出下一期分布。没出现过的转移靠先验留住。
 */
function markovProbabilities(draws: readonly ForecastDraw[]): number[][] {
  return Array.from({ length: POSITION_COUNT }, (_, positionIndex) => {
    const transitions = Array.from({ length: DIGIT_COUNT }, () => Array.from({ length: DIGIT_COUNT }, () => 0))
    for (let newerIndex = draws.length - 2; newerIndex >= 0; newerIndex -= 1) {
      const fromDigit = draws[newerIndex + 1].digits[positionIndex]
      const toDigit = draws[newerIndex].digits[positionIndex]
      transitions[fromDigit][toDigit] += 1
    }
    const lastDigit = draws[0].digits[positionIndex]
    return normalize(transitions[lastDigit].map((count) => PRIOR_ALPHA + count))
  })
}

/** 指数衰减。下标 0 权重为 1，每老一期乘上半衰期对应的衰减 */
function ewmaProbabilities(draws: readonly ForecastDraw[]): number[][] {
  const decay = 0.5 ** (1 / DECAY_HALF_LIFE)
  return Array.from({ length: POSITION_COUNT }, (_, positionIndex) => {
    const mass = Array.from({ length: DIGIT_COUNT }, () => 0)
    let totalWeight = 0
    for (let age = 0; age < draws.length; age += 1) {
      const weight = decay ** age
      mass[draws[age].digits[positionIndex]] += weight
      totalWeight += weight
    }
    const denominator = PRIOR_ALPHA * DIGIT_COUNT + totalWeight
    return normalize(mass.map((weight) => (PRIOR_ALPHA + weight) / denominator))
  })
}

/**
 * 卡方决定基线，游程决定要不要改「延续上一期」。
 * 卡方不可用或没有偏离均匀时，基线是 10%。偏离了才改用出现频率。
 */
function inferenceProbabilities(draws: readonly ForecastDraw[]): number[][] {
  return Array.from({ length: POSITION_COUNT }, (_, positionIndex) => inferenceRow(draws, positionIndex))
}

/** 一个位置的卡方游程概率 */
function inferenceRow(draws: readonly ForecastDraw[], positionIndex: number): number[] {
  const sampleSize = draws.length
  const counts = countsAt(draws, positionIndex)
  const expected = sampleSize / DIGIT_COUNT
  const chiSquare = pearsonChiSquare(counts, expected)
  const ready = expected >= MIN_EXPECTED_COUNT
  const base =
    !ready || !exceedsUniformChiSquare(chiSquare)
      ? Array.from({ length: DIGIT_COUNT }, () => 1 / DIGIT_COUNT)
      : counts.map((count) => (PRIOR_ALPHA + count) / (PRIOR_ALPHA * DIGIT_COUNT + sampleSize))
  const runs = assessRuns(draws, positionIndex)
  if (!runs.notable) return normalize(base)
  const lastDigit = draws[0].digits[positionIndex]
  if (runs.z < 0) {
    const mixed = base.map((probability) => probability * (1 - CONTINUATION_MIX))
    mixed[lastDigit] += CONTINUATION_MIX
    return normalize(mixed)
  }
  const reduced = base.slice()
  reduced[lastDigit] *= REVERSAL_WEIGHT
  return normalize(reduced)
}

/**
 * 蒙特卡洛：Gamma(1+次数) 等价于狄利克雷后验的一次抽样。
 * 每轮看哪个数字被抽到的次数最多，最后用获胜比例加先验当成概率。
 */
function monteCarloProbabilities(draws: readonly ForecastDraw[]): number[][] {
  return Array.from({ length: POSITION_COUNT }, (_, positionIndex) => {
    const counts = countsAt(draws, positionIndex)
    const random = mulberry32(seedFromCounts(counts, positionIndex))
    const wins = Array.from({ length: DIGIT_COUNT }, () => 0)
    for (let round = 0; round < MONTE_CARLO_ROUNDS; round += 1) {
      let bestDigit = 0
      let bestValue = -1
      for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
        const value = sampleGammaShapeAtLeastOne(PRIOR_ALPHA + counts[digit], random)
        if (value > bestValue) {
          bestValue = value
          bestDigit = digit
        }
      }
      wins[bestDigit] += 1
    }
    return normalize(wins.map((winCount) => PRIOR_ALPHA + winCount))
  })
}

/** 一个位置上 0–9 的出现次数 */
function countsAt(draws: readonly ForecastDraw[], positionIndex: number): number[] {
  const counts = Array.from({ length: DIGIT_COUNT }, () => 0)
  for (const draw of draws) counts[draw.digits[positionIndex]] += 1
  return counts
}

/**
 * 非负权重归一成概率。
 * 出现负数、无穷，或加总为 0 时抛出，避免后面用一份坏分布去排号。
 */
function normalize(weights: readonly number[]): number[] {
  if (weights.length !== DIGIT_COUNT) throw new Error('每位概率必须是 10 个数字')
  let sum = 0
  for (const weight of weights) {
    if (!Number.isFinite(weight) || weight < 0) throw new Error('模型权重不是非负有限数')
    sum += weight
  }
  if (sum <= 0) throw new Error('模型权重加总为 0')
  const probabilities = weights.map((weight) => weight / sum)
  const probabilitySum = probabilities.reduce((total, probability) => total + probability, 0)
  if (Math.abs(probabilitySum - 1) > 1e-9) throw new Error('模型概率加总不是 1')
  return probabilities
}

/** 次数加位置编成种子，同一段历史的蒙特卡洛结果固定 */
function seedFromCounts(counts: readonly number[], positionIndex: number): number {
  let seed = (2166136261 ^ positionIndex) >>> 0
  for (const count of counts) {
    seed = Math.imul(seed ^ (count >>> 0), 16777619) >>> 0
  }
  return seed
}

/** mulberry32。返回 [0, 1) 的小数 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Marsaglia–Tsang 抽样，shape 必须 ≥ 1。
 * 这里的 shape 是 1+出现次数，满足这个条件。
 */
function sampleGammaShapeAtLeastOne(shape: number, random: () => number): number {
  const d = shape - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  for (let attempt = 0; attempt < 64; attempt += 1) {
    let normal = 0
    let v = 0
    do {
      normal = sampleStandardNormal(random)
      v = 1 + c * normal
    } while (v <= 0)
    v = v * v * v
    const uniform = Math.max(random(), Number.MIN_VALUE)
    const normalSquare = normal * normal
    if (uniform < 1 - 0.0331 * normalSquare * normalSquare) return d * v
    if (Math.log(uniform) < 0.5 * normalSquare + d * (1 - v + Math.log(v))) return d * v
  }
  throw new Error('蒙特卡洛抽样没有收敛')
}

/** Box–Muller 标准正态 */
function sampleStandardNormal(random: () => number): number {
  const u1 = Math.max(random(), Number.MIN_VALUE)
  const u2 = random()
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(Math.PI * 2 * u2)
}

/** 画规只看最近这么多期。更早的开奖不参与连线 */
const CHART_SPAN = 12

/** 同一条画规至少连上这么多期才采用。两期凑出来的线不算 */
const CHART_MIN_RUN = 3

/** 对数互换：0↔5、1↔6、2↔7、3↔8、4↔9 */
const CHART_PAIR = [5, 6, 7, 8, 9, 0, 1, 2, 3, 4] as const

/** 规则投给某个数字时，对数互换号分到的权重比例 */
const CHART_PAIR_SHARE = 0.5

/** 斜线往新的一期走时，列号的变化。0 是竖线，交给顺序法 */
const CHART_SLOPES = [-2, -1, 1, 2] as const

/** 画规图上的五个位置名。和投注表一致，个位也参与连线 */
const CHART_POSITION_NAMES = ['万', '千', '百', '十', '个'] as const

/** 一条线的种类。颜色按这个分，不按每一条线单独挑 */
export type ChartRuleKind = 'sequence' | 'diagonal' | 'pair' | 'parity' | 'overlay' | 'cross'

/** 图上的一个格子。rowIndex 等于历史行数时，表示下一期那一行 */
export interface ChartPoint {
  rowIndex: number
  positionIndex: number
}

/** 一条已经连上、并且参与了加权的画规 */
export interface ChartRuleTrace {
  id: string
  kind: ChartRuleKind
  /** 顺序、斜线、对数、奇偶、叠加 */
  name: string
  /** 线旁边的短标注 */
  note: string
  /** 要框起来的历史格子 */
  marks: readonly ChartPoint[]
  /** 主折线。最后一点可以落在下一期 */
  points: readonly ChartPoint[]
  /** 额外短线。跨列叠加时，从另一列指到这一列 */
  guides: readonly (readonly ChartPoint[])[]
  nextPosition: number
  nextDigits: readonly number[]
  /** 奇偶、对数是一类号，用虚线 */
  dashed: boolean
}

/** 画规图用的一行。从旧到新 */
export interface ChartBoardRow {
  period: string
  digits: readonly number[]
  sum: number
}

/** 最近 12 期的画规图。rules 为空表示没有连满 3 期的线 */
export interface ChartBoard {
  rows: readonly ChartBoardRow[]
  rules: readonly ChartRuleTrace[]
}

/** 带期号的开奖。期号可以空，图上就显示成横杠 */
export interface ChartInputDraw {
  period?: string
  digits: readonly number[]
}

/** 往规则列表里追加一条。编号只在这一次计算里递增 */
type PushChartRule = (rule: Omit<ChartRuleTrace, 'id'>) => void

/**
 * 民间画规。
 * 只取最近 12 期，按从旧到新连线。顺序、斜线、对数、奇偶、叠加都要至少 3 期才加权。
 * 没有任何一条连上时，这一位保持 10%。
 */
function chartProbabilities(draws: readonly ForecastDraw[]): number[][] {
  const weights = emptyChartWeights()
  if (draws.length < CHART_MIN_RUN) return weights.map((row) => normalize(row))
  fillChart(chartRows(draws), weights, () => undefined)
  return weights.map((row) => normalize(row))
}

/**
 * 画出最近 12 期里实际连上的线。
 * 和概率用的是同一套规则，图上有的线才会加权。
 */
export function explainChart(draws: readonly ChartInputDraw[]): ChartBoard {
  assertChartDigits(draws)
  const span = Math.min(CHART_SPAN, draws.length)
  const rows = chartRows(draws.slice(0, span))
  const rules: ChartRuleTrace[] = []
  if (rows.length >= CHART_MIN_RUN) {
    let serial = 0
    fillChart(rows, emptyChartWeights(), (rule) => {
      serial += 1
      rules.push({ id: `chart-${serial}`, ...rule })
    })
  }
  return {
    rows: rows.map((row) => ({
      period: row.period ?? '',
      digits: [...row.digits],
      sum: row.digits.reduce((total, digit) => total + digit, 0),
    })),
    rules,
  }
}

/** 每位先放 1 次先验，后面的规则往上加 */
function emptyChartWeights(): number[][] {
  return Array.from({ length: POSITION_COUNT }, () => Array<number>(DIGIT_COUNT).fill(PRIOR_ALPHA))
}

/** 最近若干期转成从旧到新。画线按时间往下走 */
function chartRows(draws: readonly ChartInputDraw[]): ChartInputDraw[] {
  return draws.slice(0, Math.min(CHART_SPAN, draws.length)).slice().reverse()
}

/** 号码必须是五个 0–9，避免图上画出格子外面的点 */
function assertChartDigits(draws: readonly ChartInputDraw[]) {
  for (const draw of draws) {
    if (draw.digits.length !== POSITION_COUNT) throw new Error('画规需要 5 个数字')
    for (const digit of draw.digits) {
      if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
        throw new Error(`画规号码超出 0 到 9：${digit}`)
      }
    }
  }
}

/** 五种画规都写进同一份权重。push 为空函数时只算概率，不留线 */
function fillChart(rows: readonly ChartInputDraw[], weights: number[][], push: PushChartRule) {
  applyChartSequence(rows, weights, push)
  applyChartDiagonals(rows, weights, push)
  applyChartPairs(rows, weights, push)
  applyChartParity(rows, weights, push)
  applyChartOverlay(rows, weights, push)
}

/** 把差值折进 0–9。负数也折回去，8 到 7 的步长是 9，不是 -1 */
function chartMod(value: number): number {
  return ((value % DIGIT_COUNT) + DIGIT_COUNT) % DIGIT_COUNT
}

/**
 * 给一个位置的一个数字加权。
 * withPair 为真时，对数互换号拿到一半权重，对应图里「0 和 5 可互换」。
 */
function voteChartDigit(
  weights: number[][],
  positionIndex: number,
  digit: number,
  amount: number,
  withPair: boolean,
): void {
  if (positionIndex < 0 || positionIndex >= POSITION_COUNT) return
  if (digit < 0 || digit >= DIGIT_COUNT || !(amount > 0)) return
  weights[positionIndex][digit] += amount
  if (withPair) weights[positionIndex][CHART_PAIR[digit]] += amount * CHART_PAIR_SHARE
}

/**
 * 整段是否同一个步长。
 * 不足 3 期返回空，避免两期就能算出下一期。
 */
function constantStep(values: readonly number[]): number | null {
  if (values.length < CHART_MIN_RUN) return null
  const step = chartMod(values[1] - values[0])
  for (let index = 2; index < values.length; index += 1) {
    if (chartMod(values[index] - values[index - 1]) !== step) return null
  }
  return step
}

/**
 * 从最新一期往回，取最长的一段等差。
 * 更早的断线不影响最近这几期。
 */
function longestConstantSuffix(values: readonly number[]): { step: number; length: number } | null {
  for (let length = values.length; length >= CHART_MIN_RUN; length -= 1) {
    const step = constantStep(values.slice(values.length - length))
    if (step != null) return { step, length }
  }
  return null
}

/** 步长写成图上的短标注。9 就是每次减 1，因为 8 的下一位是 7 */
function stepNote(step: number): string {
  if (step === 0) return '重复'
  if (step === 5) return '对数跳'
  if (step === 1) return '加1'
  if (step === 9) return '减1'
  return `加${step}`
}

/** 同一列最近一段格子，再接到下一期的同一列 */
function columnTrace(rows: readonly ChartInputDraw[], positionIndex: number, length: number): {
  marks: ChartPoint[]
  points: ChartPoint[]
} {
  const start = rows.length - length
  const marks: ChartPoint[] = []
  for (let rowIndex = start; rowIndex < rows.length; rowIndex += 1) {
    marks.push({ rowIndex, positionIndex })
  }
  return {
    marks,
    points: [...marks, { rowIndex: rows.length, positionIndex }],
  }
}

/** 顺序法：同一列的等差，含重复号（步长 0）和对数来回跳（步长 5） */
function applyChartSequence(rows: readonly ChartInputDraw[], weights: number[][], push: PushChartRule) {
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    const values = rows.map((row) => row.digits[positionIndex])
    const found = longestConstantSuffix(values)
    if (found == null) continue
    const last = values[values.length - 1]
    const nextDigit = chartMod(last + found.step)
    voteChartDigit(weights, positionIndex, nextDigit, found.length, true)
    const trace = columnTrace(rows, positionIndex, found.length)
    push({
      kind: 'sequence',
      name: '顺序',
      note: `${stepNote(found.step)} · ${found.length}期`,
      marks: trace.marks,
      points: trace.points,
      guides: [],
      nextPosition: positionIndex,
      nextDigits: [nextDigit],
      dashed: false,
    })
  }
}

/**
 * 沿斜线取出从旧到新的格子。
 * 最新一期落在 endPosition，每老一期列号减去 slope。
 */
function linePoints(
  rows: readonly ChartInputDraw[],
  endPosition: number,
  slope: number,
): { rowIndex: number; positionIndex: number; digit: number }[] {
  const newestIndex = rows.length - 1
  const newestToOldest: { rowIndex: number; positionIndex: number; digit: number }[] = []
  for (let age = 0; age < rows.length; age += 1) {
    const positionIndex = endPosition - slope * age
    if (positionIndex < 0 || positionIndex >= POSITION_COUNT) break
    const rowIndex = newestIndex - age
    newestToOldest.push({
      rowIndex,
      positionIndex,
      digit: rows[rowIndex].digits[positionIndex],
    })
  }
  return newestToOldest.reverse()
}

/** 斜线顺序：直线连过至少 3 期，下一步落到相邻列 */
function applyChartDiagonals(rows: readonly ChartInputDraw[], weights: number[][], push: PushChartRule) {
  for (let endPosition = 0; endPosition < POSITION_COUNT; endPosition += 1) {
    for (const slope of CHART_SLOPES) {
      const line = linePoints(rows, endPosition, slope)
      const found = longestConstantSuffix(line.map((point) => point.digit))
      if (found == null) continue
      const nextPosition = endPosition + slope
      const last = line[line.length - 1].digit
      const nextDigit = chartMod(last + found.step)
      voteChartDigit(weights, nextPosition, nextDigit, found.length, true)
      if (nextPosition < 0 || nextPosition >= POSITION_COUNT) continue
      const suffix = line.slice(line.length - found.length)
      const marks = suffix.map((point) => ({ rowIndex: point.rowIndex, positionIndex: point.positionIndex }))
      const slopeText = slope > 0 ? `+${slope}` : String(slope)
      push({
        kind: 'diagonal',
        name: '斜线',
        note: `${stepNote(found.step)} · 列${slopeText}`,
        marks,
        points: [...marks, { rowIndex: rows.length, positionIndex: nextPosition }],
        guides: [],
        nextPosition,
        nextDigits: [nextDigit],
        dashed: false,
      })
    }
  }
}

/** 对数的一对里，较小的那个当作这一对的编号 */
function pairClass(digit: number): number {
  return Math.min(digit, CHART_PAIR[digit])
}

/**
 * 对数法：最近至少 3 期都落在同一对里，两个互换号都加权。
 * 例如一直在 2 和 7 之间，下一期仍投 2 和 7。
 */
function applyChartPairs(rows: readonly ChartInputDraw[], weights: number[][], push: PushChartRule) {
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    const values = rows.map((row) => row.digits[positionIndex])
    for (let length = values.length; length >= CHART_MIN_RUN; length -= 1) {
      const tail = values.slice(values.length - length)
      const low = pairClass(tail[0])
      if (!tail.every((digit) => pairClass(digit) === low)) continue
      const high = CHART_PAIR[low]
      voteChartDigit(weights, positionIndex, low, length, false)
      voteChartDigit(weights, positionIndex, high, length, false)
      const trace = columnTrace(rows, positionIndex, length)
      push({
        kind: 'pair',
        name: '对数',
        note: `${low}↔${high} · ${length}期`,
        marks: trace.marks,
        points: trace.points,
        guides: [],
        nextPosition: positionIndex,
        nextDigits: [low, high],
        dashed: true,
      })
      break
    }
  }
}

/** 奇偶类的权重平分给这一类的 5 个数字。0、2、4、6、8 是偶数 */
function voteParityClass(weights: number[][], positionIndex: number, odd: boolean, amount: number): void {
  const share = amount / (DIGIT_COUNT / 2)
  for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
    if ((digit % 2 === 1) === odd) weights[positionIndex][digit] += share
  }
}

/** 最近一段是否全是奇数或全是偶数 */
function sameParity(values: readonly number[]): boolean {
  const odd = values[0] % 2 === 1
  return values.every((digit) => (digit % 2 === 1) === odd)
}

/** 最近一段是否奇偶来回交替 */
function alternatingParity(values: readonly number[]): boolean {
  if (values.length < CHART_MIN_RUN) return false
  for (let index = 1; index < values.length; index += 1) {
    if (values[index] % 2 === values[index - 1] % 2) return false
  }
  return true
}

/**
 * 奇偶法。
 * 先看最近是不是连着同一类；不是，再看是不是奇偶交替。两类都不是就不投。
 */
/** 一类奇偶写成图上的字。五个号都标进格子里会挤，线上写「奇数」或「偶数」 */
function parityDigits(odd: boolean): number[] {
  const digits: number[] = []
  for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
    if ((digit % 2 === 1) === odd) digits.push(digit)
  }
  return digits
}

function applyChartParity(rows: readonly ChartInputDraw[], weights: number[][], push: PushChartRule) {
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    const values = rows.map((row) => row.digits[positionIndex])
    let matched = false
    for (let length = values.length; length >= CHART_MIN_RUN; length -= 1) {
      const tail = values.slice(values.length - length)
      if (!sameParity(tail)) continue
      const odd = tail[tail.length - 1] % 2 === 1
      voteParityClass(weights, positionIndex, odd, length)
      const trace = columnTrace(rows, positionIndex, length)
      push({
        kind: 'parity',
        name: '奇偶',
        note: `${odd ? '连奇' : '连偶'} · ${length}期`,
        marks: trace.marks,
        points: trace.points,
        guides: [],
        nextPosition: positionIndex,
        nextDigits: parityDigits(odd),
        dashed: true,
      })
      matched = true
      break
    }
    if (matched) continue
    for (let length = values.length; length >= CHART_MIN_RUN; length -= 1) {
      const tail = values.slice(values.length - length)
      if (!alternatingParity(tail)) continue
      const nextOdd = tail[tail.length - 1] % 2 === 0
      voteParityClass(weights, positionIndex, nextOdd, length)
      const trace = columnTrace(rows, positionIndex, length)
      push({
        kind: 'parity',
        name: '奇偶',
        note: nextOdd ? '交替后改奇' : '交替后改偶',
        marks: trace.marks,
        points: trace.points,
        guides: [],
        nextPosition: positionIndex,
        nextDigits: parityDigits(nextOdd),
        dashed: true,
      })
      break
    }
  }
}

/** 竖列叠加：后一个数字等于前两个之和的个位，并且整段都成立 */
function overlayHolds(values: readonly number[]): boolean {
  if (values.length < CHART_MIN_RUN) return false
  for (let index = 2; index < values.length; index += 1) {
    if (values[index] !== chartMod(values[index - 2] + values[index - 1])) return false
  }
  return true
}

/**
 * 叠加法。
 * 同一列上，后一期等于前两期之和的个位。
 * 跨列时，后一期的这一位等于上一期「这一位 + 另一位」的个位。至少连上 3 期才用。
 */
function applyChartOverlay(rows: readonly ChartInputDraw[], weights: number[][], push: PushChartRule) {
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    const values = rows.map((row) => row.digits[positionIndex])
    for (let length = values.length; length >= CHART_MIN_RUN; length -= 1) {
      const tail = values.slice(values.length - length)
      if (!overlayHolds(tail)) continue
      const next = chartMod(tail[tail.length - 2] + tail[tail.length - 1])
      voteChartDigit(weights, positionIndex, next, length, true)
      const trace = columnTrace(rows, positionIndex, length)
      push({
        kind: 'overlay',
        name: '叠加',
        note: `前两期相加 · ${length}期`,
        marks: trace.marks,
        points: trace.points,
        guides: [],
        nextPosition: positionIndex,
        nextDigits: [next],
        dashed: false,
      })
      break
    }
  }
  const newest = rows.length - 1
  for (let target = 0; target < POSITION_COUNT; target += 1) {
    for (let source = 0; source < POSITION_COUNT; source += 1) {
      if (source === target) continue
      let transitions = 0
      for (let index = newest; index >= 1; index -= 1) {
        const predicted = chartMod(rows[index - 1].digits[target] + rows[index - 1].digits[source])
        if (rows[index].digits[target] !== predicted) break
        transitions += 1
      }
      if (transitions + 1 < CHART_MIN_RUN) continue
      const next = chartMod(rows[newest].digits[target] + rows[newest].digits[source])
      voteChartDigit(weights, target, next, transitions + 1, true)
      const marks: ChartPoint[] = []
      const guides: ChartPoint[][] = []
      const firstTarget = newest - transitions + 1
      for (let index = firstTarget; index <= newest; index += 1) {
        marks.push({ rowIndex: index - 1, positionIndex: source })
        marks.push({ rowIndex: index - 1, positionIndex: target })
        marks.push({ rowIndex: index, positionIndex: target })
        guides.push([
          { rowIndex: index - 1, positionIndex: source },
          { rowIndex: index, positionIndex: target },
        ])
      }
      const points: ChartPoint[] = []
      for (let index = firstTarget; index <= newest; index += 1) {
        points.push({ rowIndex: index, positionIndex: target })
      }
      points.push({ rowIndex: rows.length, positionIndex: target })
      push({
        kind: 'cross',
        name: '叠加',
        note: `加上${CHART_POSITION_NAMES[source]}`,
        marks,
        points,
        guides,
        nextPosition: target,
        nextDigits: [next],
        dashed: false,
      })
    }
  }
}
