<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { computeAnalytics } from '@/utils/analytics'

const { records, loading, errorText, refresh } = useLotteryData()

const windowSize = ref<number>(100)
const selectedPos = ref<number>(0)
const matrixMode = ref<'bai' | 'sumTail'>('bai')
const activeCell = ref<{ row: number; col: number; count: number; rowTotal: number } | null>(null)

const snapshot = computed(() => {
  if (records.value.length === 0) return null
  return computeAnalytics([...records.value], windowSize.value)
})

const currentPosStat = computed(() => {
  if (!snapshot.value) return null
  return snapshot.value.positions[selectedPos.value] ?? null
})

const activeMatrix = computed(() => {
  if (!snapshot.value) return { rows: [] as number[][], max: 1 }
  if (matrixMode.value === 'bai') {
    return { rows: snapshot.value.baiToShiMatrix, max: snapshot.value.baiToShiMax }
  }
  return { rows: snapshot.value.sumTailToShiMatrix, max: snapshot.value.sumTailToShiMax }
})

const sumMaxCount = computed(() => {
  if (!snapshot.value) return 1
  return Math.max(...snapshot.value.stage1SumDist.map((x) => x.count), 1)
})

const spanMaxCount = computed(() => {
  if (!snapshot.value) return 1
  return Math.max(...snapshot.value.stage1SpanDist.map((x) => x.count), 1)
})

/** 生成近 20 期和值折线点 */
const sumTrendPoints = computed(() => {
  const list = snapshot.value?.recentSumTrend ?? []
  if (list.length === 0) return ''
  const stepX = 360 / Math.max(1, list.length - 1)
  return list
    .map((item, idx) => {
      const x = 20 + idx * stepX
      const y = 105 - (item.sum3 / 27) * 85
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
})

/** 生成近 20 期单位置折线点 */
function positionTrendPoints(posIdx: number): string {
  const list = snapshot.value?.recentLineTrend ?? []
  if (list.length === 0) return ''
  const stepX = 520 / Math.max(1, list.length - 1)
  return list
    .map((item, idx) => {
      const x = 24 + idx * stepX
      const y = 104 - (item.digits[posIdx] / 9) * 84
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

function cellBg(count: number, max: number): string {
  if (count === 0) return 'rgba(255,255,255,0.02)'
  const alpha = 0.14 + (count / Math.max(1, max)) * 0.72
  return `rgba(88, 166, 255, ${alpha.toFixed(2)})`
}

function selectCell(row: number, col: number) {
  const rows = activeMatrix.value.rows
  const count = rows[row]?.[col] ?? 0
  const rowTotal = (rows[row] ?? []).reduce((a, b) => a + b, 0)
  activeCell.value = { row, col, count, rowTotal }
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 顶部窗口切换 -->
      <section class="panel-card head-card">
        <div>
          <h2>前四位可视化数据分析</h2>
          <p class="sub-desc">涵盖万/千/百/十位冷热遗漏、前三位形态分布，以及「前三位 → 第四位」条件关联热力图。</p>
        </div>

        <div class="segmented">
          <button
            v-for="w in [30, 50, 100, 200]"
            :key="w"
            type="button"
            class="seg-btn"
            :class="{ 'is-on': windowSize === w }"
            @click="windowSize = w"
          >
            近 {{ w }} 期
          </button>
        </div>
      </section>

      <div v-if="errorText" class="status-banner">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !snapshot" class="loading-box">正在加载可视化统计数据…</div>

      <template v-if="snapshot">
        <!-- 模块 1：四位冷热频次与当前遗漏 -->
        <section class="panel-card">
          <div class="section-top">
            <div>
              <h3>1. 各位置冷热号频次 &amp; 当前遗漏（样本 {{ snapshot.windowSize }} 期）</h3>
            </div>
            <div class="pos-switch">
              <button
                v-for="pos in snapshot.positions"
                :key="pos.label"
                type="button"
                class="chip-btn"
                :class="{ 'is-on': selectedPos === pos.posIndex }"
                @click="selectedPos = pos.posIndex"
              >
                {{ pos.label }}位
              </button>
            </div>
          </div>

          <div v-if="currentPosStat" class="pos-analytics-body">
            <div class="hot-cold-bar">
              <span class="hc-pill is-hot">热号：{{ currentPosStat.hotDigits.join(' · ') }}</span>
              <span class="hc-pill is-cold">冷号：{{ currentPosStat.coldDigits.join(' · ') }}</span>
              <span class="muted small">点击上方位置切换万 / 千 / 百 / 十位</span>
            </div>

            <div class="dual-charts">
              <!-- 出现频次柱状图 -->
              <div class="chart-box">
                <div class="chart-title">{{ currentPosStat.label }}位 · 0–9 出现频次</div>
                <div class="vbar-chart">
                  <div v-for="d in currentPosStat.digits" :key="d.digit" class="vbar-col">
                    <span class="vbar-val mono">{{ d.count }}</span>
                    <div class="vbar-track">
                      <div
                        class="vbar-fill"
                        :class="selectedPos === 3 ? 'is-cyan' : 'is-gold'"
                        :style="{ height: `${(d.count / currentPosStat.maxCount) * 100}%` }"
                      />
                    </div>
                    <span class="vbar-lbl mono">{{ d.digit }}</span>
                  </div>
                </div>
              </div>

              <!-- 当前遗漏柱状图 -->
              <div class="chart-box">
                <div class="chart-title">{{ currentPosStat.label }}位 · 当前连续遗漏（期）</div>
                <div class="vbar-chart">
                  <div v-for="d in currentPosStat.digits" :key="d.digit" class="vbar-col">
                    <span class="vbar-val mono">{{ d.currentOmit }}</span>
                    <div class="vbar-track">
                      <div
                        class="vbar-fill is-danger"
                        :style="{ height: `${(d.currentOmit / currentPosStat.maxCurrentOmit) * 100}%` }"
                      />
                    </div>
                    <span class="vbar-lbl mono">{{ d.digit }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 模块 2：前三位（排列三）形态分析 -->
        <section class="panel-card">
          <h3 class="card-h3">2. 第一阶段：前三位（排列三）形态分布</h3>

          <div class="pattern-grid">
            <!-- 和值分布 -->
            <div class="chart-box">
              <div class="chart-title">前三位和值分布（0–27）</div>
              <div class="mini-hist">
                <div v-for="item in snapshot.stage1SumDist" :key="item.sum" class="hist-col">
                  <div class="hist-track">
                    <div
                      class="hist-fill"
                      :style="{ height: `${(item.count / sumMaxCount) * 100}%` }"
                      :title="`和值 ${item.sum}: ${item.count} 次`"
                    />
                  </div>
                  <span v-if="item.sum % 3 === 0" class="hist-lbl mono">{{ item.sum }}</span>
                </div>
              </div>
            </div>

            <!-- 近 20 期和值折线 -->
            <div class="chart-box">
              <div class="chart-title">近 20 期前三位和值走势</div>
              <svg class="trend-svg" viewBox="0 0 400 124">
                <line x1="20" y1="20" x2="380" y2="20" stroke="#21262d" />
                <line x1="20" y1="62" x2="380" y2="62" stroke="#21262d" stroke-dasharray="3 3" />
                <line x1="20" y1="105" x2="380" y2="105" stroke="#21262d" />
                <text x="4" y="24" fill="#6e7681" font-size="9">27</text>
                <text x="4" y="65" fill="#6e7681" font-size="9">14</text>
                <text x="8" y="108" fill="#6e7681" font-size="9">0</text>
                <polyline
                  :points="sumTrendPoints"
                  fill="none"
                  stroke="#f0a500"
                  stroke-width="2"
                  stroke-linejoin="round"
                />
                <circle
                  v-for="(pt, idx) in snapshot.recentSumTrend"
                  :key="pt.period + idx"
                  :cx="20 + idx * (360 / Math.max(1, snapshot.recentSumTrend.length - 1))"
                  :cy="105 - (pt.sum3 / 27) * 85"
                  r="3"
                  fill="#f0a500"
                >
                  <title>期号尾 {{ pt.period }}：前三位和值 {{ pt.sum3 }}</title>
                </circle>
              </svg>
            </div>

            <!-- 跨度分布 -->
            <div class="chart-box">
              <div class="chart-title">前三位跨度分布（0–9）</div>
              <div class="vbar-chart compact">
                <div v-for="item in snapshot.stage1SpanDist" :key="item.span" class="vbar-col">
                  <span class="vbar-val mono">{{ item.count }}</span>
                  <div class="vbar-track">
                    <div
                      class="vbar-fill is-gold"
                      :style="{ height: `${(item.count / spanMaxCount) * 100}%` }"
                    />
                  </div>
                  <span class="vbar-lbl mono">{{ item.span }}</span>
                </div>
              </div>
            </div>

            <!-- 奇偶比 & 大小比 -->
            <div class="chart-box">
              <div class="chart-title">前三位奇偶比 &amp; 大小比</div>
              <div class="ratio-section">
                <div class="ratio-group">
                  <div v-for="r in snapshot.stage1OddDist" :key="r.label" class="ratio-row">
                    <span class="mono">{{ r.label }}</span>
                    <div class="ratio-track">
                      <div class="ratio-fill is-gold" :style="{ width: `${r.rate * 100}%` }" />
                    </div>
                    <span class="mono muted">{{ (r.rate * 100).toFixed(0) }}%</span>
                  </div>
                </div>
                <div class="ratio-group">
                  <div v-for="r in snapshot.stage1BigDist" :key="r.label" class="ratio-row">
                    <span class="mono">{{ r.label }}</span>
                    <div class="ratio-track">
                      <div class="ratio-fill is-cyan" :style="{ width: `${r.rate * 100}%` }" />
                    </div>
                    <span class="mono muted">{{ (r.rate * 100).toFixed(0) }}%</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 模块 3：前三位 -> 第四位条件关联热力矩阵 -->
        <section class="panel-card">
          <div class="section-top">
            <div>
              <h3>3. 第二阶段：前三位 → 第四位（十位）关联热力图</h3>
              <p class="sub-desc">颜色越深代表该条件下第四位出现该数字的历史频次越高，点击任意格子查看条件概率。</p>
            </div>
            <div class="segmented">
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-on': matrixMode === 'bai' }"
                @click="matrixMode = 'bai'; activeCell = null"
              >
                百位 → 第四位
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-on': matrixMode === 'sumTail' }"
                @click="matrixMode = 'sumTail'; activeCell = null"
              >
                前三和尾 → 第四位
              </button>
            </div>
          </div>

          <div v-if="activeCell" class="cell-callout">
            当 <strong>{{ matrixMode === 'bai' ? '百位' : '前三位和尾' }} = {{ activeCell.row }}</strong> 时，
            第四位开出 <strong>{{ activeCell.col }}</strong> 共
            <span class="mono cyan">{{ activeCell.count }}</span> 次（占该条件
            <span class="mono cyan">
              {{ activeCell.rowTotal > 0 ? ((activeCell.count / activeCell.rowTotal) * 100).toFixed(1) : '0.0' }}%
            </span>）
          </div>

          <div class="matrix-wrap">
            <table class="heatmap-table mono">
              <thead>
                <tr>
                  <th class="corner">{{ matrixMode === 'bai' ? '百\\十' : '尾\\十' }}</th>
                  <th v-for="col in 10" :key="col - 1">{{ col - 1 }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(rowVals, rIdx) in activeMatrix.rows" :key="rIdx">
                  <th>{{ rIdx }}</th>
                  <td
                    v-for="(cnt, cIdx) in rowVals"
                    :key="cIdx"
                    :style="{ background: cellBg(cnt, activeMatrix.max) }"
                    :class="{ 'is-selected': activeCell?.row === rIdx && activeCell?.col === cIdx }"
                    @click="selectCell(rIdx, cIdx)"
                  >
                    {{ cnt || '' }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 模块 4：近 20 期前四位分位折线走势 -->
        <section class="panel-card">
          <div class="section-top">
            <h3>4. 近 20 期前四位分位走势折线</h3>
            <span class="muted small">当前查看：{{ snapshot.positions[selectedPos]?.label }}位（可点上方或下方切换）</span>
          </div>

          <div class="pos-switch mb-8">
            <button
              v-for="pos in snapshot.positions"
              :key="pos.label"
              type="button"
              class="chip-btn"
              :class="{ 'is-on': selectedPos === pos.posIndex }"
              @click="selectedPos = pos.posIndex"
            >
              {{ pos.label }}位走势
            </button>
          </div>

          <div class="line-scroll">
            <svg class="line-svg" viewBox="0 0 568 128">
              <line
                v-for="lv in [0, 3, 6, 9]"
                :key="lv"
                x1="24"
                :y1="104 - (lv / 9) * 84"
                x2="544"
                :y2="104 - (lv / 9) * 84"
                stroke="#21262d"
                stroke-dasharray="3 3"
              />
              <text
                v-for="lv in [0, 3, 6, 9]"
                :key="'t' + lv"
                x="6"
                :y="108 - (lv / 9) * 84"
                fill="#6e7681"
                font-size="9"
              >
                {{ lv }}
              </text>
              <polyline
                :points="positionTrendPoints(selectedPos)"
                fill="none"
                :stroke="selectedPos === 3 ? '#58a6ff' : '#f0a500'"
                stroke-width="2"
                stroke-linejoin="round"
              />
              <g v-for="(item, idx) in snapshot.recentLineTrend" :key="item.period">
                <circle
                  :cx="24 + idx * (520 / Math.max(1, snapshot.recentLineTrend.length - 1))"
                  :cy="104 - (item.digits[selectedPos] / 9) * 84"
                  r="4"
                  :fill="selectedPos === 3 ? '#58a6ff' : '#f0a500'"
                >
                  <title>第 {{ item.period }} 期：{{ item.digits[selectedPos] }}</title>
                </circle>
                <text
                  :x="24 + idx * (520 / Math.max(1, snapshot.recentLineTrend.length - 1))"
                  :y="94 - (item.digits[selectedPos] / 9) * 84"
                  text-anchor="middle"
                  fill="#e6edf3"
                  font-size="9"
                >
                  {{ item.digits[selectedPos] }}
                </text>
                <text
                  v-if="idx % 2 === 0"
                  :x="24 + idx * (520 / Math.max(1, snapshot.recentLineTrend.length - 1))"
                  y="122"
                  text-anchor="middle"
                  fill="#6e7681"
                  font-size="8"
                >
                  {{ item.shortPeriod }}
                </text>
              </g>
            </svg>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.page-scroll {
  height: 100%;
  overflow-y: auto;
  padding: 14px;
}

.page-inner {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 24px;
}

.panel-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
}

.head-card,
.section-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.head-card h2 {
  margin: 0;
  font-size: 18px;
}

.section-top h3,
.card-h3 {
  margin: 0;
  font-size: 15px;
}

.card-h3 {
  margin-bottom: 12px;
}

.sub-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.segmented {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px;
}

.seg-btn {
  padding: 5px 10px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}

.seg-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 600;
}

.pos-switch {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.mb-8 {
  margin: 10px 0 8px;
}

.pos-analytics-body {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.hot-cold-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.hc-pill {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  font-weight: 600;
}

.hc-pill.is-hot {
  color: #ff9b42;
  background: rgba(255, 155, 66, 0.14);
}
.hc-pill.is-cold {
  color: #58a6ff;
  background: rgba(88, 166, 255, 0.14);
}

.dual-charts,
.pattern-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.chart-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 12px;
}

.chart-title {
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 10px;
  font-weight: 600;
}

.vbar-chart {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 6px;
  height: 150px;
  align-items: end;
}

.vbar-chart.compact {
  height: 128px;
}

.vbar-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.vbar-val {
  font-size: 10px;
  color: var(--text-muted);
}

.vbar-track {
  flex: 1;
  width: 100%;
  max-width: 24px;
  background: var(--inset);
  border-radius: 4px;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}

.vbar-fill {
  width: 100%;
  border-radius: 4px 4px 0 0;
  min-height: 2px;
}

.vbar-fill.is-gold {
  background: var(--accent);
}
.vbar-fill.is-cyan {
  background: var(--info);
}
.vbar-fill.is-danger {
  background: var(--danger);
}

.vbar-lbl {
  font-size: 12px;
  font-weight: 600;
}

.mini-hist {
  display: grid;
  grid-template-columns: repeat(28, minmax(0, 1fr));
  gap: 2px;
  height: 124px;
  align-items: end;
}

.hist-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.hist-track {
  flex: 1;
  width: 100%;
  background: var(--inset);
  border-radius: 2px;
  display: flex;
  align-items: flex-end;
}

.hist-fill {
  width: 100%;
  background: var(--accent);
  border-radius: 2px 2px 0 0;
}

.hist-lbl {
  font-size: 9px;
  color: var(--text-muted);
}

.trend-svg {
  width: 100%;
  height: 124px;
  display: block;
}

.ratio-section {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.ratio-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ratio-row {
  display: grid;
  grid-template-columns: 44px 1fr 34px;
  align-items: center;
  gap: 6px;
  font-size: 11px;
}

.ratio-track {
  height: 8px;
  background: var(--inset);
  border-radius: 99px;
  overflow: hidden;
}

.ratio-fill {
  height: 100%;
  border-radius: 99px;
}

.ratio-fill.is-gold {
  background: var(--accent);
}
.ratio-fill.is-cyan {
  background: var(--info);
}

.cell-callout {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--info) 12%, var(--bg));
  border: 1px solid color-mix(in srgb, var(--info) 35%, transparent);
  font-size: 12px;
}

.matrix-wrap {
  margin-top: 12px;
  overflow-x: auto;
}

.heatmap-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 3px;
  font-size: 12px;
  min-width: 360px;
}

.heatmap-table th {
  color: var(--text-muted);
  font-weight: 600;
  padding: 6px 4px;
  text-align: center;
}

.heatmap-table .corner {
  font-size: 11px;
}

.heatmap-table td {
  text-align: center;
  padding: 8px 4px;
  border-radius: 4px;
  cursor: pointer;
  color: var(--text);
  border: 1px solid transparent;
}

.heatmap-table td:hover,
.heatmap-table td.is-selected {
  border-color: var(--accent);
}

.line-scroll {
  overflow-x: auto;
}

.line-svg {
  width: 100%;
  min-width: 520px;
  height: 136px;
  display: block;
}

.status-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}

.loading-box {
  padding: 36px;
  text-align: center;
  color: var(--text-muted);
}

.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}
.cyan {
  color: var(--info);
}
.small {
  font-size: 11px;
}

@media (max-width: 820px) {
  .dual-charts,
  .pattern-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .ratio-section {
    grid-template-columns: 1fr;
  }
}
</style>
