<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import { useDrawPage } from '@/composables/useDrawPage'
import type { PlwRecord } from '@/api/history'

/** 开奖列，从左到右 */
const POSITIONS = ['万', '千', '百', '十', '个'] as const

/** 每 4 期画一条重分隔线 */
const GROUP_SIZE = 4

/** 最新一期下面只留 1 个空白待开期 */
const BLANK_PERIODS = 1

/** 周一到周日的短标签 */
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'] as const

type RulerTool = 'view' | 'line' | 'pen' | 'circle' | 'highlight'

interface RulerLine {
  id: string
  type: 'line'
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  width: number
}

interface RulerPath {
  id: string
  type: 'pen'
  points: string
  color: string
  width: number
}

type RulerShape = RulerLine | RulerPath

interface SheetLine {
  key: string
  period: string
  date: string
  sum: string
  numbers: string[]
  blank: boolean
  groupEnd: boolean
}

const COLORS = [
  { id: 'red', hex: '#ef4444', label: '红' },
  { id: 'gold', hex: '#f59e0b', label: '金' },
  { id: 'blue', hex: '#38bdf8', label: '蓝' },
  { id: 'green', hex: '#10b981', label: '绿' },
] as const

const STORAGE_PREFIX = 'plw_dagongji_ruler_v1_'

const listRef = ref<HTMLElement | null>(null)
const canvasInnerRef = ref<HTMLElement | null>(null)

const tool = ref<RulerTool>('view')
const activeColor = ref<string>('#ef4444')
const strokeWidth = ref<number>(2.5)
const shapes = ref<RulerShape[]>([])
const cellMarks = ref<Record<string, { circle?: string; highlight?: string }>>({})
const draftLine = ref<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
const draftPenPoints = ref<Array<{ x: number; y: number }>>([])
const isDrawing = ref(false)
const canvasSize = ref({ w: 800, h: 1600 })

const {
  pageIndex,
  records,
  totalPages,
  totalCount,
  latest,
  loading,
  failed,
  failureText,
  goPage,
  refresh,
} = useDrawPage()

const hasPrev = computed(() => pageIndex.value > 1)
const hasNext = computed(() => pageIndex.value < totalPages.value)

function storageKey(idx: number) {
  return `${STORAGE_PREFIX}p${idx}`
}

function loadPageDrawings(idx: number) {
  try {
    const raw = localStorage.getItem(storageKey(idx))
    if (!raw) {
      shapes.value = []
      cellMarks.value = {}
      return
    }
    const parsed = JSON.parse(raw)
    shapes.value = Array.isArray(parsed.shapes) ? parsed.shapes : []
    cellMarks.value = parsed.cellMarks && typeof parsed.cellMarks === 'object' ? parsed.cellMarks : {}
  } catch {
    shapes.value = []
    cellMarks.value = {}
  }
}

function savePageDrawings() {
  try {
    localStorage.setItem(
      storageKey(pageIndex.value),
      JSON.stringify({ shapes: shapes.value, cellMarks: cellMarks.value }),
    )
  } catch {
    // ignore
  }
}

watch(pageIndex, (idx) => {
  loadPageDrawings(idx)
})

const lines = computed(() => {
  const source = [...records.value].reverse()
  const real = source.map((record, index) => toRealLine(record, index, source.length))
  if (pageIndex.value !== 1) return real
  return real.concat(blankLines(source.at(-1) ?? null))
})

function drawDateLabel(raw: string): string {
  const matched = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw)
  if (!matched) return raw
  const year = Number(matched[1])
  const month = Number(matched[2])
  const day = Number(matched[3])
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return raw
  return `${month}/${day} ${WEEKDAY_LABELS[date.getDay()]}`
}

function nextWhen(record: PlwRecord): string {
  const matched = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(record.nextOpenTime)
  if (matched) return `${Number(matched[2])}/${Number(matched[3])} ${matched[4]}:${matched[5]}`
  return drawDateLabel(record.day)
}

function positionSum(digits: readonly number[]): number {
  return digits[0] + digits[1] + digits[2] + digits[3]
}

function nextPeriod(period: string, offset: number): string {
  if (!/^\d+$/.test(period)) return ''
  return String(BigInt(period) + BigInt(offset))
}

function toRealLine(record: PlwRecord, index: number, total: number): SheetLine {
  const distanceFromLatest = total - 1 - index
  return {
    key: record.period || `row-${index}`,
    period: record.period || '—',
    date: drawDateLabel(record.day),
    sum: String(positionSum(record.digits)),
    numbers: record.digits.map((digit) => String(digit)),
    blank: false,
    groupEnd: distanceFromLatest > 0 && distanceFromLatest % GROUP_SIZE === 0,
  }
}

function blankLines(last: PlwRecord | null): SheetLine[] {
  const blanks: SheetLine[] = []
  for (let offset = 1; offset <= BLANK_PERIODS; offset += 1) {
    const period = last ? nextPeriod(last.period, offset) : ''
    blanks.push({
      key: `blank-${offset}`,
      period: offset === 1 && last?.nextPeriod ? last.nextPeriod : period,
      date: '待开',
      sum: '—',
      numbers: ['?', '?', '?', '?', '?'],
      blank: true,
      groupEnd: false,
    })
  }
  return blanks
}

function syncCanvasSize() {
  const el = canvasInnerRef.value
  if (!el) return
  canvasSize.value = {
    w: Math.max(1, el.scrollWidth || el.clientWidth),
    h: Math.max(1, el.scrollHeight || el.clientHeight),
  }
}

function getRelPoint(event: PointerEvent): { x: number; y: number } {
  const el = canvasInnerRef.value
  if (!el) return { x: 0, y: 0 }
  const rect = el.getBoundingClientRect()
  return {
    x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
    y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
  }
}

function onPointerDown(event: PointerEvent) {
  if (tool.value !== 'line' && tool.value !== 'pen') return
  syncCanvasSize()
  const pt = getRelPoint(event)
  isDrawing.value = true
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
  if (tool.value === 'line') {
    draftLine.value = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y }
  } else {
    draftPenPoints.value = [pt]
  }
}

function onPointerMove(event: PointerEvent) {
  if (!isDrawing.value) return
  const pt = getRelPoint(event)
  if (tool.value === 'line' && draftLine.value) {
    draftLine.value = { ...draftLine.value, x2: pt.x, y2: pt.y }
  } else if (tool.value === 'pen') {
    draftPenPoints.value = [...draftPenPoints.value, pt]
  }
}

function onPointerUp() {
  if (!isDrawing.value) return
  isDrawing.value = false
  if (tool.value === 'line' && draftLine.value) {
    const l = draftLine.value
    const dist = Math.hypot(l.x2 - l.x1, l.y2 - l.y1)
    if (dist > 6) {
      shapes.value = [
        ...shapes.value,
        {
          id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          type: 'line',
          x1: Number(l.x1.toFixed(1)),
          y1: Number(l.y1.toFixed(1)),
          x2: Number(l.x2.toFixed(1)),
          y2: Number(l.y2.toFixed(1)),
          color: activeColor.value,
          width: strokeWidth.value,
        },
      ]
      savePageDrawings()
    }
    draftLine.value = null
  } else if (tool.value === 'pen' && draftPenPoints.value.length > 1) {
    const ptsStr = draftPenPoints.value.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    shapes.value = [
      ...shapes.value,
      {
        id: `pn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'pen',
        points: ptsStr,
        color: activeColor.value,
        width: strokeWidth.value,
      },
    ]
    savePageDrawings()
    draftPenPoints.value = []
  }
}

function onCellClick(periodKey: string, posIdx: number) {
  if (tool.value !== 'circle' && tool.value !== 'highlight') return
  const cellKey = `${periodKey}_${posIdx}`
  const curr = cellMarks.value[cellKey] ?? {}
  const next = { ...cellMarks.value }
  if (tool.value === 'circle') {
    if (curr.circle === activeColor.value) {
      const updated = { ...curr }
      delete updated.circle
      if (!updated.highlight) delete next[cellKey]
      else next[cellKey] = updated
    } else {
      next[cellKey] = { ...curr, circle: activeColor.value }
    }
  } else {
    if (curr.highlight === activeColor.value) {
      const updated = { ...curr }
      delete updated.highlight
      if (!updated.circle) delete next[cellKey]
      else next[cellKey] = updated
    } else {
      next[cellKey] = { ...curr, highlight: activeColor.value }
    }
  }
  cellMarks.value = next
  savePageDrawings()
}

function undoLast() {
  if (shapes.value.length === 0) return
  shapes.value = shapes.value.slice(0, -1)
  savePageDrawings()
}

function clearDrawings() {
  shapes.value = []
  cellMarks.value = {}
  savePageDrawings()
}

const draftPenString = computed(() =>
  draftPenPoints.value.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
)

async function scrollToLatest() {
  await nextTick()
  syncCanvasSize()
  const list = listRef.value
  if (!list) return
  list.scrollTop = list.scrollHeight
}

watch(lines, () => {
  void scrollToLatest()
})

onMounted(() => {
  loadPageDrawings(pageIndex.value)
  void scrollToLatest()
})
</script>

<template>
  <div class="draw-page">
    <!-- 顶部最新开奖 + 大公鸡画规工具条 -->
    <header class="top-wrap">
      <div v-if="latest" class="latest-row">
        <div class="latest-main">
          <span class="latest-period mono">第 {{ latest.period }} 期</span>
          <span class="latest-balls">
            <i v-for="(digit, index) in latest.digits" :key="`${latest.period}-${index}`">{{ digit }}</i>
          </span>
        </div>
        <p class="latest-next mono">下一期 {{ latest.nextPeriod || '—' }} · {{ nextWhen(latest) }}</p>
      </div>

      <!-- 大公鸡排列五画规工具条 -->
      <div class="ruler-bar">
        <div class="tool-group">
          <span class="bar-lbl">画规工具</span>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'view' }" @click="tool = 'view'">浏览</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'line' }" @click="tool = 'line'">╱ 直线</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'pen' }" @click="tool = 'pen'">✎ 画笔</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'circle' }" @click="tool = 'circle'">◯ 圈号</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'highlight' }" @click="tool = 'highlight'">▦ 高亮格</button>
        </div>

        <div class="tool-group">
          <button
            v-for="c in COLORS"
            :key="c.id"
            type="button"
            class="c-swatch"
            :class="{ 'is-on': activeColor === c.hex }"
            :style="{ background: c.hex }"
            :title="c.label"
            @click="activeColor = c.hex"
          />
          <button type="button" class="r-btn" :class="{ 'is-on': strokeWidth === 2.5 }" @click="strokeWidth = 2.5">细</button>
          <button type="button" class="r-btn" :class="{ 'is-on': strokeWidth === 4.5 }" @click="strokeWidth = 4.5">粗</button>
          <button type="button" class="r-btn" :disabled="shapes.length === 0" @click="undoLast">↶ 撤销</button>
          <button type="button" class="r-btn danger" @click="clearDrawings">清空画规</button>
        </div>
      </div>
    </header>

    <p v-if="failed && records.length > 0" class="warn">
      {{ failureText }}
      <button type="button" class="chip-btn" @click="refresh">重试</button>
    </p>

    <div v-if="loading && records.length === 0" class="state-text">正在取开奖…</div>
    <div v-else-if="failed && records.length === 0" class="state-text">
      <span>{{ failureText || '开奖没有取到' }}</span>
      <button type="button" class="chip-btn" @click="refresh">重试</button>
    </div>
    <div v-else-if="records.length === 0" class="state-text">暂无开奖记录</div>

    <template v-else>
      <div class="sheet-head">
        <span>期号</span>
        <span>合</span>
        <span v-for="label in POSITIONS" :key="label">{{ label }}</span>
      </div>
      <div ref="listRef" class="sheet-scroll" :class="{ 'is-drawing-mode': tool === 'line' || tool === 'pen' }">
        <div
          ref="canvasInnerRef"
          class="sheet-canvas-inner"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
        >
          <div
            v-for="line in lines"
            :key="line.key"
            class="sheet-row"
            :class="{ 'is-blank': line.blank, 'is-group-end': line.groupEnd }"
          >
            <span class="cell-issue">
              <span class="issue-no">{{ line.period }}</span>
              <span v-if="line.date" class="issue-date">{{ line.date }}</span>
            </span>
            <span class="cell-sum">{{ line.sum }}</span>
            <button
              v-for="(value, index) in line.numbers"
              :key="`${line.key}-${index}`"
              type="button"
              class="cell-digit"
              :class="{
                'is-clickable': tool === 'circle' || tool === 'highlight',
              }"
              :style="
                cellMarks[`${line.key}_${index}`]?.highlight
                  ? { background: `${cellMarks[`${line.key}_${index}`].highlight}33` }
                  : undefined
              "
              @click="onCellClick(line.key, index)"
            >
              <span
                class="digit-inner"
                :style="
                  cellMarks[`${line.key}_${index}`]?.circle
                    ? {
                        border: `2.5px solid ${cellMarks[`${line.key}_${index}`].circle}`,
                        color: cellMarks[`${line.key}_${index}`].circle,
                      }
                    : undefined
                "
              >
                {{ value }}
              </span>
            </button>
          </div>

          <!-- 随表格一起滚动的 SVG 画规层 -->
          <svg
            class="ruler-svg"
            :class="{ 'is-active': tool === 'line' || tool === 'pen' }"
            :width="canvasSize.w"
            :height="canvasSize.h"
            :viewBox="`0 0 ${canvasSize.w} ${canvasSize.h}`"
          >
            <template v-for="s in shapes" :key="s.id">
              <line
                v-if="s.type === 'line'"
                :x1="s.x1"
                :y1="s.y1"
                :x2="s.x2"
                :y2="s.y2"
                :stroke="s.color"
                :stroke-width="s.width"
                stroke-linecap="round"
              />
              <polyline
                v-else
                :points="s.points"
                fill="none"
                :stroke="s.color"
                :stroke-width="s.width"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </template>

            <line
              v-if="draftLine"
              :x1="draftLine.x1"
              :y1="draftLine.y1"
              :x2="draftLine.x2"
              :y2="draftLine.y2"
              :stroke="activeColor"
              :stroke-width="strokeWidth"
              stroke-dasharray="6 4"
              stroke-linecap="round"
            />
            <polyline
              v-if="draftPenPoints.length > 1"
              :points="draftPenString"
              fill="none"
              :stroke="activeColor"
              :stroke-width="strokeWidth"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </div>
      </div>
    </template>

    <footer class="pager">
      <span class="page-info">
        第 {{ pageIndex }} / {{ totalPages }} 页 · {{ totalCount }} 期
        <template v-if="tool !== 'view'"> · 当前「{{ tool === 'line' ? '直线' : tool === 'pen' ? '画笔' : tool === 'circle' ? '圈号' : '高亮格' }}」模式（画规自动保存）</template>
      </span>
      <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
        {{ loading ? '刷新中' : '刷新' }}
      </button>
      <button type="button" class="chip-btn" :disabled="!hasPrev || loading" @click="goPage(pageIndex - 1)">
        上一页
      </button>
      <button type="button" class="chip-btn" :disabled="!hasNext || loading" @click="goPage(pageIndex + 1)">
        下一页
      </button>
    </footer>
  </div>
</template>

<style scoped>
.draw-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--bg);
}

.top-wrap {
  flex-shrink: 0;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border);
  background: rgba(11, 17, 32, 0.92);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.latest-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.latest-main {
  display: flex;
  align-items: center;
  gap: 10px;
}

.latest-period {
  font-size: 13px;
  color: var(--text-secondary);
  font-weight: 600;
}

.latest-balls {
  display: flex;
  gap: 6px;
}

.latest-balls i {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: linear-gradient(180deg, #fbbf24, #d97706);
  color: #0b1120;
  font-family: var(--font-mono);
  font-size: 14px;
  font-style: normal;
  font-weight: 800;
}

.latest-next {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}

.ruler-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--border-subtle);
}

.tool-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}

.bar-lbl {
  font-size: 11px;
  color: var(--text-muted);
  margin-right: 2px;
}

.r-btn {
  padding: 4px 9px;
  border-radius: 5px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
}

.r-btn.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}

.r-btn.danger:hover {
  border-color: var(--danger);
  color: var(--danger);
}

.r-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.c-swatch {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 2px solid transparent;
}

.c-swatch.is-on {
  border-color: #fff;
  transform: scale(1.14);
}

.warn {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 8px 12px;
  color: var(--accent);
  font-size: 12px;
}

.state-text {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-faint);
  font-size: 13px;
}

.sheet-head,
.sheet-row {
  display: grid;
  grid-template-columns: minmax(90px, 1.3fr) 38px repeat(5, minmax(0, 1fr));
  align-items: center;
  text-align: center;
}

.sheet-head {
  flex-shrink: 0;
  height: 34px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
}

.sheet-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.sheet-scroll.is-drawing-mode {
  touch-action: none;
  cursor: crosshair;
}

.sheet-canvas-inner {
  position: relative;
  min-height: 100%;
}

.sheet-row {
  min-height: 42px;
  border-bottom: 1px solid var(--border-subtle);
  position: relative;
  z-index: 1;
}

.sheet-row.is-group-end {
  border-bottom: 2px solid var(--accent);
}

.sheet-row.is-blank {
  background: rgba(245, 158, 11, 0.06);
}

.sheet-row.is-blank .cell-digit,
.sheet-row.is-blank .cell-sum,
.sheet-row.is-blank .issue-no {
  color: var(--accent);
  opacity: 0.75;
}

.cell-issue {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  padding: 4px 10px;
  text-align: left;
}

.issue-no {
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
}

.issue-date {
  color: var(--text-muted);
  font-size: 11px;
}

.cell-sum {
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 600;
  color: var(--accent);
}

.cell-digit {
  height: 100%;
  min-height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 700;
  color: var(--text);
  border-left: 1px solid rgba(148, 163, 184, 0.06);
}

.cell-digit.is-clickable {
  cursor: pointer;
}

.digit-inner {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.ruler-svg {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.ruler-svg.is-active {
  pointer-events: auto;
}

.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding: 8px 14px;
  border-top: 1px solid var(--border-subtle);
  background: var(--surface);
}

.page-info {
  flex: 1 1 160px;
  margin: 0;
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-muted);
}

.mono {
  font-family: var(--font-mono);
}
</style>
