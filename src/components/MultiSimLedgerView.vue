<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import {
  buildLinesSummaryLabel,
  parseManualBetText,
  PLAYER_PALETTE,
  useSimLedger,
} from '@/composables/useSimLedger'
import { ALL_TIERS, TIER_NAMES } from '@/utils/fourDigitEngine'

const { records, latestRecord, dailyRecommendation, dailyLedger, nextPrediction, unitPrice, odds } = useLotteryData()
const {
  players,
  settledTickets,
  leaderboard,
  addPlayer,
  removePlayer,
  hasTicketForPlayerPeriod,
  addTicket,
  addTicketsBatch,
  removeTicket,
  clearTickets,
} = useSimLedger(() => records.value)

// 筛选状态
const activePlayerFilter = ref<string>('all')
const statusFilter = ref<'all' | 'pending' | 'won' | 'lost'>('all')
const expandedTicketId = ref<string | null>(null)
const toast = ref('')

// 新增玩家表单
const showAddPlayer = ref(false)
const newPlayerName = ref('')
const newPlayerNote = ref('')
const newPlayerColor = ref<string>(PLAYER_PALETTE[3])

// 新增模拟单工作台
const showComposer = ref(true)
const formPlayerId = ref<string>(players.value[0]?.id ?? 'default')
const formSource = ref<'daily' | 'lab' | 'manual'>('daily')
const formPeriod = ref<string>('')
const formUnitPrice = ref<number>(1)
const formDefaultMult = ref<number>(1)
const formNote = ref<string>('')
const manualInput = ref<string>('')

const defaultTargetPeriod = computed(
  () => dailyRecommendation.value?.targetPeriod || nextPrediction.value?.targetPeriod || latestRecord.value?.nextPeriod || '',
)

const recentPeriodOptions = computed(() => {
  const nextP = defaultTargetPeriod.value
  const hist = records.value.slice(0, 15).map((r) => ({
    period: r.period,
    label: `第 ${r.period} 期（已开 ${r.digits.join('')} · ${r.day}）`,
  }))
  return nextP ? [{ period: nextP, label: `第 ${nextP} 期（下期待开奖）` }, ...hist] : hist
})

const effectivePeriod = computed(() => formPeriod.value.trim() || defaultTargetPeriod.value)

const parsedManualLines = computed(() => parseManualBetText(manualInput.value, formDefaultMult.value))

const previewLines = computed(() => {
  if (formSource.value === 'daily') return dailyRecommendation.value?.prediction.lines ?? []
  if (formSource.value === 'lab') return nextPrediction.value?.lines ?? []
  return parsedManualLines.value
})

const previewCost = computed(() =>
  Number(previewLines.value.reduce((s, l) => s + (l.mult || 1) * formUnitPrice.value, 0).toFixed(2)),
)

const filteredTickets = computed(() =>
  settledTickets.value.filter((t) => {
    const pid = t.playerId || 'default'
    if (activePlayerFilter.value !== 'all' && pid !== activePlayerFilter.value) return false
    if (statusFilter.value !== 'all' && t.status !== statusFilter.value) return false
    return true
  }),
)

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2600)
}

function submitNewPlayer() {
  if (!newPlayerName.value.trim()) return
  const created = addPlayer(newPlayerName.value, newPlayerColor.value, newPlayerNote.value)
  formPlayerId.value = created.id
  newPlayerName.value = ''
  newPlayerNote.value = ''
  showAddPlayer.value = false
  flash(`已新增玩家【${created.name}】`)
}

function submitTicket() {
  const lines = previewLines.value
  if (lines.length === 0) {
    flash('当前没有可记入的号码，请先输入或切换来源')
    return
  }
  const period = effectivePeriod.value
  if (!period) {
    flash('请填写目标期号')
    return
  }
  const pObj = players.value.find((p) => p.id === formPlayerId.value) ?? players.value[0]
  const autoNote =
    formSource.value === 'daily'
      ? `${dailyRecommendation.value?.profileName ?? ''} · ${dailyRecommendation.value?.patternLabel ?? ''} · 正交去重`
      : formSource.value === 'lab'
        ? `策略实验室 · ${nextPrediction.value?.focusSummary ?? ''}`
        : '手动录入号码'

  addTicket({
    playerId: pObj?.id ?? 'default',
    playerName: pObj?.name ?? '我（主号）',
    source: formSource.value,
    note: formNote.value.trim() || autoNote,
    targetPeriod: period,
    summaryLabel: buildLinesSummaryLabel(lines),
    lines,
    unitPrice: Math.max(0.5, formUnitPrice.value || unitPrice.value),
    odds: odds.value,
  })
  if (formSource.value === 'manual') manualInput.value = ''
  formNote.value = ''
  flash(`已为【${pObj?.name ?? '我'}】新增第 ${period} 期模拟单（${lines.length} 注，¥${previewCost.value}）`)
}

function syncDailyBotRecent30() {
  const bot = players.value.find((p) => p.id === 'daily_bot')
  if (!bot) {
    flash('未找到「每日推荐号」账户，请先新增玩家')
    return
  }
  const ledger = dailyLedger.value
  if (!ledger) {
    flash('历史数据加载中，请稍后再试')
    return
  }
  const batch = []
  for (const row of ledger.rowsNewestFirst.slice(0, 30)) {
    if (hasTicketForPlayerPeriod(bot.id, row.period, 'daily')) continue
    batch.push({
      playerId: bot.id,
      playerName: bot.name,
      source: 'daily' as const,
      note: `${ledger.profileName} · ${row.zoneSummary} · 手动同步`,
      targetPeriod: row.period,
      summaryLabel: buildLinesSummaryLabel(row.lines),
      lines: row.lines,
      unitPrice: unitPrice.value,
      odds: odds.value,
    })
  }
  const rec = dailyRecommendation.value
  if (rec && rec.targetPeriod && !hasTicketForPlayerPeriod(bot.id, rec.targetPeriod, 'daily')) {
    batch.push({
      playerId: bot.id,
      playerName: bot.name,
      source: 'daily' as const,
      note: `${rec.profileName} · ${rec.patternLabel} · 今日同步`,
      targetPeriod: rec.targetPeriod,
      summaryLabel: rec.prediction.summaryLabel,
      lines: rec.prediction.lines,
      unitPrice: unitPrice.value,
      odds: odds.value,
    })
  }
  const added = addTicketsBatch(batch)
  flash(added > 0 ? `已为「每日推荐号」补全 ${added} 期模拟单` : '「每日推荐号」近30期与今日单已全部同步')
}

function playerColor(pid?: string) {
  return players.value.find((p) => p.id === (pid || 'default'))?.color ?? '#f59e0b'
}

function sourceLabel(src?: string) {
  if (src === 'daily') return '每日推荐'
  if (src === 'manual') return '手动录入'
  return '策略实验室'
}

function fmtCode(line: { tier: number; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

function fmtCodeStr(code5: string) {
  return code5.endsWith('X') ? code5.slice(0, 4) : code5
}

function signedMoney(v: number) {
  const abs = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (v > 0) return `+¥${abs}`
  if (v < 0) return `-¥${abs}`
  return `¥0`
}

async function copyTicketCodes(lines: ReadonlyArray<{ tier: number; code4: string; code5: string; mult?: number }>) {
  const rows: string[] = []
  for (const tier of ALL_TIERS) {
    const grp = lines.filter((l) => l.tier === tier)
    if (grp.length === 0) continue
    rows.push(`${TIER_NAMES[tier]} x${grp[0].mult || 1} ${grp.map((l) => (l.tier === 5 ? l.code5 : l.code4)).join(' ')}`)
  }
  try {
    await navigator.clipboard.writeText(rows.join('\n'))
    flash('已复制该模拟单号码')
  } catch {
    flash('浏览器不支持自动复制')
  }
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 顶部栏 -->
      <section class="panel head-bar">
        <div>
          <div class="eyebrow">MULTI-PLAYER SIMULATION LEDGER · 多人模拟单管理大厅</div>
          <h2>多人战绩排行榜 &amp; 自定义新增模拟单</h2>
          <p class="sub">支持建立多个玩家/策略账户同台对比，可一键导入每日推荐、实验室方案，或直接粘贴任意 2/3/4/5 字定号码记单（支持补录历史期次立即结算）。</p>
        </div>
        <div class="head-btns">
          <button type="button" class="ghost-btn" @click="syncDailyBotRecent30">
            ↻ 同步每日推荐近30期
          </button>
          <button type="button" class="ghost-btn" @click="showAddPlayer = !showAddPlayer">
            {{ showAddPlayer ? '收起新增玩家' : '+ 新增玩家' }}
          </button>
          <button type="button" class="primary-btn" @click="showComposer = !showComposer">
            {{ showComposer ? '收起记单面板' : '+ 新增模拟单' }}
          </button>
        </div>
      </section>

      <div v-if="toast" class="toast-banner">{{ toast }}</div>

      <!-- 新增玩家表单 -->
      <section v-if="showAddPlayer" class="panel add-player-panel">
        <div class="eyebrow">NEW PLAYER · 新增模拟玩家 / 策略角色</div>
        <div class="ap-row">
          <input v-model="newPlayerName" type="text" class="field-input ap-in" placeholder="玩家名称（如：小王、激进三字号）" />
          <input v-model="newPlayerNote" type="text" class="field-input ap-in" placeholder="备注（选填）" />
          <div class="color-dots">
            <button
              v-for="c in PLAYER_PALETTE"
              :key="c"
              type="button"
              class="c-dot"
              :class="{ 'is-on': newPlayerColor === c }"
              :style="{ background: c }"
              @click="newPlayerColor = c"
            />
          </div>
          <button type="button" class="primary-btn" @click="submitNewPlayer">确认添加玩家</button>
        </div>
      </section>

      <!-- 多人排行榜卡片 -->
      <section class="lb-grid">
        <div
          v-for="(row, idx) in leaderboard"
          :key="row.player.id"
          class="player-card"
          :class="{ 'is-active': activePlayerFilter === row.player.id }"
          @click="activePlayerFilter = activePlayerFilter === row.player.id ? 'all' : row.player.id"
        >
          <div class="pc-top">
            <span class="pc-avatar" :style="{ background: row.player.color }">{{ row.player.name.slice(0, 1) }}</span>
            <div class="pc-info">
              <b>{{ row.player.name }}</b>
              <small class="muted">{{ row.player.note || `排行 #${idx + 1}` }}</small>
            </div>
            <button
              v-if="row.player.id !== 'default'"
              type="button"
              class="del-x"
              title="删除该玩家（历史单保留）"
              @click.stop="removePlayer(row.player.id)"
            >
              ×
            </button>
          </div>
          <div class="pc-net mono" :class="row.net >= 0 ? 'green' : 'red'">
            {{ signedMoney(row.net) }}
            <small>({{ row.roi >= 0 ? '+' : '' }}{{ (row.roi * 100).toFixed(1) }}%)</small>
          </div>
          <div class="pc-stats mono muted">
            <span>{{ row.total }}单 (待开{{ row.pending }})</span>
            <span>中{{ row.wins }}/{{ row.settled }} ({{ row.winRatePct }}%)</span>
          </div>
        </div>
      </section>

      <!-- 新增模拟单工作台 -->
      <section v-if="showComposer" class="panel composer-panel">
        <div class="panel-head">
          <div>
            <div class="eyebrow">CREATE TICKET · 新增模拟单</div>
            <h3>为任意玩家记入下期或历史模拟单</h3>
          </div>
          <div class="seg">
            <button type="button" class="seg-btn" :class="{ 'is-on': formSource === 'daily' }" @click="formSource = 'daily'">
              ⚡ 今日每日推荐
            </button>
            <button type="button" class="seg-btn" :class="{ 'is-on': formSource === 'lab' }" @click="formSource = 'lab'">
              🧪 策略实验室方案
            </button>
            <button type="button" class="seg-btn" :class="{ 'is-on': formSource === 'manual' }" @click="formSource = 'manual'">
              ✍️ 手动输入号码
            </button>
          </div>
        </div>

        <div class="form-grid">
          <label class="f-item">
            <span>所属玩家</span>
            <select v-model="formPlayerId" class="field-input">
              <option v-for="p in players" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
          </label>
          <label class="f-item">
            <span>目标期号（可选历史期立即结算）</span>
            <select v-model="formPeriod" class="field-input">
              <option v-for="opt in recentPeriodOptions" :key="opt.period" :value="opt.period">
                {{ opt.label }}
              </option>
            </select>
          </label>
          <label class="f-item">
            <span>单注金额 (元)</span>
            <input v-model.number="formUnitPrice" type="number" min="0.5" step="0.5" class="field-input" />
          </label>
          <label class="f-item">
            <span>打法备注（选填）</span>
            <input v-model="formNote" type="text" class="field-input" placeholder="如：跟打每日推荐、三字加倍" />
          </label>
        </div>

        <div v-if="formSource === 'manual'" class="manual-box">
          <div class="manual-head">
            <span class="muted small">
              粘贴 4 位或 5 位定位码（用 X 表示空位），支持空格/换行及倍数，如：<code>973X x2 475X x2 XX54 x1 9734 x1</code>
            </span>
            <label class="def-mult mono small">
              默认倍数 x
              <input v-model.number="formDefaultMult" type="number" min="1" max="50" class="field-input tiny-in" />
            </label>
          </div>
          <textarea
            v-model="manualInput"
            rows="3"
            class="field-input manual-ta mono"
            placeholder="例如：&#10;973X x2 475X x2 763X x2&#10;XX54 x1 77XX x1 9734 x1"
          />
        </div>

        <div class="preview-bar">
          <div class="preview-info mono">
            <span>预览：<b>{{ previewLines.length }}</b> 注</span>
            <span>预计投入：<b class="gold">¥{{ previewCost }}</b></span>
            <span class="muted small">{{ buildLinesSummaryLabel(previewLines) }}</span>
          </div>
          <button type="button" class="primary-btn" :disabled="previewLines.length === 0" @click="submitTicket">
            ✓ 确认记入模拟单
          </button>
        </div>

        <div v-if="previewLines.length > 0" class="preview-codes mono">
          <span v-for="l in previewLines.slice(0, 30)" :key="'pv-' + l.code5" class="c-pill" :class="`is-t${l.tier}`">
            {{ fmtCode(l) }}
          </span>
          <span v-if="previewLines.length > 30" class="muted small">… 等共 {{ previewLines.length }} 注</span>
        </div>
      </section>

      <!-- 模拟单明细列表 -->
      <section class="panel">
        <div class="filter-bar">
          <div class="filter-left">
            <button type="button" class="chip-btn" :class="{ 'is-on': activePlayerFilter === 'all' }" @click="activePlayerFilter = 'all'">
              全部玩家 ({{ settledTickets.length }})
            </button>
            <button
              v-for="p in players"
              :key="'f-' + p.id"
              type="button"
              class="chip-btn"
              :class="{ 'is-on': activePlayerFilter === p.id }"
              @click="activePlayerFilter = p.id"
            >
              <i class="mini-dot" :style="{ background: p.color }" />{{ p.name }}
            </button>
          </div>
          <div class="filter-right">
            <div class="seg">
              <button type="button" class="seg-btn" :class="{ 'is-on': statusFilter === 'all' }" @click="statusFilter = 'all'">全部</button>
              <button type="button" class="seg-btn" :class="{ 'is-on': statusFilter === 'pending' }" @click="statusFilter = 'pending'">待开</button>
              <button type="button" class="seg-btn" :class="{ 'is-on': statusFilter === 'won' }" @click="statusFilter = 'won'">中奖</button>
              <button type="button" class="seg-btn" :class="{ 'is-on': statusFilter === 'lost' }" @click="statusFilter = 'lost'">未中</button>
            </div>
            <button
              v-if="filteredTickets.length > 0"
              type="button"
              class="ghost-btn danger-btn"
              @click="clearTickets(activePlayerFilter === 'all' ? undefined : activePlayerFilter)"
            >
              清空当前
            </button>
          </div>
        </div>

        <div v-if="filteredTickets.length === 0" class="empty-box">
          暂无模拟单记录。在上方点击「确认记入模拟单」即可开始多人战绩跟踪。
        </div>

        <div v-else class="ticket-list">
          <div v-for="t in filteredTickets" :key="t.id" class="t-card" :class="`is-${t.status}`">
            <div class="t-head">
              <div class="t-left">
                <span class="p-badge" :style="{ borderColor: playerColor(t.playerId), color: playerColor(t.playerId) }">
                  {{ t.playerName || '我（主号）' }}
                </span>
                <strong class="mono">第 {{ t.targetPeriod }} 期</strong>
                <span class="src-tag">{{ sourceLabel(t.source) }}</span>
                <span class="t-sum">{{ t.summaryLabel }}</span>
                <small class="muted">{{ t.createdAt }}</small>
              </div>
              <div class="t-right">
                <span class="status-pill" :class="`is-${t.status}`">
                  {{ t.status === 'won' ? '已中奖' : t.status === 'lost' ? '未中' : '待开奖' }}
                </span>
                <button type="button" class="ghost-sm" @click="copyTicketCodes(t.lines)">复制</button>
                <button type="button" class="ghost-sm" @click="expandedTicketId = expandedTicketId === t.id ? null : t.id">
                  {{ expandedTicketId === t.id ? '收起' : `看${t.totalCombos}注` }}
                </button>
                <button type="button" class="del-sm" @click="removeTicket(t.id)">删除</button>
              </div>
            </div>

            <div v-if="t.note" class="t-note muted">策略备注：{{ t.note }}</div>

            <div class="t-foot mono">
              <span>投入 ¥{{ t.cost }}（{{ t.totalCombos }}注 · 单注¥{{ t.unitPrice }}）</span>
              <span v-if="t.actual5Str">
                开奖 <b class="gold">{{ t.actual5Str }}</b>
                <span v-if="t.matchedCodes5.length > 0" class="green"> · 命中 {{ t.matchedCodes5.map(fmtCodeStr).join(' ') }}</span>
              </span>
              <span v-if="t.status !== 'pending'">
                奖金 ¥{{ t.prize }} · 盈亏 <b :class="t.profit >= 0 ? 'green' : 'red'">{{ signedMoney(t.profit) }}</b>
              </span>
            </div>

            <div v-if="expandedTicketId === t.id" class="t-codes mono">
              <span
                v-for="l in t.lines"
                :key="l.code5"
                class="c-pill"
                :class="[`is-t${l.tier}`, { 'is-exact': t.matchedCodes5.includes(l.code5) }]"
              >
                {{ fmtCode(l) }}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.page-scroll {
  height: 100%;
  overflow-y: auto;
  padding: 18px 20px 28px;
}
.page-inner {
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
.eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--text-muted);
}
.head-bar {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
}
.head-bar h2 {
  margin: 4px 0 0;
  font-size: 17px;
}
.sub {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-secondary);
}
.head-btns {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.toast-banner {
  padding: 9px 14px;
  border-radius: var(--radius-md);
  background: rgba(16, 185, 129, 0.14);
  border: 1px solid rgba(16, 185, 129, 0.45);
  color: var(--success);
  font-size: 13px;
}
.ap-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.ap-in {
  padding: 7px 10px;
  font-size: 12px;
  min-width: 180px;
}
.color-dots {
  display: inline-flex;
  gap: 6px;
}
.c-dot {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 2px solid transparent;
}
.c-dot.is-on {
  border-color: #fff;
  transform: scale(1.12);
}
.lb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 12px;
}
.player-card {
  background: var(--surface-glass);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 13px 15px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.15s ease, transform 0.12s ease;
}
.player-card:hover {
  border-color: var(--border-strong);
  transform: translateY(-1px);
}
.player-card.is-active {
  border-color: var(--accent);
  background: linear-gradient(145deg, rgba(245, 158, 11, 0.12), var(--surface-glass));
}
.pc-top {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pc-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 13px;
  color: #0b1120;
  flex-shrink: 0;
}
.pc-info {
  display: flex;
  flex-direction: column;
  margin-right: auto;
  font-size: 13px;
}
.del-x {
  font-size: 16px;
  color: var(--text-muted);
  padding: 0 4px;
}
.del-x:hover {
  color: var(--danger);
}
.pc-net {
  font-size: 20px;
  font-weight: 800;
}
.pc-net small {
  font-size: 12px;
  font-weight: 600;
}
.pc-stats {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
}
.panel-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.panel-head h3 {
  margin: 3px 0 0;
  font-size: 15px;
}
.seg {
  display: inline-flex;
  background: rgba(7, 11, 20, 0.7);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
  gap: 3px;
}
.seg-btn {
  padding: 5px 10px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}
.seg-btn.is-on {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.f-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
  font-size: 11px;
  color: var(--text-secondary);
}
.f-item input,
.f-item select {
  padding: 7px 10px;
  font-size: 12px;
}
.manual-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.manual-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.manual-ta {
  width: 100%;
  padding: 9px 10px;
  font-size: 12px;
  resize: vertical;
}
.tiny-in {
  width: 48px;
  padding: 3px 6px;
  font-size: 12px;
  text-align: center;
}
.preview-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 4px;
}
.preview-info {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
}
.preview-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: rgba(7, 11, 20, 0.55);
}
.c-pill {
  padding: 3px 7px;
  border-radius: 4px;
  font-size: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.c-pill.is-t2 {
  color: var(--success);
}
.c-pill.is-t3 {
  color: var(--accent);
}
.c-pill.is-t4 {
  color: var(--info);
}
.c-pill.is-t5 {
  color: var(--purple);
}
.c-pill.is-exact {
  background: rgba(16, 185, 129, 0.24);
  border-color: var(--success);
  color: #ecfdf5;
  font-weight: 800;
}
.filter-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.filter-left,
.filter-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.mini-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  margin-right: 5px;
}
.ticket-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.t-card {
  background: rgba(7, 11, 20, 0.58);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.t-card.is-won {
  border-color: rgba(16, 185, 129, 0.5);
}
.t-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.t-left,
.t-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.p-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid;
}
.src-tag {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--surface);
  color: var(--text-secondary);
}
.t-sum {
  font-size: 12px;
  color: var(--accent);
}
.t-note {
  font-size: 11px;
}
.t-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
  padding-top: 6px;
  border-top: 1px solid var(--border-subtle);
}
.t-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-top: 6px;
}
.status-pill {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 700;
}
.status-pill.is-won {
  background: rgba(16, 185, 129, 0.18);
  color: var(--success);
}
.status-pill.is-lost {
  background: rgba(239, 68, 68, 0.14);
  color: var(--danger);
}
.status-pill.is-pending {
  background: rgba(56, 189, 248, 0.16);
  color: var(--info);
}
.primary-btn {
  padding: 7px 14px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  font-weight: 700;
  background: linear-gradient(135deg, #f59e0b, #d97706);
  color: #0b1120;
}
.primary-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ghost-btn {
  padding: 6px 12px;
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
.danger-btn:hover {
  border-color: var(--danger);
  color: var(--danger);
}
.ghost-sm {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
  border: 1px solid var(--border);
  color: var(--text-secondary);
}
.del-sm {
  font-size: 11px;
  color: var(--text-muted);
}
.del-sm:hover {
  color: var(--danger);
}
.empty-box {
  padding: 36px;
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
.small {
  font-size: 11px;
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
@media (max-width: 900px) {
  .form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 600px) {
  .page-scroll {
    padding: 12px;
  }
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
