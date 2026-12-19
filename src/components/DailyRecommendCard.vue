<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { ALL_TIERS, DAILY_PROFILES, FIVE_POSITIONS, TIER_NAMES, type PosZonePref } from '@/utils/fourDigitEngine'

const { dailyRecommendation, dailyProfileId, setDailyProfile, unitPrice, applyDailyRecommendation } =
  useLotteryData()

const tip = ref('')

const recCost = computed(() => {
  const rec = dailyRecommendation.value
  if (!rec) return 0
  return rec.prediction.lines.reduce((s, l) => s + (l.mult || 1) * unitPrice.value, 0)
})

function zoneLabel(z: PosZonePref): string {
  if (z === 'high') return '用高'
  if (z === 'low') return '用低'
  return '高低混'
}

function fmtCode(line: { tier: number; code4: string; code5: string; mult?: number }) {
  const base = line.tier === 5 ? line.code5 : line.code4
  return `${base} x${line.mult || 1}`
}

function flash(msg: string) {
  tip.value = msg
  window.setTimeout(() => {
    if (tip.value === msg) tip.value = ''
  }, 2400)
}

function onApply() {
  applyDailyRecommendation()
  flash('已一键套用当前逻辑推荐方案')
}

async function onCopy() {
  const rec = dailyRecommendation.value
  if (!rec) return
  const rows: string[] = []
  for (const tier of ALL_TIERS) {
    const group = rec.prediction.byTier[tier]
    if (group.length === 0) continue
    rows.push(`${TIER_NAMES[tier]} x${group[0].mult || 1} ${group.map((l) => (l.tier === 5 ? l.code5 : l.code4)).join(' ')}`)
  }
  try {
    await navigator.clipboard.writeText(rows.join('\n'))
    flash(`已复制今日推荐 ${rec.prediction.totalCombos} 注`)
  } catch {
    flash('浏览器不支持自动复制')
  }
}
</script>

<template>
  <section v-if="dailyRecommendation" class="card rec-card">
    <div class="rec-head">
      <div class="rec-title-wrap">
        <span class="rec-badge">纯逻辑推荐</span>
        <strong class="mono">第 {{ dailyRecommendation.targetPeriod }} 期 · {{ dailyRecommendation.profileName }}</strong>
        <span class="rec-cost mono">(¥{{ recCost }}/期)</span>
      </div>
      <div class="rec-actions">
        <span v-if="tip" class="rec-tip">{{ tip }}</span>
        <button type="button" class="apply-btn" @click="onApply">⚡ 套用到实验室</button>
        <button type="button" class="copy-btn" @click="onCopy">复制{{ dailyRecommendation.prediction.totalCombos }}注</button>
      </div>
    </div>

    <div class="profile-row">
      <button
        v-for="pf in DAILY_PROFILES"
        :key="pf.id"
        type="button"
        class="pf-btn"
        :class="{ 'is-on': dailyProfileId === pf.id }"
        @click="setDailyProfile(pf.id)"
      >
        {{ pf.shortLabel }}
      </button>
      <span class="theory-tag mono">
        理论单期有奖率 <b>{{ dailyRecommendation.theoryHitRatePct }}%</b>（平均 {{ dailyRecommendation.avgDrawsPerHit }} 期中 1 次）
      </span>
    </div>

    <div class="rec-meta mono">
      <span class="meta-chip">
        游程高低：
        <b
          v-for="(pos, idx) in FIVE_POSITIONS.slice(0, 4)"
          :key="pos"
          class="pos-tag"
          :class="`is-${dailyRecommendation.settings.posZones[idx]}`"
        >
          {{ pos }}{{ zoneLabel(dailyRecommendation.settings.posZones[idx]) }}
        </b>
      </span>
      <span class="meta-chip">核心<b>4码</b> · <b>正交去重覆盖</b>（无随机种子）</span>
    </div>

    <div class="rec-codes mono">
      <span
        v-for="l in dailyRecommendation.prediction.lines"
        :key="'dr-' + l.code5"
        class="code-pill"
        :class="`is-t${l.tier}`"
        :title="`${TIER_NAMES[l.tier]} · ${l.posLabel}`"
      >
        {{ fmtCode(l) }}
      </span>
    </div>

    <div class="rec-note">
      {{ dailyRecommendation.reason }}。无八卦、无随机种子洗牌；不同配比决定理论中奖频率与赔率分布，长期期望仍为负值。
    </div>
  </section>
</template>

<style scoped>
.rec-card {
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 9%, var(--surface)), var(--surface));
  border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
  border-radius: var(--radius-lg);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.rec-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
}
.rec-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent);
  color: #0b1120;
}
.rec-cost {
  font-size: 12px;
  color: var(--accent);
  font-weight: 700;
}
.rec-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.rec-tip {
  font-size: 11px;
  color: var(--success);
}
.apply-btn {
  padding: 5px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  background: var(--accent);
  color: #0b1120;
}
.copy-btn {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
}
.profile-row {
  display: flex;
  align-items: center;
  gap: 6px;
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
.theory-tag {
  font-size: 11px;
  color: var(--info);
  margin-left: auto;
}
.rec-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 11px;
  color: var(--text-secondary);
}
.meta-chip {
  background: rgba(7, 11, 20, 0.6);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  padding: 3px 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.pos-tag.is-high {
  color: var(--accent);
}
.pos-tag.is-low {
  color: var(--info);
}
.rec-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.code-pill {
  padding: 3px 7px;
  border-radius: 4px;
  background: var(--bg);
  border: 1px solid var(--border);
  font-size: 12px;
  font-weight: 600;
}
.code-pill.is-t2 {
  color: var(--success);
  border-color: color-mix(in srgb, var(--success) 40%, var(--border));
}
.code-pill.is-t3 {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}
.code-pill.is-t4 {
  color: var(--info);
  border-color: color-mix(in srgb, var(--info) 45%, var(--border));
}
.rec-note {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.45;
}
.mono {
  font-family: var(--font-mono);
}
@media (max-width: 640px) {
  .theory-tag {
    margin-left: 0;
    width: 100%;
  }
}
</style>
