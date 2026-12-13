<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import {
  PORTFOLIO_METAS,
  type ComboPortfolioMode,
  type PositionedBetLine,
} from '@/utils/fourDigitEngine'

const emit = defineEmits<{
  (e: 'go-sim'): void
}>()

const {
  records,
  latestRecord,
  loading,
  errorText,
  maxLines,
  portfolioMode,
  nextPrediction,
  setMaxLines,
  setPortfolioMode,
  refresh,
} = useLotteryData()

const { addTicket } = useSimLedger(() => records.value)

/** 5位排五快译格式 (38XXX) vs 4位前四格式 (38XX) */
const codeDigitsMode = ref<5 | 4>(5)
const copySep = ref<'space' | 'newline' | 'comma'>('space')
const unitPrice = ref<number>(2)
/** 当前处于本周第几天追盈（默认第1天=1倍，方便跟进分层倍投） */
const currentWeekDay = ref<number>(1)
const DAY_M2_MAP = [1, 1, 1, 2, 3, 4, 6] as const

const odds2 = ref<number>(95)
const odds3 = ref<number>(950)
const odds4 = ref<number>(9500)

const toastText = ref('')
const showSimJump = ref(false)

const activeM2 = computed(() => DAY_M2_MAP[currentWeekDay.value - 1] ?? 1)

const todayCost = computed(() => {
  if (!nextPrediction.value) return 0
  const n2 = nextPrediction.value.lines2.length
  const n34 = nextPrediction.value.lines3.length + nextPrediction.value.lines4.length
  return Number(((n2 * activeM2.value + n34) * unitPrice.value).toFixed(2))
})

const hit2Payout = computed(() => Number((odds2.value * activeM2.value * unitPrice.value).toFixed(2)))
const hit3Payout = computed(() => Number((odds3.value * unitPrice.value).toFixed(2)))
const hit4Payout = computed(() => Number((odds4.value * unitPrice.value).toFixed(2)))

function displayCode(line: PositionedBetLine): string {
  return codeDigitsMode.value === 5 ? line.code5 : line.code4
}

const fullFastText = computed(() => {
  if (!nextPrediction.value) return ''
  const sep = copySep.value === 'space' ? ' ' : copySep.value === 'comma' ? ',' : '\n'
  const c2 = nextPrediction.value.lines2.map(displayCode).join(sep)
  const c3 = nextPrediction.value.lines3.map(displayCode).join(sep)
  const c4 = nextPrediction.value.lines4.map(displayCode).join(sep)
  return `【二字定 ${nextPrediction.value.lines2.length}组 × ${activeM2.value}倍】\n${c2}\n\n【三字定 ${nextPrediction.value.lines3.length}组 × 1倍】\n${c3}\n\n【四字定 ${nextPrediction.value.lines4.length}组 × 1倍】\n${c4}`
})

function showToast(msg: string, canJump = false) {
  toastText.value = msg
  showSimJump.value = canJump
  window.setTimeout(() => {
    if (toastText.value === msg) {
      toastText.value = ''
      showSimJump.value = false
    }
  }, 3500)
}

async function copyTier(tier?: 2 | 3 | 4) {
  if (!nextPrediction.value) return
  const sep = copySep.value === 'space' ? ' ' : copySep.value === 'comma' ? ',' : '\n'
  let text = ''
  let label = ''
  if (tier === 2) {
    text = nextPrediction.value.lines2.map(displayCode).join(sep)
    label = `二字定 ${nextPrediction.value.lines2.length} 组纯快译码`
  } else if (tier === 3) {
    text = nextPrediction.value.lines3.map(displayCode).join(sep)
    label = `三字定 ${nextPrediction.value.lines3.length} 组纯快译码`
  } else if (tier === 4) {
    text = nextPrediction.value.lines4.map(displayCode).join(sep)
    label = `四字定 ${nextPrediction.value.lines4.length} 组纯快译码`
  } else {
    text = nextPrediction.value.allLines.map(displayCode).join(sep)
    label = `全部 ${nextPrediction.value.allLines.length} 组纯快译码`
  }
  try {
    await navigator.clipboard.writeText(text)
    showToast(`已复制${label}（可直接粘贴进打码快译框）`)
  } catch {
    showToast('浏览器不支持自动复制，请手动复制下方快译框')
  }
}

function submitSimBet() {
  if (!nextPrediction.value) return
  const pred = nextPrediction.value
  addTicket({
    targetPeriod: pred.targetPeriod,
    modeName: `${PORTFOLIO_METAS[portfolioMode.value].ratioText} (周第${currentWeekDay.value}天·二字${activeM2.value}倍)`,
    lines: pred.allLines,
    unitPrice: unitPrice.value,
    m2: activeM2.value,
    odds2: odds2.value,
    odds3: odds3.value,
    odds4: odds4.value,
  })
  showToast(
    `已记入第 ${pred.targetPeriod} 期模拟单（共 ${pred.allLines.length} 组，本期投入 ¥${todayCost.value}）`,
    true,
  )
}

function formatNextTime(raw: string | undefined): string {
  if (!raw) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(raw)
  if (!m) return raw
  return `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 1. 顶部开奖与硬性 30 组控制栏 -->
      <section class="card top-strip">
        <div class="draw-side">
          <div class="strip-lbl">上期开奖（第 {{ latestRecord?.period ?? '—' }} 期）</div>
          <div v-if="latestRecord" class="open-balls">
            <span v-for="(d, idx) in latestRecord.digits.slice(0, 4)" :key="idx" class="open-ball">
              {{ d }}
            </span>
            <span class="open-ball is-fifth" title="第五位固定用X占位">{{ latestRecord.digits[4] }}</span>
            <span class="next-tag">
              下期 <b class="mono accent">{{ nextPrediction?.targetPeriod ?? '—' }}</b>
              <template v-if="latestRecord.nextOpenTime">
                ({{ formatNextTime(latestRecord.nextOpenTime) }})
              </template>
            </span>
          </div>
        </div>

        <div class="top-controls">
          <div class="ctrl-item">
            <span class="ctrl-lbl">每期总组数（严控≤30）</span>
            <div class="seg">
              <button
                v-for="n in [20, 25, 30]"
                :key="n"
                type="button"
                class="seg-btn"
                :class="{ 'is-on': maxLines === n }"
                @click="setMaxLines(n)"
              >
                {{ n }}组
              </button>
            </div>
          </div>

          <div class="ctrl-item">
            <span class="ctrl-lbl">快译格式（兼容常规打码盘）</span>
            <div class="seg">
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-on': codeDigitsMode === 5 }"
                @click="codeDigitsMode = 5"
              >
                5位排五(38XXX)
              </button>
              <button
                type="button"
                class="seg-btn"
                :class="{ 'is-on': codeDigitsMode === 4 }"
                @click="codeDigitsMode = 4"
              >
                4位简写(38XX)
              </button>
            </div>
          </div>

          <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
            {{ loading ? '刷新中…' : '刷新开奖' }}
          </button>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !nextPrediction" class="loading-box">
        正在计算「二字定 + 三字定 + 四字定」30组金字塔方案…
      </div>

      <template v-if="nextPrediction">
        <!-- 2. 三种 二字定+三字定+四字定 组合配比切换 -->
        <section class="mode-grid">
          <button
            v-for="key in ['pyramid_22_5_3', 'steady_24_4_2', 'dual_20_6_4'] as ComboPortfolioMode[]"
            :key="key"
            type="button"
            class="mode-card"
            :class="{ 'is-active': portfolioMode === key }"
            @click="setPortfolioMode(key)"
          >
            <div class="mc-top">
              <strong>{{ PORTFOLIO_METAS[key].name.split('（')[0] }}</strong>
              <span class="mc-badge">{{ PORTFOLIO_METAS[key].badge }}</span>
            </div>
            <div class="mc-ratio mono">{{ PORTFOLIO_METAS[key].ratioText }}</div>
            <p>{{ PORTFOLIO_METAS[key].summary }}</p>
          </button>
        </section>

        <!-- 3. 核心打码快译单（二字定 + 三字定 + 四字定 = 严格 <=30 组） -->
        <section class="card ticket-card">
          <div class="ticket-head">
            <div>
              <div class="cap-badge">
                第 {{ nextPrediction.targetPeriod }} 期 · 共 {{ nextPrediction.allLines.length }} 组（二字{{ nextPrediction.lines2.length }} + 三字{{ nextPrediction.lines3.length }} + 四字{{ nextPrediction.lines4.length }}）
              </div>
              <h3>
                本期合计投入 <span class="mono accent">¥{{ todayCost }}</span>
                <small class="payout-hint">
                  （中二字定回血 <b class="green">¥{{ hit2Payout }}</b> · 中三字定 <b class="gold">+¥{{ hit3Payout }}</b> · 中四字定 <b class="cyan">+¥{{ hit4Payout }}</b>）
                </small>
              </h3>
            </div>

            <div class="stake-controls">
              <div class="ctrl-inline">
                <span>单组基数</span>
                <div class="seg">
                  <button
                    v-for="u in [1, 2, 5]"
                    :key="u"
                    type="button"
                    class="seg-btn"
                    :class="{ 'is-on': unitPrice === u }"
                    @click="unitPrice = u"
                  >
                    {{ u }}元
                  </button>
                </div>
              </div>

              <div class="ctrl-inline">
                <span>本周进度(仅二字定加倍)</span>
                <select v-model.number="currentWeekDay" class="field-input day-select">
                  <option v-for="(m, idx) in DAY_M2_MAP" :key="idx" :value="idx + 1">
                    第{{ idx + 1 }}天 (二字{{ m }}倍 / 三四字1倍)
                  </option>
                </select>
              </div>
            </div>
          </div>

          <div class="copy-toolbar">
            <button type="button" class="chip-btn is-on" @click="copyTier()">
              一键复制全部 {{ nextPrediction.allLines.length }} 组快译码
            </button>
            <button type="button" class="chip-btn" @click="copyTier(2)">
              仅复制二字定({{ nextPrediction.lines2.length }}组)
            </button>
            <button type="button" class="chip-btn" @click="copyTier(3)">
              仅复制三字定({{ nextPrediction.lines3.length }}组)
            </button>
            <button type="button" class="chip-btn" @click="copyTier(4)">
              仅复制四字定({{ nextPrediction.lines4.length }}组)
            </button>
            <button type="button" class="primary-btn" @click="submitSimBet">
              记入今日模拟打码
            </button>
          </div>

          <div v-if="toastText" class="toast-bar">
            <span>{{ toastText }}</span>
            <button v-if="showSimJump" type="button" class="link-btn" @click="emit('go-sim')">
              去查看 7 天盈亏实测 →
            </button>
          </div>

          <!-- 第一层：二字定（保底回血主力） -->
          <div class="tier-section">
            <div class="tier-head">
              <span class="tier-pill is-green">第一层 · 二字定保底仓（{{ nextPrediction.lines2.length }} 组 × {{ activeM2 }}倍）</span>
              <span class="tier-meta">
                主攻 <b>{{ nextPrediction.focusPairLabel }}</b> · 赔率 1:{{ odds2 }} · 负责7天内高频回血覆盖整周成本并止盈
              </span>
            </div>
            <div class="code-grid">
              <div v-for="item in nextPrediction.lines2" :key="item.code5" class="code-chip is-t2 mono">
                <strong>{{ displayCode(item) }}</strong>
                <small>{{ item.posLabel }}</small>
              </div>
            </div>
          </div>

          <!-- 第二层：三字定（第一步排列三前三位，恒1倍平挂） -->
          <div class="tier-section">
            <div class="tier-head">
              <span class="tier-pill is-gold">第二层 · 三字定放大仓（{{ nextPrediction.lines3.length }} 组 × 1倍平挂）</span>
              <span class="tier-meta">
                第一步排列三前三位核心 · 赔率 1:{{ odds3 }} · 永远1倍不翻倍，命中即连带二字定双奖齐收
              </span>
            </div>
            <div class="code-grid">
              <div v-for="item in nextPrediction.lines3" :key="item.code5" class="code-chip is-t3 mono">
                <strong>{{ displayCode(item) }}</strong>
                <small>{{ item.posLabel }}</small>
              </div>
            </div>
          </div>

          <!-- 第三层：四字定（第二步条件定第四位，恒1倍平挂） -->
          <div class="tier-section">
            <div class="tier-head">
              <span class="tier-pill is-cyan">第三层 · 四字定暴击仓（{{ nextPrediction.lines4.length }} 组 × 1倍平挂）</span>
              <span class="tier-meta">
                第二步按百十关联定第四位 · 赔率 1:{{ odds4 }} · 每天仅需几元挂底，命中即二/三/四字定三奖连中
              </span>
            </div>
            <div class="code-grid">
              <div v-for="item in nextPrediction.lines4" :key="item.code5" class="code-chip is-t4 mono">
                <strong>{{ displayCode(item) }}</strong>
                <small>{{ item.posLabel }}</small>
              </div>
            </div>
          </div>

          <!-- 快译纯文本粘贴框 -->
          <div class="fast-box">
            <div class="fast-head">
              <span>常规打码网快译输入文本（X 代表不定位空位）</span>
              <div class="sep-btns">
                <button type="button" :class="{ 'is-on': copySep === 'space' }" @click="copySep = 'space'">空格隔开</button>
                <button type="button" :class="{ 'is-on': copySep === 'comma' }" @click="copySep = 'comma'">逗号隔开</button>
                <button type="button" :class="{ 'is-on': copySep === 'newline' }" @click="copySep = 'newline'">一行一注</button>
              </div>
            </div>
            <textarea readonly class="fast-textarea mono" :value="fullFastText" rows="5" />
          </div>
        </section>

        <!-- 4. 为什么这套 2+3+4 组合能盈利 & 本期四位回补评分 -->
        <section class="two-col">
          <div class="card">
            <h3 class="sec-h3">为什么「二字定 + 三字定 + 四字定」组合才能稳住周盈亏？</h3>
            <ul class="logic-list">
              <li>
                <b>1. 纯打 3字定/4字定的死穴：</b>3字定是 1/1000、4字定是 1/10000，每期只打 30 组相当于大海捞针，连续几周不中就会纯亏本金。
              </li>
              <li>
                <b>2. 二字定互斥托底（核心回血机）：</b>把 22 组二字定全部集中锁定在当期信号最稳的 <b>1 个二字定位</b>（如 <code>{{ nextPrediction.focusPairLabel }}</code>），单期直接覆盖 22% 概率空间，7 天周期内命中率超 85%~90%。
              </li>
              <li>
                <b>3. 分层倍投不烧钱：</b>前 3 天 1 倍平打；若未中，第 4~7 天<b>只对二字定温和加倍（1-1-1-2-3-4-6）</b>，而<b>三字定和四字定永远保持 1 倍不翻倍</b>！这样任意一天中出二字定都能一把覆盖整周成本并净赚止盈，同时每天用最低成本白挂着千元、万元大奖机会。
              </li>
            </ul>
          </div>

          <div class="card">
            <h3 class="sec-h3">本期万 / 千 / 百 / 十 欠出回补与转移评分 Top 5</h3>
            <div class="pos-rows">
              <div v-for="pos in nextPrediction.positions" :key="pos.label" class="pos-row">
                <span class="p-name">{{ pos.label }}位</span>
                <div class="p-balls">
                  <span
                    v-for="item in pos.ranked.slice(0, 5)"
                    :key="item.digit"
                    class="p-pill mono"
                    :class="pos.posIndex === 3 ? 'is-cyan' : 'is-gold'"
                    :title="`近45期出${item.cnt45}次，当前遗漏${item.omit}期 (${item.tag})`"
                  >
                    <b>{{ item.digit }}</b>
                    <small>漏{{ item.omit }}</small>
                  </span>
                </div>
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

.top-strip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  background: linear-gradient(135deg, var(--surface) 0%, #182232 100%);
}

.strip-lbl {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.open-balls {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.open-ball {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 700;
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  color: #111;
}

.open-ball.is-fifth {
  background: var(--inset);
  color: var(--text-muted);
  border: 1px dashed var(--border);
  opacity: 0.45;
}

.next-tag {
  margin-left: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}

.top-controls {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.ctrl-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ctrl-lbl {
  font-size: 11px;
  color: var(--text-muted);
}

.seg {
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
  font-weight: 700;
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.mode-card {
  text-align: left;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mode-card.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}

.mc-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.mc-top strong {
  font-size: 14px;
}

.mc-badge {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}

.mc-ratio {
  font-size: 12px;
  color: var(--accent);
  font-weight: 600;
}

.mode-card p {
  margin: 0;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.5;
}

.ticket-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

.cap-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--success) 16%, transparent);
  color: var(--success);
  margin-bottom: 5px;
}

.ticket-head h3 {
  margin: 0;
  font-size: 18px;
}

.payout-hint {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-secondary);
}

.stake-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.ctrl-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.day-select {
  padding: 5px 8px;
  font-size: 12px;
}

.copy-toolbar {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

.primary-btn {
  margin-left: auto;
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 700;
  background: linear-gradient(180deg, #f5b935 0%, #d98200 100%);
  color: #111;
}

.toast-bar {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--success) 14%, var(--bg));
  border: 1px solid color-mix(in srgb, var(--success) 45%, transparent);
  font-size: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
}

.link-btn {
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
}

.tier-section {
  margin-top: 14px;
}

.tier-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.tier-pill {
  font-size: 12px;
  font-weight: 700;
  padding: 3px 9px;
  border-radius: 4px;
}
.tier-pill.is-green {
  background: color-mix(in srgb, var(--success) 18%, transparent);
  color: var(--success);
}
.tier-pill.is-gold {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
}
.tier-pill.is-cyan {
  background: color-mix(in srgb, var(--info) 18%, transparent);
  color: var(--info);
}

.tier-meta {
  font-size: 12px;
  color: var(--text-muted);
}

.code-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.code-chip {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 7px;
  padding: 8px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.code-chip strong {
  font-size: 16px;
  letter-spacing: 0.12em;
}

.code-chip small {
  font-size: 10px;
  color: var(--text-muted);
}

.code-chip.is-t2 {
  border-color: color-mix(in srgb, var(--success) 35%, var(--border-subtle));
}
.code-chip.is-t2 strong {
  color: var(--success);
}

.code-chip.is-t3 {
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border-subtle));
}
.code-chip.is-t3 strong {
  color: var(--accent);
}

.code-chip.is-t4 {
  border-color: color-mix(in srgb, var(--info) 45%, var(--border-subtle));
}
.code-chip.is-t4 strong {
  color: var(--info);
}

.fast-box {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
}

.fast-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 6px;
}

.sep-btns {
  display: flex;
  gap: 6px;
}

.sep-btns button {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--text-muted);
}

.sep-btns button.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.fast-textarea {
  width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.5;
  resize: vertical;
}

.two-col {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 14px;
}

.sec-h3 {
  margin: 0 0 10px;
  font-size: 15px;
}

.logic-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.6;
}

.pos-rows {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pos-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
}

.p-name {
  font-size: 13px;
  font-weight: 700;
  min-width: 38px;
}

.p-balls {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.p-pill {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  padding: 3px 7px;
  border-radius: 5px;
  font-size: 13px;
}
.p-pill small {
  font-size: 10px;
  opacity: 0.75;
}
.p-pill.is-gold {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
}
.p-pill.is-cyan {
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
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

.loading-box {
  padding: 36px;
  text-align: center;
  color: var(--text-muted);
}

.mono {
  font-family: var(--font-mono);
}
.accent,
.gold {
  color: var(--accent);
}
.cyan {
  color: var(--info);
}
.green {
  color: var(--success);
}

@media (max-width: 920px) {
  .mode-grid,
  .two-col {
    grid-template-columns: 1fr;
  }
  .code-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .code-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .primary-btn {
    margin-left: 0;
    width: 100%;
  }
}
</style>
