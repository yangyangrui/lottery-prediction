<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { PLW_POSITIONS } from '@/utils/drawForecast'
import type { ChartBoard, ChartPoint, ChartRuleKind, ChartRuleTrace } from '@/utils/forecastModels'

const props = defineProps<{
  board: ChartBoard
  nextPeriod: string
  /** 画规和别的模型一起选中时，概率表不是画规单独的结果 */
  mixed: boolean
}>()

/** 五种线的固定颜色。顺序红、斜线蓝、对数琥珀、奇偶绿、叠加紫，跨列叠加另用浅蓝 */
const RULE_COLOR: Record<ChartRuleKind, string> = {
  sequence: '#f85149',
  diagonal: '#58a6ff',
  pair: '#f0a500',
  parity: '#3fb950',
  overlay: '#d2a8ff',
  cross: '#79c0ff',
}

const sheetEl = ref<HTMLElement | null>(null)
const centers = ref(new Map<string, { x: number; y: number }>())
const svgWidth = ref(0)
const svgHeight = ref(0)
/** 点中一条规则时只突出它。空表示全部都画 */
const focusedId = ref<string | null>(null)

let resizeObserver: ResizeObserver | null = null

const nextRowIndex = computed(() => props.board.rows.length)

/**
 * 量出每个格子的中心，线才连在数字上。
 * 表格宽度变了就重量，避免线飘到格子外面。
 */
function measureCells() {
  const sheet = sheetEl.value
  if (!sheet) return
  const sheetRect = sheet.getBoundingClientRect()
  const next = new Map<string, { x: number; y: number }>()
  sheet.querySelectorAll<HTMLElement>('[data-chart-cell]').forEach((cell) => {
    const key = cell.dataset.chartCell
    if (!key) return
    const rect = cell.getBoundingClientRect()
    next.set(key, {
      x: rect.left - sheetRect.left + rect.width / 2,
      y: rect.top - sheetRect.top + rect.height / 2,
    })
  })
  centers.value = next
  svgWidth.value = sheet.scrollWidth
  svgHeight.value = sheet.scrollHeight
}

/** 等这一帧的表格排完再量 */
async function measureAfterRender() {
  await nextTick()
  measureCells()
}

/** 格子键。下一期的行号等于历史行数 */
function cellKey(rowIndex: number, positionIndex: number): string {
  return `${rowIndex}-${positionIndex}`
}

/** 折线点都能量到才画。缺一个格子就整段先不画，避免线连到空白处 */
function located(points: readonly ChartPoint[]): { x: number; y: number }[] | null {
  const result: { x: number; y: number }[] = []
  for (const point of points) {
    const center = centers.value.get(cellKey(point.rowIndex, point.positionIndex))
    if (!center) return null
    result.push(center)
  }
  return result
}

/** 折线坐标串 */
function polylinePoints(points: readonly ChartPoint[]): string {
  const spots = located(points)
  if (!spots || spots.length < 2) return ''
  return spots.map((spot) => `${spot.x},${spot.y}`).join(' ')
}

/** 当前这条线要不要淡掉 */
function lineOpacity(rule: ChartRuleTrace): number {
  if (focusedId.value == null || rule.id === focusedId.value) return 1
  return 0.12
}

/** 这一格用哪条线的颜色。选中某一条时，其它线的格子跟着淡 */
function markRule(rowIndex: number, positionIndex: number): ChartRuleTrace | null {
  const hits = props.board.rules.filter((rule) => covers(rule, rowIndex, positionIndex))
  if (hits.length === 0) return null
  if (focusedId.value != null) {
    return hits.find((rule) => rule.id === focusedId.value) ?? hits[0]
  }
  return hits[0]
}

/** 历史格子看标注，下一期格子看这条线落在哪一列 */
function covers(rule: ChartRuleTrace, rowIndex: number, positionIndex: number): boolean {
  if (rowIndex === nextRowIndex.value) return rule.nextPosition === positionIndex
  return rule.marks.some((mark) => mark.rowIndex === rowIndex && mark.positionIndex === positionIndex)
}

/** 格子边框。没有线时不画框 */
function boxStyle(rowIndex: number, positionIndex: number): Record<string, string> {
  const rule = markRule(rowIndex, positionIndex)
  if (!rule) return {}
  const color = RULE_COLOR[rule.kind]
  const dim = focusedId.value != null && rule.id !== focusedId.value
  return {
    borderColor: color,
    color: rowIndex === nextRowIndex.value ? color : 'var(--text)',
    background: `color-mix(in srgb, ${color} ${dim ? 8 : 18}%, var(--surface))`,
    opacity: dim ? '0.45' : '1',
  }
}

/** 落到这一位的标注。奇数五个号收成「奇数」，避免格子里排开 1 3 5 7 9 */
function landingText(digits: readonly number[]): string {
  if (digits.length === 5 && digits.every((digit) => digit % 2 === 1)) return '奇数'
  if (digits.length === 5 && digits.every((digit) => digit % 2 === 0)) return '偶数'
  return digits.join('/')
}

/** 下一期这一位要写出的结果。同一条线只写一次 */
function nextPieces(positionIndex: number): { id: string; text: string; color: string; dim: boolean }[] {
  return props.board.rules
    .filter((rule) => rule.nextPosition === positionIndex)
    .map((rule) => ({
      id: rule.id,
      text: landingText(rule.nextDigits),
      color: RULE_COLOR[rule.kind],
      dim: focusedId.value != null && rule.id !== focusedId.value,
    }))
}

/** 卡片边框跟落到这一位的第一条线同色 */
function cardBorder(positionIndex: number): string {
  const rule = markRule(nextRowIndex.value, positionIndex)
  if (!rule || (focusedId.value != null && rule.id !== focusedId.value)) return 'var(--border)'
  return RULE_COLOR[rule.kind]
}

/** 上方卡片的大字 */
function cardValue(positionIndex: number): string {
  const pieces = nextPieces(positionIndex).filter((piece) => !piece.dim)
  if (pieces.length === 0) return '—'
  return pieces.map((piece) => piece.text).join(' · ')
}

/** 上方卡片的说明。没有线就写明没连上 */
function cardNote(positionIndex: number): string {
  const notes = props.board.rules
    .filter((rule) => rule.nextPosition === positionIndex)
    .filter((rule) => focusedId.value == null || rule.id === focusedId.value)
    .map((rule) => `${rule.name} ${rule.note}`)
  if (notes.length === 0) return '没有连满 3 期'
  return notes.join('；')
}

/** 线旁的短标注，放在最后一段的中点，重叠时往上错开 */
const lineLabels = computed(() => {
  const placed: { x: number; y: number }[] = []
  const labels: { id: string; text: string; x: number; y: number; color: string; opacity: number }[] = []
  for (const rule of props.board.rules) {
    const spots = located(rule.points)
    if (!spots || spots.length < 2) continue
    const end = spots[spots.length - 1]
    const before = spots[spots.length - 2]
    let x = (before.x + end.x) / 2 + 8
    let y = (before.y + end.y) / 2 - 10
    for (const other of placed) {
      if (Math.hypot(other.x - x, other.y - y) < 36) y -= 16
    }
    placed.push({ x, y })
    labels.push({
      id: rule.id,
      text: `${rule.name} ${rule.note}`,
      x,
      y,
      color: RULE_COLOR[rule.kind],
      opacity: lineOpacity(rule),
    })
  }
  return labels
})

/** 再下一期只留空行，不往下连。期号按数字加 1 */
function laterPeriod(period: string): string {
  if (!/^\d+$/.test(period)) return '再下一期'
  return String(BigInt(period) + 1n)
}

/** 点同一条再点一次，回到全部都看 */
function toggleRule(ruleId: string) {
  focusedId.value = focusedId.value === ruleId ? null : ruleId
}

/** 格子悬停时列出经过它的规则 */
function cellTitle(rowIndex: number, positionIndex: number): string {
  const notes = props.board.rules
    .filter((rule) => covers(rule, rowIndex, positionIndex))
    .map((rule) => `${rule.name} ${rule.note}`)
  return notes.join('；')
}

watch(
  () => props.board,
  () => {
    focusedId.value = null
    void measureAfterRender()
  },
)

onMounted(() => {
  void measureAfterRender()
  if (sheetEl.value) {
    resizeObserver = new ResizeObserver(() => measureCells())
    resizeObserver.observe(sheetEl.value)
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <section class="chart-board">
    <div class="section-head">
      <span class="section-title">画规连线</span>
      <span class="section-rule" />
    </div>
    <p class="chart-meta">
      下一期 {{ nextPeriod || '—' }} · 最近 {{ board.rows.length }} 期
      <span v-if="mixed">· 连线只按画规，下面的概率表仍是当前选中的模型一起算</span>
    </p>

    <div class="chart-cards">
      <article
        v-for="(name, positionIndex) in PLW_POSITIONS"
        :key="name"
        class="chart-card"
        :style="{ borderColor: cardBorder(positionIndex) }"
      >
        <span class="card-name">{{ name }}</span>
        <strong class="card-value">{{ cardValue(positionIndex) }}</strong>
        <span class="card-note">{{ cardNote(positionIndex) }}</span>
      </article>
    </div>

    <div v-if="board.rules.length > 0" class="rule-list">
      <button type="button" class="chip-btn" :class="{ 'is-on': focusedId == null }" @click="focusedId = null">
        全部 {{ board.rules.length }} 条
      </button>
      <button
        v-for="rule in board.rules"
        :key="rule.id"
        type="button"
        class="chip-btn"
        :class="{ 'is-on': focusedId === rule.id }"
        :style="{ '--c': RULE_COLOR[rule.kind] }"
        @click="toggleRule(rule.id)"
      >
        <i class="swatch" :style="{ background: RULE_COLOR[rule.kind] }" />
        {{ rule.name }} {{ rule.note }} → {{ PLW_POSITIONS[rule.nextPosition] }} {{ landingText(rule.nextDigits) }}
      </button>
    </div>
    <p v-else class="chart-meta">最近这 12 期没有连满 3 期的线，下一位仍按 10% 算。</p>

    <div class="chart-scroll">
      <div ref="sheetEl" class="chart-sheet">
        <svg v-if="svgWidth > 0" class="chart-svg" :width="svgWidth" :height="svgHeight">
          <template v-for="rule in board.rules" :key="rule.id">
            <polyline
              :points="polylinePoints(rule.points)"
              fill="none"
              :stroke="RULE_COLOR[rule.kind]"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              :stroke-dasharray="rule.dashed ? '6 4' : undefined"
              :opacity="lineOpacity(rule)"
            />
            <polyline
              v-for="(guide, guideIndex) in rule.guides"
              :key="`${rule.id}-guide-${guideIndex}`"
              :points="polylinePoints(guide)"
              fill="none"
              :stroke="RULE_COLOR[rule.kind]"
              stroke-width="1.5"
              stroke-linecap="round"
              :stroke-dasharray="rule.dashed ? '6 4' : undefined"
              :opacity="lineOpacity(rule) * 0.85"
            />
          </template>
        </svg>

        <table class="chart-table">
          <thead>
            <tr>
              <th>期号</th>
              <th>和</th>
              <th v-for="name in PLW_POSITIONS" :key="name" :class="{ 'ge-col': name === '个' }">{{ name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in board.rows" :key="`${row.period}-${rowIndex}`">
              <td class="period">{{ row.period || '—' }}</td>
              <td class="sum">{{ row.sum }}</td>
              <td
                v-for="(digit, positionIndex) in row.digits"
                :key="positionIndex"
                class="digit-cell"
                :class="{ 'ge-col': positionIndex === 4 }"
                :data-chart-cell="cellKey(rowIndex, positionIndex)"
                :title="cellTitle(rowIndex, positionIndex)"
              >
                <span class="digit-box" :style="boxStyle(rowIndex, positionIndex)">{{ digit }}</span>
              </td>
            </tr>
            <tr class="next-row">
              <td class="period">{{ nextPeriod || '下一期' }}</td>
              <td class="sum">—</td>
              <td
                v-for="(name, positionIndex) in PLW_POSITIONS"
                :key="name"
                class="digit-cell"
                :class="{ 'ge-col': positionIndex === 4 }"
                :data-chart-cell="cellKey(nextRowIndex, positionIndex)"
                :title="cellTitle(nextRowIndex, positionIndex)"
              >
                <span class="digit-box next-box" :style="boxStyle(nextRowIndex, positionIndex)">
                  <template v-if="nextPieces(positionIndex).length === 0">?</template>
                  <template v-else>
                    <template v-for="(piece, pieceIndex) in nextPieces(positionIndex)" :key="piece.id">
                      <span v-if="pieceIndex > 0" class="next-dot">·</span>
                      <span class="next-piece" :style="{ color: piece.color, opacity: piece.dim ? 0.35 : 1 }">
                        {{ piece.text }}
                      </span>
                    </template>
                  </template>
                </span>
              </td>
            </tr>
            <tr class="later-row">
              <td class="period">{{ laterPeriod(nextPeriod) }}</td>
              <td class="sum">—</td>
              <td v-for="name in PLW_POSITIONS" :key="name" class="digit-cell" :class="{ 'ge-col': name === '个' }">
                <span class="digit-box quiet">?</span>
              </td>
            </tr>
          </tbody>
        </table>

        <span
          v-for="label in lineLabels"
          :key="label.id"
          class="line-label"
          :style="{ left: `${label.x}px`, top: `${label.y}px`, color: label.color, borderColor: label.color, opacity: label.opacity }"
        >
          {{ label.text }}
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.chart-board {
  margin-top: 14px;
}

.chart-meta {
  margin: 6px 0 0;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.chart-cards {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.chart-card {
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
}

.card-name,
.card-note {
  display: block;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.4;
}

.card-value {
  display: block;
  margin: 2px 0;
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.rule-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.swatch {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 2px;
}

.chart-scroll {
  overflow-x: auto;
  margin-top: 10px;
}

.chart-sheet {
  position: relative;
  min-width: 720px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
}

.chart-svg {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 0;
  pointer-events: none;
}

.chart-table {
  position: relative;
  z-index: 1;
  width: 100%;
  border-collapse: collapse;
  font-family: var(--font-mono);
  font-size: 13px;
}

.chart-table th,
.chart-table td {
  height: 38px;
  padding: 0 6px;
  text-align: center;
  background: transparent;
  border-bottom: 1px solid var(--border-subtle);
}

.chart-table th {
  color: var(--text-faint);
  font-size: 12px;
  font-weight: 600;
}

.period {
  width: 88px;
  color: var(--text-secondary);
  text-align: left;
}

.sum {
  width: 48px;
  color: var(--text-muted);
}

.digit-cell {
  width: 14%;
}

.ge-col {
  box-shadow: inset 2px 0 0 color-mix(in srgb, var(--danger) 55%, transparent);
}

.digit-box {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 28px;
  min-height: 26px;
  padding: 0 6px;
  border: 2px solid transparent;
  border-radius: 4px;
  background: var(--surface);
}

.next-row .period {
  color: var(--danger);
}

.next-piece,
.next-dot {
  font-weight: 600;
}

.next-dot {
  color: var(--text-faint);
}

.later-row {
  color: var(--text-faint);
}

.quiet {
  color: var(--text-faint);
}

.line-label {
  position: absolute;
  z-index: 2;
  padding: 0 4px;
  border: 1px solid;
  border-radius: 3px;
  background: var(--surface);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 16px;
  white-space: nowrap;
  pointer-events: none;
  transform: translate(0, -50%);
}

@media (max-width: 900px) {
  .chart-cards {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
