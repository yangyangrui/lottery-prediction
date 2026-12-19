import type { PlwRecord } from '@/api/history'
import { FIVE_POSITIONS, type PositionedBetLine } from '@/utils/fourDigitEngine'

export interface RulerCellCoord {
  /** 在当前页表格 lines 中的行下标（0..N-1 为已开期，N 为底部待开行） */
  rowIdx: number
  /** 号码列下标 0..4 (万/千/百/十/个) */
  colIdx: number
  period: string
  digit: number
  isTarget?: boolean
}

export interface RulerSegment {
  fromRow: number
  fromCol: number
  toRow: number
  toCol: number
  dashed?: boolean
}

export interface DiscoveredRulerPattern {
  id: string
  kind: 'straight' | 'duishu' | 'step' | 'triangle' | 'mirror'
  kindLabel: string
  color: string
  targetCol: 0 | 1 | 2 | 3
  targetPosName: string
  predictedDigit: number
  /** 规律连贯步数（越长置信度越高） */
  chainLength: number
  confidence: number
  formulaText: string
  cells: RulerCellCoord[]
  segments: RulerSegment[]
}

export interface AutoRulerRecommendation {
  targetPeriod: string
  patterns: DiscoveredRulerPattern[]
  /** 前四位（万/千/百/十）各自推算出的候选数字（按共振度排序，每位置 1~3 码） */
  posPicks: [number[], number[], number[], number[]]
  /** 多条规线共同指向的画规铁卒（1~2 个数字） */
  tiezuDigits: number[]
  /** 画规心水配数池（4~6 个数字，方便一键送入快选全转/上奖） */
  poolDigits: number[]
  /** 自动组合出的 16 注画规推荐单（二字定8注 + 三字定6注 + 四字定2注） */
  recommendedLines: PositionedBetLine[]
}

const PATTERN_COLORS: Record<DiscoveredRulerPattern['kind'], string> = {
  straight: '#f59e0b', // 金色：等距同数直落规
  step: '#38bdf8', // 蓝色：等差斜连梯规
  duishu: '#a78bfa', // 紫色：对数(+5)传递规
  triangle: '#10b981', // 绿色：两数合分三角规
  mirror: '#f43f5e', // 玫红：对称折返镜像规
}

/**
 * 大公鸡自动找规算法：
 * 在按时间正序排列的当页历史记录（chronoRecords，旧->新）中，搜索刚好落点在下一期（rowIdx = N）前四位的几何规线
 */
export function discoverRulerPatterns(
  chronoRecords: readonly PlwRecord[],
  targetPeriod: string,
): AutoRulerRecommendation {
  const N = chronoRecords.length
  if (N < 8) {
    return {
      targetPeriod,
      patterns: [],
      posPicks: [[], [], [], []],
      tiezuDigits: [],
      poolDigits: [],
      recommendedLines: [],
    }
  }

  const found: DiscoveredRulerPattern[] = []
  const dedupTarget = new Set<string>()

  // 1. 等步射线规（含：四期框直落 dt=4、隔期规 dt=2、连期斜连 dt=1、三期规 dt=3）
  for (const dt of [4, 1, 2, 3]) {
    for (const targetCol of [0, 1, 2, 3] as const) {
      for (const dc of [0, 1, -1]) {
        // 收集向前回溯的点 (k = 1, 2, 3, 4)
        const chain: Array<{ rowIdx: number; colIdx: number; digit: number; period: string }> = []
        for (let k = 1; k <= 4; k += 1) {
          const r = N - k * dt
          const c = targetCol - k * dc
          if (r < 0 || c < 0 || c > 4) break
          chain.push({
            rowIdx: r,
            colIdx: c,
            digit: chronoRecords[r].digits[c],
            period: chronoRecords[r].period,
          })
        }
        if (chain.length < 3) continue
        // chain[0] 是最近点 (N - dt)，chain[2] 是较早点 (N - 3*dt)
        const pts3 = [chain[2], chain[1], chain[0]]
        const d0 = pts3[0].digit
        const d1 = pts3[1].digit
        const d2 = pts3[2].digit
        const step1 = (d1 - d0 + 10) % 10
        const step2 = (d2 - d1 + 10) % 10
        if (step1 !== step2) continue

        // 只保留经典有意义的步差：0(同码直落)、5(对数交替)、1(+1递增)、9(-1递减)
        if (step1 !== 0 && step1 !== 5 && step1 !== 1 && step1 !== 9) continue

        // 检查第 4 个历史点是否也吻合（4连大规！）
        let usePts = pts3
        if (chain.length >= 4) {
          const dPrev = chain[3].digit
          if ((d0 - dPrev + 10) % 10 === step1) {
            usePts = [chain[3], chain[2], chain[1], chain[0]]
          }
        }

        const pred = (d2 + step1) % 10
        const kind: DiscoveredRulerPattern['kind'] =
          step1 === 0 ? 'straight' : step1 === 5 ? 'duishu' : 'step'
        const dtTag = dt === 4 ? '四期框' : dt === 1 ? '连期' : `隔${dt - 1}期`
        const kindLabel =
          kind === 'straight'
            ? `${dtTag}同码规`
            : kind === 'duishu'
              ? `${dtTag}对数规`
              : `${dtTag}${step1 === 1 ? '顺连' : '逆连'}规`

        const sig = `${kind}|${targetCol}|${pred}|${dt}|${dc}`
        if (dedupTarget.has(sig)) continue
        dedupTarget.add(sig)

        const targetCell: RulerCellCoord = {
          rowIdx: N,
          colIdx: targetCol,
          period: targetPeriod,
          digit: pred,
          isTarget: true,
        }
        const allCells: RulerCellCoord[] = [...usePts, targetCell]
        const segments: RulerSegment[] = []
        for (let i = 0; i < allCells.length - 1; i += 1) {
          segments.push({
            fromRow: allCells[i].rowIdx,
            fromCol: allCells[i].colIdx,
            toRow: allCells[i + 1].rowIdx,
            toCol: allCells[i + 1].colIdx,
            dashed: i === allCells.length - 2,
          })
        }

        const seqStr = usePts.map((p) => `${p.period.slice(-3)}(${p.digit})`).join('→')
        const conf =
          76 +
          (usePts.length >= 4 ? 14 : 0) +
          (dt === 4 || dt === 1 ? 5 : 2) +
          (step1 === 0 ? 3 : 0)

        found.push({
          id: `rp_${found.length + 1}`,
          kind,
          kindLabel,
          color: PATTERN_COLORS[kind],
          targetCol,
          targetPosName: FIVE_POSITIONS[targetCol],
          predictedDigit: pred,
          chainLength: usePts.length,
          confidence: Math.min(98, conf),
          formulaText: `${FIVE_POSITIONS[targetCol]}位 · ${seqStr} ⇒ 推 ${pred}`,
          cells: allCells,
          segments,
        })
      }
    }
  }

  // 2. 大公鸡两数合分三角规：(上步cA + 上步cB) % 10 === 本步targetCol（连续 3 次成立）
  for (const dt of [1, 4, 2]) {
    if (N < 4 * dt) continue
    for (const targetCol of [0, 1, 2, 3] as const) {
      for (let cA = 0; cA < 4; cA += 1) {
        for (let cB = cA + 1; cB <= 4; cB += 1) {
          // 验证历史连续 3 步：r = N - 3*dt -> N - 2*dt, N - 2*dt -> N - dt
          // 检验 step k in [3, 2, 1]: (digits[N-(k+1)*dt][cA] + digits[N-(k+1)*dt][cB]) % 10 === digits[N-k*dt][targetCol]
          let matchSum = true
          for (const k of [3, 2, 1]) {
            const rSrc = N - (k + 1) * dt
            const rDst = N - k * dt
            if (rSrc < 0) {
              matchSum = false
              break
            }
            const sumMod = (chronoRecords[rSrc].digits[cA] + chronoRecords[rSrc].digits[cB]) % 10
            if (sumMod !== chronoRecords[rDst].digits[targetCol]) {
              matchSum = false
              break
            }
          }
          if (!matchSum) continue

          const rLast = N - dt
          const aVal = chronoRecords[rLast].digits[cA]
          const bVal = chronoRecords[rLast].digits[cB]
          const pred = (aVal + bVal) % 10
          const sig = `tri|${targetCol}|${pred}`
          if (dedupTarget.has(sig)) continue
          dedupTarget.add(sig)

          const cells: RulerCellCoord[] = []
          const segments: RulerSegment[] = []
          for (const k of [2, 1, 0]) {
            const rSrc = N - (k + 1) * dt
            const rDst = N - k * dt
            const isLast = k === 0
            cells.push(
              {
                rowIdx: rSrc,
                colIdx: cA,
                period: chronoRecords[rSrc].period,
                digit: chronoRecords[rSrc].digits[cA],
              },
              {
                rowIdx: rSrc,
                colIdx: cB,
                period: chronoRecords[rSrc].period,
                digit: chronoRecords[rSrc].digits[cB],
              },
              {
                rowIdx: rDst,
                colIdx: targetCol,
                period: isLast ? targetPeriod : chronoRecords[rDst].period,
                digit: isLast ? pred : chronoRecords[rDst].digits[targetCol],
                isTarget: isLast,
              },
            )
            segments.push(
              { fromRow: rSrc, fromCol: cA, toRow: rDst, toCol: targetCol, dashed: isLast },
              { fromRow: rSrc, fromCol: cB, toRow: rDst, toCol: targetCol, dashed: isLast },
            )
          }

          found.push({
            id: `rp_tri_${found.length + 1}`,
            kind: 'triangle',
            kindLabel: dt === 4 ? '四期合分三角规' : '两数合分规',
            color: PATTERN_COLORS.triangle,
            targetCol,
            targetPosName: FIVE_POSITIONS[targetCol],
            predictedDigit: pred,
            chainLength: 3,
            confidence: 92,
            formulaText: `${FIVE_POSITIONS[cA]}+${FIVE_POSITIONS[cB]}合尾→${FIVE_POSITIONS[targetCol]}位（连准3步）：${aVal}+${bVal} ⇒ 推 ${pred}`,
            cells,
            segments,
          })
        }
      }
    }
  }

  // 3. 同列镜像对称规（A - B - C - B => A，如 8 - 3 - 6 - 3 => 8）
  for (const dt of [1, 2]) {
    if (N < 4 * dt) continue
    for (const targetCol of [0, 1, 2, 3] as const) {
      const r0 = N - 4 * dt
      const r1 = N - 3 * dt
      const r2 = N - 2 * dt
      const r3 = N - 1 * dt
      const a = chronoRecords[r0].digits[targetCol]
      const b1 = chronoRecords[r1].digits[targetCol]
      const c = chronoRecords[r2].digits[targetCol]
      const b2 = chronoRecords[r3].digits[targetCol]
      if (b1 === b2 && a !== b1 && c !== b1) {
        const pred = a
        const sig = `mir|${targetCol}|${pred}`
        if (dedupTarget.has(sig)) continue
        dedupTarget.add(sig)

        const cells: RulerCellCoord[] = [r0, r1, r2, r3].map((r) => ({
          rowIdx: r,
          colIdx: targetCol,
          period: chronoRecords[r].period,
          digit: chronoRecords[r].digits[targetCol],
        }))
        cells.push({
          rowIdx: N,
          colIdx: targetCol,
          period: targetPeriod,
          digit: pred,
          isTarget: true,
        })
        const segments: RulerSegment[] = []
        for (let i = 0; i < cells.length - 1; i += 1) {
          segments.push({
            fromRow: cells[i].rowIdx,
            fromCol: targetCol,
            toRow: cells[i + 1].rowIdx,
            toCol: targetCol,
            dashed: i === cells.length - 2,
          })
        }
        found.push({
          id: `rp_mir_${found.length + 1}`,
          kind: 'mirror',
          kindLabel: '对称折返规',
          color: PATTERN_COLORS.mirror,
          targetCol,
          targetPosName: FIVE_POSITIONS[targetCol],
          predictedDigit: pred,
          chainLength: 4,
          confidence: 83,
          formulaText: `${FIVE_POSITIONS[targetCol]}位镜像 ${a}→${b1}→${c}→${b2} ⇒ 对称回 ${pred}`,
          cells,
          segments,
        })
      }
    }
  }

  // 按置信度排序，并确保前四位尽量都有代表规线入选 Top 8
  found.sort((a, b) => b.confidence - a.confidence || b.chainLength - a.chainLength)
  const topPatterns: DiscoveredRulerPattern[] = []
  const perColCount = [0, 0, 0, 0]
  for (const p of found) {
    if (topPatterns.length >= 8) break
    if (perColCount[p.targetCol] >= 3) continue
    perColCount[p.targetCol] += 1
    topPatterns.push(p)
  }

  // 汇总每个位置的画规推算数字（按共振票数+置信度排序）
  const posVotes: Array<Map<number, number>> = [new Map(), new Map(), new Map(), new Map()]
  const globalVotes = new Map<number, number>()

  for (const p of found) {
    const w = p.confidence
    posVotes[p.targetCol].set(p.predictedDigit, (posVotes[p.targetCol].get(p.predictedDigit) ?? 0) + w)
    globalVotes.set(p.predictedDigit, (globalVotes.get(p.predictedDigit) ?? 0) + w)
  }

  // 若某一位恰好没有严格3连几何规，用最近两期同位邻号/重号温和兜底 2 码，保证 4 个位置都有推荐号可组单
  const lastDigits = chronoRecords[N - 1].digits
  const posPicks: [number[], number[], number[], number[]] = [[], [], [], []]
  for (let col = 0; col < 4; col += 1) {
    const sorted = [...posVotes[col].entries()]
      .sort((a, b) => b[1] - a[1])
      .map((e) => e[0])
      .slice(0, 3)
    if (sorted.length === 0) {
      const base = lastDigits[col]
      sorted.push((base + 1) % 10, (base + 5) % 10)
    } else if (sorted.length === 1) {
      const d = sorted[0]
      sorted.push((d + 5) % 10)
    }
    posPicks[col] = sorted
    for (const d of sorted) {
      if (!globalVotes.has(d)) globalVotes.set(d, 30)
    }
  }

  const rankedGlobal = [...globalVotes.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0])
  const tiezuDigits = rankedGlobal.slice(0, 2)
  const poolDigits = rankedGlobal.slice(0, 6)

  // 生成 16 注画规精选单：二字定 8 注 + 三字定 6 注 + 四字定 2 注
  const recommendedLines: PositionedBetLine[] = []
  const seen = new Set<string>()

  const pushLine = (tier: 2 | 3 | 4, pat4: [number | null, number | null, number | null, number | null], score: number) => {
    const pat: [number | null, number | null, number | null, number | null, number | null] = [
      pat4[0],
      pat4[1],
      pat4[2],
      pat4[3],
      null,
    ]
    const code5 = pat.map((v) => (v === null ? 'X' : String(v))).join('')
    if (seen.has(code5)) return false
    seen.add(code5)
    const idxs = [0, 1, 2, 3].filter((i) => pat4[i] !== null)
    recommendedLines.push({
      tier,
      code4: code5.slice(0, 4),
      code5,
      posLabel: `${idxs.map((i) => FIVE_POSITIONS[i]).join('')}定`,
      pattern: pat,
      score,
      mult: 1,
    })
    return true
  }

  // 二字定 8 注（覆盖 6 种二字定位模板）
  const tpls2: Array<[number, number]> = [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ]
  let c2 = 0
  for (let round = 0; round < 3 && c2 < 8; round += 1) {
    for (const [pA, pB] of tpls2) {
      if (c2 >= 8) break
      const dA = posPicks[pA][round % posPicks[pA].length]
      const dB = posPicks[pB][Math.floor(round / 2) % posPicks[pB].length]
      const pat4: [number | null, number | null, number | null, number | null] = [null, null, null, null]
      pat4[pA] = dA
      pat4[pB] = dB
      if (pushLine(2, pat4, 95 - c2 * 2)) c2 += 1
    }
  }

  // 三字定 6 注（覆盖 4 种三字定位模板）
  const tpls3: Array<[number, number, number]> = [
    [0, 1, 2],
    [0, 1, 3],
    [0, 2, 3],
    [1, 2, 3],
  ]
  let c3 = 0
  for (let round = 0; round < 3 && c3 < 6; round += 1) {
    for (const [pA, pB, pC] of tpls3) {
      if (c3 >= 6) break
      const pat4: [number | null, number | null, number | null, number | null] = [null, null, null, null]
      pat4[pA] = posPicks[pA][round % posPicks[pA].length]
      pat4[pB] = posPicks[pB][0]
      pat4[pC] = posPicks[pC][Math.min(1, round) % posPicks[pC].length]
      if (pushLine(3, pat4, 92 - c3 * 2)) c3 += 1
    }
  }

  // 四字定 2 注（各位置首选与次选主组合）
  pushLine(4, [posPicks[0][0], posPicks[1][0], posPicks[2][0], posPicks[3][0]], 96)
  pushLine(
    4,
    [
      posPicks[0][posPicks[0].length > 1 ? 1 : 0],
      posPicks[1][0],
      posPicks[2][posPicks[2].length > 1 ? 1 : 0],
      posPicks[3][0],
    ],
    90,
  )

  return {
    targetPeriod,
    patterns: topPatterns,
    posPicks,
    tiezuDigits,
    poolDigits,
    recommendedLines,
  }
}
