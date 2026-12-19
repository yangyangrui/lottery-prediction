<script setup lang="ts">
import { computed, ref } from 'vue'

import RadialGauge from '@/components/RadialGauge.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { ALL_TIERS, DAILY_PROFILES, FIVE_POSITIONS, TIER_NAMES, type PosZonePref } from '@/utils/fourDigitEngine'

const emit = defineEmits<{
  (e: 'navigate', tab: 'fastpick' | 'draw' | 'algo' | 'sim'): void
}>()

const {
  records,
  latestRecord,
  isFallbackSource,
  loading,
  errorText,
  unitPrice,
  odds,
  highLowReview,
  dailyRecommendation,
  dailyProfileId,
  setDailyProfile,
  dailyLedger,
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

const curveGeo = computed(() => {
  const pts = dailyLedger.value?.curve ?? []
  if (pts.length === 0) return { line: '', area: '', zeroY: 70 }
  const vals = [0, ...pts.map((p) => p.cum)]
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = Math.max(100, max - min)
  const W = 520
  const H = 128
  const pL = 10
  const pR = 10
  const pT = 10
  const pB = 10
  const iw = W - pL - pR
  const ih = H - pT - pB
  const toX = (i: number) => pL + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw)
  const toY = (v: number) => pT + ((max - v) / span) * ih
  const coords = pts.map((p, i) => `${toX(i).toFixed(1)},${toY(p.cum).toFixed(1)}`)
  const zeroY = toY(0)
  const line = coords.join(' ')
  const area = `${toX(0).toFixed(1)},${zeroY.toFixed(1)} ${line} ${toX(pts.length - 1).toFixed(1)},${zeroY.toFixed(1)}`
  return { line, area, zeroY }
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
    flash(`已复制第 ${rec.targetPeriod} 期 ${rec.prediction.totalCombos} 注`)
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
    note: `${rec.profileName} · ${rec.patternLabel} · 正交去重`,
    targetPeriod: rec.targetPeriod,
    summaryLabel: rec.prediction.summaryLabel,
    lines: rec.prediction.lines,
    unitPrice: unitPrice.value,
    odds: odds.value,
  })
  flash(`已为【${pObj?.name ?? '我'}】记入第 ${rec.targetPeriod} 期推荐单`)
}
</script>

<template>
  <div class="dash-scroll">
    <div class="dash-inner">
      <div v-if="errorText" class="err-banner">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重新拉取</button>
      </div>
      <div v-else-if="isFallbackSource && latestRecord" class="fallback-banner">
        <span>当前网络/代理下外部开奖接口受限，已自动切换同源备份数据（已同步至第 {{ latestRecord.period }} 期）</span>
        <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
          {{ loading ? '重连中…' : '重试实时源' }}
        </button>
      </div>

      <!-- 顶部：最新开奖 + 3个逻辑仪表盘 -->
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
            <span class="muted">{{ latestRecord?.day ?? '—' }}</span>
            <span v-if="highLowReview" class="hl-pill mono">前四位 {{ highLowReview.prevRatio4 }}</span>
            <span class="next-pill mono">下期 {{ dailyRecommendation?.targetPeriod ?? '—' }}</span>
          </div>
        </div>

        <div class="panel gauges-panel">
          <div class="gauges-grid">
            <RadialGauge
              :value="dailyLedger?.winRatePct ?? 0"
              :max="25"
              :display="`${dailyLedger?.winRatePct ?? 0}%`"
              label="实测有奖期率"
              :sub="dailyLedger ? `近${dailyLedger.sampleDraws}期中 ${dailyLedger.winDraws} 期` : '计算中…'"
              color="#f59e0b"
            />
            <RadialGauge
              :value="dailyRecommendation?.theoryHitRatePct ?? 0"
              :max="25"
              :display="`${dailyRecommendation?.theoryHitRatePct ?? 0}%`"
              label="理论单期有奖率"
              :sub="dailyRecommendation ? `平均 ${dailyRecommendation.avgDrawsPerHit} 期中1次` : ''"
              color="#38bdf8"
            />
            <RadialGauge
              :value="highLowReview?.runsAccuracyPct ?? 55"
              :max="100"
              :display="`${highLowReview?.runsAccuracyPct ?? 55}%`"
              label="游程高低准确率"
              :sub="`旧版16形态 ${highLowReview?.oldTop1AccuracyPct ?? 48.5}%`"
              color="#10b981"
            />
          </div>
        </div>
      </section>

      <div v-if="loading && !dailyRecommendation" class="loading-box">正在同步开奖并运行正交覆盖算法…</div>

      <!-- 主双栏：纯逻辑推荐单 + 收益曲线 & 3步逻辑说明 -->
      <section v-if="dailyRecommendation" class="main-grid">
        <div class="panel rec-panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">LOGIC RECOMMENDATION · 纯逻辑去重覆盖单</div>
              <h2 class="mono">
                第 {{ dailyRecommendation.targetPeriod }} 期 · {{ dailyRecommendation.profileName }}
                <span class="gold">¥{{ recCost }}/期</span>
              </h2>
            </div>
            <div class="profile-pills">
              <button
                v-for="pf in DAILY_PROFILES"
                :key="pf.id"
                type="button"
                class="pf-btn"
                :class="{ 'is-on': dailyProfileId === pf.id }"
                :title="pf.desc"
                @click="setDailyProfile(pf.id)"
              >
                {{ pf.shortLabel }}
              </button>
            </div>
          </div>

          <div class="meta-tags mono">
            <span class="m-tag">
              游程高低：
              <b
                v-for="(pos, idx) in FIVE_POSITIONS.slice(0, 4)"
                :key="pos"
                class="z-chip"
                :class="`is-${dailyRecommendation.settings.posZones[idx]}`"
              >
                {{ pos }}{{ zoneLabel(dailyRecommendation.settings.posZones[idx]) }}
              </b>
            </span>
            <span class="m-tag">核心4码 · 无随机种子 · 无八卦噪声</span>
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
                + 记入模拟单
              </button>
            </div>
            <div class="sec-btns">
              <button type="button" class="ghost-btn" @click="copyDaily">复制{{ dailyRecommendation.prediction.totalCombos }}注</button>
              <button type="button" class="ghost-btn" @click="emit('navigate', 'fastpick')">⚡ 快选打码器 →</button>
            </div>
          </div>
          <div v-if="toast" class="toast-msg">{{ toast }}</div>
        </div>

        <div class="panel chart-panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">LEDGER CURVE · 当前配比近 {{ dailyLedger?.sampleDraws ?? 60 }} 期盈亏</div>
              <h2 class="mono" :class="(dailyLedger?.netProfit ?? 0) >= 0 ? 'green' : 'red'">
                {{ signedMoney(dailyLedger?.netProfit ?? 0) }}
                <small class="muted">
                  （实测 {{ dailyLedger?.winDraws ?? 0 }}/{{ dailyLedger?.sampleDraws ?? 0 }} 期 · 二{{ dailyLedger?.hitsByTier[2] ?? 0 }} 三{{ dailyLedger?.hitsByTier[3] ?? 0 }} 四{{ dailyLedger?.hitsByTier[4] ?? 0 }}）
                </small>
              </h2>
            </div>
            <button type="button" class="link-btn" @click="emit('navigate', 'sim')">
              去模拟单 →
            </button>
          </div>

          <div class="svg-box">
            <svg viewBox="0 0 520 128" class="eq-svg">
              <defs>
                <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.3" />
                  <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.0" />
                </linearGradient>
              </defs>
              <line x1="10" :y1="curveGeo.zeroY" x2="510" :y2="curveGeo.zeroY" stroke="rgba(148,163,184,0.28)" stroke-dasharray="4 4" />
              <polygon v-if="curveGeo.area" :points="curveGeo.area" fill="url(#eqFill)" />
              <polyline v-if="curveGeo.line" :points="curveGeo.line" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linejoin="round" />
            </svg>
          </div>

          <div class="logic-steps">
            <div class="ls-item">
              <b>① 精简统计</b>
              <span>斜连邻重(30%) + 振幅(25%) + 转移(25%) + 遗漏回补(20%)</span>
            </div>
            <div class="ls-item">
              <b>② 游程门控</b>
              <span>平时高低混不锁死，仅某位连续 ≥3 期同区时反向纠偏</span>
            </div>
            <div class="ls-item">
              <b>③ 正交缩水</b>
              <span>不再用随机种子抽签，而是分散覆盖各位置模板避免同码扎堆</span>
            </div>
          </div>
          <div class="disclaimer">
            数学真相：每注二字定概率 1%、三字定 0.1%、四字定 0.01%。想提高中奖期率只能增加二字定占比，长期期望仍为负值。
          </div>
        </div>
      </section>

      <!-- 底部双栏：多人排行 + 快捷模块入口 -->
      <section class="bottom-grid">
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-eyebrow">MULTI-PLAYER · 多人模拟单排行</div>
              <h3>账户实盘模拟战绩</h3>
            </div>
            <button type="button" class="primary-sm" @click="emit('navigate', 'sim')">+ 新增模拟单</button>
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
          <div class="panel-eyebrow">QUICK MODULES · 功能模块直达</div>
          <div class="quick-grid">
            <button type="button" class="q-card" @click="emit('navigate', 'fastpick')">
              <b>⚡ 快选打码</b>
              <small>铁卒定胆、配数全转、上奖包码、合分/双重/兄弟/对数过滤</small>
            </button>
            <button type="button" class="q-card" @click="emit('navigate', 'draw')">
              <b>▤ 画规奖表</b>
              <small>大公鸡奖表（合置末列防误触）+ 自动找规推算 + 手绘规线</small>
            </button>
            <button type="button" class="q-card" @click="emit('navigate', 'algo')">
              <b>◈ 概率算法</b>
              <small>排除法2高2低/1高3低队列、参数调优、7天周盈亏与冷热走势</small>
            </button>
            <button type="button" class="q-card" @click="emit('navigate', 'sim')">
              <b>❖ 模拟账本</b>
              <small>多人排行记单、手动补录结算、每日推荐逐期历史回放</small>
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.dash-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 16px 18px 28px;
}
.dash-inner {
  max-width: 1240px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.panel {
  background: var(--surface-glass);
  backdrop-filter: blur(12px);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 15px 16px;
  box-shadow: var(--shadow-card);
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;
}
.panel-eyebrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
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
  font-size: 15px;
  font-weight: 700;
}
.panel-head h3 {
  margin: 3px 0 0;
  font-size: 14px;
  font-weight: 700;
}
.hero-grid {
  display: grid;
  grid-template-columns: 320px 1fr;
  gap: 14px;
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
  justify-content: flex-start;
  gap: 9px;
  margin: 4px 0;
}
.hero-ball {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 19px;
  font-weight: 800;
  color: #0b1120;
  background: radial-gradient(circle at 30% 25%, #fde68a, #f59e0b 58%, #b45309);
  box-shadow: 0 4px 12px rgba(245, 158, 11, 0.32);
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
  gap: 10px;
}
.main-grid {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 14px;
}
.profile-pills {
  display: inline-flex;
  gap: 5px;
  flex-wrap: wrap;
}
.pf-btn {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  border: 1px solid var(--border);
  background: rgba(7, 11, 20, 0.55);
  color: var(--text-secondary);
}
.pf-btn.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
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
  flex-wrap: wrap;
}
.z-chip.is-high {
  color: var(--accent);
}
.z-chip.is-low {
  color: var(--info);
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
  gap: 8px;
  flex-wrap: wrap;
}
.player-record-group,
.sec-btns {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.player-sel {
  padding: 6px 8px;
  font-size: 12px;
  min-width: 104px;
}
.primary-btn {
  padding: 7px 13px;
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
  padding: 6px 10px;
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
  height: 128px;
  display: block;
}
.logic-steps {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 12px;
  background: rgba(7, 11, 20, 0.45);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 9px 11px;
}
.ls-item {
  display: flex;
  gap: 8px;
  align-items: baseline;
  line-height: 1.4;
}
.ls-item b {
  color: var(--accent);
  white-space: nowrap;
  font-size: 11px;
}
.ls-item span {
  color: var(--text-secondary);
  font-size: 11px;
}
.disclaimer {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
}
.bottom-grid {
  display: grid;
  grid-template-columns: 1fr 1.35fr;
  gap: 14px;
}
.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.q-card {
  text-align: left;
  padding: 14px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.q-card:hover {
  border-color: var(--accent);
  background: rgba(245, 158, 11, 0.08);
}
.q-card b {
  font-size: 13px;
  color: var(--text);
}
.q-card small {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
}
.lb-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.lb-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 11px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.55);
  border: 1px solid var(--border-subtle);
}
.lb-rank {
  width: 18px;
  text-align: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.lb-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}
.lb-name {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-right: auto;
  font-size: 13px;
  min-width: 0;
}
.lb-net {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 13px;
  white-space: nowrap;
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
.fallback-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 8px 13px;
  border-radius: var(--radius-md);
  border: 1px solid rgba(245, 158, 11, 0.35);
  background: rgba(245, 158, 11, 0.09);
  font-size: 12px;
  color: var(--text-secondary);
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
}
@media (max-width: 640px) {
  .dash-scroll {
    padding: 10px 10px 24px;
  }
  .panel {
    padding: 12px;
  }
  .balls-row {
    justify-content: space-between;
  }
  .hero-ball {
    width: 40px;
    height: 40px;
    font-size: 18px;
  }
  .gauges-grid {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .rec-action-bar {
    flex-direction: column;
    align-items: stretch;
  }
  .player-record-group,
  .sec-btns {
    width: 100%;
  }
  .player-record-group .primary-btn,
  .sec-btns .ghost-btn {
    flex: 1;
    text-align: center;
  }
  .c-pill {
    font-size: 11px;
    padding: 3px 6px;
  }
}
</style>
