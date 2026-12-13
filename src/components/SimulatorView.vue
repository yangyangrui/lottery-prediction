<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import {
  defaultPrizeForUnit,
  PLAY_PRESETS,
  runAutoSimPnL,
  type BetPlayType,
} from '@/utils/betSimulator'

const {
  records,
  loading,
  errorText,
  topK,
  backtestSpan,
  backtestSummary,
  setTopK,
  setBacktestSpan,
  refresh,
} = useLotteryData()

const {
  settledTickets,
  summary: mySummary,
  removeTicket,
  clearTickets,
} = useSimLedger(() => records.value)

const mode = ref<'auto' | 'mine'>('auto')
const playType = ref<BetPlayType>('four_duplex')
const unitPrice = ref<number>(2)
const prizePerBet = ref<number>(defaultPrizeForUnit('four_duplex', 2))

watch([playType, unitPrice], ([pt, up]) => {
  prizePerBet.value = defaultPrizeForUnit(pt, up)
})

const autoReport = computed(() => {
  if (!backtestSummary.value) return null
  const safeUnit = Math.max(0.1, Number(unitPrice.value) || 2)
  const safePrize = Math.max(0, Number(prizePerBet.value) || 0)
  return runAutoSimPnL(backtestSummary.value, playType.value, safeUnit, safePrize)
})

/** 资金曲线 SVG 坐标计算 */
const curveGeometry = computed(() => {
  const pts = autoReport.value?.curvePoints ?? []
  if (pts.length === 0) {
    return { poly: '', zeroY: 70, minVal: 0, maxVal: 0, dots: [] as Array<{ x: number; y: number; period: string; cumProfit: number; profit: number }> }
  }
  const vals = pts.map((p) => p.cumProfit)
  const minVal = Math.min(0, ...vals)
  const maxVal = Math.max(0, ...vals)
  const span = Math.max(10, maxVal - minVal)

  const padL = 54
  const padR = 16
  const padT = 16
  const padB = 24
  const width = 640
  const height = 160
  const innerW = width - padL - padR
  const innerH = height - padT - padB

  const toY = (v: number) => padT + ((maxVal - v) / span) * innerH
  const zeroY = toY(0)

  const dots = pts.map((p, idx) => {
    const x = padL + (pts.length === 1 ? innerW / 2 : (idx / (pts.length - 1)) * innerW)
    const y = toY(p.cumProfit)
    return { x, y, period: p.period, cumProfit: p.cumProfit, profit: p.profit }
  })

  return {
    poly: dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(' '),
    zeroY,
    minVal,
    maxVal,
    dots,
  }
})

function formatMoney(v: number, withSign = false): string {
  const abs = Math.abs(v).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
  if (withSign) {
    if (v > 0) return `+¥${abs}`
    if (v < 0) return `-¥${abs}`
  }
  return v < 0 ? `-¥${abs}` : `¥${abs}`
}

function formatPct(r: number): string {
  const sign = r > 0 ? '+' : ''
  return `${sign}${(r * 100).toFixed(1)}%`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 顶部模式切换 -->
      <section class="card head-bar">
        <div>
          <h2>模拟打码 &amp; 盈亏统计</h2>
          <p class="sub-desc">按真实开奖核对模拟投入、中奖金额与净盈亏，支持自定义单注金额与赔率奖金。</p>
        </div>

        <div class="mode-switch">
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-on': mode === 'auto' }"
            @click="mode = 'auto'"
          >
            往期自动模拟盈亏
          </button>
          <button
            type="button"
            class="mode-btn"
            :class="{ 'is-on': mode === 'mine' }"
            @click="mode = 'mine'"
          >
            我的模拟打码单 ({{ settledTickets.length }})
          </button>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <!-- ==================== 模式 1：往期自动模拟盈亏 ==================== -->
      <template v-if="mode === 'auto'">
        <!-- 策略与赔率参数区 -->
        <section class="card param-card">
          <div class="param-row">
            <div class="param-group">
              <span class="param-label">模拟玩法</span>
              <div class="pill-row">
                <button
                  v-for="p in Object.values(PLAY_PRESETS)"
                  :key="p.id"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': playType === p.id }"
                  @click="playType = p.id"
                >
                  {{ p.shortName }}
                </button>
              </div>
            </div>

            <div class="param-group">
              <span class="param-label">模拟期数</span>
              <div class="pill-row">
                <button
                  v-for="span in [20, 30, 50]"
                  :key="span"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': backtestSpan === span }"
                  @click="setBacktestSpan(span)"
                >
                  近{{ span }}期
                </button>
              </div>
            </div>

            <div v-if="playType !== 'four_direct'" class="param-group">
              <span class="param-label">每位胆码</span>
              <div class="pill-row">
                <button
                  v-for="k in [3, 4, 5]"
                  :key="k"
                  type="button"
                  class="chip-btn"
                  :class="{ 'is-on': topK === k }"
                  @click="setTopK(k)"
                >
                  {{ k }}码
                </button>
              </div>
            </div>
          </div>

          <div class="param-row money-row">
            <label class="num-field">
              <span>单注金额（元）</span>
              <input v-model.number="unitPrice" type="number" min="0.5" step="0.5" class="field-input" />
            </label>
            <label class="num-field">
              <span>单注中奖奖金（元，可自定义）</span>
              <input v-model.number="prizePerBet" type="number" min="1" step="10" class="field-input" />
            </label>
            <span class="play-note">{{ PLAY_PRESETS[playType].desc }}</span>
          </div>
        </section>

        <div v-if="loading && !autoReport" class="loading-box">正在按历史开奖核算模拟盈亏…</div>

        <template v-if="autoReport">
          <!-- 4 个盈亏核心 KPI -->
          <section class="kpi-grid">
            <div class="kpi-card">
              <span class="kpi-lbl">累计净盈亏</span>
              <strong
                class="kpi-val mono"
                :class="autoReport.netProfit >= 0 ? 'is-profit' : 'is-loss'"
              >
                {{ formatMoney(autoReport.netProfit, true) }}
              </strong>
              <span class="kpi-sub">
                盈利率 <b :class="autoReport.roi >= 0 ? 'is-profit' : 'is-loss'">{{ formatPct(autoReport.roi) }}</b>
              </span>
            </div>

            <div class="kpi-card">
              <span class="kpi-lbl">累计模拟投入</span>
              <strong class="kpi-val mono">{{ formatMoney(autoReport.totalCost) }}</strong>
              <span class="kpi-sub">共 {{ autoReport.totalPeriods }} 期 · {{ autoReport.totalBets.toLocaleString() }} 注</span>
            </div>

            <div class="kpi-card">
              <span class="kpi-lbl">累计模拟中奖</span>
              <strong class="kpi-val mono is-gold">{{ formatMoney(autoReport.totalPrize) }}</strong>
              <span class="kpi-sub">最高盈利峰值 {{ formatMoney(autoReport.maxPeak, true) }}</span>
            </div>

            <div class="kpi-card">
              <span class="kpi-lbl">中奖期数 / 胜率</span>
              <strong class="kpi-val mono is-cyan">
                {{ autoReport.winPeriods }} / {{ autoReport.totalPeriods }}
              </strong>
              <span class="kpi-sub">
                胜率 {{ (autoReport.winRate * 100).toFixed(1) }}% · 最大回撤 {{ formatMoney(autoReport.maxDrawdown) }}
              </span>
            </div>
          </section>

          <!-- 累计盈亏走势曲线 -->
          <section class="card">
            <div class="chart-head">
              <h3>累计盈亏资金曲线（单位：元）</h3>
              <span class="muted small">虚线为 0 元保本线，上方为盈利，下方为亏损</span>
            </div>

            <div class="curve-wrap">
              <svg class="curve-svg" viewBox="0 0 640 160">
                <!-- 0 基准线 -->
                <line
                  x1="54"
                  :y1="curveGeometry.zeroY"
                  x2="624"
                  :y2="curveGeometry.zeroY"
                  stroke="#6e7681"
                  stroke-dasharray="4 4"
                />
                <text x="48" :y="curveGeometry.zeroY + 3" text-anchor="end" fill="#8b949e" font-size="10">0</text>
                <text x="48" y="20" text-anchor="end" fill="#3fb950" font-size="9">
                  {{ Math.round(curveGeometry.maxVal) }}
                </text>
                <text x="48" y="138" text-anchor="end" fill="#f85149" font-size="9">
                  {{ Math.round(curveGeometry.minVal) }}
                </text>

                <polyline
                  :points="curveGeometry.poly"
                  fill="none"
                  :stroke="autoReport.netProfit >= 0 ? '#3fb950' : '#f85149'"
                  stroke-width="2.2"
                  stroke-linejoin="round"
                />

                <g v-for="(pt, idx) in curveGeometry.dots" :key="pt.period">
                  <circle
                    :cx="pt.x"
                    :cy="pt.y"
                    r="3.2"
                    :fill="pt.cumProfit >= 0 ? '#3fb950' : '#f85149'"
                  >
                    <title>第 {{ pt.period }} 期 | 当期 {{ formatMoney(pt.profit, true) }} | 累计 {{ formatMoney(pt.cumProfit, true) }}</title>
                  </circle>
                  <text
                    v-if="idx === 0 || idx === curveGeometry.dots.length - 1 || idx % 6 === 0"
                    :x="pt.x"
                    y="154"
                    text-anchor="middle"
                    fill="#6e7681"
                    font-size="9"
                  >
                    {{ pt.period.slice(-3) }}
                  </text>
                </g>
              </svg>
            </div>
          </section>

          <!-- 逐期模拟打码盈亏明细表 -->
          <section class="card">
            <h3 class="tbl-title">逐期模拟打码盈亏明细（最新期在前）</h3>
            <div class="table-wrap">
              <table class="pnl-table">
                <thead>
                  <tr>
                    <th>期号</th>
                    <th>开奖前四</th>
                    <th>系统模拟方案</th>
                    <th>注数</th>
                    <th>投入</th>
                    <th>中奖</th>
                    <th>本期盈亏</th>
                    <th>累计盈亏</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in autoReport.rowsNewestFirst" :key="row.period" :class="{ 'is-won-row': row.won }">
                    <td class="mono">
                      <div>{{ row.period }}</div>
                      <small class="muted">{{ row.day }}</small>
                    </td>
                    <td class="mono">
                      <span class="draw-code">{{ row.actual4 }}</span>
                      <span class="fifth-dim">{{ row.actual5th }}</span>
                    </td>
                    <td class="scheme-col mono">{{ row.betLabel }}</td>
                    <td class="mono">{{ row.bets }}</td>
                    <td class="mono">{{ formatMoney(row.cost) }}</td>
                    <td class="mono" :class="{ 'is-gold': row.prize > 0 }">
                      {{ row.prize > 0 ? formatMoney(row.prize) : '—' }}
                    </td>
                    <td class="mono strong" :class="row.profit >= 0 ? 'is-profit' : 'is-loss'">
                      {{ formatMoney(row.profit, true) }}
                    </td>
                    <td class="mono" :class="row.cumProfit >= 0 ? 'is-profit' : 'is-loss'">
                      {{ formatMoney(row.cumProfit, true) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </template>
      </template>

      <!-- ==================== 模式 2：我的模拟打码单 ==================== -->
      <template v-else>
        <section class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-lbl">已开奖净盈亏</span>
            <strong class="kpi-val mono" :class="mySummary.netProfit >= 0 ? 'is-profit' : 'is-loss'">
              {{ formatMoney(mySummary.netProfit, true) }}
            </strong>
            <span class="kpi-sub">已结算 {{ mySummary.settledCount }} 单 · 待开奖 {{ mySummary.pendingCount }} 单</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-lbl">累计模拟投入</span>
            <strong class="kpi-val mono">{{ formatMoney(mySummary.totalCost) }}</strong>
            <span class="kpi-sub">共 {{ mySummary.totalTickets }} 笔模拟打码单</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-lbl">累计中奖金额</span>
            <strong class="kpi-val mono is-gold">{{ formatMoney(mySummary.totalPrize) }}</strong>
            <span class="kpi-sub">中奖 {{ mySummary.winCount }} 单</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-lbl">已结算盈利率</span>
            <strong class="kpi-val mono is-cyan">{{ formatPct(mySummary.roi) }}</strong>
            <span class="kpi-sub">记录保存在当前浏览器本地</span>
          </div>
        </section>

        <section class="card">
          <div class="chart-head">
            <h3>我的模拟打码记录</h3>
            <button
              v-if="settledTickets.length > 0"
              type="button"
              class="chip-btn"
              @click="clearTickets"
            >
              清空全部记录
            </button>
          </div>

          <div v-if="settledTickets.length === 0" class="empty-box">
            还没有手动模拟打码记录。你可以切到「选号预测」页面选好号码，点击「模拟打码下单」记在这里，开奖后会自动核对盈亏。
          </div>

          <div v-else class="ticket-list">
            <div v-for="t in settledTickets" :key="t.id" class="ticket-card">
              <div class="ticket-top">
                <div>
                  <strong class="mono">第 {{ t.targetPeriod }} 期</strong>
                  <span class="ticket-note">{{ t.note || PLAY_PRESETS[t.playType].shortName }}</span>
                  <small class="muted">{{ t.createdAt }}</small>
                </div>
                <div class="ticket-right">
                  <span
                    class="status-tag"
                    :class="
                      t.status === 'won'
                        ? 'is-won'
                        : t.status === 'lost'
                          ? 'is-lost'
                          : 'is-pending'
                    "
                  >
                    {{ t.status === 'won' ? '已中奖' : t.status === 'lost' ? '未中奖' : '待开奖' }}
                  </span>
                  <button type="button" class="del-btn" @click="removeTicket(t.id)">删除</button>
                </div>
              </div>

              <div class="ticket-body mono">
                <div v-if="t.directCodes">直选号码：{{ t.directCodes.join('  ') }}</div>
                <div v-else-if="t.positions">
                  万:{{ t.positions[0].join('') || '—' }} · 千:{{ t.positions[1].join('') || '—' }} · 百:{{ t.positions[2].join('') || '—' }}
                  <span v-if="t.playType !== 'three_duplex'"> · 十:{{ t.positions[3].join('') || '—' }}</span>
                </div>
                <div v-if="t.actual4" class="actual-line">
                  开奖前四位：<strong>{{ t.actual4 }}</strong>（命中 {{ t.hitCount }} 位）
                </div>
              </div>

              <div class="ticket-foot mono">
                <span>{{ t.bets }}注 × ¥{{ t.unitPrice }} = 投入 {{ formatMoney(t.cost) }}</span>
                <span>
                  <template v-if="t.status === 'pending'">
                    预计单注奖金 {{ formatMoney(t.prizePerBet) }}
                  </template>
                  <template v-else>
                    中奖 {{ formatMoney(t.prize) }} · 盈亏
                    <strong :class="t.profit >= 0 ? 'is-profit' : 'is-loss'">
                      {{ formatMoney(t.profit, true) }}
                    </strong>
                  </template>
                </span>
              </div>
            </div>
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

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
}

.head-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.head-bar h2 {
  margin: 0;
  font-size: 18px;
}

.sub-desc {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.mode-switch {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 3px;
  gap: 4px;
}

.mode-btn {
  padding: 7px 14px;
  border-radius: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}

.mode-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 600;
}

.param-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.param-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
}

.param-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.param-label {
  font-size: 12px;
  color: var(--text-secondary);
}

.pill-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.money-row {
  padding-top: 10px;
  border-top: 1px solid var(--border-subtle);
}

.num-field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}

.num-field input {
  width: 96px;
  padding: 5px 8px;
  font-size: 13px;
}

.play-note {
  font-size: 12px;
  color: var(--text-muted);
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
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-lbl {
  font-size: 12px;
  color: var(--text-secondary);
}

.kpi-val {
  font-size: 22px;
}

.kpi-sub {
  font-size: 11px;
  color: var(--text-muted);
}

.is-profit {
  color: var(--success);
}
.is-loss {
  color: var(--danger);
}
.is-gold {
  color: var(--accent);
}
.is-cyan {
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

.chart-head h3,
.tbl-title {
  margin: 0;
  font-size: 15px;
}

.tbl-title {
  margin-bottom: 10px;
}

.curve-wrap {
  overflow-x: auto;
}

.curve-svg {
  width: 100%;
  min-width: 480px;
  height: 160px;
  display: block;
}

.table-wrap {
  overflow-x: auto;
}

.pnl-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.pnl-table th,
.pnl-table td {
  padding: 8px;
  text-align: left;
  border-bottom: 1px solid var(--border-subtle);
  white-space: nowrap;
}

.pnl-table th {
  color: var(--text-muted);
  font-weight: 500;
}

.pnl-table tr.is-won-row {
  background: color-mix(in srgb, var(--success) 7%, transparent);
}

.draw-code {
  font-size: 14px;
  font-weight: 700;
  color: var(--accent);
  letter-spacing: 0.08em;
}

.fifth-dim {
  margin-left: 3px;
  opacity: 0.35;
}

.scheme-col {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-secondary);
}

.ticket-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ticket-card {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ticket-top,
.ticket-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.ticket-note {
  margin: 0 8px;
  font-size: 12px;
  color: var(--accent);
}

.ticket-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-tag {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
}

.status-tag.is-won {
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}
.status-tag.is-lost {
  background: color-mix(in srgb, var(--danger) 15%, transparent);
  color: var(--danger);
}
.status-tag.is-pending {
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
}

.del-btn {
  font-size: 11px;
  color: var(--text-muted);
}

.del-btn:hover {
  color: var(--danger);
}

.ticket-body {
  font-size: 13px;
  color: var(--text);
}

.actual-line {
  margin-top: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

.ticket-foot {
  font-size: 12px;
  color: var(--text-secondary);
  padding-top: 8px;
  border-top: 1px solid var(--border-subtle);
}

.empty-box,
.loading-box {
  padding: 36px 16px;
  text-align: center;
  color: var(--text-muted);
  font-size: 13px;
}

.error-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, transparent);
}

.mono {
  font-family: var(--font-mono);
}
.muted {
  color: var(--text-muted);
}
.small {
  font-size: 11px;
}
.strong {
  font-weight: 700;
}

@media (max-width: 900px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .kpi-grid {
    grid-template-columns: 1fr;
  }
}
</style>
