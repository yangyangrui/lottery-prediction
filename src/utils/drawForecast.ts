/**
 * 排列五下一期的各位概率，二字定、三字定、四字定，以及不看位置的二字现、三字现、四字现。
 * 概率来自选中的模型。只选一个就只用它；选多个则同一位上取平均后再排号。
 * 反推时把目标期整期拿掉，只用它前面的开奖计算，再和真实开奖比。
 */

import {
  MIN_EXPECTED_COUNT,
  NOTABLE_RESIDUAL,
  assessRuns,
  assertModelIds,
  describeModelSelection,
  exceedsUniformChiSquare,
  explainChart,
  forecastModelMeta,
  mixDigitProbabilities,
  omissionLength,
  pearsonChiSquare,
  type ChartBoard,
  type ForecastModelId,
} from './forecastModels'

/** 开奖列，从左到右 */
export const PLW_POSITIONS = ['万', '千', '百', '十', '个'] as const

/** 每一位的合法数字 */
export const PLW_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const

/** 页面上可选的样本期数。15、30 给短线；60 期起每位期望次数不少于 5，卡方才有参考价值 */
export const PLW_WINDOW_OPTIONS = [15, 30, 60, 120, 240] as const

/** 打开页面时默认往前看的期数 */
export const PLW_DEFAULT_WINDOW = 120

/** 二字定、三字定、四字定默认各取这么多组 */
export const PLW_TOP_PICK_COUNT = 30

/** 页面上可选的定位组数。30 组只是默认，不是样本期数 */
export const PLW_PICK_OPTIONS = [30, 100, 300] as const

/** 不指定期号时，从最新一期往前连续反推这么多期 */
export const REPLAY_SPAN = 30

/** 定位玩法定几个位置。只在万千百十里选，个位不参与 */
type FixedCount = 2 | 3 | 4

const POSITION_COUNT = PLW_POSITIONS.length
/** 下注只用前四位。个位仍参加概率展示，不进入二字定、三字定、四字定 */
const BET_POSITION_COUNT = 4
const DIGIT_COUNT = PLW_DIGITS.length
/** 0–9 的字符，排号时避免反复 String() */
const DIGIT_TEXT = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const
const UNIFORM_DIGIT_PROBABILITY = 1 / DIGIT_COUNT
/** 某一期没开出这个数字的均匀概率，用来算遗漏有多常见 */
const MISS_BASE = 1 - UNIFORM_DIGIT_PROBABILITY
/** 万千百十一共一万种开法，用来穷举「至少中一组」的比例 */
const FOUR_DIGIT_OUTCOMES = 10 ** BET_POSITION_COUNT

/** 字现看万千百十个五种开法，一共十万种 */
const PRESENT_OUTCOMES = 10 ** POSITION_COUNT

/** 一条排列五开奖。digits 顺序是万、千、百、十、个。调用方要按从新到旧传入 */
export interface PlwDraw {
  period: string
  digits: [number, number, number, number, number]
}

/** 某一个数字在某一位上的统计 */
export interface DigitChance {
  digit: number
  /** 样本里出现的次数 */
  count: number
  /** 出现次数 / 样本期数 */
  frequency: number
  /** 下一期开出这个数字的概率 */
  probability: number
  /** (次数 - 期望) / sqrt(期望)。期望 = 样本期数 / 10 */
  residual: number
  /** 从最新一期往回数，已经多少期没出。最新一期开出就是 0 */
  omission: number
  /** 均匀假设下，遗漏不少于当前这么长的概率 */
  omissionTail: number
  /** 残差够大，且样本够看 */
  notable: boolean
}

/** 某一个位置的 0–9 */
export interface PositionForecast {
  name: string
  digits: readonly DigitChance[]
  /** 次数相对均匀分布的卡方 */
  chiSquare: number
  /** 期望次数达到 5，卡方才有参考价值 */
  chiSquareReady: boolean
  /** 卡方超过均匀分布的 5% 上侧界限 */
  aboveUniform: boolean
  /** 出现次数最多的数字。并列时全部列出，按数字从小到大 */
  hottestDigits: readonly number[]
  /** 当前模型概率最高的数字。并列时全部列出，按数字从小到大 */
  topDigits: readonly number[]
  /** 游程统计。小于 0 表示粘连，大于 0 表示来回跳 */
  runsZ: number
  /** 游程超过双侧 5% 界限 */
  runsNotable: boolean
}

/** 一组二字定、三字定或四字定 */
export interface FixedPick {
  rank: number
  /** 四位号码，顺序是万千百十。不参与的位置是 X，例如万 3、百 8 写成 3X8X。四字定四位都固定，没有 X */
  code: string
  /** 参与的位置，例如「万3 百8」 */
  label: string
  /** 所涉各位概率相乘 */
  probability: number
  /** 概率 / 均匀基准。二字定的基准是 1%，三字定是 0.1%，四字定是 0.01% */
  lift: number
}

/** 一个数字在五个位置里至少出现一次的概率。字现先看这个，再往下组号 */
export interface AppearingDigit {
  digit: number
  /** 至少出现一次。五个位置都没开到它的补集 */
  probability: number
  rank: number
}

/** 一组二字现、三字现或四字现。号码从小到大排，不表示位置 */
export interface PresentPick {
  rank: number
  /** 例如 1、5、7 写成 157。位数就是几字现 */
  code: string
  /** 这组要一起出现的数字，已经从小到大排好 */
  digits: readonly number[]
  /** 这几个数字在五个位置里都至少出现一次的概率 */
  probability: number
  /** 概率 / 五个位置均匀开出时的基准 */
  lift: number
}

/** 下一期排列五的计算结果 */
export interface PlwForecast {
  sampleSize: number
  /** 样本里最新一期 */
  latestPeriod: string
  /** 样本里最老一期 */
  oldestPeriod: string
  /** 最新期号加 1。期号不是纯数字时为空 */
  nextPeriod: string
  /** 最新一期的五个数字 */
  latestDigits: readonly number[]
  positions: readonly PositionForecast[]
  twoPicks: readonly FixedPick[]
  threePicks: readonly FixedPick[]
  fourPicks: readonly FixedPick[]
  /** 0–9 按「五个位置里至少出现一次」从高到低。字现的组合从这里来 */
  appearingDigits: readonly AppearingDigit[]
  twoPresent: readonly PresentPick[]
  threePresent: readonly PresentPick[]
  fourPresent: readonly PresentPick[]
  /** 二字现第 1 名概率 / 最后一组概率 */
  twoPresentSpread: number
  threePresentSpread: number
  fourPresentSpread: number
  /** 二字定第 1 名概率 / 最后一组概率。接近 1 就是这些组几乎并列 */
  twoSpread: number
  /** 三字定第 1 名概率 / 最后一组概率 */
  threeSpread: number
  /** 四字定第 1 名概率 / 最后一组概率 */
  fourSpread: number
  /** 五位卡方都可用，且都没有超过均匀界限 */
  compatibleWithUniform: boolean
  /** 参与计算的模型，已按页面顺序排好 */
  modelIds: readonly ForecastModelId[]
  /** 模型名称，多个用顿号连起来 */
  modelNames: string
  /** 导出用的算法说明 */
  modelNote: string
  /** 二字定这几组，在均匀开奖的一万种万千百十里至少中一组的比例 */
  twoUniformCoverage: number
  /** 三字定的均匀覆盖比例 */
  threeUniformCoverage: number
  /** 四字定的均匀覆盖比例 */
  fourUniformCoverage: number
  /** 按当前模型的各位概率，二字定至少中一组的概率 */
  twoModelCoverage: number
  /** 三字定按模型估计的至少中一组概率 */
  threeModelCoverage: number
  /** 四字定按模型估计的至少中一组概率 */
  fourModelCoverage: number
  /** 这些二字现在十万种开奖里至少中一组的比例 */
  twoPresentUniformCoverage: number
  threePresentUniformCoverage: number
  fourPresentUniformCoverage: number
  /** 按当前模型，这些字现至少中一组的概率 */
  twoPresentModelCoverage: number
  threePresentModelCoverage: number
  fourPresentModelCoverage: number
  /** 二字定、三字定、四字定各取的组数。字现组数不够时按实际组数截断 */
  pickCount: number
  /** 最近 12 期的画规连线。和当前选中的模型无关，图只解释画规 */
  chartBoard: ChartBoard
}

/** 某一档定位在目标期上的命中情况 */
export interface PlayReplay {
  hitCount: number
  hitCodes: readonly string[]
  atLeastOne: boolean
}

/** 把某一期藏起来之后的反推结果 */
export interface PeriodReplay {
  period: string
  /** 万千百十个，这一期的真实开奖 */
  digits: readonly number[]
  /** 参与计算的最早一期 */
  oldestPeriod: string
  /** 参与计算的最近一期，也就是目标期的上一期 */
  trainLatestPeriod: string
  trainSize: number
  two: PlayReplay
  three: PlayReplay
  four: PlayReplay
  twoPresent: PlayReplay
  threePresent: PlayReplay
  fourPresent: PlayReplay
}

/** 一次反推。指定期号时只有一期；不指定时从最新一期往前连续做 */
export interface ReplayReport {
  /** 用户点名的期号。从最新一期往前连续做时为空 */
  requestedPeriod: string
  windowSize: number
  modelIds: readonly ForecastModelId[]
  periods: readonly PeriodReplay[]
  twoAtLeastOne: number
  threeAtLeastOne: number
  fourAtLeastOne: number
  twoPresentAtLeastOne: number
  threePresentAtLeastOne: number
  fourPresentAtLeastOne: number
}

/**
 * 用从新到旧的排列五开奖，计算下一期各位概率和前 30 组定位。
 * 样本为空、号码不是 0–9、没选模型、概率加总不是 1 时直接抛出，避免页面拿着半成品继续排号。
 */
export function buildPlwForecast(
  draws: PlwDraw[],
  modelIds: readonly ForecastModelId[] = ['frequency'],
  pickCount: number = PLW_TOP_PICK_COUNT,
): PlwForecast {
  if (draws.length === 0) {
    throw new Error('没有排列五开奖，无法计算下一期概率')
  }
  for (const draw of draws) {
    assertDraw(draw)
  }
  const ids = assertModelIds(modelIds)
  const groupCount = assertPickCount(pickCount)
  const probabilities = mixDigitProbabilities(ids, draws)

  const counts = emptyCounts()
  for (const draw of draws) {
    for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
      counts[positionIndex][draw.digits[positionIndex]] += 1
    }
  }

  const positions = counts.map((positionCounts, positionIndex) =>
    toPositionForecast(
      PLW_POSITIONS[positionIndex],
      positionCounts,
      draws,
      positionIndex,
      probabilities[positionIndex],
    ),
  )
  assertProbabilitiesSumToOne(positions)

  const betPositions = positions.slice(0, BET_POSITION_COUNT)
  const twoPicks = collectPicks(betPositions, 2, groupCount)
  const threePicks = collectPicks(betPositions, 3, groupCount)
  const fourPicks = collectPicks(betPositions, 4, groupCount)
  const readyPositions = positions.filter((position) => position.chiSquareReady)
  const matrix = betPositions.map((position) => position.digits.map((digit) => digit.probability))
  const twoCoverage = coveragesOf(twoPicks, matrix)
  const threeCoverage = coveragesOf(threePicks, matrix)
  const fourCoverage = coveragesOf(fourPicks, matrix)
  const presentWeights = positions.map((position) => position.digits.map((digit) => digit.probability))
  const appearingDigits = rankAppearingDigits(presentWeights)
  const twoPresent = collectPresentPicks(presentWeights, 2, groupCount)
  const threePresent = collectPresentPicks(presentWeights, 3, groupCount)
  const fourPresent = collectPresentPicks(presentWeights, 4, groupCount)
  const twoPresentCoverage = presentCoveragesOf(twoPresent, presentWeights)
  const threePresentCoverage = presentCoveragesOf(threePresent, presentWeights)
  const fourPresentCoverage = presentCoveragesOf(fourPresent, presentWeights)

  return {
    sampleSize: draws.length,
    latestPeriod: draws[0].period,
    oldestPeriod: draws[draws.length - 1].period,
    nextPeriod: followingPeriod(draws[0].period),
    latestDigits: [...draws[0].digits],
    positions,
    twoPicks,
    threePicks,
    fourPicks,
    appearingDigits,
    twoPresent,
    threePresent,
    fourPresent,
    twoPresentSpread: spreadOf(twoPresent),
    threePresentSpread: spreadOf(threePresent),
    fourPresentSpread: spreadOf(fourPresent),
    twoSpread: spreadOf(twoPicks),
    threeSpread: spreadOf(threePicks),
    fourSpread: spreadOf(fourPicks),
    compatibleWithUniform:
      readyPositions.length === POSITION_COUNT && readyPositions.every((position) => !position.aboveUniform),
    modelIds: ids,
    modelNames: ids.map((modelId) => forecastModelMeta(modelId).name).join('、'),
    modelNote: describeModelSelection(ids),
    twoUniformCoverage: twoCoverage.uniform,
    threeUniformCoverage: threeCoverage.uniform,
    fourUniformCoverage: fourCoverage.uniform,
    twoModelCoverage: twoCoverage.model,
    threeModelCoverage: threeCoverage.model,
    fourModelCoverage: fourCoverage.model,
    twoPresentUniformCoverage: twoPresentCoverage.uniform,
    threePresentUniformCoverage: threePresentCoverage.uniform,
    fourPresentUniformCoverage: fourPresentCoverage.uniform,
    twoPresentModelCoverage: twoPresentCoverage.model,
    threePresentModelCoverage: threePresentCoverage.model,
    fourPresentModelCoverage: fourPresentCoverage.model,
    pickCount: groupCount,
    chartBoard: explainChart(draws),
  }
}

/** 定位组数必须是正整数，最多 1000，避免一次把一万组四字定都排出来 */
function assertPickCount(pickCount: number): number {
  if (!Number.isInteger(pickCount) || pickCount < 1 || pickCount > 1000) {
    throw new Error('定位组数必须是 1 到 1000 的整数')
  }
  return pickCount
}

/**
 * 概率显示成百分数。
 * 达到 1% 的保留两位；三字定、四字定更小，多留两位，避免被收成 0。
 */
export function formatPercent(probability: number): string {
  if (!Number.isFinite(probability)) return '—'
  const percent = probability * 100
  if (percent >= 1) return `${percent.toFixed(2)}%`
  return `${percent.toFixed(4)}%`
}

/** 相对均匀基准的倍数。1.00× 表示和均匀开出一样 */
export function formatLift(lift: number): string {
  if (!Number.isFinite(lift)) return '—'
  return `${lift.toFixed(2)}×`
}

/** 五位都要是 0–9 的整数 */
function assertDraw(draw: PlwDraw) {
  if (draw.digits.length !== POSITION_COUNT) {
    throw new Error('排列五必须是 5 个数字')
  }
  for (const digit of draw.digits) {
    if (!Number.isInteger(digit) || digit < 0 || digit > 9) {
      throw new Error(`排列五号码超出 0 到 9：${digit}`)
    }
  }
}

/** 每位 10 个数字的出现次数，初始全是 0 */
function emptyCounts(): number[][] {
  return Array.from({ length: POSITION_COUNT }, () => Array.from({ length: DIGIT_COUNT }, () => 0))
}

/**
 * 汇总一个位置的展示数据和模型概率。
 * draws 必须从新到旧，遗漏才是距离最新一期的期数。probabilities 是这一位 0–9 的模型概率。
 */
function toPositionForecast(
  name: string,
  counts: number[],
  draws: PlwDraw[],
  positionIndex: number,
  probabilities: readonly number[],
): PositionForecast {
  if (probabilities.length !== DIGIT_COUNT) throw new Error(`${name} 的模型概率不是 10 个数字`)
  const sampleSize = draws.length
  const expected = sampleSize / DIGIT_COUNT
  const digits = counts.map((count, digit) =>
    toDigitChance(count, digit, sampleSize, expected, probabilities[digit], draws, positionIndex),
  )
  for (let digit = 0; digit < digits.length; digit += 1) {
    if (digits[digit].digit !== digit) {
      throw new Error(`${name} 的数字概率没有按 0 到 9 排好`)
    }
  }

  const maxCount = Math.max(...counts)
  const maxProbability = Math.max(...probabilities)
  const chiSquare = pearsonChiSquare(counts, expected)
  const chiSquareReady = expected >= MIN_EXPECTED_COUNT
  const runs = assessRuns(draws, positionIndex)

  return {
    name,
    digits,
    chiSquare,
    chiSquareReady,
    aboveUniform: chiSquareReady && exceedsUniformChiSquare(chiSquare),
    hottestDigits: counts
      .map((count, digit) => ({ count, digit }))
      .filter((item) => item.count === maxCount)
      .map((item) => item.digit),
    topDigits: probabilities
      .map((probability, digit) => ({ probability, digit }))
      .filter((item) => item.probability === maxProbability)
      .map((item) => item.digit),
    runsZ: runs.z,
    runsNotable: runs.notable,
  }
}

/** 一个数字的模型概率、残差和当前遗漏。残差和遗漏只描述样本，不参与这里的概率赋值 */
function toDigitChance(
  count: number,
  digit: number,
  sampleSize: number,
  expected: number,
  probability: number,
  draws: PlwDraw[],
  positionIndex: number,
): DigitChance {
  const residual = expected > 0 ? (count - expected) / Math.sqrt(expected) : 0
  const omission = omissionLength(draws, positionIndex, digit)
  return {
    digit,
    count,
    frequency: sampleSize === 0 ? 0 : count / sampleSize,
    probability,
    residual,
    omission,
    omissionTail: MISS_BASE ** omission,
    notable: Math.abs(residual) >= NOTABLE_RESIDUAL && expected >= MIN_EXPECTED_COUNT,
  }
}

/** 五个位置的概率必须各自加总为 1，否则后面的定位相乘没有意义 */
function assertProbabilitiesSumToOne(positions: PositionForecast[]) {
  for (const position of positions) {
    const sum = position.digits.reduce((total, digit) => total + digit.probability, 0)
    if (Math.abs(sum - 1) > 1e-9) {
      throw new Error(`${position.name} 的概率加总不是 1`)
    }
  }
}

/**
 * 枚举二字定、三字定或四字定，按概率从高到低取前 pickCount 组。
 * 概率相同就按号码文本排序，结果稳定，不会每次刷新换一批。
 */
function collectPicks(positions: PositionForecast[], fixedCount: FixedCount, pickCount: number): FixedPick[] {
  const best: FixedPick[] = []
  eachCombination(positions.length, fixedCount, (indexes) => {
    appendDigitAssignments(positions, indexes.slice(), best, pickCount)
  })
  if (best.length !== pickCount) throw new Error(`定位组合没有排满 ${pickCount} 组`)
  return best.map((pick, index) => ({ ...pick, rank: index + 1 }))
}

/**
 * 从 total 个位置里取 take 个的组合，按下标递增。
 * 回调拿到的数组在返回后还会被改，调用方要自己拷贝。
 */
function eachCombination(total: number, take: number, visit: (indexes: number[]) => void) {
  const picked: number[] = []
  function walk(start: number) {
    if (picked.length === take) {
      visit(picked)
      return
    }
    const lastStart = total - (take - picked.length)
    for (let index = start; index <= lastStart; index += 1) {
      picked.push(index)
      walk(index + 1)
      picked.pop()
    }
  }
  walk(0)
}

/**
 * 给已经选好的位置填上 0–9，边填边留前 30 组。
 * 当前概率已经低于第 30 名时，后面再乘都不会翻上来，这一支直接停。
 */
function appendDigitAssignments(
  positions: PositionForecast[],
  indexes: number[],
  best: FixedPick[],
  pickCount: number,
) {
  const digits: number[] = []
  const digitOrders = indexes.map((positionIndex) => digitOrder(positions[positionIndex]))

  /** 从左到右填下一个位置。概率高的数字先填，方便尽早停掉更差的分支 */
  function fill(slot: number, probability: number) {
    const worst = best.length === pickCount ? best[best.length - 1].probability : 0
    if (best.length === pickCount && probability < worst) return
    if (slot === indexes.length) {
      if (best.length === pickCount) {
        const worstPick = best[best.length - 1]
        if (probability < worstPick.probability) return
        const code = leafCode(indexes, digits)
        if (probability === worstPick.probability && code >= worstPick.code) return
      }
      considerPick(best, makePick(indexes, digits.slice(), probability), pickCount)
      return
    }
    const position = positions[indexes[slot]]
    for (const digit of digitOrders[slot]) {
      digits.push(digit)
      fill(slot + 1, probability * position.digits[digit].probability)
      digits.pop()
    }
  }

  fill(0, 1)
}

/** 一位上的数字按概率从高到低，概率相同则数字小的在前 */
function digitOrder(position: PositionForecast): number[] {
  return position.digits
    .map((digit, index) => ({ index, probability: digit.probability }))
    .sort((left, right) => right.probability - left.probability || left.index - right.index)
    .map((item) => item.index)
}

/**
 * 把一组号码插进前 30。
 * 概率高的在前；概率相同则号码文本小的在前。挤不进第 30 名就丢掉。
 */
function considerPick(best: FixedPick[], pick: FixedPick, pickCount: number) {
  if (best.length === pickCount) {
    const worst = best[best.length - 1]
    if (pick.probability < worst.probability) return
    if (pick.probability === worst.probability && pick.code >= worst.code) return
    best.pop()
  }
  let index = best.length
  while (index > 0 && isBefore(pick, best[index - 1])) index -= 1
  best.splice(index, 0, pick)
}

/** 候选是否应该排在已有这一组前面 */
function isBefore(candidate: FixedPick, existing: FixedPick): boolean {
  if (candidate.probability !== existing.probability) return candidate.probability > existing.probability
  return candidate.code < existing.code
}

/** 四个位置拼成号码。只在可能进入前 30 时才去组装完整的一组 */
function leafCode(indexes: readonly number[], digits: readonly number[]): string {
  const chars = ['X', 'X', 'X', 'X']
  for (let slot = 0; slot < indexes.length; slot += 1) {
    chars[indexes[slot]] = DIGIT_TEXT[digits[slot]]
  }
  return chars[0] + chars[1] + chars[2] + chars[3]
}

/**
 * 组装一组定位号码。
 * indexes 与 digits 等长，且 indexes 已经按从左到右排好。
 */
function makePick(indexes: number[], digits: number[], probability: number): FixedPick {
  const chars = Array.from({ length: BET_POSITION_COUNT }, () => 'X')
  const labels: string[] = []
  for (let slot = 0; slot < indexes.length; slot += 1) {
    const positionIndex = indexes[slot]
    const digit = digits[slot]
    chars[positionIndex] = DIGIT_TEXT[digit]
    labels.push(`${PLW_POSITIONS[positionIndex]}${digit}`)
  }
  const code = chars.join('')
  const wildcardCount = chars.filter((char) => char === 'X').length
  if (wildcardCount !== BET_POSITION_COUNT - digits.length || !/^[0-9X]{4}$/.test(code)) {
    throw new Error(`定位号码格式不对：${code}`)
  }
  const uniform = UNIFORM_DIGIT_PROBABILITY ** digits.length
  return {
    rank: 0,
    code,
    label: labels.join(' '),
    probability,
    lift: probability / uniform,
  }
}

/**
 * 每个数字在五个位置里至少出现一次的概率，从高到低。
 * 并列时数字小的在前。这一步只回答「哪些号码会上来」，还不组号。
 */
function rankAppearingDigits(weights: readonly (readonly number[])[]): AppearingDigit[] {
  const ranked = PLW_DIGITS.map((digit) => ({
    digit,
    probability: appearOnceProbability(weights, digit),
    rank: 0,
  }))
  ranked.sort((left, right) => comparePresentRank(right.probability, left.probability, left.digit - right.digit))
  return ranked.map((item, index) => ({ ...item, rank: index + 1 }))
}

/** 五个位置都没开到这个数字的概率相乘，再用 1 去减 */
function appearOnceProbability(weights: readonly (readonly number[])[], digit: number): number {
  let missed = 1
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    const probability = weights[positionIndex][digit]
    if (probability < 0 || probability > 1) throw new Error('字现用到的位置概率不在 0 到 1 之间')
    missed *= 1 - probability
  }
  return 1 - missed
}

/**
 * 枚举二字现、三字现或四字现，按「这几个数字都至少出现一次」从高到低取前若干组。
 * 二字现一共 45 组，三字现 120 组，四字现 210 组。要的组数超过总数时，把全部组都返回。
 */
function collectPresentPicks(
  weights: readonly (readonly number[])[],
  size: 2 | 3 | 4,
  pickCount: number,
): PresentPick[] {
  const baseline = presentUniformBaseline(size)
  const ranked: PresentPick[] = []
  eachIncreasingDigits(size, (digits) => {
    const probability = allAppearProbability(weights, digits)
    ranked.push({
      rank: 0,
      code: digits.join(''),
      digits,
      probability,
      lift: probability / baseline,
    })
  })
  ranked.sort((left, right) =>
    comparePresentRank(right.probability, left.probability, left.code < right.code ? -1 : 1),
  )
  const count = Math.min(pickCount, ranked.length)
  return ranked.slice(0, count).map((pick, index) => ({ ...pick, rank: index + 1 }))
}

/**
 * 概率高的在前。两边差距小到只剩浮点误差时当成并列，再按号码从小到大排。
 * 1e-12 远小于 0.01 个百分点，不会把真正的高低换掉。
 */
function comparePresentRank(laterProbability: number, earlierProbability: number, tieBreak: number): number {
  const gap = laterProbability - earlierProbability
  if (Math.abs(gap) > 1e-12) return gap
  return tieBreak
}

/** 从小到大枚举不重复数字。字现不看顺序，1 和 5 只保留 15，不另算 51 */
function eachIncreasingDigits(size: number, visit: (digits: number[]) => void) {
  const digits: number[] = []

  /** 下一位必须比上一位大，避免同一组数字重复入选 */
  function walk(start: number) {
    if (digits.length === size) {
      visit(digits.slice())
      return
    }
    for (let digit = start; digit < DIGIT_COUNT; digit += 1) {
      digits.push(digit)
      walk(digit + 1)
      digits.pop()
    }
  }

  walk(0)
}

/**
 * 这几个数字在五个位置里都至少出现一次的概率。
 * 按位置往前推，掩码记录哪些数字已经出现。位置概率互斥，没选中的数字合成「其他」。
 */
function allAppearProbability(weights: readonly (readonly number[])[], digits: readonly number[]): number {
  const width = 1 << digits.length
  const target = width - 1
  let states = new Float64Array(width)
  states[0] = 1
  for (let positionIndex = 0; positionIndex < POSITION_COUNT; positionIndex += 1) {
    const next = new Float64Array(width)
    const chosen: number[] = []
    let outside = 1
    for (const digit of digits) {
      const probability = weights[positionIndex][digit]
      if (probability < 0 || probability > 1) throw new Error('字现用到的位置概率不在 0 到 1 之间')
      chosen.push(probability)
      outside -= probability
    }
    if (outside < 0) outside = 0
    for (let mask = 0; mask < width; mask += 1) {
      const mass = states[mask]
      if (mass === 0) continue
      next[mask] += mass * outside
      for (let index = 0; index < chosen.length; index += 1) {
        next[mask | (1 << index)] += mass * chosen[index]
      }
    }
    states = next
  }
  return states[target]
}

/**
 * 五个位置各自均匀摇号时，指定的几个不同数字都出现的比例。
 * 用容斥：减去少掉其中若干个数字的开法。
 */
export function presentUniformBaseline(size: 2 | 3 | 4): number {
  let total = 0
  for (let missing = 0; missing <= size; missing += 1) {
    const sign = missing % 2 === 0 ? 1 : -1
    const ways = combination(size, missing)
    total += sign * ways * ((DIGIT_COUNT - missing) / DIGIT_COUNT) ** POSITION_COUNT
  }
  return total
}

/** 从 size 个里取 missing 个的组合数。size 不超过 4 */
function combination(size: number, missing: number): number {
  let value = 1
  for (let index = 0; index < missing; index += 1) {
    value = (value * (size - index)) / (index + 1)
  }
  return value
}

/** 第 1 名相对最后一名的倍数。最后一名概率为 0 时不除，退回 1 */
function spreadOf(picks: readonly { probability: number }[]): number {
  if (picks.length < 2) return 1
  const last = picks[picks.length - 1].probability
  if (last <= 0) return 1
  return picks[0].probability / last
}

/** 纯数字期号加 1。带横线或空期号无法递增，交给页面只显示「下一期」 */
function followingPeriod(period: string): string {
  if (!/^\d+$/.test(period)) return ''
  return String(BigInt(period) + 1n)
}

/**
 * 目标期前面的样本。
 * draws 从新到旧，targetIndex 那一期不进入结果。前面不够 windowSize 期时抛出。
 */
export function trainingDraws(draws: readonly PlwDraw[], targetIndex: number, windowSize: number): PlwDraw[] {
  if (!Number.isInteger(windowSize) || windowSize < 1) throw new Error('样本期数必须是正整数')
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= draws.length) {
    throw new Error('反推目标不在已加载的开奖里')
  }
  const available = draws.length - targetIndex - 1
  if (available < windowSize) {
    const period = draws[targetIndex].period || '这一期'
    throw new Error(`${period} 前面只有 ${available} 期，不够 ${windowSize} 期样本`)
  }
  const train = draws.slice(targetIndex + 1, targetIndex + 1 + windowSize)
  if (train.length !== windowSize) throw new Error('反推样本期数不对')
  if (train.some((draw) => draw === draws[targetIndex])) throw new Error('反推把目标期算进去了')
  return train
}

/**
 * 把目标期藏起来反推。
 * requestedPeriod 有值时只做这一期；为空则从最新一期往前，能做满 span 期就做满。
 * 命中只看万千百十，X 的位置不比。
 */
export function replayHiddenDraws(
  draws: readonly PlwDraw[],
  modelIds: readonly ForecastModelId[],
  windowSize: number,
  requestedPeriod: string,
  span: number,
  pickCount: number = PLW_TOP_PICK_COUNT,
): ReplayReport {
  if (!Number.isInteger(span) || span < 1) throw new Error('反推期数必须是正整数')
  const ids = assertModelIds(modelIds)
  const groupCount = assertPickCount(pickCount)
  const indexes = replayIndexes(draws, windowSize, requestedPeriod, span)
  const periods = indexes.map((index) => replayOne(draws, index, windowSize, ids, groupCount))
  return {
    requestedPeriod,
    windowSize,
    modelIds: ids,
    periods,
    twoAtLeastOne: periods.filter((period) => period.two.atLeastOne).length,
    threeAtLeastOne: periods.filter((period) => period.three.atLeastOne).length,
    fourAtLeastOne: periods.filter((period) => period.four.atLeastOne).length,
    twoPresentAtLeastOne: periods.filter((period) => period.twoPresent.atLeastOne).length,
    threePresentAtLeastOne: periods.filter((period) => period.threePresent.atLeastOne).length,
    fourPresentAtLeastOne: periods.filter((period) => period.fourPresent.atLeastOne).length,
  }
}

/**
 * 反推结果写成一段话。
 * 有任何一期没中，就写明不能保证；三档都中了也只说明这段被藏起来的样本。
 */
export function formatReplaySummary(report: ReplayReport): string {
  const total = report.periods.length
  if (total === 0) return '没有可反推的期'
  const hitLine = `二字定至少中一组 ${report.twoAtLeastOne}/${total}，三字定 ${report.threeAtLeastOne}/${total}，四字定 ${report.fourAtLeastOne}/${total}`
  const presentLine = `二字现至少中一组 ${report.twoPresentAtLeastOne}/${total}，三字现 ${report.threePresentAtLeastOne}/${total}，四字现 ${report.fourPresentAtLeastOne}/${total}`
  const allCovered =
    report.twoAtLeastOne === total && report.threeAtLeastOne === total && report.fourAtLeastOne === total
  const verdict = allCovered
    ? total === 1
      ? '这一期三档都至少中了一组，只说明这一次，不能当成以后每期都会中。'
      : '这几期三档都至少中了一组，只说明这段被藏起来的样本，不能当成以后每期都会中。'
    : '只要有一期命中组数是 0，就不能保证多组号码里至少有一个中。'
  if (total === 1) {
    const row = report.periods[0]
    return `把 ${row.period || '这一期'} 当作还没开，实际开奖 ${row.digits.join('')}。计算只用 ${row.trainLatestPeriod || '上一期'} 往前到 ${row.oldestPeriod || '更早'}，共 ${row.trainSize} 期，没有把这一期算进去。${hitLine}。${presentLine}。${verdict}`
  }
  return `从最新一期往前，连续把 ${total} 期各自藏起来反推。每期只用它前面的 ${report.windowSize} 期，不含它自己。${hitLine}。${presentLine}。${verdict}`
}

/**
 * 一组字现是否打中这五个数字。
 * 号码里的每个数字都要在开奖里出现过，顺序不计。码长不是 2 到 4 位就算不中。
 */
export function presentCodeHits(code: string, digits: readonly number[]): boolean {
  if (!/^[0-9]{2,4}$/.test(code)) return false
  const seen = new Set(digits)
  for (const char of code) {
    if (!seen.has(char.charCodeAt(0) - 48)) return false
  }
  return true
}

/** 一档字现里，有哪些组的数字都出现在这期开奖中 */
function playPresent(picks: readonly PresentPick[], digits: readonly number[]): PlayReplay {
  const hitCodes = picks.filter((pick) => presentCodeHits(pick.code, digits)).map((pick) => pick.code)
  return {
    hitCount: hitCodes.length,
    hitCodes,
    atLeastOne: hitCodes.length > 0,
  }
}

/**
 * 一组定位是否打中这期的万千百十。
 * X 不比较。code 不是 4 位时直接算不中。
 */
export function codeHits(code: string, digits: readonly number[]): boolean {
  if (code.length !== BET_POSITION_COUNT) return false
  for (let index = 0; index < BET_POSITION_COUNT; index += 1) {
    const char = code[index]
    if (char === 'X') continue
    if (Number(char) !== digits[index]) return false
  }
  return true
}

/** 找出要藏起来的那些期。点名的期号按从新到旧第一次出现的那条 */
function replayIndexes(
  draws: readonly PlwDraw[],
  windowSize: number,
  requestedPeriod: string,
  span: number,
): number[] {
  if (requestedPeriod) {
    const index = draws.findIndex((draw) => draw.period === requestedPeriod)
    if (index < 0) throw new Error(`已加载的 ${draws.length} 期里没有 ${requestedPeriod}`)
    trainingDraws(draws, index, windowSize)
    return [index]
  }
  const indexes: number[] = []
  for (let index = 0; index < draws.length && indexes.length < span; index += 1) {
    if (draws.length - index - 1 < windowSize) break
    indexes.push(index)
  }
  if (indexes.length === 0) throw new Error(`样本不够。反推一期需要它前面还有 ${windowSize} 期开奖`)
  return indexes
}

/** 藏起下标这一期，用前面的样本排号，再和真实开奖比 */
function replayOne(
  draws: readonly PlwDraw[],
  targetIndex: number,
  windowSize: number,
  modelIds: readonly ForecastModelId[],
  pickCount: number,
): PeriodReplay {
  const target = draws[targetIndex]
  const train = trainingDraws(draws, targetIndex, windowSize)
  const forecast = buildPlwForecast(train, modelIds, pickCount)
  return {
    period: target.period,
    digits: [...target.digits],
    oldestPeriod: train[train.length - 1]?.period ?? '',
    trainLatestPeriod: train[0]?.period ?? '',
    trainSize: train.length,
    two: playReplay(forecast.twoPicks, target.digits),
    three: playReplay(forecast.threePicks, target.digits),
    four: playReplay(forecast.fourPicks, target.digits),
    twoPresent: playPresent(forecast.twoPresent, target.digits),
    threePresent: playPresent(forecast.threePresent, target.digits),
    fourPresent: playPresent(forecast.fourPresent, target.digits),
  }
}

/** 一档定位里，有哪些号码打中了这 5 个数字的前四位 */
function playReplay(picks: readonly FixedPick[], digits: readonly number[]): PlayReplay {
  const hitCodes = picks.filter((pick) => codeHits(pick.code, digits)).map((pick) => pick.code)
  return {
    hitCount: hitCodes.length,
    hitCodes,
    atLeastOne: hitCodes.length > 0,
  }
}

/**
 * 一万种万千百十里，至少中一组的比例。
 * 先把每注覆盖到的开法标出来，重叠只算一次。uniform 是每种开法同样权重；model 用四位概率相乘。
 */
function coveragesOf(
  picks: readonly FixedPick[],
  weights: readonly (readonly number[])[],
): { uniform: number; model: number } {
  const covered = new Uint8Array(FOUR_DIGIT_OUTCOMES)
  for (const pick of picks) markCode(covered, pick.code)
  let count = 0
  let model = 0
  for (let value = 0; value < FOUR_DIGIT_OUTCOMES; value += 1) {
    if (covered[value] === 0) continue
    count += 1
    const thousands = Math.floor(value / 1000)
    const hundreds = Math.floor(value / 100) % 10
    const tens = Math.floor(value / 10) % 10
    const ones = value % 10
    model += weights[0][thousands] * weights[1][hundreds] * weights[2][tens] * weights[3][ones]
  }
  return { uniform: count / FOUR_DIGIT_OUTCOMES, model }
}

/**
 * 十万种万千百十个里，这些字现至少中一组的比例。
 * 一组命中是它的数字都在这五个号里出现过。重叠的开法只算一次。
 */
function presentCoveragesOf(
  picks: readonly PresentPick[],
  weights: readonly (readonly number[])[],
): { uniform: number; model: number } {
  const masks = picks.map((pick) => presentMask(pick.digits))
  let count = 0
  let model = 0
  for (let first = 0; first < DIGIT_COUNT; first += 1) {
    const firstWeight = weights[0][first]
    for (let second = 0; second < DIGIT_COUNT; second += 1) {
      const secondWeight = firstWeight * weights[1][second]
      for (let third = 0; third < DIGIT_COUNT; third += 1) {
        const thirdWeight = secondWeight * weights[2][third]
        for (let fourth = 0; fourth < DIGIT_COUNT; fourth += 1) {
          const fourthWeight = thirdWeight * weights[3][fourth]
          for (let fifth = 0; fifth < DIGIT_COUNT; fifth += 1) {
            const present =
              (1 << first) | (1 << second) | (1 << third) | (1 << fourth) | (1 << fifth)
            if (!masks.some((mask) => (present & mask) === mask)) continue
            count += 1
            model += fourthWeight * weights[4][fifth]
          }
        }
      }
    }
  }
  return { uniform: count / PRESENT_OUTCOMES, model }
}

/** 把一组字现收成位掩码。数字必须落在 0–9，否则这组不能参与覆盖 */
function presentMask(digits: readonly number[]): number {
  let mask = 0
  for (const digit of digits) {
    if (!Number.isInteger(digit) || digit < 0 || digit > 9) throw new Error('字现号码超出 0 到 9')
    mask |= 1 << digit
  }
  return mask
}

/** 把一注标进万千百十的覆盖表。X 的位置展开成 0–9，重叠格子保持为 1 */
function markCode(covered: Uint8Array, code: string) {
  if (!/^[0-9X]{4}$/.test(code)) throw new Error(`定位号码格式不对：${code}`)
  const fixed = [-1, -1, -1, -1]
  for (let index = 0; index < BET_POSITION_COUNT; index += 1) {
    const char = code[index]
    if (char !== 'X') fixed[index] = char.charCodeAt(0) - 48
  }
  const digits = [0, 0, 0, 0]

  /** 从左到右填空位。填满后把这一种万千百十标成已覆盖 */
  function walk(index: number) {
    if (index === BET_POSITION_COUNT) {
      covered[digits[0] * 1000 + digits[1] * 100 + digits[2] * 10 + digits[3]] = 1
      return
    }
    if (fixed[index] >= 0) {
      digits[index] = fixed[index]
      walk(index + 1)
      return
    }
    for (let digit = 0; digit < DIGIT_COUNT; digit += 1) {
      digits[index] = digit
      walk(index + 1)
    }
  }

  walk(0)
}

/**
 * 把这一期的概率和三档定位写成可转发的纯文本。
 * 每一档末尾有一行「直接打」，号码用空格隔开，复制后就能贴到聊天或下注框。
 */
export function formatForecastExport(forecast: PlwForecast): string {
  const next = forecast.nextPeriod || '下一期'
  const lines = [
    `排列五 ${next}`,
    `最新 ${forecast.latestPeriod || '—'}：${forecast.latestDigits.join(' ')}`,
    `样本 ${forecast.sampleSize} 期，从 ${forecast.latestPeriod || '最新一期'} 往前到 ${forecast.oldestPeriod || '更早'}`,
    `模型：${forecast.modelNames}。${forecast.modelNote}`,
    '定位是对应位置的概率相乘。只打万千百十，个位不参与。X 是不买的位置。',
    '字现不看位置。先看每个数字在五个位置里至少出现一次的概率，再组成二字现、三字现、四字现。一组里的数字都出现过才算中。',
    `均匀开奖下至少中一组：二字定 ${formatPercent(forecast.twoUniformCoverage)}，三字定 ${formatPercent(forecast.threeUniformCoverage)}，四字定 ${formatPercent(forecast.fourUniformCoverage)}。这个比例不是 100%，就不能保证至少中一组。`,
    `字现均匀开奖下至少中一组：二字现 ${formatPercent(forecast.twoPresentUniformCoverage)}，三字现 ${formatPercent(forecast.threePresentUniformCoverage)}，四字现 ${formatPercent(forecast.fourPresentUniformCoverage)}。`,
    '',
    '【各位最高】',
    ...forecast.positions.map((position) => hottestLine(position)),
    '',
    '【各位 0-9】',
    ...forecast.positions.map((position) => digitLine(position)),
    '',
    appearingBlock(forecast.appearingDigits),
    '',
    presentBlock('二字现', forecast.twoPresent),
    '',
    presentBlock('三字现', forecast.threePresent),
    '',
    presentBlock('四字现', forecast.fourPresent),
    '',
    pickBlock('二字定', forecast.twoPicks, '1%'),
    '',
    pickBlock('三字定', forecast.threePicks, '0.1%'),
    '',
    pickBlock('四字定', forecast.fourPicks, '0.01%'),
    '',
  ]
  return lines.join('\n')
}

/**
 * 导出文件名。期号后面带上算法名。
 * 只选一个就写这个算法；选了多个，就把每个算法名都写上。
 */
export function forecastExportFileName(forecast: PlwForecast): string {
  const period = forecast.nextPeriod || forecast.latestPeriod || '下一期'
  const algorithm = fileNamePiece(forecast.modelNames) || '概率'
  return `排列五概率-${period}-${algorithm}.txt`
}

/** 算法名放进文件名。顿号和系统不允许的符号换成横线 */
function fileNamePiece(name: string): string {
  return name
    .replace(/[\\/:*?"<>|、]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/** 某一位模型概率最高的数字，并带上次数、卡方和游程。并列超过 3 个就不再逐个写 */
function hottestLine(position: PositionForecast): string {
  const leader = position.digits[position.topDigits[0]]
  const chi = position.chiSquareReady
    ? `卡方 ${position.chiSquare.toFixed(1)}${position.aboveUniform ? '，偏离均匀' : '，与均匀相容'}`
    : '卡方样本不足'
  const runs = position.runsNotable
    ? `游程 ${position.runsZ.toFixed(1)}${position.runsZ < 0 ? '，偏粘连' : '，偏来回跳'}`
    : `游程 ${position.runsZ.toFixed(1)}，与独立相容`
  return `${position.name} 模型最高 ${digitList(position.topDigits)} ${formatPercent(leader?.probability ?? 0)}。出现最多 ${digitList(position.hottestDigits)}。${chi}。${runs}`
}

/** 并列太多时收成一句，避免一行里铺开 0 到 9 */
function digitList(digits: readonly number[]): string {
  if (digits.length > 3) return '多个数字并列'
  return digits.join('、')
}

/** 某一位 0 到 9 的概率，导出后一行能看完 */
function digitLine(position: PositionForecast): string {
  const cells = position.digits.map((digit) => `${digit.digit}:${formatPercent(digit.probability)}`).join(' ')
  return `${position.name} ${cells}`
}

/** 要上的号码，按至少出现一次的概率从高到低 */
function appearingBlock(digits: readonly AppearingDigit[]): string {
  const cells = digits.map((item) => `${item.digit} ${formatPercent(item.probability)}`).join('  ')
  return `【要上的号码】${cells}`
}

/** 一档字现的明细，以及一行可以直接复制去打的号码。基准是五个位置均匀开出时这一组的命中比例 */
function presentBlock(title: string, picks: readonly PresentPick[]): string {
  const size = picks[0]?.digits.length
  const baseline = size === 2 || size === 3 || size === 4 ? formatPercent(presentUniformBaseline(size)) : '—'
  const details = picks.map((pick) => `${pick.rank}. ${pick.code} ${formatPercent(pick.probability)} ${formatLift(pick.lift)}`)
  const codes = picks.map((pick) => pick.code).join(' ')
  return [`【${title} 前${picks.length}】均匀基准 ${baseline}`, ...details, `直接打：${codes}`].join('\n')
}

/** 一档定位的明细，以及一行可以直接复制去打的号码 */
function pickBlock(title: string, picks: readonly FixedPick[], baseline: string): string {
  const details = picks.map(
    (pick) => `${pick.rank}. ${pick.code} ${pick.label} ${formatPercent(pick.probability)} ${formatLift(pick.lift)}`,
  )
  const codes = picks.map((pick) => pick.code).join(' ')
  return [`【${title} 前${picks.length}】均匀基准 ${baseline}`, ...details, `直接打：${codes}`].join('\n')
}
