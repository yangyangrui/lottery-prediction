<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { PlwRecord } from '@/api/history'
import { useDrawPage } from '@/composables/useDrawPage'
import { useLotteryData } from '@/composables/useLotteryData'
import { buildLinesSummaryLabel, useSimLedger } from '@/composables/useSimLedger'
import { discoverRulerPatterns, type DiscoveredRulerPattern } from '@/utils/rulerPatternEngine'

const emit = defineEmits<{
  (
    e: 'send-to-fastpick',
    payload: {
      tier: 3
      mode: 'pool_box'
      poolDigits: string
      tiezuDigits: string
    },
  ): void
}>()

/** 开奖列，从左到右：期号 | 万 | 千 | 百 | 十 | 个 | 合（合放到最后，彻底避免点错万位） */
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
  rowIdx: number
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

const STORAGE_PREFIX = 'plw_dagongji_ruler_v2_'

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

// 自动找规状态
const showAutoOverlay = ref(true)
const showAutoPanel = ref(true)
const focusedPatternId = ref<string | null>(null)
const cellCenters = ref<Map<string, { x: number; y: number }>>(new Map())
const toast = ref('')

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

const { records: allLotteryRecords, unitPrice, odds } = useLotteryData()
const { players, addTicket } = useSimLedger(() => allLotteryRecords.value)
const selectedPlayerId = ref<string>(players.value[0]?.id ?? 'default')

const hasPrev = computed(() => pageIndex.value > 1)
const hasNext = computed(() => pageIndex.value < totalPages.value)

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2600)
}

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
  focusedPatternId.value = null
  loadPageDrawings(idx)
})

const chronoSource = computed(() => [...records.value].reverse())

const targetPeriodStr = computed(() => {
  const last = chronoSource.value.at(-1)
  if (!last) return '下一期'
  return last.nextPeriod || nextPeriod(last.period, 1) || '下一期'
})

/** 大公鸡自动找规推算（仅第 1 页针对最新待开期启用） */
const autoRuler = computed(() => {
  if (pageIndex.value !== 1 || chronoSource.value.length < 8) return null
  return discoverRulerPatterns(chronoSource.value, targetPeriodStr.value)
})

const visibleAutoPatterns = computed<DiscoveredRulerPattern[]>(() => {
  if (!showAutoOverlay.value || !autoRuler.value) return []
  if (focusedPatternId.value) {
    return autoRuler.value.patterns.filter((p) => p.id === focusedPatternId.value)
  }
  return autoRuler.value.patterns.slice(0, 5)
})

const autoTargetCellMap = computed(() => {
  const map = new Map<string, { color: string; digit?: number }>()
  for (const pat of visibleAutoPatterns.value) {
    for (const c of pat.cells) {
      const k = `${c.rowIdx}_${c.colIdx}`
      if (!map.has(k) || c.isTarget) {
        map.set(k, { color: pat.color, digit: c.isTarget ? c.digit : undefined })
      }
    }
  }
  return map
})

const renderedAutoSegments = computed(() => {
  const out: Array<{
    key: string
    x1: number
    y1: number
    x2: number
    y2: number
    color: string
    dashed: boolean
  }> = []
  const centers = cellCenters.value
  for (const pat of visibleAutoPatterns.value) {
    pat.segments.forEach((seg, idx) => {
      const p1 = centers.get(`${seg.fromRow}_${seg.fromCol}`)
      const p2 = centers.get(`${seg.toRow}_${seg.toCol}`)
      if (!p1 || !p2) return
      out.push({
        key: `${pat.id}_${idx}`,
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        color: pat.color,
        dashed: Boolean(seg.dashed),
      })
    })
  }
  return out
})

const lines = computed<SheetLine[]>(() => {
  const source = chronoSource.value
  const real = source.map((record, index) => toRealLine(record, index, source.length))
  if (pageIndex.value !== 1) return real
  return real.concat(blankLines(source.at(-1) ?? null, source.length))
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
    rowIdx: index,
    period: record.period || '—',
    date: drawDateLabel(record.day),
    sum: String(positionSum(record.digits)),
    numbers: record.digits.map((digit) => String(digit)),
    blank: false,
    groupEnd: distanceFromLatest > 0 && distanceFromLatest % GROUP_SIZE === 0,
  }
}

function blankLines(last: PlwRecord | null, baseRowIdx: number): SheetLine[] {
  const blanks: SheetLine[] = []
  const picks = autoRuler.value?.posPicks
  for (let offset = 1; offset <= BLANK_PERIODS; offset += 1) {
    const period = last ? nextPeriod(last.period, offset) : ''
    const nums = [0, 1, 2, 3, 4].map((col) => {
      if (showAutoOverlay.value && col < 4 && picks && picks[col]?.length > 0) {
        return picks[col].slice(0, 2).join('/')
      }
      return '?'
    })
    blanks.push({
      key: `blank-${offset}`,
      rowIdx: baseRowIdx + offset - 1,
      period: offset === 1 && last?.nextPeriod ? last.nextPeriod : period,
      date: '待开推算',
      sum: '—',
      numbers: nums,
      blank: true,
      groupEnd: false,
    })
  }
  return blanks
}

function measureCellsAndCanvas() {
  const el = canvasInnerRef.value
  if (!el) return
  canvasSize.value = {
    w: Math.max(1, el.scrollWidth || el.clientWidth),
    h: Math.max(1, el.scrollHeight || el.clientHeight),
  }
  const parentRect = el.getBoundingClientRect()
  const map = new Map<string, { x: number; y: number }>()
  const nodes = el.querySelectorAll<HTMLElement>('[data-rc]')
  nodes.forEach((node) => {
    const rc = node.dataset.rc
    if (!rc) return
    const r = node.getBoundingClientRect()
    map.set(rc, {
      x: Number((r.left - parentRect.left + r.width / 2).toFixed(1)),
      y: Number((r.top - parentRect.top + r.height / 2).toFixed(1)),
    })
  })
  cellCenters.value = map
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
  measureCellsAndCanvas()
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

function toggleFocusPattern(id: string) {
  showAutoOverlay.value = true
  focusedPatternId.value = focusedPatternId.value === id ? null : id
  void nextTick(measureCellsAndCanvas)
}

async function copyRulerLines() {
  const ar = autoRuler.value
  if (!ar || ar.recommendedLines.length === 0) return
  const txt = ar.recommendedLines.map((l) => l.code4).join(' ')
  try {
    await navigator.clipboard.writeText(txt)
    flash(`已复制画规推算 ${ar.recommendedLines.length} 注号码`)
  } catch {
    flash('浏览器不支持自动复制')
  }
}

function recordRulerToSim() {
  const ar = autoRuler.value
  if (!ar || ar.recommendedLines.length === 0) return
  const pObj = players.value.find((p) => p.id === selectedPlayerId.value) ?? players.value[0]
  addTicket({
    playerId: pObj?.id ?? 'default',
    playerName: pObj?.name ?? '我（主号）',
    source: 'manual',
    note: `大公鸡画规推算 · 铁卒${ar.tiezuDigits.join('')}`,
    targetPeriod: ar.targetPeriod,
    summaryLabel: buildLinesSummaryLabel(ar.recommendedLines),
    lines: ar.recommendedLines,
    unitPrice: unitPrice.value,
    odds: odds.value,
  })
  flash(`已为【${pObj?.name ?? '我'}】记入第 ${ar.targetPeriod} 期画规推算单`)
}

function sendRulerToFastPick() {
  const ar = autoRuler.value
  if (!ar) return
  emit('send-to-fastpick', {
    tier: 3,
    mode: 'pool_box',
    poolDigits: ar.poolDigits.join(''),
    tiezuDigits: ar.tiezuDigits.join(''),
  })
}

const draftPenString = computed(() =>
  draftPenPoints.value.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
)

async function scrollToLatest() {
  await nextTick()
  measureCellsAndCanvas()
  const list = listRef.value
  if (!list) return
  list.scrollTop = list.scrollHeight
}

function handleResize() {
  measureCellsAndCanvas()
}

watch(lines, () => {
  void scrollToLatest()
})

watch([showAutoOverlay, showAutoPanel], () => {
  void nextTick(measureCellsAndCanvas)
})

onMounted(() => {
  loadPageDrawings(pageIndex.value)
  window.addEventListener('resize', handleResize)
  void scrollToLatest()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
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
        <div class="latest-right">
          <span class="latest-next mono">下一期 {{ latest.nextPeriod || '—' }} · {{ nextWhen(latest) }}</span>
          <button
            v-if="pageIndex === 1 && autoRuler"
            type="button"
            class="auto-toggle-btn"
            :class="{ 'is-on': showAutoPanel }"
            @click="showAutoPanel = !showAutoPanel"
          >
            📐 {{ showAutoPanel ? '收起画规推荐' : '展开画规推荐' }}
          </button>
        </div>
      </div>

      <!-- 大公鸡排列五画规工具条 -->
      <div class="ruler-bar">
        <div class="tool-group">
          <span class="bar-lbl">手动工具</span>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'view' }" @click="tool = 'view'">浏览</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'line' }" @click="tool = 'line'">╱ 直线</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'pen' }" @click="tool = 'pen'">✎ 画笔</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'circle' }" @click="tool = 'circle'">◯ 圈号</button>
          <button type="button" class="r-btn" :class="{ 'is-on': tool === 'highlight' }" @click="tool = 'highlight'">▦ 高亮格</button>
        </div>

        <div class="tool-group">
          <button
            v-if="pageIndex === 1"
            type="button"
            class="r-btn"
            :class="{ 'is-on': showAutoOverlay }"
            @click="showAutoOverlay = !showAutoOverlay"
          >
            {{ showAutoOverlay ? '✓ 自动规线' : '自动规线' }}
          </button>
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
          <button type="button" class="r-btn danger" @click="clearDrawings">清空手绘</button>
        </div>
      </div>

      <!-- 大公鸡自动找规 & 画规推算推荐面板 -->
      <div v-if="pageIndex === 1 && showAutoPanel && autoRuler" class="auto-panel">
        <div class="ap-top">
          <div class="ap-summary mono">
            <span class="ap-badge">大公鸡自动找规</span>
            <span>第 {{ autoRuler.targetPeriod }} 期推算：</span>
            <span class="pos-chip">万 <b>{{ autoRuler.posPicks[0].join('/') }}</b></span>
            <span class="pos-chip">千 <b>{{ autoRuler.posPicks[1].join('/') }}</b></span>
            <span class="pos-chip">百 <b>{{ autoRuler.posPicks[2].join('/') }}</b></span>
            <span class="pos-chip">十 <b>{{ autoRuler.posPicks[3].join('/') }}</b></span>
            <span class="tz-chip">共振铁卒 <b>{{ autoRuler.tiezuDigits.join('') }}</b></span>
          </div>

          <div class="ap-actions">
            <button type="button" class="r-btn is-on" @click="sendRulerToFastPick">⚡ 送入快选台组号</button>
            <button type="button" class="r-btn" @click="copyRulerLines">复制画规16注</button>
            <select v-model="selectedPlayerId" class="field-input mini-sel">
              <option v-for="p in players" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
            <button type="button" class="r-btn accent-fill" @click="recordRulerToSim">+ 记模拟单</button>
          </div>
        </div>

        <!-- 检测到的几何规线列表（点击某条可在奖表上单独高亮查看该规线轨迹！） -->
        <div v-if="autoRuler.patterns.length > 0" class="pat-chips">
          <button
            type="button"
            class="pat-chip mono"
            :class="{ 'is-active': focusedPatternId === null && showAutoOverlay }"
            @click="focusedPatternId = null; showAutoOverlay = true"
          >
            显示综合Top规线
          </button>
          <button
            v-for="pat in autoRuler.patterns"
            :key="pat.id"
            type="button"
            class="pat-chip mono"
            :class="{ 'is-active': focusedPatternId === pat.id }"
            :style="focusedPatternId === pat.id ? { borderColor: pat.color, color: pat.color } : undefined"
            @click="toggleFocusPattern(pat.id)"
          >
            <i class="p-dot" :style="{ background: pat.color }" />
            <b>[{{ pat.kindLabel }}]</b> {{ pat.formulaText }}
          </button>
        </div>

        <!-- 画规精选 16 注预览 -->
        <div class="ar-codes mono">
          <span
            v-for="l in autoRuler.recommendedLines"
            :key="l.code5"
            class="ar-code"
            :class="`is-t${l.tier}`"
            :title="l.posLabel"
          >
            {{ l.code4 }}
          </span>
          <small class="muted">（绿=二字8注 · 金=三字6注 · 蓝=四字2注；画规属图形归纳参考，各期独立）</small>
        </div>
        <div v-if="toast" class="toast-inline">{{ toast }}</div>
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
      <!-- 表头：期号 | 万 | 千 | 百 | 十 | 个 | 合（合移到最右侧！） -->
      <div class="sheet-head">
        <span>期号</span>
        <span v-for="label in POSITIONS" :key="label">{{ label }}</span>
        <span class="head-sum">合</span>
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

            <button
              v-for="(value, index) in line.numbers"
              :key="`${line.key}-${index}`"
              type="button"
              :data-rc="`${line.rowIdx}_${index}`"
              class="cell-digit"
              :class="{
                'is-clickable': tool === 'circle' || tool === 'highlight',
                'is-pred-text': line.blank && value !== '?',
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
                :class="{ 'is-auto-node': autoTargetCellMap.has(`${line.rowIdx}_${index}`) }"
                :style="
                  cellMarks[`${line.key}_${index}`]?.circle
                    ? {
                        border: `2.5px solid ${cellMarks[`${line.key}_${index}`].circle}`,
                        color: cellMarks[`${line.key}_${index}`].circle,
                      }
                    : autoTargetCellMap.has(`${line.rowIdx}_${index}`)
                      ? {
                          border: `2px solid ${autoTargetCellMap.get(`${line.rowIdx}_${index}`)!.color}`,
                          boxShadow: `0 0 8px ${autoTargetCellMap.get(`${line.rowIdx}_${index}`)!.color}44`,
                        }
                      : undefined
                "
              >
                {{
                  line.blank && autoTargetCellMap.get(`${line.rowIdx}_${index}`)?.digit !== undefined
                    ? autoTargetCellMap.get(`${line.rowIdx}_${index}`)!.digit
                    : value
                }}
              </span>
            </button>

            <!-- 合列固定在最右侧，与号码区清晰分隔，防止误触 -->
            <span class="cell-sum">{{ line.sum }}</span>
          </div>

          <!-- 随表格一起滚动的 SVG 画规层（自动找规轨迹 + 用户手绘轨迹） -->
          <svg
            class="ruler-svg"
            :class="{ 'is-active': tool === 'line' || tool === 'pen' }"
            :width="canvasSize.w"
            :height="canvasSize.h"
            :viewBox="`0 0 ${canvasSize.w} ${canvasSize.h}`"
          >
            <!-- 自动找规几何连线 -->
            <line
              v-for="seg in renderedAutoSegments"
              :key="seg.key"
              :x1="seg.x1"
              :y1="seg.y1"
              :x2="seg.x2"
              :y2="seg.y2"
              :stroke="seg.color"
              stroke-width="2.2"
              :stroke-dasharray="seg.dashed ? '5 4' : undefined"
              stroke-opacity="0.82"
              stroke-linecap="round"
            />

            <!-- 用户手绘线条 -->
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
        <template v-if="tool !== 'view'"> · 当前「{{ tool === 'line' ? '直线' : tool === 'pen' ? '画笔' : tool === 'circle' ? '圈号' : '高亮格' }}」模式（自动保存）</template>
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
  background: rgba(11, 17, 32, 0.94);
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

.latest-main,
.latest-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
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

.auto-toggle-btn {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid rgba(245, 158, 11, 0.45);
  background: rgba(245, 158, 11, 0.12);
  color: var(--accent);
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

.r-btn.accent-fill {
  background: linear-gradient(135deg, #f59e0b, #d97706);
  border-color: transparent;
  color: #0b1120;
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

/* 自动找规面板 */
.auto-panel {
  padding: 9px 11px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.72);
  border: 1px solid rgba(245, 158, 11, 0.3);
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.ap-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ap-summary,
.ap-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
}

.ap-badge {
  font-size: 11px;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--accent);
  color: #0b1120;
}

.pos-chip {
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--border-subtle);
}

.pos-chip b {
  color: var(--accent);
}

.tz-chip {
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(16, 185, 129, 0.16);
  border: 1px solid rgba(16, 185, 129, 0.45);
  color: var(--success);
}

.mini-sel {
  padding: 3px 7px;
  font-size: 11px;
}

.pat-chips {
  display: flex;
  gap: 5px;
  overflow-x: auto;
  padding-bottom: 2px;
}

.pat-chip {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 11px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
}

.pat-chip.is-active {
  border-color: var(--accent);
  background: rgba(245, 158, 11, 0.12);
  color: var(--text);
}

.p-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.ar-codes {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}

.ar-code {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 700;
  background: var(--surface);
  border: 1px solid var(--border);
}

.ar-code.is-t2 {
  color: var(--success);
  border-color: rgba(16, 185, 129, 0.38);
}

.ar-code.is-t3 {
  color: var(--accent);
  border-color: rgba(245, 158, 11, 0.42);
}

.ar-code.is-t4 {
  color: var(--info);
  border-color: rgba(56, 189, 248, 0.42);
}

.toast-inline {
  font-size: 11px;
  color: var(--success);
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

/* 期号 | 万 | 千 | 百 | 十 | 个 | 合(最右独立窄列) */
.sheet-head,
.sheet-row {
  display: grid;
  grid-template-columns: minmax(88px, 1.15fr) repeat(5, minmax(0, 1fr)) 46px;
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

.head-sum {
  border-left: 2px solid var(--border);
  color: var(--accent);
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
  background: rgba(245, 158, 11, 0.07);
}

.sheet-row.is-blank .cell-digit,
.sheet-row.is-blank .cell-sum,
.sheet-row.is-blank .issue-no {
  color: var(--accent);
}

.cell-issue {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  padding: 4px 10px;
  text-align: left;
  border-right: 1px solid var(--border-subtle);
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

.cell-digit.is-pred-text {
  font-size: 13px;
}

.cell-digit.is-clickable {
  cursor: pointer;
}

.digit-inner {
  min-width: 32px;
  height: 32px;
  padding: 0 4px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.digit-inner.is-auto-node {
  background: rgba(15, 23, 42, 0.72);
}

.cell-sum {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
  background: rgba(7, 11, 20, 0.38);
  border-left: 2px solid var(--border);
  pointer-events: none;
  user-select: none;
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

.muted {
  color: var(--text-muted);
  font-size: 11px;
}
</style>
