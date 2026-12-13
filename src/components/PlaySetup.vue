<script setup lang="ts">
import { computed } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { FIVE_POSITIONS, playLabelOf, type FactorSwitches } from '@/utils/fourDigitEngine'

const {
  mask,
  codesPerPos,
  maxCombos,
  luck,
  seed,
  factors,
  toggleMaskPos,
  toggleFactor,
  setCodesPerPos,
  setMaxCombos,
  setLuck,
  reroll,
  resetDefaults,
} = useLotteryData()

const FACTOR_ITEMS: Array<{ key: keyof FactorSwitches; label: string; tip: string }> = [
  { key: 'omissionRevert', label: '欠出遗漏', tip: '45期欠出均值回归 + 5~20期黄金遗漏回补' },
  { key: 'markov', label: '马尔可夫转移', tip: '上期数字到下期数字的同位/跨位转移概率' },
  { key: 'diagonalNeighbor', label: '斜连/邻重', tip: '民间走势规律：重号、±1邻号、3→4→5斜连码' },
  { key: 'mirrorPair', label: '对码/合10', tip: '民间对码(0-5/1-6/2-7/3-8/4-9)与合10码' },
  { key: 'patternFilter', label: '形态缩水(和跨AC)', tip: '剔除豹子、极端和值与低AC废号' },
]

const luckPct = computed({
  get: () => Math.round(luck.value * 100),
  set: (v: number) => setLuck(v / 100),
})

const luckLabel = computed(() => {
  const v = luck.value
  if (v <= 0.05) return '纯算法'
  if (v < 0.45) return '算法为主 + 少量运气'
  if (v < 0.8) return '算法与运气各半'
  return '偏运气（接近随机）'
})
</script>

<template>
  <div class="setup">
    <div class="row">
      <span class="lbl">定位位置（2~5位）</span>
      <div class="pos-toggles">
        <button
          v-for="(name, i) in FIVE_POSITIONS"
          :key="name"
          type="button"
          class="pos-btn"
          :class="{ 'is-on': mask[i] }"
          @click="toggleMaskPos(i)"
        >
          {{ name }}
        </button>
      </div>
      <span class="play-label">{{ playLabelOf(mask) }}</span>
      <button type="button" class="reset-btn" @click="resetDefaults">↺ 重置默认</button>
    </div>

    <div class="row">
      <span class="lbl">每位选号 &amp; 缩水上限</span>
      <div class="seg">
        <button
          v-for="n in [3, 4, 5]"
          :key="n"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': codesPerPos === n }"
          @click="setCodesPerPos(n)"
        >
          每位{{ n }}码
        </button>
      </div>
      <div class="seg">
        <button
          v-for="opt in [
            { v: 10, t: '≤10注' },
            { v: 20, t: '≤20注' },
            { v: 30, t: '≤30注' },
            { v: 0, t: '不缩水(全展开)' },
          ]"
          :key="opt.v"
          type="button"
          class="seg-btn"
          :class="{ 'is-on': maxCombos === opt.v }"
          @click="setMaxCombos(opt.v)"
        >
          {{ opt.t }}
        </button>
      </div>
    </div>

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

    <div class="row">
      <span class="lbl">运气成分</span>
      <input v-model.number="luckPct" type="range" min="0" max="100" step="5" class="luck-range" />
      <span class="luck-val mono">{{ luckPct }}%</span>
      <span class="luck-txt">{{ luckLabel }}</span>
      <button type="button" class="shake-btn" @click="reroll">🎲 摇一摇（第 {{ seed }} 次）</button>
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
  min-width: 118px;
}
.pos-toggles {
  display: flex;
  gap: 6px;
}
.pos-btn {
  width: 38px;
  height: 32px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
  font-weight: 700;
}
.pos-btn.is-on {
  background: color-mix(in srgb, var(--accent) 20%, transparent);
  border-color: var(--accent);
  color: var(--accent);
}
.play-label {
  font-size: 13px;
  font-weight: 700;
  color: var(--accent);
}
.reset-btn {
  margin-left: auto;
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
.shake-btn {
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  background: color-mix(in srgb, var(--info) 18%, transparent);
  border: 1px solid color-mix(in srgb, var(--info) 50%, transparent);
  color: var(--info);
}
.mono {
  font-family: var(--font-mono);
}
</style>
