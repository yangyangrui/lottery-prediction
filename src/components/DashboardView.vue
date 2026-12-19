<script setup lang="ts">
import { computed, ref } from 'vue'

import HighLowTrendMatrix from '@/components/HighLowTrendMatrix.vue'
import RadialGauge from '@/components/RadialGauge.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { ALL_TIERS, FIVE_POSITIONS, TIER_NAMES, type PosZonePref } from '@/utils/fourDigitEngine'

const emit = defineEmits<{
  (e: 'navigate', tab: 'daily' | 'multi' | 'lab' | 'data'): void
}>()

const {
  records,
  latestRecord,
  loading,
  errorText,
  unitPrice,
  odds,
  highLowReview,
  dailyRecommendation,
  dailyShuffle,
  dailySeedMode,
  dailyLedger,
  blind100,
  refreshDailyRecommendation,
  toggleDailySeedMode,
  applyDailyRecommendation,
  refresh,
} = useLotteryData()

const { players, leaderboard, addTicket } = useSimLedger(() => records.value)

const selectedPlayerId = ref(players.value[0]?.id ?? 'default')
const toast = ref('')

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2600)
}

function zoneLabel(z: PosZonePref): string {
  if (z === 'high') return '用高'
  if (z === 'low') return '用低'
  return '高低混'
}

function fmtCode(line: { tier: number; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

function signedMoney(v: number) {
  const abs = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (v > 0) return `+¥${abs}`
  if (v < 0) return `-¥${abs}`
  return `¥0`
}

const recCost = computed(() => {
  const rec = dailyRecommendation.value
  if (!rec) return 0
  return rec.prediction.lines.reduce((s, l) => s + (l.mult || 1) * unitPrice.value, 0)
})

const activeBlind = computed(() => {
  if (!blind100.value) return null
  return dailySeedMode.value === 'fixed' ? blind100.value.fixedSeed : blind100.value.randomSeed
})

const blindRoiPct = computed(() => {
  if (!blind100.value || !activeBlind.value) return 0
  const cost = blind100.value.sampleDraws * blind100.value.costPerDraw
  return cost > 0 ? Math.round((activeBlind.value.netProfit / cost) * 100) : 0
})

// Equity curve SVG path from dailyLedger
const curveGeo = computed(() => {
  const pts = dailyLedger.value?.curve ?? []
  if (pts.length === 0) return { line: '', area: '', zeroY: 70, min: 0, max: 0 }
  const vals = [0, ...pts.map((p) => p.cum)]
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = Math.max(100, max - min)
  const W = 520
  const H = 136
  const pL = 10
  const pR = 10
  const pT = 12
  const pB = 12
  const iw = W - pL - pR
  const ih = H - pT - pB
  const toX = (i: number) => pL + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw)
  const toY = (v: number) => pT + ((max - v) / span) * ih
  const coords = pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.cum).toFixed(1)}`)
  const zeroY = toY(0)
  const line = coords.join(' ')
  const area = `${toX(0).toFixed(1)},${zeroY.toFixed(1)} ${line} ${toX(pts.length - 1).toFixed(1)},${zeroY.toFixed(1)}`
  return { line, area, zeroY, min, max }
})

async function copyDaily() {
  const rec = dailyRecommendation.value
  if (!rec) return
  const rows: string[] = []
  for (const tier of ALL_TIERS) {
    const grp = rec.prediction.byTier[tier]
    if (grp.length === 0) continue
    rows.push(`${TIER_NAMES[tier]} x${grp[0].mult || 1} ${grp.map((l) => (l.tier === 5 ? l.code5 : l.code4)).join(' ')}`)
  }
  try {
    await navigator.clipboard.writeText(rows.join('\n'))
    flash(`已复制第 ${rec.targetPeriod} 期每日推荐 ${rec.prediction.totalCombos} 注`)
  } catch {
    flash('浏览器不支持自动复制')
  }
}

function recordDailyToPlayer() {
  const rec = dailyRecommendation.value
  if (!rec) return
  const pObj = players.value.find((p) => p.id === selectedPlayerId.value) ?? players.value[0]
  addTicket({
    playerId: pObj?.id ?? 'default',
    playerName: pObj?.name ?? '我（主号）',
    source: 'daily',
    note: `${rec.patternLabel} · 种子#${rec.settings.seed} · 运气20%`,
    targetPeriod: rec.targetPeriod,
    summaryLabel: rec.prediction.summaryLabel,
    lines: rec.prediction.lines,
    unitPrice: unitPrice.value,
    odds: odds.value,
  })
  flash(`已为【${pObj?.name ?? '我'}】记入第 ${rec.targetPeriod} 期每日推荐单`)
}

function applyToLab() {
  applyDailyRecommendation()
  emit('navigate', 'lab')
}
</script>

<template>
  <div class="dash-scroll">
    <div class="dash-inner">
      <div v-if="errorText" class="err-banner">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重新拉取</button>
      </div>

      <!-- 顶部仪表盘 KPI & 圆环表盘区 -->
      <section class="hero-grid">
        <div class="panel hero-draw">
          <div class="panel-eyebrow">
            <span>LATEST DRAW · 最新开奖</span>
            <span class="period-pill mono">第 {{ latestRecord?.period ?? '—' }} 期</span>
          </div>
          <div v-if="latestRecord" class="balls-row">
            <span v-for="(d, idx) in latestRecord.digits" :key="idx" class="hero-ball" :class="{ 'is-dim': idx === 4 }">
              {{ d }}
            </span>
          </div>
          <div class="hero-foot">
            <span class="muted">开奖日 {{ latestRecord?.day ?? '—' }}</span>
            <span v-if="highLowReview" class="hl-pill mono">上期前四位 {{ highLowReview.prevRatio4 }}</span>
            <span class="next-pill mono">下期 {{ dailyRecommendation?.targetPeriod ?? '—' }}</span>
          </div>
        </div>

        <div class="panel gauges-panel">
          <div class="gauges-grid">
            <RadialGauge
              :value="activeBlind?.winRatePct ?? 0"
              :max="25"
              :display="`${activeBlind?.winRatePct ?? 0}%`"
              label="近100期有奖率"
              :sub="activeBlind ? `${activeBlind.winDraws}/100期命中` : '计算中…'"
              color="#f59e0b"
            />
            <RadialGauge
              :value="Math.max(0, Math.min(100, 50 + blindRoiPct / 4))"
              :max="100"
              :display="`${blindRoiPct >= 0 ? '+' : ''}${blindRoiPct}%`"
              label="100期盲测ROI"
              :sub="activeBlind ? `净盈亏 ${signedMoney(activeBlind.netProfit)}` : '计算中…'"
              :color="(activeBlind?.netProfit ?? 0) >= 0 ? '#10b981' : '#ef4444'"
            />
            <RadialGauge
              :value="highLowReview?.runsAccuracyPct ?? 55"
              :max="100"
              :display="`${highLowReview?.runsAccuracyPct ?? 55}%`"
              label="游程高低准确率"
              :sub="`旧版16形态 ${highLowReview?.oldTop1AccuracyPct ?? 48.5}%`"
              color="#38bdf8"
            />
          </div>
        </div>
      </section>

      <div v-if="loading && !dailyRecommendation" class="loading-box">正在同步开奖数据并计算仪表盘指标…</div>

      <!-- 中部主双栏：今日每日推荐行动台 + 每日推荐收益曲线与100期盲测 -->
      <section v-if="dailyRecommendation" class="main-grid">
        <div class="panel rec-panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">DAILY RECOMMENDATION · 今日精选方案</div>
              <h2 class="mono">
                第 {{ dailyRecommendation.targetPeriod }} 期 · 三字定主力单
                <span class="gold">¥{{ recCost }}/期</span>
              </h2>
            </div>
            <div class="head-actions">
              <button type="button" class="ghost-btn" @click="toggleDailySeedMode">
                种子：{{ dailySeedMode === 'fixed' ? '固定#8' : '每期随机' }}
              </button>
              <button type="button" class="ghost-btn" @click="refreshDailyRecommendation">
                🔄 换一批<span v-if="dailyShuffle > 0">({{ dailyShuffle + 1 }})</span>
              </button>
            </div>
          </div>

          <div class="meta-tags mono">
            <span class="m-tag">
              高低：
              <b
                v-for="(pos, idx) in FIVE_POSITIONS.slice(0, 4)"
                :key="pos"
                class="z-chip"
                :class="`is-${dailyRecommendation.settings.posZones[idx]}`"
              >
                {{ pos }}{{ zoneLabel(dailyRecommendation.settings.posZones[idx]) }}
              </b>
            </span>
            <span class="m-tag">三字10(x2) + 二字8(x1) + 四字2(x1)</span>
            <span class="m-tag">核心4码 · 运气20% · #{{ dailyRecommendation.settings.seed }}</span>
          </div>

          <div class="reason-lines">
            <div>{{ dailyRecommendation.reason }}</div>
            <div v-if="dailyRecommendation.hexagram" class="iching-line">
              ☯ 梅花易数：{{ dailyRecommendation.hexagram.summary }}
            </div>
          </div>

          <div class="codes-board mono">
            <span
              v-for="l in dailyRecommendation.prediction.lines"
              :key="'d-' + l.code5"
              class="c-pill"
              :class="`is-t${l.tier}`"
              :title="`${TIER_NAMES[l.tier]} · ${l.posLabel}`"
            >
              {{ fmtCode(l) }}
            </span>
          </div>

          <div class="rec-action-bar">
            <div class="player-record-group">
              <select v-model="selectedPlayerId" class="field-input player-sel">
                <option v-for="p in players" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
              <button type="button" class="primary-btn" @click="recordDailyToPlayer">
                + 记入该玩家模拟单
              </button>
            </div>
            <div class="sec-btns">
              <button type="button" class="ghost-btn" @click="copyDaily">复制20注</button>
              <button type="button" class="ghost-btn" @click="applyToLab">进入实验室精调 →</button>
            </div>
          </div>
          <div v-if="toast" class="toast-msg">{{ toast }}</div>
        </div>

        <!-- 右侧：每日推荐收益曲线 + 100期盲测对比 -->
        <div class="panel chart-panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">EQUITY CURVE · 每日推荐近 {{ dailyLedger?.sampleDraws ?? 60 }} 期累计盈亏</div>
              <h2 class="mono" :class="(dailyLedger?.netProfit ?? 0) >= 0 ? 'green' : 'red'">
                {{ signedMoney(dailyLedger?.netProfit ?? 0) }}
                <small class="muted">（有奖 {{ dailyLedger?.winDraws ?? 0 }}/{{ dailyLedger?.sampleDraws ?? 0 }} 期）</small>
              </h2>
            </div>
            <button type="button" class="link-btn" @click="emit('navigate', 'daily')">
              看逐期怎么打的 →
            </button>
          </div>

          <div class="svg-box">
            <svg viewBox="0 0 520 136" class="eq-svg">
              <defs>
                <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.32" />
                  <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.0" />
                </linearGradient>
              </defs>
              <line x1="10" :y1="curveGeo.zeroY" x2="510" :y2="curveGeo.zeroY" stroke="rgba(148,163,184,0.28)" stroke-dasharray="4 4" />
              <polygon v-if="curveGeo.area" :points="curveGeo.area" fill="url(#eqFill)" />
              <polyline v-if="curveGeo.line" :points="curveGeo.line" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linejoin="round" />
            </svg>
          </div>

          <div v-if="blind100" class="mini-bench mono">
            <div class="mb-title">近100期盲测对照（{{ blind100.startPeriod }}~{{ blind100.endPeriod }}）</div>
            <div class="mb-row">
              <span>新算法·固定#{{ blind100.fixedSeed.seed }}</span>
              <span>{{ blind100.fixedSeed.winRatePct }}% ({{ blind100.fixedSeed.hits2 }}/{{ blind100.fixedSeed.hits3 }}/{{ blind100.fixedSeed.hits4 }})</span>
              <b :class="blind100.fixedSeed.netProfit >= 0 ? 'green' : 'red'">{{ signedMoney(blind100.fixedSeed.netProfit) }}</b>
            </div>
            <div class="mb-row">
              <span>新算法·随机种子</span>
              <span>{{ blind100.randomSeed.winRatePct }}% ({{ blind100.randomSeed.hits2 }}/{{ blind100.randomSeed.hits3 }}/{{ blind100.randomSeed.hits4 }})</span>
              <b :class="blind100.randomSeed.netProfit >= 0 ? 'green' : 'red'">{{ signedMoney(blind100.randomSeed.netProfit) }}</b>
            </div>
            <div class="mb-row is-muted">
              <span>旧版16形态硬锁</span>
              <span>{{ blind100.oldHardLock.winRatePct }}%</span>
              <b :class="blind100.oldHardLock.netProfit >= 0 ? 'green' : 'red'">{{ signedMoney(blind100.oldHardLock.netProfit) }}</b>
            </div>
          </div>
          <div class="disclaimer">
            声明：回测仅反映历史统计样本，彩票各期独立且理论期望为负，请仅作娱乐与模拟参考。
          </div>
        </div>
      </section>

      <!-- 底部双栏：多人模拟单排行概览 + 近15期高低走势矩阵 -->
      <section class="bottom-grid">
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">MULTI-PLAYER LEDGER · 多人模拟单排行</div>
              <h3>各账户实盘模拟战绩</h3>
            </div>
            <button type="button" class="primary-sm" @click="emit('navigate', 'multi')">
              + 新增模拟单 / 管理多人
            </button>
          </div>

          <div class="lb-list mono">
            <div v-for="(row, idx) in leaderboard" :key="row.player.id" class="lb-item">
              <span class="lb-rank">{{ idx + 1 }}</span>
              <span class="lb-dot" :style="{ background: row.player.color }" />
              <div class="lb-name">
                <b>{{ row.player.name }}</b>
                <small class="muted">{{ row.total }}单 · 待开{{ row.pending }} · 胜率{{ row.winRatePct }}%</small>
              </div>
              <div class="lb-net" :class="row.net >= 0 ? 'green' : 'red'">
                <b>{{ signedMoney(row.net) }}</b>
                <small class="muted">投 ¥{{ row.totalCost }}</small>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">HIGH / LOW MATRIX · 近15期高低走势</div>
              <h3>前四位高/低区落点热力图</h3>
            </div>
            <button type="button" class="link-btn" @click="emit('navigate', 'lab')">打开策略实验室 →</button>
          </div>
          <HighLowTrendMatrix />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.dash-scroll {
  height: 100%;
  overflow-y: auto;
  padding: 18px 20px 28px;
}
.dash-inner {
  max-width: 1260px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.panel {
  background: var(--surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px 18px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.panel-eyebrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--text-muted);
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
}
.panel-head h2 {
  margin: 4px 0 0;
  font-size: 16px;
  font-weight: 700;
}
.panel-head h3 {
  margin: 3px 0 0;
  font-size: 14px;
  font-weight: 700;
}
.hero-grid {
  display: grid;
  grid-template-columns: 340px 1fr;
  gap: 16px;
}
.hero-draw {
  justify-content: space-between;
  background: linear-gradient(145deg, rgba(245, 158, 11, 0.12), rgba(17, 24, 39, 0.85));
  border-color: rgba(245, 158, 11, 0.3);
}
.period-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(245, 158, 11, 0.16);
  color: var(--accent);
  font-size: 11px;
}
.balls-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 6px 0;
}
.hero-ball {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 800;
  color: #0b1120;
  background: radial-gradient(circle at 30% 25%, #fde68a, #f59e0b 58%, #b45309);
  box-shadow: 0 4px 14px rgba(245, 158, 11, 0.35);
}
.hero-ball.is-dim {
  background: var(--inset);
  color: var(--text-secondary);
  border: 1px dashed var(--border-strong);
  box-shadow: none;
}
.hero-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
}
.hl-pill {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.14);
  color: var(--info);
}
.next-pill {
  color: var(--accent);
  font-weight: 700;
}
.gauges-panel {
  justify-content: center;
}
.gauges-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.main-grid {
  display: grid;
  grid-template-columns: 1.25fr 1fr;
  gap: 16px;
}
.head-actions {
  display: inline-flex;
  gap: 6px;
  flex-wrap: wrap;
}
.meta-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 11px;
}
.m-tag {
  padding: 3px 8px;
  border-radius: 6px;
  background: rgba(7, 11, 20, 0.65);
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.z-chip.is-high {
  color: var(--accent);
}
.z-chip.is-low {
  color: var(--info);
}
.reason-lines {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}
.iching-line {
  color: #c4b5fd;
}
.codes-board {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
}
.c-pill {
  padding: 4px 8px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 700;
  background: var(--surface);
  border: 1px solid var(--border);
}
.c-pill.is-t2 {
  color: var(--success);
  border-color: rgba(16, 185, 129, 0.38);
}
.c-pill.is-t3 {
  color: var(--accent);
  border-color: rgba(245, 158, 11, 0.45);
}
.c-pill.is-t4 {
  color: var(--info);
  border-color: rgba(56, 189, 248, 0.45);
}
.rec-action-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 4px;
}
.player-record-group,
.sec-btns {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.player-sel {
  padding: 6px 10px;
  font-size: 12px;
  min-width: 112px;
}
.primary-btn {
  padding: 7px 14px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 700;
  background: linear-gradient(135deg, #f59e0b, #d97706);
  color: #0b1120;
}
.primary-sm {
  padding: 5px 11px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 700;
  background: var(--accent-soft);
  border: 1px solid rgba(245, 158, 11, 0.45);
  color: var(--accent);
}
.ghost-btn {
  padding: 6px 11px;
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
.link-btn {
  font-size: 12px;
  color: var(--info);
  font-weight: 600;
}
.toast-msg {
  font-size: 12px;
  color: var(--success);
}
.svg-box {
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 6px;
}
.eq-svg {
  width: 100%;
  height: 136px;
  display: block;
}
.mini-bench {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  background: rgba(7, 11, 20, 0.45);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 8px 10px;
}
.mb-title {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 2px;
}
.mb-row {
  display: grid;
  grid-template-columns: 1.2fr 1fr auto;
  gap: 8px;
  align-items: center;
}
.mb-row.is-muted {
  color: var(--text-muted);
}
.disclaimer {
  font-size: 11px;
  color: var(--text-muted);
}
.bottom-grid {
  display: grid;
  grid-template-columns: 1fr 1.35fr;
  gap: 16px;
}
.lb-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lb-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
}
.lb-rank {
  width: 20px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.lb-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}
.lb-name {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-right: auto;
  font-size: 13px;
}
.lb-net {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 13px;
}
.err-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--danger);
  background: rgba(239, 68, 68, 0.12);
}
.loading-box {
  padding: 40px;
  text-align: center;
  color: var(--text-muted);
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
.green {
  color: var(--success);
}
.red {
  color: var(--danger);
}
@media (max-width: 1020px) {
  .hero-grid,
  .main-grid,
  .bottom-grid {
    grid-template-columns: 1fr;
  }
  .gauges-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 680px) {
  .dash-scroll {
    padding: 12px;
  }
  .gauges-grid {
    grid-template-columns: 1fr;
  }
}
</style>
