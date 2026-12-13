<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { useSimLedger } from '@/composables/useSimLedger'
import { defaultPrizesForUnit } from '@/utils/betSimulator'
import { STRATEGY_METAS, type BudgetStrategy } from '@/utils/fourDigitEngine'

const emit = defineEmits<{
  (e: 'go-sim'): void
}>()

const {
  records,
  latestRecord,
  loading,
  errorText,
  maxLines,
  strategy,
  nextPrediction,
  setMaxLines,
  setStrategy,
  refresh,
} = useLotteryData()

const { addTicket } = useSimLedger(() => records.value)

const unitPrice = ref<number>(2)
const copySep = ref<'space' | 'newline' | 'comma'>('space')
const toastText = ref('')
const showSimJump = ref(false)

const p3Lines = computed(() =>
  (nextPrediction.value?.activeLines ?? []).filter((l) => l.kind === 'p3'),
)
const p4Lines = computed(() =>
  (nextPrediction.value?.activeLines ?? []).filter((l) => l.kind === 'p4'),
)

const periodCost = computed(() => {
  const count = nextPrediction.value?.activeLines.length ?? 0
  return Number((count * unitPrice.value).toFixed(2))
})

const maxWeekCost = computed(() => Number((periodCost.value * 7).toFixed(2)))

const prizes = computed(() => defaultPrizesForUnit(unitPrice.value))

/** 生成可直接复制到外部打码框的纯号码文本 */
const formattedCopyText = computed(() => {
  if (!nextPrediction.value) return ''
  const sep = copySep.value === 'space' ? ' ' : copySep.value === 'comma' ? ',' : '\n'
  const p3 = p3Lines.value.map((x) => x.code)
  const p4 = p4Lines.value.map((x) => x.code)

  if (p3.length > 0 && p4.length > 0) {
    return `【排三前三位 ${p3.length}组】\n${p3.join(sep)}\n\n【前四位直选 ${p4.length}组】\n${p4.join(sep)}`
  }
  return nextPrediction.value.activeLines.map((x) => x.code).join(sep)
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

async function copyAllCodes(onlyKind?: 'p3' | 'p4') {
  if (!nextPrediction.value) return
  const sep = copySep.value === 'space' ? ' ' : copySep.value === 'comma' ? ',' : '\n'
  let text = formattedCopyText.value
  let label = `全部 ${nextPrediction.value.activeLines.length} 组号码`
  if (onlyKind === 'p3') {
    text = p3Lines.value.map((x) => x.code).join(sep)
    label = `前三位 ${p3Lines.value.length} 组纯号码`
  } else if (onlyKind === 'p4') {
    text = p4Lines.value.map((x) => x.code).join(sep)
    label = `前四位 ${p4Lines.value.length} 组纯号码`
  }
  try {
    await navigator.clipboard.writeText(text)
    showToast(`已复制${label}`)
  } catch {
    showToast('浏览器不支持自动复制，请在下方文本框手动全选复制')
  }
}

function submitTodaySim() {
  if (!nextPrediction.value) return
  const pred = nextPrediction.value
  addTicket({
    targetPeriod: pred.targetPeriod,
    strategyName: `${STRATEGY_METAS[strategy.value].name} (${pred.activeLines.length}组)`,
    p3Codes: p3Lines.value.map((x) => x.code),
    p4Codes: p4Lines.value.map((x) => x.code),
    unitPrice: unitPrice.value,
    p3Prize: prizes.value.p3Prize,
    p4Prize: prizes.value.p4Prize,
  })
  showToast(
    `已记入第 ${pred.targetPeriod} 期模拟打码（共 ${pred.activeLines.length} 组，成本 ¥${periodCost.value}）`,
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
      <!-- 1. 顶部开奖与硬性 30 组成本控制栏 -->
      <section class="card top-strip">
        <div class="draw-side">
          <div class="strip-lbl">上期开奖（第 {{ latestRecord?.period ?? '—' }} 期）</div>
          <div v-if="latestRecord" class="open-balls">
            <span v-for="(d, idx) in latestRecord.digits.slice(0, 4)" :key="idx" class="open-ball">
              {{ d }}
            </span>
            <span class="open-ball is-fifth" title="个位不参与预测">{{ latestRecord.digits[4] }}</span>
            <span class="next-tag">
              下期 <b class="mono accent">{{ nextPrediction?.targetPeriod ?? '—' }}</b>
              <template v-if="latestRecord.nextOpenTime">
                ({{ formatNextTime(latestRecord.nextOpenTime) }})
              </template>
            </span>
          </div>
        </div>

        <div class="budget-controls">
          <div class="ctrl-item">
            <span class="ctrl-lbl">每期组数上限（严控≤30）</span>
            <div class="seg">
              <button
                v-for="n in [15, 20, 25, 30]"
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
            <span class="ctrl-lbl">单组金额</span>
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

          <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
            {{ loading ? '刷新中…' : '刷新数据' }}
          </button>
        </div>
      </section>

      <div v-if="errorText" class="error-bar">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !nextPrediction" class="loading-box">
        正在运行「七维容错缩水 + 旋转覆盖分散」模型，生成 ≤30 组低成本方案…
      </div>

      <template v-if="nextPrediction">
        <!-- 2. 三种低成本周盈方案切换 -->
        <section class="strategy-grid">
          <button
            v-for="key in ['hybrid_weekly', 'p3_wheel', 'p4_sniper'] as BudgetStrategy[]"
            :key="key"
            type="button"
            class="strat-card"
            :class="{ 'is-active': strategy === key }"
            @click="setStrategy(key)"
          >
            <div class="strat-top">
              <strong>{{ STRATEGY_METAS[key].name }}</strong>
              <span class="strat-badge">{{ STRATEGY_METAS[key].badge }}</span>
            </div>
            <p>{{ STRATEGY_METAS[key].summary }}</p>
          </button>
        </section>

        <!-- 3. 核心输出：严格 <=30 组最终打码单 -->
        <section class="card main-ticket-card">
          <div class="ticket-header">
            <div>
              <div class="cap-pill">
                第 {{ nextPrediction.targetPeriod }} 期 · 精选 {{ nextPrediction.activeLines.length }} 组（严控 ≤30 组）
              </div>
              <h3>
                本期成本 <span class="mono accent">¥{{ periodCost }}</span>
                <small class="cost-sub">
                  （7天封顶总成本 ¥{{ maxWeekCost }} · 排三单注奖 ¥{{ prizes.p3Prize }} / 前四单注奖 ¥{{ prizes.p4Prize }}）
                </small>
              </h3>
            </div>

            <div class="ticket-actions">
              <button type="button" class="chip-btn" @click="copyAllCodes()">复制全部号码</button>
              <button v-if="p3Lines.length > 0 && p4Lines.length > 0" type="button" class="chip-btn" @click="copyAllCodes('p3')">
                仅复制排三
              </button>
              <button v-if="p3Lines.length > 0 && p4Lines.length > 0" type="button" class="chip-btn" @click="copyAllCodes('p4')">
                仅复制前四
              </button>
              <button type="button" class="primary-btn" @click="submitTodaySim">
                记入模拟打码单
              </button>
            </div>
          </div>

          <div v-if="toastText" class="toast-bar">
            <span>{{ toastText }}</span>
            <button v-if="showSimJump" type="button" class="link-btn" @click="emit('go-sim')">
              去查看 7 天盈利实测 →
            </button>
          </div>

          <!-- 第一部分：前三位（排列三）直选组 -->
          <div v-if="p3Lines.length > 0" class="group-block">
            <div class="group-title">
              <span class="dot is-gold" />
              <strong>第一步 · 排列三前三位直选（{{ p3Lines.length }} 组）</strong>
              <span class="muted small">万/千/百对位命中即中 ¥{{ prizes.p3Prize }}，7天内中1次即可覆盖整周成本并止盈</span>
            </div>
            <div class="code-grid">
              <div v-for="(item, idx) in p3Lines" :key="'p3-' + item.code" class="code-box is-p3">
                <span class="c-idx mono">#{{ idx + 1 }}</span>
                <strong class="c-num mono gold">{{ item.code }}</strong>
                <span class="c-meta">和{{ item.sum }} 跨{{ item.span }}</span>
              </div>
            </div>
          </div>

          <!-- 第二部分：前四位直选组 -->
          <div v-if="p4Lines.length > 0" class="group-block">
            <div class="group-title">
              <span class="dot is-cyan" />
              <strong>第二步 · 前三位配第四位直选（{{ p4Lines.length }} 组）</strong>
              <span class="muted small">金色=前三位，蓝色=条件推算第四位，四位全中奖金 ¥{{ prizes.p4Prize }}</span>
            </div>
            <div class="code-grid">
              <div v-for="(item, idx) in p4Lines" :key="'p4-' + item.code" class="code-box is-p4">
                <span class="c-idx mono">#{{ p3Lines.length + idx + 1 }}</span>
                <strong class="c-num mono">
                  <em class="gold">{{ item.stage1Code }}</em><em class="cyan">{{ item.fourthDigit }}</em>
                </strong>
                <span class="c-meta">和{{ item.sum }} AC{{ item.ac }}</span>
              </div>
            </div>
          </div>

          <!-- 纯文本快捷打码复制框 -->
          <div class="raw-copy-box">
            <div class="raw-copy-head">
              <span>打码纯号码文本（可直接粘贴到打码框）</span>
              <div class="sep-pills">
                <button type="button" :class="{ 'is-on': copySep === 'space' }" @click="copySep = 'space'">空格分隔</button>
                <button type="button" :class="{ 'is-on': copySep === 'comma' }" @click="copySep = 'comma'">逗号分隔</button>
                <button type="button" :class="{ 'is-on': copySep === 'newline' }" @click="copySep = 'newline'">每行一注</button>
              </div>
            </div>
            <textarea readonly class="raw-textarea mono" :value="formattedCopyText" rows="3" />
          </div>
        </section>

        <!-- 4. 算法透明展示：缩水漏斗 + 四位定胆与杀号依据 -->
        <section class="two-col">
          <!-- 左：七维容错缩水 + 旋转覆盖漏斗 -->
          <div class="card">
            <h3 class="sec-title">本期算法缩水过滤漏斗</h3>
            <div class="funnel-steps">
              <div class="f-step">
                <span class="f-num mono">10,000 组</span>
                <span class="f-desc">前四位原始全集（0000–9999）</span>
              </div>
              <div class="f-step">
                <span class="f-num mono gold">{{ nextPrediction.funnel.afterKillAndFilter }} 组</span>
                <span class="f-desc">
                  第一步排三七维容错过滤：杀冷码 + 去豹子 + 和值({{ nextPrediction.funnel.sumRange3[0] }}–{{ nextPrediction.funnel.sumRange3[1] }}) + 跨度({{ nextPrediction.funnel.spanRange3[0] }}–{{ nextPrediction.funnel.spanRange3[1] }}) + AC复杂度 + 012路（允许容错1项防错杀）
                </span>
              </div>
              <div class="f-step">
                <span class="f-num mono gold">{{ nextPrediction.funnel.stage1CoreCount }} 组</span>
                <span class="f-desc">旋转矩阵分散覆盖：惩罚同位/两两重复数对，均匀张开覆盖高概率区</span>
              </div>
              <div class="f-step is-final">
                <span class="f-num mono green">{{ nextPrediction.funnel.finalTotalLines }} 组</span>
                <span class="f-desc">
                  第二步百十转移 + 和尾关联定第四位，严格封顶 ≤{{ nextPrediction.maxLines }} 组输出
                </span>
              </div>
            </div>
          </div>

          <!-- 右：万千百十 四位定胆 & 杀2码表 -->
          <div class="card">
            <h3 class="sec-title">万 / 千 / 百 / 十 定胆与杀号参考</h3>
            <div class="pos-summary-list">
              <div v-for="p in nextPrediction.positions" :key="p.label" class="pos-line">
                <div class="pos-lbl">
                  <strong>{{ p.label }}位</strong>
                  <small>{{ p.posIndex < 3 ? '第一步' : '第二步' }}</small>
                </div>
                <div class="pos-picks">
                  <span class="sub-tag">主胆</span>
                  <span
                    v-for="d in p.corePicks"
                    :key="d"
                    class="mini-b"
                    :class="p.posIndex === 3 ? 'is-cyan' : 'is-gold'"
                  >
                    {{ d }}
                  </span>
                </div>
                <div class="pos-kills">
                  <span class="sub-tag is-kill">杀码</span>
                  <span v-for="kd in p.killDigits" :key="kd" class="mini-b is-kill">{{ kd }}</span>
                </div>
              </div>
            </div>
            <p class="honest-note">
              理性提示：旋转缩水与容错过滤能在 ≤30 组低预算下剔除极端低概率废号并分散覆盖面，但彩票每次开奖独立随机，不存在 100% 周周必赚的公式，建议开启「7天周期盈利即止盈」严格控制成本。
            </p>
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

.budget-controls {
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

.strategy-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.strat-card {
  text-align: left;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.strat-card:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
}

.strat-card.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, var(--surface));
}

.strat-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.strat-top strong {
  font-size: 13px;
  color: var(--text);
}

.strat-badge {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  white-space: nowrap;
}

.strat-card p {
  margin: 0;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.5;
}

.ticket-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-subtle);
}

.cap-pill {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--success) 16%, transparent);
  color: var(--success);
  margin-bottom: 5px;
}

.ticket-header h3 {
  margin: 0;
  font-size: 18px;
}

.cost-sub {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-muted);
}

.ticket-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.primary-btn {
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
  gap: 8px;
}

.link-btn {
  color: var(--accent);
  font-weight: 700;
  text-decoration: underline;
}

.group-block {
  margin-top: 14px;
}

.group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  margin-bottom: 10px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.dot.is-gold {
  background: var(--accent);
}
.dot.is-cyan {
  background: var(--info);
}

.code-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
}

.code-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 7px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
}

.code-box.is-p3 {
  border-color: color-mix(in srgb, var(--accent) 30%, var(--border-subtle));
}

.code-box.is-p4 {
  border-color: color-mix(in srgb, var(--info) 35%, var(--border-subtle));
}

.c-idx {
  font-size: 10px;
  color: var(--text-muted);
}

.c-num {
  font-size: 18px;
  letter-spacing: 0.14em;
}

.c-num em {
  font-style: normal;
}

.c-meta {
  font-size: 10px;
  color: var(--text-muted);
}

.raw-copy-box {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
}

.raw-copy-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 6px;
}

.sep-pills {
  display: flex;
  gap: 6px;
}

.sep-pills button {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: var(--bg);
  border: 1px solid var(--border);
  color: var(--text-muted);
}

.sep-pills button.is-on {
  border-color: var(--accent);
  color: var(--accent);
}

.raw-textarea {
  width: 100%;
  resize: vertical;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  color: var(--text);
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.5;
}

.two-col {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.sec-title {
  margin: 0 0 12px;
  font-size: 15px;
}

.funnel-steps {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.f-step {
  display: grid;
  grid-template-columns: 82px 1fr;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 6px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
}

.f-step.is-final {
  border-color: color-mix(in srgb, var(--success) 45%, var(--border-subtle));
}

.f-num {
  font-size: 14px;
  font-weight: 700;
}

.f-desc {
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.45;
}

.pos-summary-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pos-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.pos-lbl {
  display: flex;
  flex-direction: column;
  min-width: 48px;
}

.pos-lbl strong {
  font-size: 13px;
}

.pos-lbl small {
  font-size: 10px;
  color: var(--text-muted);
}

.pos-picks,
.pos-kills {
  display: flex;
  align-items: center;
  gap: 5px;
}

.sub-tag {
  font-size: 11px;
  color: var(--text-muted);
}

.sub-tag.is-kill {
  color: var(--danger);
}

.mini-b {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 700;
}

.mini-b.is-gold {
  background: color-mix(in srgb, var(--accent) 20%, var(--inset));
  color: var(--accent);
  border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent);
}

.mini-b.is-cyan {
  background: color-mix(in srgb, var(--info) 20%, var(--inset));
  color: var(--info);
  border: 1px solid color-mix(in srgb, var(--info) 50%, transparent);
}

.mini-b.is-kill {
  background: rgba(248, 81, 73, 0.12);
  color: var(--danger);
  text-decoration: line-through;
}

.honest-note {
  margin: 12px 0 0;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.55;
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
  font-size: 11px;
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
  .strategy-grid {
    grid-template-columns: 1fr;
  }
  .code-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .two-col {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .code-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
