<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import {
  ALL_TIERS,
  FIVE_POSITIONS,
  HIGH_LOW_LABELS,
  TIER_NAMES,
  type FactorSwitches,
  type HighLowMode,
  type PosZonePref,
  type Tier,
} from '@/utils/fourDigitEngine'

const {
  tiers,
  codesPerPos,
  highLowMode,
  posZones,
  allowedHighCounts,
  luck,
  seed,
  factors,
  odds,
  latestWinningSeeds,
  toggleTier,
  setTierCount,
  setTierMult,
  applyPreset,
  toggleFactor,
  setCodesPerPos,
  setHighLowMode,
  cyclePosZone,
  resetPosZones,
  toggleAllowedHighCount,
  setLuck,
  reroll,
  setSeed,
  expandSeedScan,
  persistNow,
  resetDefaults,
} = useLotteryData()

const saveTip = ref('')

function zoneText(z: PosZonePref): string {
  if (z === 'high') return '用高'
  if (z === 'low') return '用低'
  return '自动'
}

function saveCurrentSetup() {
  const ok = persistNow()
  saveTip.value = ok ? '已保存当前打法（刷新不会重置）' : '保存失败（浏览器限制存储）'
  window.setTimeout(() => {
    if (saveTip.value) saveTip.value = ''
  }, 2400)
}

const seedModel = computed({
  get: () => seed.value,
  set: (v: number) => setSeed(Number(v) || 1),
})

const FACTOR_ITEMS: Array<{ key: keyof FactorSwitches; label: string; tip: string }> = [
  { key: 'diagonalNeighbor', label: '斜连/邻重走势', tip: '实测最稳走势特征：重号、±1邻号、3→4→5斜连码' },
  { key: 'amplitude', label: '走势振幅', tip: '按近60期相邻两期跳动幅度 |下期-上期| 走势分布打分' },
  { key: 'markov', label: '马尔可夫转移', tip: '上期数字到下期数字的同位/跨位历史转移概率' },
  { key: 'omissionRevert', label: '欠出遗漏', tip: '45期欠出均值回归 + 5~20期黄金遗漏回补' },
  { key: 'patternFilter', label: '形态过滤(和跨AC)', tip: '剔除豹子、极端和值与低AC废号' },
]

const hasManualFront4 = computed(() => posZones.value.slice(0, 4).some((z) => z !== 'auto'))

const totalPerPeriod = computed(() =>
  ALL_TIERS.reduce((sum, t) => sum + (tiers.value[t].enabled ? tiers.value[t].count : 0), 0),
)

const luckPct = computed({
  get: () => Math.round(luck.value * 100),
  set: (v: number) => setLuck(v / 100),
})

const luckLabel = computed(() => {
  const v = luck.value
  if (v <= 0.1) return '偏稳（按算法集中度选位）'
  if (v < 0.55) return '算法核心池 + 动态换位抽样'
  if (v < 0.85) return '每期大幅轮换定位与组合'
  return '高随机变化'
})

function onCountInput(tier: Tier, event: Event) {
  const val = Number((event.target as HTMLInputElement).value)
  setTierCount(tier, Number.isFinite(val) ? val : 0)
}

function onMultInput(tier: Tier, event: Event) {
  const val = Number((event.target as HTMLInputElement).value)
  setTierMult(tier, Number.isFinite(val) ? val : 1)
}
</script>

<template>
  <div class="setup">
    <!-- 混合档位选择：2/3/4/5字定自由勾选 + 每期注数 -->
    <div class="row">
      <span class="lbl">混合打法（可多选）</span>
      <div class="tier-cards">
        <div
          v-for="t in ALL_TIERS"
          :key="t"
          class="tier-box"
          :class="[`is-t${t}`, { 'is-on': tiers[t].enabled }]"
        >
          <button type="button" class="tier-check" @click="toggleTier(t)">
            <span class="chk">{{ tiers[t].enabled ? '✓' : '' }}</span>
            <b>{{ TIER_NAMES[t] }}</b>
            <small class="mono">1:{{ odds[t] }}</small>
          </button>
          <label class="cnt-wrap">
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              class="field-input cnt-in"
              :value="tiers[t].count"
              :disabled="!tiers[t].enabled"
              @input="onCountInput(t, $event)"
            />
            <span>注</span>
          </label>
          <label class="cnt-wrap" title="该档位单注倍数（如双倍填2）">
            <span class="x-prefix">x</span>
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              class="field-input mult-in"
              :value="tiers[t].mult"
              :disabled="!tiers[t].enabled"
              @input="onMultInput(t, $event)"
            />
          </label>
        </div>
      </div>
      <span class="total-badge mono">合计 {{ totalPerPeriod }} 注/期</span>
    </div>

    <!-- 快捷配比 + 重置 -->
    <div class="row">
      <span class="lbl">快捷配比 &amp; 核心池</span>
      <div class="preset-btns">
        <button type="button" class="mini-btn" @click="applyPreset('balanced')">2/3/4混合(28注)</button>
        <button type="button" class="mini-btn" @click="applyPreset('all4')">2/3/4/5全混(30注)</button>
        <button type="button" class="mini-btn" @click="applyPreset('p2_only')">纯二字动态(20注)</button>
        <button type="button" class="mini-btn" @click="applyPreset('p34_only')">三四字混合(30注)</button>
      </div>
      <div class="seg">
        <button
          v-for="n in [3, 4, 5]"
          :key="n"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': codesPerPos === n }"
          title="每位选出N个候选号组成核心池"
          @click="setCodesPerPos(n)"
        >
          核心{{ n }}码
        </button>
      </div>
      <div class="seg" title="决定核心号是只取高概率，还是高概率+低概率混搭">
        <button
          v-for="m in ['balanced_hl', 'high_only', 'low_focus'] as HighLowMode[]"
          :key="m"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': highLowMode === m }"
          @click="setHighLowMode(m)"
        >
          {{ HIGH_LOW_LABELS[m].split('(')[0] }}
        </button>
      </div>
      <div class="right-actions">
        <span v-if="saveTip" class="save-tip">{{ saveTip }}</span>
        <button type="button" class="save-btn" @click="saveCurrentSetup">💾 保存当前打法</button>
        <button type="button" class="reset-btn" @click="resetDefaults">↺ 重置默认</button>
      </div>
    </div>

    <!-- 逐位独立高低设定（万/千/百/十/个 每一位可单独切换：自动 -> 用高 -> 用低） -->
    <div class="row">
      <span class="lbl">逐位高低设定</span>
      <div class="factor-pills">
        <button
          v-for="(posName, idx) in FIVE_POSITIONS"
          :key="posName"
          type="button"
          class="zone-btn mono"
          :class="`is-${posZones[idx]}`"
          title="点击切换该位：自动 -> 用高(1~5名) -> 用低(6~10名)"
          @click="cyclePosZone(idx)"
        >
          {{ posName }}:{{ zoneText(posZones[idx]) }}
        </button>
        <button
          v-if="posZones.some((z) => z !== 'auto')"
          type="button"
          class="scan-more-btn"
          @click="resetPosZones"
        >
          全部恢复自动
        </button>
      </div>
      <span class="hl-hint">点某一位可单独强制用高(1~5名)或用低(6~10名)，方便先定前三位再测第四位</span>
    </div>

    <!-- 自选高低配比（仅高低搭配模式且未手动锁定逐位时生效） -->
    <div v-if="highLowMode === 'balanced_hl'" class="row" :class="{ 'is-overridden': hasManualFront4 }">
      <span class="lbl">自选高低配比</span>
      <div class="factor-pills">
        <button
          v-for="hc in [4, 3, 2, 1, 0]"
          :key="hc"
          type="button"
          class="hl-btn mono"
          :class="{ 'is-on': allowedHighCounts.includes(hc) }"
          :disabled="hasManualFront4"
          @click="toggleAllowedHighCount(hc)"
        >
          {{ allowedHighCounts.includes(hc) ? '✓ ' : '' }}{{ hc }}高{{ 4 - hc }}低
        </button>
      </div>
      <span class="hl-hint">
        {{ hasManualFront4 ? '已由上方「逐位高低设定」接管，不再冲突（点全部恢复自动后此行生效）' : '点击自由勾选允许的高低配比（二阶形态算法将按此加权筛选）' }}
      </span>
    </div>

    <!-- 规律/统计因子 -->
    <div class="row">
      <span class="lbl">规律/统计因子</span>
      <div class="factor-pills">
        <button
          v-for="item in FACTOR_ITEMS"
          :key="item.key"
          type="button"
          class="f-btn"
          :class="{ 'is-on': factors[item.key] }"
          :title="item.tip"
          @click="toggleFactor(item.key)"
        >
          {{ factors[item.key] ? '✓ ' : '' }}{{ item.label }}
        </button>
      </div>
    </div>

    <!-- 运气与每期变化度 -->
    <div class="row">
      <span class="lbl">每期变化 / 运气</span>
      <input v-model.number="luckPct" type="range" min="0" max="100" step="5" class="luck-range" />
      <span class="luck-val mono">{{ luckPct }}%</span>
      <span class="luck-txt">{{ luckLabel }}</span>
      <label class="seed-field">
        <span>种子#</span>
        <input v-model.number="seedModel" type="number" min="1" max="999999" step="1" class="field-input seed-in" />
      </label>
      <button type="button" class="shake-btn" @click="reroll">🎲 摇一摇</button>
    </div>

    <!-- 最新已开奖期命中的种子码（大奖优先） -->
    <div v-if="latestWinningSeeds.period" class="row seed-hits-row">
      <span class="lbl">上期({{ latestWinningSeeds.period }})命中种子</span>
      <div v-if="latestWinningSeeds.hits.length > 0" class="seed-chips">
        <span class="seed-count-meta">
          扫1~{{ latestWinningSeeds.maxSeed }}共中 <b>{{ latestWinningSeeds.totalFound }}</b> 个（展示前{{ latestWinningSeeds.hits.length }}个）：
        </span>
        <button
          v-for="item in latestWinningSeeds.hits"
          :key="item.seed"
          type="button"
          class="seed-hit-chip mono"
          :class="[`is-t${item.bestTier}`, { 'is-curr': seed === item.seed }]"
          :title="`第 ${latestWinningSeeds.period} 期命中：${item.matchedCodes.join(' ')}（点击切换此种子）`"
          @click="setSeed(item.seed)"
        >
          #{{ item.seed }}
          <small>{{ TIER_NAMES[item.bestTier].slice(0, 2) }}</small>
        </button>
        <button type="button" class="scan-more-btn" @click="expandSeedScan">
          {{ latestWinningSeeds.maxSeed >= 500 ? '缩回1~200' : '扩大扫1~500' }}
        </button>
      </div>
      <div v-else class="seed-empty">
        <span>在种子 1~{{ latestWinningSeeds.maxSeed }} 内未查到命中（开奖号未落入当前核心池）</span>
        <button type="button" class="scan-more-btn" @click="expandSeedScan">
          {{ latestWinningSeeds.maxSeed >= 500 ? '缩回1~200' : '扩大扫1~500' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.setup {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.lbl {
  font-size: 12px;
  color: var(--text-secondary);
  min-width: 112px;
}
.tier-cards {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.tier-box {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: var(--bg);
  opacity: 0.55;
}
.tier-box.is-on {
  opacity: 1;
}
.tier-box.is-on.is-t2 {
  border-color: color-mix(in srgb, var(--success) 60%, transparent);
}
.tier-box.is-on.is-t3 {
  border-color: color-mix(in srgb, var(--accent) 60%, transparent);
}
.tier-box.is-on.is-t4 {
  border-color: color-mix(in srgb, var(--info) 60%, transparent);
}
.tier-box.is-on.is-t5 {
  border-color: rgba(188, 140, 255, 0.65);
}
.tier-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}
.tier-check small {
  font-size: 10px;
  color: var(--text-muted);
}
.chk {
  width: 16px;
  height: 16px;
  border-radius: 4px;
  border: 1px solid var(--border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: var(--accent);
}
.cnt-wrap {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  color: var(--text-muted);
}
.cnt-in {
  width: 44px;
  padding: 3px 4px;
  font-size: 12px;
  text-align: center;
}
.mult-in {
  width: 38px;
  padding: 3px 4px;
  font-size: 12px;
  text-align: center;
  color: var(--accent);
}
.x-prefix {
  color: var(--accent);
  font-family: var(--font-mono);
  font-weight: 700;
}
.total-badge {
  font-size: 12px;
  font-weight: 700;
  color: var(--accent);
  padding: 3px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}
.preset-btns {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.mini-btn {
  padding: 4px 9px;
  border-radius: 5px;
  font-size: 11px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
}
.mini-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.seg {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 2px;
}
.seg-btn {
  padding: 4px 9px;
  font-size: 12px;
  border-radius: 4px;
  color: var(--text-secondary);
}
.seg-btn.is-on {
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  font-weight: 700;
}
.right-actions {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.save-tip {
  font-size: 11px;
  color: var(--success);
}
.save-btn {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  border: 1px solid color-mix(in srgb, var(--success) 55%, transparent);
  background: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--success);
}
.reset-btn {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
}
.reset-btn:hover {
  border-color: var(--danger);
  color: var(--danger);
}
.factor-pills {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.f-btn {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-muted);
}
.f-btn.is-on {
  border-color: color-mix(in srgb, var(--success) 55%, transparent);
  background: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--success);
  font-weight: 600;
}
.hl-btn {
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-muted);
}
.hl-btn.is-on {
  border-color: color-mix(in srgb, var(--info) 60%, transparent);
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
  font-weight: 700;
}
.zone-btn {
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
}
.zone-btn.is-high {
  border-color: color-mix(in srgb, var(--accent) 65%, transparent);
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
}
.zone-btn.is-low {
  border-color: color-mix(in srgb, var(--info) 65%, transparent);
  background: color-mix(in srgb, var(--info) 16%, transparent);
  color: var(--info);
}
.hl-hint {
  font-size: 11px;
  color: var(--text-muted);
}
.is-overridden {
  opacity: 0.45;
}
.luck-range {
  width: 150px;
  accent-color: var(--accent);
}
.luck-val {
  font-size: 13px;
  color: var(--accent);
  min-width: 36px;
}
.luck-txt {
  font-size: 12px;
  color: var(--text-muted);
}
.seed-field {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}
.seed-in {
  width: 66px;
  padding: 4px 6px;
  font-size: 12px;
  text-align: center;
}
.shake-btn {
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  background: color-mix(in srgb, var(--info) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--info) 50%, transparent);
  color: var(--info);
}
.seed-hits-row {
  align-items: flex-start;
}
.seed-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.seed-count-meta {
  font-size: 11px;
  color: var(--text-muted);
}
.seed-hit-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  padding: 3px 8px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 700;
  background: var(--bg);
  border: 1px solid var(--border);
}
.seed-hit-chip small {
  font-size: 10px;
  font-weight: 500;
  opacity: 0.85;
}
.seed-hit-chip.is-t2 {
  color: var(--success);
  border-color: color-mix(in srgb, var(--success) 45%, transparent);
}
.seed-hit-chip.is-t3 {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 50%, transparent);
}
.seed-hit-chip.is-t4 {
  color: var(--info);
  border-color: color-mix(in srgb, var(--info) 55%, transparent);
}
.seed-hit-chip.is-t5 {
  color: #bc8cff;
  border-color: rgba(188, 140, 255, 0.6);
}
.seed-hit-chip.is-curr {
  background: color-mix(in srgb, var(--accent) 20%, var(--bg));
  box-shadow: 0 0 0 1px var(--accent);
}
.seed-empty {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--text-muted);
}
.scan-more-btn {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid var(--border);
  color: var(--text-secondary);
}
.scan-more-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.mono {
  font-family: var(--font-mono);
}
</style>
