<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { buildLinesSummaryLabel, useSimLedger } from '@/composables/useSimLedger'
import {
  buildExclusionQueue,
  DEFAULT_EXCLUSION_OPTIONS,
  pickRandomLinesFromQueue,
  TIER_NAMES,
  type ExclusionOptions,
  type PositionedBetLine,
} from '@/utils/fourDigitEngine'

const { records, latestRecord, nextDetails, nextPrediction, unitPrice, odds } = useLotteryData()
const { players, addTicket } = useSimLedger(() => records.value)

const opts = ref<ExclusionOptions>({
  ...DEFAULT_EXCLUSION_OPTIONS,
  allowedHighCounts: [...DEFAULT_EXCLUSION_OPTIONS.allowedHighCounts],
})

const searchCode = ref('')
const displayLimit = ref(120)
const drawTier = ref<2 | 3 | 4>(4)
const drawCount = ref(20)
const pickedLines = ref<PositionedBetLine[]>([])
const selectedPlayerId = ref(players.value[0]?.id ?? 'default')
const toast = ref('')

const chrono = computed(() => [...records.value].reverse())
// Compute detailsByT lazily for the last 30 draws via the existing details?
// We can evaluate queue coverage using current nextDetails for the queue,
// and use records history length for display.
const result = computed(() => {
  const det = nextDetails.value
  if (!det) return null
  return buildExclusionQueue(det, opts.value, chrono.value)
})

const filteredQueue = computed(() => {
  const q = result.value?.queue ?? []
  const kw = searchCode.value.trim()
  if (!kw) return q
  return q.filter((item) => item.code4.includes(kw))
})

const visibleQueue = computed(() => filteredQueue.value.slice(0, displayLimit.value))

const theoryCoverPct = computed(() => {
  const cnt = result.value?.finalCount ?? 0
  return ((cnt / 10000) * 100).toFixed(1)
})

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2400)
}

function toggleRatio(hc: number) {
  const set = new Set(opts.value.allowedHighCounts)
  if (set.has(hc)) {
    if (set.size > 1) set.delete(hc)
  } else {
    set.add(hc)
  }
  opts.value = { ...opts.value, allowedHighCounts: [...set].sort((a, b) => b - a) }
}

function setKill(k: number) {
  opts.value = { ...opts.value, killPerPos: k }
}

function toggleRule(key: 'filterSum' | 'filterSpan' | 'filterTriple' | 'filterAC') {
  opts.value = { ...opts.value, [key]: !opts.value[key] }
}

function doRandomPick() {
  const q = result.value?.queue ?? []
  pickedLines.value = pickRandomLinesFromQueue(q, drawCount.value, drawTier.value)
  flash(`已从 ${q.length} 组混合队列中随机抽取 ${pickedLines.value.length} 注${TIER_NAMES[drawTier.value]}`)
}

async function copyPicked() {
  if (pickedLines.value.length === 0) return
  const text = pickedLines.value.map((l) => (l.tier === 5 ? l.code5 : l.code4)).join(' ')
  try {
    await navigator.clipboard.writeText(text)
    flash(`已复制随机抽取的 ${pickedLines.value.length} 注`)
  } catch {
    flash('浏览器不支持自动复制')
  }
}

async function copyQueue() {
  const q = filteredQueue.value
  if (q.length === 0) return
  const text = q.map((item) => item.code4).join(' ')
  try {
    await navigator.clipboard.writeText(text)
    flash(`已复制队列全部 ${q.length} 组前四位号码`)
  } catch {
    flash('浏览器不支持自动复制')
  }
}

function recordPicked() {
  if (pickedLines.value.length === 0) return
  const target = nextPrediction.value?.targetPeriod || latestRecord.value?.nextPeriod || ''
  if (!target) return
  const pObj = players.value.find((p) => p.id === selectedPlayerId.value) ?? players.value[0]
  const ratioTxt = opts.value.allowedHighCounts.map((hc) => `${hc}高${4 - hc}低`).join('+')
  addTicket({
    playerId: pObj?.id ?? 'default',
    playerName: pObj?.name ?? '我（主号）',
    source: 'manual',
    note: `排除队列抽选 · 杀${opts.value.killPerPos}码 · ${ratioTxt}`,
    targetPeriod: target,
    summaryLabel: buildLinesSummaryLabel(pickedLines.value),
    lines: pickedLines.value,
    unitPrice: unitPrice.value,
    odds: odds.value,
  })
  flash(`已为【${pObj?.name ?? '我'}】记入第 ${target} 期队列抽选单`)
}
</script>

<template>
  <section v-if="result" class="panel ex-card">
    <div class="panel-head">
      <div>
        <div class="eyebrow">EXCLUSION QUEUE · 排除法 + 2高2低 / 1高3低 混合队列</div>
        <h2>先杀码缩水，再锁定混合队列并随机抽选</h2>
      </div>
      <div class="funnel-badge mono">
        10,000 → 杀码 <b>{{ result.afterKill.toLocaleString() }}</b> → 形态 <b>{{ result.afterPattern.toLocaleString() }}</b> → 队列 <b class="gold">{{ result.finalCount.toLocaleString() }}</b> 组
      </div>
    </div>

    <!-- 控制区：杀码 + 高低配比 + 形态排除 -->
    <div class="ctrl-grid">
      <div class="ctrl-row">
        <span class="c-lbl">逐位杀码</span>
        <div class="seg">
          <button
            v-for="k in [0, 1, 2, 3]"
            :key="k"
            type="button"
            class="seg-btn"
            :class="{ 'is-on': opts.killPerPos === k }"
            @click="setKill(k)"
          >
            {{ k === 0 ? '不杀' : `杀${k}码` }}
          </button>
        </div>
      </div>

      <div class="ctrl-row">
        <span class="c-lbl">高低配比</span>
        <div class="pill-row">
          <button
            v-for="hc in [2, 1, 3, 4, 0]"
            :key="hc"
            type="button"
            class="ratio-btn mono"
            :class="{ 'is-on': opts.allowedHighCounts.includes(hc) }"
            @click="toggleRatio(hc)"
          >
            {{ opts.allowedHighCounts.includes(hc) ? '✓ ' : '' }}{{ hc }}高{{ 4 - hc }}低
          </button>
        </div>
      </div>

      <div class="ctrl-row">
        <span class="c-lbl">形态排除</span>
        <div class="pill-row">
          <button type="button" class="rule-btn" :class="{ 'is-on': opts.filterSum }" @click="toggleRule('filterSum')">和值10~26</button>
          <button type="button" class="rule-btn" :class="{ 'is-on': opts.filterSpan }" @click="toggleRule('filterSpan')">跨度≥3</button>
          <button type="button" class="rule-btn" :class="{ 'is-on': opts.filterTriple }" @click="toggleRule('filterTriple')">去豹子/三同</button>
          <button type="button" class="rule-btn" :class="{ 'is-on': opts.filterAC }" @click="toggleRule('filterAC')">AC≥2</button>
        </div>
      </div>
    </div>

    <!-- 逐位保留 / 已排除一览 -->
    <div class="pos-table mono">
      <div v-for="ps in result.posSummaries" :key="ps.label" class="pos-cell">
        <div class="pc-head">
          <b>{{ ps.label }}位</b>
          <span class="muted">留{{ ps.highKeep.length + ps.lowKeep.length }} / 杀{{ ps.killed.length }}</span>
        </div>
        <div class="pc-row">
          <span class="tag-h">高</span>
          <span class="nums-h">{{ ps.highKeep.join(' ') }}</span>
        </div>
        <div class="pc-row">
          <span class="tag-l">低</span>
          <span class="nums-l">{{ ps.lowKeep.join(' ') }}</span>
        </div>
        <div v-if="ps.killed.length > 0" class="pc-row">
          <span class="tag-k">杀</span>
          <span class="nums-k">{{ ps.killed.join(' ') }}</span>
        </div>
      </div>
    </div>

    <!-- 从混合队列随机抽取区 -->
    <div class="pick-box">
      <div class="pick-head">
        <div class="pick-ctrls">
          <strong class="mono">🎲 从队列（{{ result.finalCount.toLocaleString() }}组）随机抽取</strong>
          <div class="seg">
            <button v-for="t in ([4, 3, 2] as const)" :key="t" type="button" class="seg-btn" :class="{ 'is-on': drawTier === t }" @click="drawTier = t">
              {{ TIER_NAMES[t] }}
            </button>
          </div>
          <div class="seg">
            <button v-for="c in [10, 20, 30]" :key="c" type="button" class="seg-btn" :class="{ 'is-on': drawCount === c }" @click="drawCount = c">
              {{ c }}注
            </button>
          </div>
        </div>
        <button type="button" class="primary-btn" @click="doRandomPick">🎲 立即从队列随机选号</button>
      </div>

      <div v-if="pickedLines.length > 0" class="picked-wrap">
        <div class="picked-codes mono">
          <span v-for="l in pickedLines" :key="'pk-' + l.code5" class="pk-pill" :class="`is-t${l.tier}`">
            {{ l.code4 }}
          </span>
        </div>
        <div class="picked-actions">
          <select v-model="selectedPlayerId" class="field-input player-sel">
            <option v-for="p in players" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
          <button type="button" class="ghost-btn" @click="recordPicked">+ 记入模拟单</button>
          <button type="button" class="ghost-btn" @click="copyPicked">复制这{{ pickedLines.length }}注</button>
        </div>
      </div>
      <div v-if="toast" class="toast-msg">{{ toast }}</div>
    </div>

    <!-- 混合候选队列完整展示 -->
    <div class="queue-box">
      <div class="queue-head">
        <div class="q-title">
          <b>混合候选队列</b>
          <span class="mono muted">
            共 {{ filteredQueue.length.toLocaleString() }} 组（已缩水 {{ result.shrinkPct }}%，占全部10000组 {{ theoryCoverPct }}%）
          </span>
        </div>
        <div class="q-tools">
          <input v-model="searchCode" type="search" class="field-input q-search" placeholder="输入4位码核查是否在队列" />
          <button type="button" class="ghost-btn" @click="copyQueue">复制全部队列</button>
        </div>
      </div>

      <div class="queue-grid mono">
        <span
          v-for="item in visibleQueue"
          :key="item.code4"
          class="q-chip"
          :class="item.highCount === 2 ? 'is-h2' : item.highCount === 1 ? 'is-h1' : 'is-hx'"
          :title="`${item.ratioLabel} (${item.hlTag}) · 和${item.sum} 跨${item.span} AC${item.ac}`"
        >
          <b>{{ item.code4 }}</b>
          <small>{{ item.highCount }}高</small>
        </span>
      </div>

      <div v-if="filteredQueue.length > displayLimit" class="more-row">
        <button type="button" class="ghost-btn" @click="displayLimit += 200">
          展开更多（当前显示 {{ visibleQueue.length }} / {{ filteredQueue.length }} 组）
        </button>
      </div>
    </div>

    <div class="note-line">
      诚实说明：队列缩水掉了 {{ result.shrinkPct }}% 的号码（仅占全部 10,000 组的 {{ theoryCoverPct }}%）。如果开奖前四位落入队列，从队列里选号会更集中；如果没落入（概率约 {{ (100 - Number(theoryCoverPct)).toFixed(1) }}%），则整单不会命中四字定。
    </div>
  </section>
</template>

<style scoped>
.panel {
  background: var(--surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 15px 16px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}
.panel-head h2 {
  margin: 4px 0 0;
  font-size: 15px;
}
.funnel-badge {
  font-size: 12px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(7, 11, 20, 0.7);
  border: 1px solid var(--border);
  color: var(--text-secondary);
}
.ctrl-grid {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ctrl-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.c-lbl {
  font-size: 12px;
  color: var(--text-secondary);
  min-width: 58px;
}
.seg {
  display: inline-flex;
  background: rgba(7, 11, 20, 0.7);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 2px;
  gap: 2px;
}
.seg-btn {
  padding: 4px 9px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}
.seg-btn.is-on {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
.pill-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.ratio-btn,
.rule-btn {
  padding: 4px 9px;
  border-radius: 6px;
  font-size: 11px;
  border: 1px solid var(--border);
  background: rgba(7, 11, 20, 0.55);
  color: var(--text-muted);
}
.ratio-btn.is-on {
  border-color: rgba(56, 189, 248, 0.55);
  background: rgba(56, 189, 248, 0.14);
  color: var(--info);
  font-weight: 700;
}
.rule-btn.is-on {
  border-color: rgba(16, 185, 129, 0.55);
  background: rgba(16, 185, 129, 0.14);
  color: var(--success);
  font-weight: 700;
}
.pos-table {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.pos-cell {
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
}
.pc-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}
.pc-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tag-h,
.tag-l,
.tag-k {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  font-weight: 700;
}
.tag-h {
  background: rgba(245, 158, 11, 0.18);
  color: var(--accent);
}
.tag-l {
  background: rgba(56, 189, 248, 0.18);
  color: var(--info);
}
.tag-k {
  background: rgba(239, 68, 68, 0.18);
  color: var(--danger);
}
.nums-h {
  color: var(--accent);
}
.nums-l {
  color: var(--info);
}
.nums-k {
  color: var(--danger);
  text-decoration: line-through;
}
.pick-box {
  background: rgba(7, 11, 20, 0.52);
  border: 1px solid rgba(245, 158, 11, 0.25);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.pick-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pick-ctrls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.picked-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.picked-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.pk-pill {
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 700;
  background: var(--surface);
  border: 1px solid var(--border);
}
.pk-pill.is-t2 {
  color: var(--success);
  border-color: rgba(16, 185, 129, 0.45);
}
.pk-pill.is-t3 {
  color: var(--accent);
  border-color: rgba(245, 158, 11, 0.45);
}
.pk-pill.is-t4 {
  color: var(--info);
  border-color: rgba(56, 189, 248, 0.45);
}
.picked-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.player-sel {
  padding: 5px 8px;
  font-size: 12px;
}
.queue-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.queue-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.q-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.q-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.q-search {
  padding: 5px 9px;
  font-size: 12px;
  width: 175px;
}
.queue-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 5px;
  max-height: 260px;
  overflow-y: auto;
  padding: 8px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
}
.q-chip {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 6px;
  border-radius: 4px;
  font-size: 11px;
  background: var(--surface);
  border: 1px solid var(--border-subtle);
}
.q-chip small {
  font-size: 9px;
  opacity: 0.78;
}
.q-chip.is-h2 {
  border-color: rgba(245, 158, 11, 0.35);
  color: var(--accent);
}
.q-chip.is-h1 {
  border-color: rgba(56, 189, 248, 0.35);
  color: var(--info);
}
.more-row {
  display: flex;
  justify-content: center;
}
.primary-btn {
  padding: 6px 13px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 700;
  background: linear-gradient(135deg, #f59e0b, #d97706);
  color: #0b1120;
}
.ghost-btn {
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-secondary);
}
.ghost-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.toast-msg {
  font-size: 12px;
  color: var(--success);
}
.note-line {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
}
.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}
.gold {
  color: var(--accent);
}
@media (max-width: 820px) {
  .pos-table {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .panel {
    padding: 12px;
  }
  .q-search {
    width: 100%;
  }
  .q-tools {
    width: 100%;
  }
  .q-tools .ghost-btn {
    width: 100%;
  }
  .queue-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
