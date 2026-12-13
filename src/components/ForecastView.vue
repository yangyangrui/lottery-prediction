<script setup lang="ts">
import { computed, ref } from 'vue'

import PlaySetup from '@/components/PlaySetup.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { FIVE_POSITIONS } from '@/utils/fourDigitEngine'

const emit = defineEmits<{ (e: 'go-sim'): void }>()

const {
  records,
  latestRecord,
  loading,
  errorText,
  mask,
  codesPerPos,
  unitPrice,
  odds,
  nextDetails,
  nextPrediction,
  setUnitPrice,
  refresh,
} = useLotteryData()
const { addTicket } = useSimLedger(() => records.value)

const codeLen = ref<5 | 4>(5)
const copySep = ref<'space' | 'newline'>('space')
const showAll = ref(false)
const toast = ref('')

const tier = computed(() => nextPrediction.value?.tier ?? 2)
const fullCombos = computed(() => nextPrediction.value?.fullCombos ?? 0)
const combos = computed(() => nextPrediction.value?.combos ?? 0)
const cost = computed(() => Number((combos.value * unitPrice.value).toFixed(2)))
const prizePerHit = computed(() => Number((odds.value[tier.value] * unitPrice.value).toFixed(2)))
const hitRate = computed(() => combos.value / Math.pow(10, tier.value))
const expectedNet = computed(() => Number((hitRate.value * prizePerHit.value - cost.value).toFixed(2)))

const lines = computed(() => nextPrediction.value?.lines ?? [])
const visibleLines = computed(() => (showAll.value ? lines.value : lines.value.slice(0, 60)))

const codeText = computed(() =>
  lines.value
    .map((l) => (codeLen.value === 5 || mask.value[4] ? l.code5 : l.code4))
    .join(copySep.value === 'space' ? ' ' : '\n'),
)

function isPicked(pos: number, d: number) {
  return nextPrediction.value?.picks[pos].includes(d) ?? false
}
function isLucky(pos: number, d: number) {
  const p = nextPrediction.value
  return !!p && p.picks[pos].includes(d) && !p.algoPicks[pos].includes(d)
}
function isDropped(pos: number, d: number) {
  const p = nextPrediction.value
  return !!p && !p.picks[pos].includes(d) && p.algoPicks[pos].includes(d)
}
function maxProb(pos: number) {
  return Math.max(...(nextDetails.value?.[pos].probs ?? [0.1]))
}

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 3500)
}

async function copyCodes() {
  try {
    await navigator.clipboard.writeText(codeText.value)
    flash(`已复制 ${lines.value.length} 注`)
  } catch {
    flash('浏览器不支持自动复制，请在下方文本框手动复制')
  }
}

function record() {
  const p = nextPrediction.value
  if (!p) return
  addTicket({
    targetPeriod: p.targetPeriod,
    playLabel: `${p.playLabel} ${codesPerPos.value}码复式`,
    mask: p.mask,
    picks: p.picks,
    combos: p.combos,
    unitPrice: unitPrice.value,
    prizePerHit: prizePerHit.value,
  })
  flash(`已记入第 ${p.targetPeriod} 期模拟单（${p.combos} 注，¥${cost.value}）`)
}

function money(v: number, sign = false) {
  const abs = Math.abs(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  if (sign && v > 0) return `+¥${abs}`
  return v < 0 ? `-¥${abs}` : `¥${abs}`
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <section class="card top-strip">
        <div>
          <div class="muted small">上期开奖（第 {{ latestRecord?.period ?? '—' }} 期）</div>
          <div v-if="latestRecord" class="open-balls">
            <span v-for="(d, i) in latestRecord.digits.slice(0, 4)" :key="i" class="open-ball">{{ d }}</span>
            <span class="open-ball" :class="{ 'is-fifth': !mask[4] }" :title="mask[4] ? '个位已启用' : '未选个位'">
              {{ latestRecord.digits[4] }}
            </span>
            <span class="next-tag">下期 <b class="mono accent">{{ nextPrediction?.targetPeriod ?? '—' }}</b></span>
          </div>
        </div>
        <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
          {{ loading ? '刷新中…' : '刷新开奖' }}
        </button>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <section class="card">
        <h3 class="h3">玩法设置</h3>
        <PlaySetup />
        <div class="row-inline">
          <span class="muted small">单注金额</span>
          <div class="seg">
            <button
              v-for="u in [1, 2, 5]"
              :key="u"
              type="button"
              class="seg-btn"
              :class="{ 'is-on': unitPrice === u }"
              @click="setUnitPrice(u)"
            >
              {{ u }}元
            </button>
          </div>
        </div>

        <div class="summary">
          <div>
            <span>实下注数</span>
            <b class="mono">
              {{ combos }} 注
              <small v-if="fullCombos > combos" class="muted">（由{{ fullCombos }}缩水）</small>
            </b>
          </div>
          <div><span>本期成本</span><b class="mono">{{ money(cost) }}</b></div>
          <div><span>中 1 注奖金</span><b class="mono gold">{{ money(prizePerHit) }}</b></div>
          <div><span>理论命中率</span><b class="mono">{{ (hitRate * 100).toFixed(hitRate < 0.001 ? 3 : 2) }}%</b></div>
          <div>
            <span>每期理论期望</span>
            <b class="mono" :class="expectedNet >= 0 ? 'green' : 'red'">{{ money(expectedNet, true) }}</b>
          </div>
        </div>
        <p class="note">
          理论期望按“随机命中”计算。赔率 1:{{ odds[tier] }} 低于公平赔率 1:{{ Math.pow(10, tier) }}，所以期望永远是负的，这部分就是庄家抽水。算法能不能比随机更好，去「7天盈亏」看对照。
        </p>
      </section>

      <div v-if="loading && !nextPrediction" class="loading-box">正在计算各位概率…</div>

      <template v-if="nextPrediction && nextDetails">
        <section class="pos-grid">
          <div
            v-for="(det, pos) in nextDetails"
            :key="det.label"
            class="card pos-card"
            :class="{ 'is-off': !mask[pos] }"
          >
            <div class="pos-head">
              <b>{{ FIVE_POSITIONS[pos] }}位</b>
              <span v-if="mask[pos]" class="gold small mono">选 {{ nextPrediction.picks[pos].join(' ') }}</span>
              <span v-else class="muted small">X 不定位</span>
            </div>
            <div class="bars">
              <div v-for="d in 10" :key="d - 1" class="bar-col">
                <span class="pct mono">{{ Math.round(det.probs[d - 1] * 100) }}</span>
                <div class="track">
                  <div
                    class="fill"
                    :class="{ 'is-pick': mask[pos] && isPicked(pos, d - 1) }"
                    :style="{ height: `${(det.probs[d - 1] / maxProb(pos)) * 100}%` }"
                  />
                </div>
                <span
                  class="digit mono"
                  :class="{
                    'is-pick': mask[pos] && isPicked(pos, d - 1),
                    'is-dropped': mask[pos] && isDropped(pos, d - 1),
                  }"
                >
                  {{ d - 1 }}
                  <i v-if="mask[pos] && isLucky(pos, d - 1)" class="lucky">运</i>
                </span>
              </div>
            </div>
          </div>
        </section>
        <p class="note legend">
          柱高 = 算法概率（%）；金色 = 算法整理出的稳定核心号。系统先用这些核心号做好全部组合与形态过滤，开启「缩水上限」后再按运气成分从优质组合池里抽样。
        </p>

        <section class="card">
          <div class="combo-head">
            <h3 class="h3">
              第 {{ nextPrediction.targetPeriod }} 期 · {{ nextPrediction.playLabel }} {{ codesPerPos }}码复式 · 共 {{ combos }} 注
            </h3>
            <div class="actions">
              <div v-if="!mask[4]" class="seg">
                <button type="button" class="seg-btn" :class="{ 'is-on': codeLen === 5 }" @click="codeLen = 5">38XXX</button>
                <button type="button" class="seg-btn" :class="{ 'is-on': codeLen === 4 }" @click="codeLen = 4">38XX</button>
              </div>
              <div class="seg">
                <button type="button" class="seg-btn" :class="{ 'is-on': copySep === 'space' }" @click="copySep = 'space'">空格</button>
                <button type="button" class="seg-btn" :class="{ 'is-on': copySep === 'newline' }" @click="copySep = 'newline'">换行</button>
              </div>
              <button type="button" class="chip-btn" @click="copyCodes">复制全部</button>
              <button type="button" class="primary-btn" @click="record">记入模拟单</button>
            </div>
          </div>

          <div v-if="toast" class="toast-bar">
            <span>{{ toast }}</span>
            <button type="button" class="link-btn" @click="emit('go-sim')">去看 7 天盈亏 →</button>
          </div>

          <div class="code-grid">
            <span v-for="l in visibleLines" :key="l.code5" class="code-chip mono">
              {{ codeLen === 5 || mask[4] ? l.code5 : l.code4 }}
            </span>
          </div>
          <button v-if="lines.length > 60" type="button" class="link-btn more" @click="showAll = !showAll">
            {{ showAll ? '收起' : `展开全部 ${lines.length} 注` }}
          </button>
          <textarea readonly class="fast-textarea mono" rows="3" :value="codeText" />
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
.h3 {
  margin: 0 0 12px;
  font-size: 15px;
}
.top-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.open-balls {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 6px;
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
.row-inline {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.row-inline .small {
  min-width: 112px;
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
.summary {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.summary > div {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.summary span {
  font-size: 11px;
  color: var(--text-muted);
}
.summary b {
  font-size: 15px;
}
.note {
  margin: 10px 0 0;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.6;
}
.legend {
  margin-top: -6px;
}
.pos-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.pos-card {
  padding: 12px;
}
.pos-card.is-off {
  opacity: 0.4;
}
.pos-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.bars {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 3px;
  height: 130px;
  align-items: end;
}
.bar-col {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}
.pct {
  font-size: 9px;
  color: var(--text-muted);
}
.track {
  flex: 1;
  width: 100%;
  background: var(--inset);
  border-radius: 3px;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.fill {
  width: 100%;
  background: #30363d;
  border-radius: 3px 3px 0 0;
}
.fill.is-pick {
  background: var(--accent);
}
.digit {
  position: relative;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
}
.digit.is-pick {
  color: var(--accent);
}
.digit.is-dropped {
  text-decoration: line-through;
  color: var(--text-muted);
}
.lucky {
  position: absolute;
  top: -12px;
  left: 6px;
  font-style: normal;
  font-size: 8px;
  padding: 0 2px;
  border-radius: 3px;
  background: var(--info);
  color: #fff;
}
.combo-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.combo-head .h3 {
  margin: 0;
}
.actions {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.primary-btn {
  padding: 7px 14px;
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
  gap: 8px;
  flex-wrap: wrap;
}
.link-btn {
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
  font-size: 12px;
}
.more {
  margin-top: 8px;
}
.code-grid {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 6px;
}
.code-chip {
  text-align: center;
  padding: 6px 2px;
  border-radius: 5px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  font-size: 13px;
  color: var(--accent);
  letter-spacing: 0.08em;
}
.fast-textarea {
  margin-top: 10px;
  width: 100%;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 8px 10px;
  font-size: 12px;
  resize: vertical;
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
.muted {
  color: var(--text-muted);
}
.small {
  font-size: 12px;
}
.accent,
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
  .pos-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .code-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}
</style>
