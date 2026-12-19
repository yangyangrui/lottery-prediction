<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { buildLinesSummaryLabel, useSimLedger } from '@/composables/useSimLedger'
import {
  createDefaultFastCriteria,
  DUISHU_PAIRS,
  generateFastPickLines,
  getTierTemplates,
  type FastPickCriteria,
  type TriFilterMode,
} from '@/utils/fastPickEngine'
import { ALL_TIERS, FIVE_POSITIONS, TIER_NAMES, type PositionedBetLine, type Tier } from '@/utils/fourDigitEngine'

const { records, latestRecord, nextDetails, dailyRecommendation, unitPrice, odds } = useLotteryData()
const { players, addTicket } = useSimLedger(() => records.value)

const criteria = ref<FastPickCriteria>(createDefaultFastCriteria())
const shrunkLines = ref<PositionedBetLine[] | null>(null)
const shrinkTarget = ref<number>(20)
const copySep = ref<'space' | 'newline'>('space')
const selectedPlayerId = ref<string>(players.value[0]?.id ?? 'default')
const toast = ref('')

// 条件变化时自动回到完整生成结果
watch(
  criteria,
  () => {
    shrunkLines.value = null
  },
  { deep: true },
)

const templates = computed(() => getTierTemplates(criteria.value.tier))

const generated = computed(() => generateFastPickLines(criteria.value, nextDetails.value, 2500))

const activeLines = computed(() => shrunkLines.value ?? generated.value.lines)

const totalCost = computed(() =>
  Number(activeLines.value.reduce((s, l) => s + (l.mult || 1) * unitPrice.value, 0).toFixed(2)),
)

const singleWinPrize = computed(
  () => odds.value[criteria.value.tier] * unitPrice.value * Math.max(1, criteria.value.mult || 1),
)

function flash(msg: string) {
  toast.value = msg
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2600)
}

function setTier(t: Tier) {
  criteria.value.tier = t
  criteria.value.allowedTemplates = []
}

function toggleTemplate(key: string) {
  const set = new Set(criteria.value.allowedTemplates)
  if (set.has(key)) set.delete(key)
  else set.add(key)
  criteria.value.allowedTemplates = [...set]
}

function cycleTri(curr: TriFilterMode): TriFilterMode {
  return curr === 'off' ? 'keep' : curr === 'keep' ? 'exclude' : 'off'
}

function triLabel(m: TriFilterMode): string {
  if (m === 'keep') return '取'
  if (m === 'exclude') return '除'
  return '不限'
}

function toggleDuishuPair(pair: string) {
  const set = new Set(criteria.value.duishuPairs)
  if (set.has(pair)) set.delete(pair)
  else set.add(pair)
  criteria.value.duishuPairs = [...set]
  if (criteria.value.duishuPairs.length > 0 && criteria.value.duishuMode === 'off') {
    criteria.value.duishuMode = 'keep'
  }
}

function fillAlgoCore() {
  const det = nextDetails.value
  if (!det) return
  if (criteria.value.inputMode === 'pos') {
    for (let p = 0; p < 5; p += 1) {
      criteria.value.posDigits[p] = det[p].ranked
        .slice(0, 4)
        .map((x) => x.digit)
        .join('')
      criteria.value.posExclude[p] = false
    }
    flash('已将算法前4名核心码填入各位定位置')
  } else {
    // 提取前四位高概率核心并集 + 最高频2个做铁卒
    const freq = new Map<number, number>()
    for (let p = 0; p < 4; p += 1) {
      det[p].ranked.slice(0, 3).forEach((x, idx) => {
        freq.set(x.digit, (freq.get(x.digit) ?? 0) + (3 - idx))
      })
    }
    const sorted = [...freq.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0])
    criteria.value.poolDigits = sorted.slice(0, 6).join('')
    criteria.value.tiezuDigits = sorted.slice(0, 2).join('')
    criteria.value.tiezuMinCount = 1
    flash(`已填入算法心水配数 ${criteria.value.poolDigits}，铁卒 ${criteria.value.tiezuDigits}`)
  }
}

function resetAll() {
  criteria.value = createDefaultFastCriteria()
  shrunkLines.value = null
  flash('已重置快选条件')
}

function shrinkTopScore() {
  const src = generated.value.lines
  if (src.length === 0) return
  const n = Math.max(1, Math.min(200, Math.trunc(shrinkTarget.value || 20)))
  shrunkLines.value = src.slice(0, n)
  flash(`已按算法评分优选前 ${shrunkLines.value.length} 注`)
}

function shrinkRandom() {
  const src = [...generated.value.lines]
  if (src.length === 0) return
  const n = Math.max(1, Math.min(200, Math.trunc(shrinkTarget.value || 20)))
  for (let i = src.length - 1; i > 0; i -= 1) {
    const buf = new Uint32Array(1)
    crypto.getRandomValues(buf)
    const j = buf[0] % (i + 1)
    const tmp = src[i]
    src[i] = src[j]
    src[j] = tmp
  }
  shrunkLines.value = src.slice(0, n)
  flash(`已从候选池真随机抽选 ${shrunkLines.value.length} 注`)
}

function fmtCode(line: PositionedBetLine) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base}${line.mult > 1 ? ` x${line.mult}` : ''}`
}

const copyString = computed(() => {
  const sep = copySep.value === 'space' ? ' ' : '\n'
  return activeLines.value.map(fmtCode).join(sep)
})

async function copyAll() {
  if (activeLines.value.length === 0) return
  try {
    await navigator.clipboard.writeText(copyString.value)
    flash(`已复制 ${activeLines.value.length} 注号码`)
  } catch {
    flash('浏览器不支持自动复制，请手动复制底部文本框')
  }
}

function recordToSim() {
  if (activeLines.value.length === 0) return
  const target = dailyRecommendation.value?.targetPeriod || latestRecord.value?.nextPeriod || ''
  if (!target) return
  const pObj = players.value.find((p) => p.id === selectedPlayerId.value) ?? players.value[0]
  addTicket({
    playerId: pObj?.id ?? 'default',
    playerName: pObj?.name ?? '我（主号）',
    source: 'manual',
    note: `快选：${generated.value.summaryText}${shrunkLines.value ? ` (缩水${activeLines.value.length}注)` : ''}`,
    targetPeriod: target,
    summaryLabel: buildLinesSummaryLabel(activeLines.value),
    lines: activeLines.value,
    unitPrice: unitPrice.value,
    odds: odds.value,
  })
  flash(`已为【${pObj?.name ?? '我'}】记入第 ${target} 期快选模拟单（${activeLines.value.length} 注，¥${totalCost.value}）`)
}

/** 供外部（如画规页面）一键送入铁卒与配数 */
function applyExternalPick(payload: {
  tier?: Tier
  mode?: 'pos' | 'full_rotate' | 'pool_box'
  poolDigits?: string
  tiezuDigits?: string
  posDigits?: [string, string, string, string, string]
}) {
  const next = createDefaultFastCriteria()
  if (payload.tier) next.tier = payload.tier
  if (payload.mode) next.inputMode = payload.mode
  if (payload.poolDigits !== undefined) next.poolDigits = payload.poolDigits
  if (payload.tiezuDigits !== undefined) next.tiezuDigits = payload.tiezuDigits
  if (payload.posDigits) next.posDigits = [...payload.posDigits]
  criteria.value = next
  shrunkLines.value = null
  flash('已导入画规推算号码到快选台')
}

defineExpose({ applyExternalPick })
</script>

<template>
  <div class="fp-scroll">
    <div class="fp-inner">
      <!-- 顶部标题 & 档位切换 -->
      <section class="panel head-panel">
        <div class="head-left">
          <div class="eyebrow">FAST-PICK GENERATOR · 专业快选打码台</div>
          <h2>自选配数 · 铁卒定胆 · 全转 / 合分 / 兄弟 / 对数 快选生成</h2>
        </div>

        <div class="head-tools">
          <button type="button" class="ghost-btn accent-border" @click="fillAlgoCore">
            ⚡ 填入算法心水 &amp; 铁卒
          </button>
          <button type="button" class="ghost-btn" @click="resetAll">↺ 清空重置</button>
        </div>
      </section>

      <!-- 主双栏：左侧条件面板 + 右侧实时出码与缩水记单 -->
      <div class="fp-grid">
        <section class="panel form-panel">
          <!-- 1. 档位与组号模式 -->
          <div class="f-block">
            <div class="f-row">
              <span class="f-lbl">下注档位</span>
              <div class="tier-tabs">
                <button
                  v-for="t in ALL_TIERS"
                  :key="t"
                  type="button"
                  class="t-btn"
                  :class="[`is-t${t}`, { 'is-on': criteria.tier === t }]"
                  @click="setTier(t)"
                >
                  <b>{{ TIER_NAMES[t] }}</b>
                  <small class="mono">1:{{ odds[t] }}</small>
                </button>
              </div>
            </div>

            <div class="f-row">
              <span class="f-lbl">组号方式</span>
              <div class="seg">
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'is-on': criteria.inputMode === 'pool_box' }"
                  @click="criteria.inputMode = 'pool_box'"
                >
                  上奖包码（组选复式）
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'is-on': criteria.inputMode === 'full_rotate' }"
                  @click="criteria.inputMode = 'full_rotate'"
                >
                  配数全转（正反全排）
                </button>
                <button
                  type="button"
                  class="seg-btn"
                  :class="{ 'is-on': criteria.inputMode === 'pos' }"
                  @click="criteria.inputMode = 'pos'"
                >
                  定位置（逐位输入）
                </button>
              </div>
            </div>
          </div>

          <!-- 2. 号码输入区 -->
          <div v-if="criteria.inputMode !== 'pos'" class="f-block highlight-block">
            <div class="f-row">
              <span class="f-lbl">
                {{ criteria.inputMode === 'full_rotate' ? '配数全转码' : '上奖包码' }}
              </span>
              <input
                v-model="criteria.poolDigits"
                type="text"
                inputmode="numeric"
                class="field-input main-num-in mono"
                :placeholder="criteria.inputMode === 'full_rotate' ? '输入配数如 1368（自动展开全部位置排列）' : '输入看好数字如 023589（生成所有组合）'"
              />
            </div>
            <div class="hint-txt">
              {{
                criteria.inputMode === 'full_rotate'
                  ? '配数全转：输入几个数（如 258），自动把这些数放到各定位做正反顺逆全排列（也可输入 228 转带对子）。'
                  : '上奖包码：从输入的这组数字里提取所有可能的定位组合，再配合下方「铁卒 / 合分 / 兄弟 / 对数」精准杀废号。'
              }}
            </div>
          </div>

          <div v-else class="f-block highlight-block">
            <div class="pos-inputs-grid">
              <div
                v-for="(pName, idx) in FIVE_POSITIONS"
                :key="pName"
                class="pos-in-card"
                :class="{ 'is-disabled': idx === 4 && criteria.tier !== 5 }"
              >
                <div class="pic-head">
                  <b>{{ pName }}位</b>
                  <button
                    type="button"
                    class="mode-mini"
                    :class="{ 'is-ex': criteria.posExclude[idx] }"
                    :disabled="idx === 4 && criteria.tier !== 5"
                    @click="criteria.posExclude[idx] = !criteria.posExclude[idx]"
                  >
                    {{ criteria.posExclude[idx] ? '除' : '取' }}
                  </button>
                </div>
                <input
                  v-model="criteria.posDigits[idx]"
                  type="text"
                  inputmode="numeric"
                  :disabled="idx === 4 && criteria.tier !== 5"
                  class="field-input mono pos-in"
                  placeholder="如 1358"
                />
              </div>
            </div>
            <div class="hint-txt">
              定位置：填哪几位就定哪几位（未填位置自动作 X 或全包）；点右上角「取/除」可切换为杀掉该位某几个数。
            </div>
          </div>

          <!-- 3. 乘号(X)定位模板选择（二字定6种 / 三字定4种） -->
          <div v-if="templates.length > 1" class="f-block">
            <div class="f-row">
              <span class="f-lbl">固定定位</span>
              <div class="tpl-pills mono">
                <button
                  type="button"
                  class="tpl-btn"
                  :class="{ 'is-on': criteria.allowedTemplates.length === 0 }"
                  @click="criteria.allowedTemplates = []"
                >
                  全部定位({{ templates.length }})
                </button>
                <button
                  v-for="tpl in templates"
                  :key="tpl.key"
                  type="button"
                  class="tpl-btn"
                  :class="{ 'is-on': criteria.allowedTemplates.includes(tpl.key) }"
                  @click="toggleTemplate(tpl.key)"
                >
                  {{ tpl.key }} <small>{{ tpl.label.replace('定', '') }}</small>
                </button>
              </div>
            </div>
          </div>

          <!-- 4. 铁卒（必出胆码） + 全局排除杀码 + 合分 -->
          <div class="f-block">
            <div class="three-col">
              <div class="sub-field">
                <div class="sf-head">
                  <b class="gold">🔥 定铁卒（必出胆码）</b>
                  <div class="mini-seg">
                    <button
                      v-for="mc in ([1, 2, 3] as const)"
                      :key="mc"
                      type="button"
                      :class="{ 'is-on': criteria.tiezuMinCount === mc }"
                      @click="criteria.tiezuMinCount = mc"
                    >
                      出{{ mc }}
                    </button>
                  </div>
                </div>
                <input
                  v-model="criteria.tiezuDigits"
                  type="text"
                  inputmode="numeric"
                  class="field-input mono"
                  placeholder="如填 38 = 每注必含3或8"
                />
              </div>

              <div class="sub-field">
                <div class="sf-head">
                  <b class="red">🚫 全局排除（杀码）</b>
                </div>
                <input
                  v-model="criteria.excludeDigits"
                  type="text"
                  inputmode="numeric"
                  class="field-input mono"
                  placeholder="如填 47 = 凡含4或7全杀"
                />
              </div>

              <div class="sub-field">
                <div class="sf-head">
                  <b class="cyan">➕ 合分（相加尾数）</b>
                  <button
                    type="button"
                    class="mode-mini"
                    :class="{ 'is-ex': criteria.hefenMode === 'exclude' }"
                    @click="criteria.hefenMode = criteria.hefenMode === 'keep' ? 'exclude' : 'keep'"
                  >
                    {{ criteria.hefenMode === 'keep' ? '取合' : '除合' }}
                  </button>
                </div>
                <input
                  v-model="criteria.hefenDigits"
                  type="text"
                  inputmode="numeric"
                  class="field-input mono"
                  placeholder="如填 1368 = 只留合尾1/3/6/8"
                />
              </div>
            </div>
          </div>

          <!-- 5. 民间经典形态开关：双重/三重/四重 · 二兄弟/三兄弟 · 对数 · 单双大小 -->
          <div class="f-block">
            <div class="f-row">
              <span class="f-lbl">重号形态</span>
              <div class="morph-pills">
                <button
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.doubleMode}`"
                  title="含两个相同数字（对子），如 66XX"
                  @click="criteria.doubleMode = cycleTri(criteria.doubleMode)"
                >
                  双重(对子)：<b>{{ triLabel(criteria.doubleMode) }}</b>
                </button>
                <button
                  v-if="criteria.tier >= 3"
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.tripleMode}`"
                  title="含三个相同数字，如 888X"
                  @click="criteria.tripleMode = cycleTri(criteria.tripleMode)"
                >
                  三重：<b>{{ triLabel(criteria.tripleMode) }}</b>
                </button>
                <button
                  v-if="criteria.tier >= 4"
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.quadMode}`"
                  title="四个数字全同（豹子），如 9999"
                  @click="criteria.quadMode = cycleTri(criteria.quadMode)"
                >
                  四重(豹子)：<b>{{ triLabel(criteria.quadMode) }}</b>
                </button>
              </div>
            </div>

            <div class="f-row">
              <span class="f-lbl">兄弟连号</span>
              <div class="morph-pills">
                <button
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.bro2Mode}`"
                  title="含相邻差1的兄弟连号（如 23、78、90）"
                  @click="criteria.bro2Mode = cycleTri(criteria.bro2Mode)"
                >
                  二兄弟(连号)：<b>{{ triLabel(criteria.bro2Mode) }}</b>
                </button>
                <button
                  v-if="criteria.tier >= 3"
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.bro3Mode}`"
                  title="含三个相连数字（如 345）"
                  @click="criteria.bro3Mode = cycleTri(criteria.bro3Mode)"
                >
                  三兄弟：<b>{{ triLabel(criteria.bro3Mode) }}</b>
                </button>
                <button
                  v-if="criteria.tier >= 4"
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.bro4Mode}`"
                  title="含四个相连顺子（如 1234）"
                  @click="criteria.bro4Mode = cycleTri(criteria.bro4Mode)"
                >
                  四兄弟：<b>{{ triLabel(criteria.bro4Mode) }}</b>
                </button>
              </div>
            </div>

            <div class="f-row">
              <span class="f-lbl">对数(差5)</span>
              <div class="morph-pills">
                <button
                  type="button"
                  class="m-btn"
                  :class="`is-${criteria.duishuMode}`"
                  title="点击切换：不限 -> 取含对数 -> 除对数"
                  @click="criteria.duishuMode = cycleTri(criteria.duishuMode)"
                >
                  对数过滤：<b>{{ triLabel(criteria.duishuMode) }}</b>
                </button>
                <button
                  v-for="pair in DUISHU_PAIRS"
                  :key="pair"
                  type="button"
                  class="pair-chip mono"
                  :class="{ 'is-on': criteria.duishuPairs.includes(pair) }"
                  @click="toggleDuishuPair(pair)"
                >
                  {{ pair }}
                </button>
              </div>
            </div>

            <div class="f-row">
              <span class="f-lbl">单双 / 大小</span>
              <div class="morph-pills">
                <div class="seg">
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.parityFilter === 'all' }" @click="criteria.parityFilter = 'all'">单双不限</button>
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.parityFilter === 'all_odd' }" @click="criteria.parityFilter = 'all_odd'">全单</button>
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.parityFilter === 'all_even' }" @click="criteria.parityFilter = 'all_even'">全双</button>
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.parityFilter === 'mixed' }" @click="criteria.parityFilter = 'mixed'">单双混</button>
                </div>
                <div class="seg">
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.sizeFilter === 'all' }" @click="criteria.sizeFilter = 'all'">大小不限</button>
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.sizeFilter === 'all_big' }" @click="criteria.sizeFilter = 'all_big'">全大</button>
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.sizeFilter === 'all_small' }" @click="criteria.sizeFilter = 'all_small'">全小</button>
                  <button type="button" class="seg-btn" :class="{ 'is-on': criteria.sizeFilter === 'mixed' }" @click="criteria.sizeFilter = 'mixed'">大小混</button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 右侧：生成结果预览、缩水、复制与一键记模拟单 -->
        <section class="panel result-panel">
          <div class="res-top">
            <div>
              <div class="eyebrow">GENERATED TICKETS · 快选出码单</div>
              <div class="res-kpi mono">
                <strong>{{ activeLines.length }} <small>注</small></strong>
                <span class="cost-tag">成本 ¥{{ totalCost.toLocaleString() }}</span>
                <span class="win-tag">中1注 ¥{{ singleWinPrize.toLocaleString() }}</span>
              </div>
            </div>

            <label class="mult-box mono">
              <span>倍数 x</span>
              <input v-model.number="criteria.mult" type="number" min="1" max="100" class="field-input mult-in" />
            </label>
          </div>

          <div class="sum-strip mono">{{ generated.summaryText }}</div>

          <!-- 智能缩水工具（当快选生成几百注时，一键优选 20/30 注） -->
          <div v-if="generated.lines.length > 10" class="shrink-bar">
            <div class="sk-left mono">
              <span>缩水控注：取</span>
              <input v-model.number="shrinkTarget" type="number" min="5" max="200" step="5" class="field-input sk-in" />
              <span>注</span>
            </div>
            <div class="sk-btns">
              <button type="button" class="ghost-sm accent-border" @click="shrinkTopScore">⚡ 算法高分优选</button>
              <button type="button" class="ghost-sm" @click="shrinkRandom">🎲 随机抽取</button>
              <button v-if="shrunkLines" type="button" class="ghost-sm" @click="shrunkLines = null">
                还原全部({{ generated.lines.length }})
              </button>
            </div>
          </div>

          <div v-if="generated.capped" class="cap-warn">
            满足条件的组合共 {{ generated.totalMatched.toLocaleString() }} 注，已截取算法评分最高的前 {{ generated.lines.length }} 注展示（建议配合铁卒/合分/固定定位缩水）。
          </div>

          <div v-if="activeLines.length === 0" class="empty-codes">
            当前过滤条件组合下无符合号码，请放宽铁卒、杀码或配数范围。
          </div>

          <div v-else class="codes-scroll mono">
            <span
              v-for="l in activeLines.slice(0, 300)"
              :key="l.code5"
              class="fp-pill"
              :class="`is-t${l.tier}`"
              :title="`${l.posLabel} · 算法评分 ${l.score}`"
            >
              {{ fmtCode(l) }}
            </span>
            <span v-if="activeLines.length > 300" class="muted small">
              … 其余 {{ activeLines.length - 300 }} 注已包含在下方复制框中
            </span>
          </div>

          <textarea readonly rows="3" class="field-input copy-ta mono" :value="copyString" />

          <div class="res-actions">
            <div class="seg">
              <button type="button" class="seg-btn" :class="{ 'is-on': copySep === 'space' }" @click="copySep = 'space'">空格</button>
              <button type="button" class="seg-btn" :class="{ 'is-on': copySep === 'newline' }" @click="copySep = 'newline'">换行</button>
            </div>
            <button type="button" class="ghost-btn" :disabled="activeLines.length === 0" @click="copyAll">
              复制号码
            </button>
            <select v-model="selectedPlayerId" class="field-input p-sel">
              <option v-for="p in players" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
            <button type="button" class="primary-btn" :disabled="activeLines.length === 0" @click="recordToSim">
              + 记入模拟单
            </button>
          </div>

          <div v-if="toast" class="toast-msg">{{ toast }}</div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fp-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 16px 18px 28px;
}
.fp-inner {
  max-width: 1260px;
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
}
.head-panel {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--text-muted);
}
.head-left h2 {
  margin: 3px 0 0;
  font-size: 16px;
}
.head-tools {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.fp-grid {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  gap: 14px;
  align-items: start;
}
.form-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.f-block {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-subtle);
}
.f-block:last-child {
  padding-bottom: 0;
  border-bottom: none;
}
.highlight-block {
  background: rgba(7, 11, 20, 0.5);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 12px;
}
.f-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.f-lbl {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  min-width: 72px;
}
.tier-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1;
}
.t-btn {
  flex: 1;
  min-width: 96px;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(7, 11, 20, 0.6);
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-secondary);
}
.t-btn small {
  font-size: 10px;
  color: var(--text-muted);
}
.t-btn.is-on.is-t2 {
  border-color: var(--success);
  background: rgba(16, 185, 129, 0.14);
  color: var(--success);
}
.t-btn.is-on.is-t3 {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}
.t-btn.is-on.is-t4 {
  border-color: var(--info);
  background: rgba(56, 189, 248, 0.14);
  color: var(--info);
}
.t-btn.is-on.is-t5 {
  border-color: var(--purple);
  background: rgba(167, 139, 250, 0.16);
  color: var(--purple);
}
.seg {
  display: inline-flex;
  background: rgba(7, 11, 20, 0.72);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px;
  gap: 3px;
  flex-wrap: wrap;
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
.main-num-in {
  flex: 1;
  padding: 9px 12px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: var(--accent);
}
.hint-txt {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.4;
}
.pos-inputs-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.pos-in-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.pos-in-card.is-disabled {
  opacity: 0.35;
}
.pic-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}
.pos-in {
  width: 100%;
  padding: 7px 8px;
  font-size: 14px;
  font-weight: 700;
  text-align: center;
}
.mode-mini {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid rgba(16, 185, 129, 0.5);
  color: var(--success);
  background: rgba(16, 185, 129, 0.12);
}
.mode-mini.is-ex {
  border-color: rgba(239, 68, 68, 0.55);
  color: var(--danger);
  background: rgba(239, 68, 68, 0.14);
}
.tpl-pills,
.morph-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.tpl-btn {
  padding: 4px 8px;
  border-radius: 5px;
  font-size: 11px;
  border: 1px solid var(--border);
  background: rgba(7, 11, 20, 0.55);
  color: var(--text-secondary);
}
.tpl-btn small {
  color: var(--text-muted);
}
.tpl-btn.is-on {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
.three-col {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.sub-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sf-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}
.sub-field input {
  width: 100%;
  padding: 7px 9px;
  font-size: 13px;
  font-weight: 700;
}
.mini-seg {
  display: inline-flex;
  gap: 3px;
}
.mini-seg button {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid var(--border);
  color: var(--text-muted);
}
.mini-seg button.is-on {
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 700;
}
.m-btn {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: rgba(7, 11, 20, 0.55);
  color: var(--text-secondary);
}
.m-btn.is-keep {
  border-color: rgba(16, 185, 129, 0.6);
  background: rgba(16, 185, 129, 0.14);
  color: var(--success);
}
.m-btn.is-exclude {
  border-color: rgba(239, 68, 68, 0.6);
  background: rgba(239, 68, 68, 0.14);
  color: var(--danger);
}
.pair-chip {
  padding: 4px 8px;
  border-radius: 5px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: rgba(7, 11, 20, 0.45);
  color: var(--text-muted);
}
.pair-chip.is-on {
  border-color: var(--info);
  background: rgba(56, 189, 248, 0.16);
  color: var(--info);
  font-weight: 700;
}
.result-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  position: sticky;
  top: 0;
}
.res-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.res-kpi {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.res-kpi strong {
  font-size: 24px;
  color: var(--accent);
}
.res-kpi strong small {
  font-size: 12px;
}
.cost-tag {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}
.win-tag {
  font-size: 12px;
  color: var(--success);
}
.mult-box {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
}
.mult-in {
  width: 56px;
  padding: 5px 6px;
  font-size: 13px;
  font-weight: 700;
  text-align: center;
  color: var(--accent);
}
.sum-strip {
  font-size: 11px;
  padding: 6px 9px;
  border-radius: 6px;
  background: rgba(7, 11, 20, 0.6);
  color: var(--text-secondary);
}
.shrink-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 9px;
  border-radius: var(--radius-sm);
  background: rgba(245, 158, 11, 0.08);
  border: 1px solid rgba(245, 158, 11, 0.25);
}
.sk-left {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}
.sk-in {
  width: 52px;
  padding: 3px 5px;
  font-size: 12px;
  text-align: center;
}
.sk-btns {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.cap-warn {
  font-size: 11px;
  color: var(--accent);
}
.empty-codes {
  padding: 32px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--text-muted);
}
.codes-scroll {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  max-height: 290px;
  overflow-y: auto;
  padding: 9px;
  border-radius: var(--radius-md);
  background: rgba(7, 11, 20, 0.6);
  border: 1px solid var(--border-subtle);
}
.fp-pill {
  padding: 3px 7px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 700;
  background: var(--surface);
  border: 1px solid var(--border);
}
.fp-pill.is-t2 {
  color: var(--success);
  border-color: rgba(16, 185, 129, 0.38);
}
.fp-pill.is-t3 {
  color: var(--accent);
  border-color: rgba(245, 158, 11, 0.42);
}
.fp-pill.is-t4 {
  color: var(--info);
  border-color: rgba(56, 189, 248, 0.42);
}
.fp-pill.is-t5 {
  color: var(--purple);
}
.copy-ta {
  width: 100%;
  padding: 7px 9px;
  font-size: 11px;
  resize: vertical;
}
.res-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.p-sel {
  padding: 6px 8px;
  font-size: 12px;
  margin-left: auto;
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
.ghost-sm {
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-secondary);
}
.accent-border {
  border-color: rgba(245, 158, 11, 0.5);
  color: var(--accent);
}
.toast-msg {
  font-size: 12px;
  color: var(--success);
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
.red {
  color: var(--danger);
}
.cyan {
  color: var(--info);
}
@media (max-width: 1020px) {
  .fp-grid {
    grid-template-columns: 1fr;
  }
  .result-panel {
    position: static;
  }
}
@media (max-width: 720px) {
  .fp-scroll {
    padding: 10px 10px 24px;
  }
  .three-col {
    grid-template-columns: 1fr;
  }
  .pos-inputs-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .p-sel {
    margin-left: 0;
    flex: 1;
  }
}
</style>
