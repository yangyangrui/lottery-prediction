<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'

const {
  loading,
  errorText,
  topK,
  backtestSpan,
  backtestSummary,
  setTopK,
  setBacktestSpan,
  refresh,
} = useLotteryData()

type FilterMode = 'all' | 'all4' | 'stage1' | 'hit3plus'

const filterMode = ref<FilterMode>('all')
const searchQuery = ref('')
const expandedPeriod = ref<string | null>(null)

const filteredItems = computed(() => {
  const items = backtestSummary.value?.items ?? []
  const q = searchQuery.value.trim()
  return items.filter((item) => {
    if (q && !item.period.includes(q) && !item.day.includes(q)) return false
    if (filterMode.value === 'all4') return item.all4DuplexHit
    if (filterMode.value === 'stage1') return item.stage1DuplexHit
    if (filterMode.value === 'hit3plus') return item.hitCount >= 3
    return true
  })
})

/** 按时间升序（旧 -> 新）用于 SVG 命中趋势图 */
const chartSeries = computed(() => {
  const items = backtestSummary.value?.items ?? []
  return [...items].reverse()
})

function toggleExpand(period: string) {
  expandedPeriod.value = expandedPeriod.value === period ? null : period
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 顶部控制栏 -->
      <section class="panel-card toolbar-card">
        <div>
          <h2>往期预测复盘（无未来函数回测）</h2>
          <p class="sub-desc">
            每一期往期预测均严格只使用该期之前的历史数据推算，点击任意一期可查看当时第一阶段（前三位）与第二阶段（定第四位）完整方案。
          </p>
        </div>

        <div class="toolbar-controls">
          <div class="segmented">
            <button
              v-for="span in [20, 30, 50]"
              :key="span"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': backtestSpan === span }"
              @click="setBacktestSpan(span)"
            >
              近 {{ span }} 期
            </button>
          </div>
          <div class="segmented">
            <button
              v-for="k in [3, 4, 5]"
              :key="k"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': topK === k }"
              @click="setTopK(k)"
            >
              {{ k }}码
            </button>
          </div>
        </div>
      </section>

      <div v-if="errorText" class="status-banner">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !backtestSummary" class="loading-box">正在计算往期滚动回测…</div>

      <template v-if="backtestSummary">
        <!-- KPI 统计卡片 -->
        <section class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">前四位定位全中</span>
            <strong class="kpi-val is-green mono">
              {{ backtestSummary.all4DuplexHitCount }} / {{ backtestSummary.total }}
            </strong>
            <span class="kpi-sub">命中率 {{ pct(backtestSummary.all4DuplexHitRate) }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">前三位（排三）全中</span>
            <strong class="kpi-val is-gold mono">
              {{ backtestSummary.stage1DuplexHitCount }} / {{ backtestSummary.total }}
            </strong>
            <span class="kpi-sub">命中率 {{ pct(backtestSummary.stage1DuplexHitRate) }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">期均命中位数</span>
            <strong class="kpi-val is-cyan mono">{{ backtestSummary.avgHitCount.toFixed(2) }} / 4</strong>
            <span class="kpi-sub">每位 {{ backtestSummary.topK }} 码（随机均值 {{ (backtestSummary.topK * 0.4).toFixed(2) }}）</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">分位命中率（万/千/百/十）</span>
            <div class="pos-rates mono">
              <span>万 {{ pct(backtestSummary.posHitRates[0]) }}</span>
              <span>千 {{ pct(backtestSummary.posHitRates[1]) }}</span>
              <span>百 {{ pct(backtestSummary.posHitRates[2]) }}</span>
              <span class="cyan">十 {{ pct(backtestSummary.posHitRates[3]) }}</span>
            </div>
            <span class="kpi-sub">直选Top10命中：前三 {{ backtestSummary.directStage1HitCount }} / 前四 {{ backtestSummary.directAll4HitCount }}</span>
          </div>
        </section>

        <!-- 每期命中位数可视化柱状图 -->
        <section class="panel-card">
          <div class="chart-head">
            <h3>近期逐期命中位数走势（0–4 位）</h3>
            <div class="legend">
              <span><i class="dot is-green" />4位全中</span>
              <span><i class="dot is-gold" />命中3位</span>
              <span><i class="dot is-cyan" />命中2位</span>
              <span><i class="dot is-dim" />0–1位</span>
            </div>
          </div>

          <div class="hit-chart-wrap">
            <svg
              class="hit-svg"
              :viewBox="`0 0 ${Math.max(360, chartSeries.length * 22)} 120`"
              preserveAspectRatio="none"
            >
              <line
                v-for="lv in [1, 2, 3, 4]"
                :key="lv"
                x1="0"
                :y1="100 - lv * 22"
                :x2="Math.max(360, chartSeries.length * 22)"
                :y2="100 - lv * 22"
                stroke="#21262d"
                stroke-dasharray="3 3"
              />
              <g v-for="(item, idx) in chartSeries" :key="item.period">
                <rect
                  :x="idx * 22 + 4"
                  :y="100 - Math.max(0.25, item.hitCount) * 22"
                  width="14"
                  :height="Math.max(0.25, item.hitCount) * 22"
                  rx="3"
                  :fill="
                    item.hitCount === 4
                      ? '#3fb950'
                      : item.hitCount === 3
                        ? '#f0a500'
                        : item.hitCount === 2
                          ? '#58a6ff'
                          : '#30363d'
                  "
                >
                  <title>第 {{ item.period }} 期：命中 {{ item.hitCount }}/4 位（实际 {{ item.actual4.join('') }}）</title>
                </rect>
                <text
                  v-if="idx % 5 === 0 || idx === chartSeries.length - 1"
                  :x="idx * 22 + 11"
                  y="115"
                  text-anchor="middle"
                  fill="#6e7681"
                  font-size="9"
                >
                  {{ item.period.slice(-3) }}
                </text>
              </g>
            </svg>
          </div>
        </section>

        <!-- 往期预测查询与筛选列表 -->
        <section class="panel-card">
          <div class="list-toolbar">
            <div class="filter-chips">
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': filterMode === 'all' }"
                @click="filterMode = 'all'"
              >
                全部 ({{ backtestSummary.total }})
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': filterMode === 'all4' }"
                @click="filterMode = 'all4'"
              >
                前四全中 ({{ backtestSummary.all4DuplexHitCount }})
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': filterMode === 'stage1' }"
                @click="filterMode = 'stage1'"
              >
                前三全中 ({{ backtestSummary.stage1DuplexHitCount }})
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ 'is-on': filterMode === 'hit3plus' }"
                @click="filterMode = 'hit3plus'"
              >
                命中≥3位
              </button>
            </div>

            <input
              v-model="searchQuery"
              type="search"
              class="field-input search-input"
              placeholder="搜期号或日期，如 26300"
            />
          </div>

          <div v-if="filteredItems.length === 0" class="empty-tip">当前筛选条件下没有匹配期号</div>

          <div class="history-list">
            <article
              v-for="item in filteredItems"
              :key="item.period"
              class="history-row"
              :class="{ 'is-all4': item.all4DuplexHit }"
            >
              <button type="button" class="history-summary" @click="toggleExpand(item.period)">
                <div class="col-period">
                  <strong class="mono">{{ item.period }}</strong>
                  <small class="muted">{{ item.day }}</small>
                </div>

                <div class="col-actual">
                  <span class="col-tag">实际前四</span>
                  <div class="actual-balls">
                    <span
                      v-for="(d, idx) in item.actual4"
                      :key="idx"
                      class="a-ball"
                      :class="{ 'is-hit': item.posHits[idx] }"
                    >
                      {{ d }}
                    </span>
                    <span class="a-ball is-fifth">{{ item.actual5th }}</span>
                  </div>
                </div>

                <div class="col-pred">
                  <span class="col-tag">当时定位胆码</span>
                  <div class="pred-duplex mono">
                    <span v-for="(picks, pIdx) in item.prediction.final.duplex" :key="pIdx" class="pred-group">
                      <em :class="{ 'is-hit-pos': item.posHits[pIdx] }">{{ ['万', '千', '百', '十'][pIdx] }}</em>
                      {{ picks.join('') }}
                    </span>
                  </div>
                </div>

                <div class="col-result">
                  <span
                    class="hit-badge mono"
                    :class="
                      item.all4DuplexHit
                        ? 'is-green'
                        : item.stage1DuplexHit
                          ? 'is-gold'
                          : item.hitCount >= 2
                            ? 'is-cyan'
                            : 'is-dim'
                    "
                  >
                    {{ item.hitCount }}/4 位
                  </span>
                  <span class="expand-hint">{{ expandedPeriod === item.period ? '收起' : '详情' }}</span>
                </div>
              </button>

              <!-- 展开详情：还原该期两阶段推算 -->
              <div v-if="expandedPeriod === item.period" class="history-detail">
                <div class="detail-grid">
                  <div class="detail-box">
                    <div class="detail-title is-gold">第一阶段：排列三前三位候选</div>
                    <div class="detail-codes mono">
                      <span
                        v-for="c in item.prediction.stage1.topCombos"
                        :key="c.code"
                        class="code-chip"
                        :class="{ 'is-exact': c.code === item.actual4.slice(0, 3).join('') }"
                      >
                        {{ c.code }}
                      </span>
                    </div>
                  </div>

                  <div class="detail-box">
                    <div class="detail-title is-cyan">第二阶段：定第四位（十位）推荐</div>
                    <div class="detail-codes mono">
                      <span
                        v-for="d in item.prediction.stage2.picks"
                        :key="d"
                        class="code-chip"
                        :class="{ 'is-exact': d === item.actual4[3] }"
                      >
                        {{ d }}
                      </span>
                    </div>
                  </div>
                </div>

                <div class="detail-box full-w">
                  <div class="detail-title">最终输出：精选直选前四位 Top 10</div>
                  <div class="detail-codes mono">
                    <span
                      v-for="c in item.prediction.final.directCombos"
                      :key="c.code"
                      class="code-chip"
                      :class="{ 'is-exact': c.code === item.actual4.join('') }"
                    >
                      <span class="s1-part">{{ c.stage1Code }}</span><span class="s2-part">{{ c.fourthDigit }}</span>
                    </span>
                  </div>
                </div>
              </div>
            </article>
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

.toolbar-card {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.toolbar-card h2 {
  margin: 0;
  font-size: 18px;
}

.sub-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.toolbar-controls {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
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

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}

.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-label {
  font-size: 12px;
  color: var(--text-secondary);
}

.kpi-val {
  font-size: 22px;
}

.kpi-val.is-green {
  color: var(--success);
}
.kpi-val.is-gold {
  color: var(--accent);
}
.kpi-val.is-cyan {
  color: var(--info);
}

.kpi-sub {
  font-size: 11px;
  color: var(--text-muted);
}

.pos-rates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 8px;
  font-size: 12px;
  font-weight: 600;
}

.cyan {
  color: var(--info);
}

.chart-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}

.chart-head h3 {
  margin: 0;
  font-size: 15px;
}

.legend {
  display: flex;
  gap: 12px;
  font-size: 11px;
  color: var(--text-secondary);
}

.dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  margin-right: 4px;
}

.dot.is-green {
  background: #3fb950;
}
.dot.is-gold {
  background: #f0a500;
}
.dot.is-cyan {
  background: #58a6ff;
}
.dot.is-dim {
  background: #30363d;
}

.hit-chart-wrap {
  overflow-x: auto;
}

.hit-svg {
  width: 100%;
  min-width: 360px;
  height: 120px;
  display: block;
}

.list-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 12px;
}

.filter-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.search-input {
  padding: 6px 10px;
  font-size: 12px;
  width: 210px;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-row {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  overflow: hidden;
}

.history-row.is-all4 {
  border-color: color-mix(in srgb, var(--success) 55%, var(--border-subtle));
}

.history-summary {
  width: 100%;
  text-align: left;
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 110px 165px 1fr 110px;
  align-items: center;
  gap: 12px;
}

.history-summary:hover {
  background: rgba(255, 255, 255, 0.02);
}

.col-period {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.col-period strong {
  font-size: 14px;
}

.col-tag {
  display: block;
  font-size: 10px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.actual-balls {
  display: flex;
  gap: 5px;
}

.a-ball {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
  background: var(--inset);
  color: var(--text-secondary);
}

.a-ball.is-hit {
  background: var(--success);
  color: #08150c;
}

.a-ball.is-fifth {
  opacity: 0.35;
  border: 1px dashed var(--border);
}

.pred-duplex {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.pred-group em {
  font-style: normal;
  color: var(--text-muted);
  margin-right: 3px;
}

.pred-group em.is-hit-pos {
  color: var(--success);
  font-weight: 700;
}

.col-result {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.hit-badge {
  font-size: 12px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.hit-badge.is-green {
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}
.hit-badge.is-gold {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
}
.hit-badge.is-cyan {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}
.hit-badge.is-dim {
  background: var(--inset);
  color: var(--text-muted);
}

.expand-hint {
  font-size: 11px;
  color: var(--text-muted);
}

.history-detail {
  padding: 12px;
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-raised);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.detail-grid {
  display: grid;
  grid-template-columns: 1.5fr 1fr;
  gap: 10px;
}

.detail-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  padding: 10px;
}

.detail-title {
  font-size: 11px;
  color: var(--text-secondary);
  margin-bottom: 8px;
  font-weight: 600;
}

.detail-title.is-gold {
  color: var(--accent);
}
.detail-title.is-cyan {
  color: var(--info);
}

.detail-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.code-chip {
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--surface);
  border: 1px solid var(--border);
  font-size: 13px;
  font-weight: 600;
}

.code-chip.is-exact {
  border-color: var(--success);
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}

.s1-part {
  color: var(--accent);
}
.s2-part {
  color: var(--info);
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

.loading-box,
.empty-tip {
  padding: 32px;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
}

.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}

@media (max-width: 900px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .history-summary {
    grid-template-columns: 1fr 1fr;
  }
  .col-pred {
    grid-column: 1 / -1;
  }
  .detail-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .kpi-grid {
    grid-template-columns: 1fr;
  }
  .search-input {
    width: 100%;
  }
}
</style>
