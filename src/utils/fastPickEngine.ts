import {
  FIVE_POSITIONS,
  TIER_NAMES,
  type PositionDetail,
  type PositionedBetLine,
  type Tier,
} from '@/utils/fourDigitEngine'

export type FastInputMode = 'pos' | 'full_rotate' | 'pool_box'
export type TriFilterMode = 'off' | 'keep' | 'exclude'

export interface FastPickCriteria {
  tier: Tier
  inputMode: FastInputMode
  /** 定位置模式：万/千/百/十/个 各输入的数字串（如 "1358"），留空代表不限或做X位 */
  posDigits: [string, string, string, string, string]
  /** 定位置模式：每个位置是 "取" 还是 "除" */
  posExclude: [boolean, boolean, boolean, boolean, boolean]
  /** 配数全转 / 上奖包码 输入框（如 "1368" 或 "025789"） */
  poolDigits: string
  /** 允许的定位模板（如 "OOXX", "OOOX"，空数组代表全部允许） */
  allowedTemplates: string[]

  /** 铁卒（必出胆码）：输入数字串（如 "38"） */
  tiezuDigits: string
  /** 铁卒至少出现几个 (1 / 2 / 3) */
  tiezuMinCount: 1 | 2 | 3

  /** 全局杀码（排除包含任意该数字的注单，如 "47"） */
  excludeDigits: string

  /** 合分过滤（有效数字之和的个位 0..9）：空串代表不限，如 "1368" */
  hefenDigits: string
  hefenMode: 'keep' | 'exclude'

  /** 重号形态：双重(对子) / 三重 / 四重(豹子) */
  doubleMode: TriFilterMode
  tripleMode: TriFilterMode
  quadMode: TriFilterMode

  /** 兄弟号（相邻差1连号，含09相连）：二兄弟 / 三兄弟 / 四兄弟 */
  bro2Mode: TriFilterMode
  bro3Mode: TriFilterMode
  bro4Mode: TriFilterMode

  /** 对数（差5对应码：05, 16, 27, 38, 49） */
  duishuMode: TriFilterMode
  /** 指定关注的对数对，如 ["05","16","27","38","49"]，空代表全部5组对数 */
  duishuPairs: string[]

  /** 单双形态 & 大小形态 */
  parityFilter: 'all' | 'all_odd' | 'all_even' | 'mixed'
  sizeFilter: 'all' | 'all_big' | 'all_small' | 'mixed'

  /** 单注倍数 */
  mult: number
}

export function createDefaultFastCriteria(): FastPickCriteria {
  return {
    tier: 3,
    inputMode: 'pool_box',
    posDigits: ['', '', '', '', ''],
    posExclude: [false, false, false, false, false],
    poolDigits: '135689',
    allowedTemplates: [],
    tiezuDigits: '',
    tiezuMinCount: 1,
    excludeDigits: '',
    hefenDigits: '',
    hefenMode: 'keep',
    doubleMode: 'off',
    tripleMode: 'exclude',
    quadMode: 'exclude',
    bro2Mode: 'off',
    bro3Mode: 'off',
    bro4Mode: 'off',
    duishuMode: 'off',
    duishuPairs: [],
    parityFilter: 'all',
    sizeFilter: 'all',
    mult: 1,
  }
}

export const DUISHU_PAIRS = ['05', '16', '27', '38', '49'] as const

export interface TemplateOption {
  key: string
  indices: number[]
  label: string
}

/** 获取各档位标准定位模板（2/3/4字定默认前四位万千百十，5字定用全部五位） */
export function getTierTemplates(tier: Tier): TemplateOption[] {
  const scope = tier === 5 ? 5 : 4
  const out: TemplateOption[] = []
  function dfs(start: number, curr: number[]) {
    if (curr.length === tier) {
      const chars = Array.from({ length: scope }, (_, i) => (curr.includes(i) ? 'O' : 'X'))
      const key = tier === 5 ? 'OOOOO' : chars.join('')
      const label = tier === 5 ? '五字定' : `${curr.map((i) => FIVE_POSITIONS[i]).join('')}定`
      out.push({ key, indices: [...curr], label })
      return
    }
    for (let i = start; i < scope; i += 1) {
      curr.push(i)
      dfs(i + 1, curr)
      curr.pop()
    }
  }
  dfs(0, [])
  return out
}

function parseUniqueDigits(str: string): number[] {
  const set = new Set<number>()
  for (const ch of str) {
    if (ch >= '0' && ch <= '9') set.add(Number(ch))
  }
  return [...set].sort((a, b) => a - b)
}

function parseMultisetDigits(str: string): number[] {
  const arr: number[] = []
  for (const ch of str) {
    if (ch >= '0' && ch <= '9') arr.push(Number(ch))
  }
  return arr
}

/** 判断一组有效数字是否含 k 重号（出现次数 >= k 的数字） */
function hasRepeatAtLeast(nums: readonly number[], k: number): boolean {
  const cnt = new Array<number>(10).fill(0)
  for (const d of nums) {
    cnt[d] += 1
    if (cnt[d] >= k) return true
  }
  return false
}

/** 判断最长相邻兄弟连号长度（支持 0-1..8-9 以及民间 9-0 首尾相连） */
function hasBrotherRun(nums: readonly number[], runLen: number): boolean {
  const uniq = new Set(nums)
  if (uniq.size < runLen) return false
  for (let start = 0; start < 10; start += 1) {
    let ok = true
    for (let step = 0; step < runLen; step += 1) {
      if (!uniq.has((start + step) % 10)) {
        ok = false
        break
      }
    }
    if (ok) return true
  }
  return false
}

/** 判断是否包含对数（相差 5，即 05/16/27/38/49） */
function hasDuishu(nums: readonly number[], activePairs: string[]): boolean {
  const uniq = new Set(nums)
  const pairs = activePairs.length > 0 ? activePairs : DUISHU_PAIRS
  for (const pair of pairs) {
    const a = Number(pair[0])
    const b = Number(pair[1])
    if (uniq.has(a) && uniq.has(b)) return true
  }
  return false
}

function checkTriMode(mode: TriFilterMode, flag: boolean): boolean {
  if (mode === 'off') return true
  return mode === 'keep' ? flag : !flag
}

/**
 * 核心快选生成器：支持定位置、配数全转、上奖包码 + 铁卒/杀码/合分/重号/兄弟/对数/单双/大小 全套过滤
 */
export function generateFastPickLines(
  criteria: FastPickCriteria,
  details?: PositionDetail[] | null,
  maxCap = 3000,
): {
  lines: PositionedBetLine[]
  totalMatched: number
  capped: boolean
  summaryText: string
} {
  const tier = criteria.tier
  const allTpls = getTierTemplates(tier)
  const activeTpls =
    criteria.allowedTemplates.length > 0
      ? allTpls.filter((t) => criteria.allowedTemplates.includes(t.key))
      : allTpls

  const killSet = new Set(parseUniqueDigits(criteria.excludeDigits))
  const tiezuList = parseUniqueDigits(criteria.tiezuDigits)
  const hefenSet = new Set(parseUniqueDigits(criteria.hefenDigits))
  const safeMult = Math.max(1, Math.min(100, Math.trunc(criteria.mult || 1)))

  // 若是定位置模式且某些位置填了数字（取模式），优先把有填数字的位置作为定位模板
  let effectiveTpls = activeTpls
  if (criteria.inputMode === 'pos') {
    const scope = tier === 5 ? 5 : 4
    const explicitlyFilled: number[] = []
    for (let p = 0; p < scope; p += 1) {
      if (!criteria.posExclude[p] && parseUniqueDigits(criteria.posDigits[p]).length > 0) {
        explicitlyFilled.push(p)
      }
    }
    if (explicitlyFilled.length === tier) {
      effectiveTpls = activeTpls.filter((tpl) =>
        explicitlyFilled.every((p) => tpl.indices.includes(p)),
      )
    } else if (explicitlyFilled.length > 0 && explicitlyFilled.length < tier) {
      effectiveTpls = activeTpls.filter((tpl) =>
        explicitlyFilled.every((p) => tpl.indices.includes(p)),
      )
    }
  }

  const rawPoolUniq = parseUniqueDigits(criteria.poolDigits)
  const rawPoolMulti = parseMultisetDigits(criteria.poolDigits)

  const matched: PositionedBetLine[] = []
  const seenCode5 = new Set<string>()
  let totalMatched = 0

  // 生成器：遍历每个定位模板下的候选数字元组
  for (const tpl of effectiveTpls) {
    let tuples: number[][] = []

    if (criteria.inputMode === 'pos') {
      // 定位置复式
      let acc: number[][] = [[]]
      for (const pos of tpl.indices) {
        const typed = parseUniqueDigits(criteria.posDigits[pos])
        let allowed: number[]
        if (criteria.posExclude[pos]) {
          const ex = new Set(typed)
          allowed = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !ex.has(d) && !killSet.has(d))
        } else {
          const base = typed.length > 0 ? typed : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
          allowed = base.filter((d) => !killSet.has(d))
        }
        const next: number[][] = []
        for (const pre of acc) {
          for (const d of allowed) next.push([...pre, d])
        }
        acc = next
        if (acc.length === 0) break
      }
      tuples = acc
    } else if (criteria.inputMode === 'pool_box') {
      // 上奖包码：每位从 poolUniq 中任取（允许重号，由下方重号条件控制）
      const pool = (rawPoolUniq.length > 0 ? rawPoolUniq : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).filter(
        (d) => !killSet.has(d),
      )
      let acc: number[][] = [[]]
      for (let step = 0; step < tier; step += 1) {
        const next: number[][] = []
        for (const pre of acc) {
          for (const d of pool) next.push([...pre, d])
        }
        acc = next
      }
      tuples = acc
    } else {
      // 配数全转：从用户输入的配数多重集合（如 "1258" 或 "338"）中抽取长度=tier的不放回排列（全转！）
      const src = rawPoolMulti.filter((d) => !killSet.has(d))
      if (src.length >= tier) {
        const used = new Array<boolean>(src.length).fill(false)
        const permSet = new Set<string>()
        const curr: number[] = []
        const permDfs = () => {
          if (curr.length === tier) {
            const key = curr.join(',')
            if (!permSet.has(key)) {
              permSet.add(key)
              tuples.push([...curr])
            }
            return
          }
          for (let i = 0; i < src.length; i += 1) {
            if (used[i]) continue
            used[i] = true
            curr.push(src[i])
            permDfs()
            curr.pop()
            used[i] = false
          }
        }
        permDfs()
      }
    }

    for (const nums of tuples) {
      // 1. 全局杀码
      if (killSet.size > 0 && nums.some((d) => killSet.has(d))) continue

      // 2. 铁卒（必出胆码）：在当前注中包含至少 tiezuMinCount 个不同的铁卒数字
      if (tiezuList.length > 0) {
        const need = Math.min(criteria.tiezuMinCount, tiezuList.length, tier)
        let hitTiezu = 0
        for (const tz of tiezuList) {
          if (nums.includes(tz)) hitTiezu += 1
        }
        if (hitTiezu < need) continue
      }

      // 3. 合分过滤 (sum % 10)
      if (hefenSet.size > 0) {
        const hf = nums.reduce((a, b) => a + b, 0) % 10
        const inHf = hefenSet.has(hf)
        if (criteria.hefenMode === 'keep' && !inHf) continue
        if (criteria.hefenMode === 'exclude' && inHf) continue
      }

      // 4. 重号（双重 / 三重 / 四重）
      if (!checkTriMode(criteria.doubleMode, hasRepeatAtLeast(nums, 2))) continue
      if (tier >= 3 && !checkTriMode(criteria.tripleMode, hasRepeatAtLeast(nums, 3))) continue
      if (tier >= 4 && !checkTriMode(criteria.quadMode, hasRepeatAtLeast(nums, 4))) continue

      // 5. 兄弟连号（二兄弟 / 三兄弟 / 四兄弟）
      if (!checkTriMode(criteria.bro2Mode, hasBrotherRun(nums, 2))) continue
      if (tier >= 3 && !checkTriMode(criteria.bro3Mode, hasBrotherRun(nums, 3))) continue
      if (tier >= 4 && !checkTriMode(criteria.bro4Mode, hasBrotherRun(nums, 4))) continue

      // 6. 对数（05 / 16 / 27 / 38 / 49）
      if (!checkTriMode(criteria.duishuMode, hasDuishu(nums, criteria.duishuPairs))) continue

      // 7. 单双 & 大小
      if (criteria.parityFilter !== 'all') {
        const oddCnt = nums.filter((d) => d % 2 === 1).length
        if (criteria.parityFilter === 'all_odd' && oddCnt !== tier) continue
        if (criteria.parityFilter === 'all_even' && oddCnt !== 0) continue
        if (criteria.parityFilter === 'mixed' && (oddCnt === 0 || oddCnt === tier)) continue
      }
      if (criteria.sizeFilter !== 'all') {
        const bigCnt = nums.filter((d) => d >= 5).length
        if (criteria.sizeFilter === 'all_big' && bigCnt !== tier) continue
        if (criteria.sizeFilter === 'all_small' && bigCnt !== 0) continue
        if (criteria.sizeFilter === 'mixed' && (bigCnt === 0 || bigCnt === tier)) continue
      }

      const pat: [number | null, number | null, number | null, number | null, number | null] = [
        null,
        null,
        null,
        null,
        null,
      ]
      for (let i = 0; i < tpl.indices.length; i += 1) {
        pat[tpl.indices[i]] = nums[i]
      }
      const code5 = pat.map((v) => (v === null ? 'X' : String(v))).join('')
      if (seenCode5.has(code5)) continue
      seenCode5.add(code5)
      totalMatched += 1

      if (matched.length < maxCap) {
        // 用当前算法位概率为该注打分，方便用户一键“按算法评分缩水取前 N 注”
        let probProd = 1
        if (details && details.length === 5) {
          for (let p = 0; p < 5; p += 1) {
            if (pat[p] !== null) probProd *= details[p].probs[pat[p]!] ?? 0.1
          }
        }
        const score = Math.max(40, Math.min(100, Math.round(Math.pow(probProd, 1 / tier) * 650)))
        matched.push({
          tier,
          code4: code5.slice(0, 4),
          code5,
          posLabel: tpl.label,
          pattern: pat,
          score,
          mult: safeMult,
        })
      }
    }
  }

  // 按算法评分从高到低排好，方便优先挑高分注
  matched.sort((a, b) => b.score - a.score || a.code5.localeCompare(b.code5))

  const tags: string[] = [TIER_NAMES[tier]]
  if (criteria.inputMode === 'full_rotate') tags.push(`全转(${criteria.poolDigits || '未填'})`)
  else if (criteria.inputMode === 'pool_box') tags.push(`上奖(${criteria.poolDigits || '全包'})`)
  else tags.push('定位置')
  if (tiezuList.length > 0) tags.push(`铁卒${tiezuList.join('')}(出${criteria.tiezuMinCount})`)
  if (killSet.size > 0) tags.push(`除${[...killSet].join('')}`)
  if (hefenSet.size > 0) tags.push(`${criteria.hefenMode === 'keep' ? '取' : '除'}合分${[...hefenSet].join('')}`)
  if (criteria.doubleMode !== 'off') tags.push(`${criteria.doubleMode === 'keep' ? '取' : '除'}双重`)
  if (criteria.bro2Mode !== 'off') tags.push(`${criteria.bro2Mode === 'keep' ? '取' : '除'}二兄弟`)
  if (criteria.duishuMode !== 'off') tags.push(`${criteria.duishuMode === 'keep' ? '取' : '除'}对数`)

  return {
    lines: matched,
    totalMatched,
    capped: totalMatched > maxCap,
    summaryText: tags.join(' · '),
  }
}
