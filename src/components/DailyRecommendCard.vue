<script setup lang="ts">
import { ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'
import { ALL_TIERS, FIVE_POSITIONS, TIER_NAMES, type PosZonePref } from '@/utils/fourDigitEngine'

const { dailyRecommendation, unitPrice, applyDailyRecommendation } = useLotteryData()

const tip = ref('')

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
  flash('已一键套用今日推荐参数与号码')
}

async function onCopy() {
  const rec = dailyRecommendation.value
  if (!rec) return
  const rows: string[] = []
  for (const tier of ALL_TIERS) {
    const group = rec.prediction.byTier[tier]
    if (group.length === 0) continue
    const codes = group.map((l) => (l.tier === 5 ? l.code5 : l.code4))
    rows.push(`${TIER_NAMES[tier]} x${group[0].mult || 1} ${codes.join(' ')}`)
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
        <span class="rec-badge">每日推荐参考</span>
        <strong class="mono">第 {{ dailyRecommendation.targetPeriod }} 期 · 三字定主力单（三字定16注 x2）</strong>
        <span class="rec-cost mono">
          (¥{{ dailyRecommendation.prediction.lines.reduce((s, l) => s + (l.mult || 1) * unitPrice, 0).toLocaleString() }}/期)
        </span>
      </div>
      <div class="rec-actions">
        <span v-if="tip" class="rec-tip">{{ tip }}</span>
        <button type="button" class="apply-btn" @click="onApply">⚡ 一键套用今日方案</button>
        <button type="button" class="copy-btn" @click="onCopy">复制今日20注</button>
      </div>
    </div>

    <div class="rec-meta mono">
      <span class="meta-chip">
        逐位高低：
        <b
          v-for="(pos, idx) in FIVE_POSITIONS.slice(0, 4)"
          :key="pos"
          class="pos-tag"
          :class="`is-${dailyRecommendation.settings.posZones[idx]}`"
        >
          {{ pos }}{{ zoneLabel(dailyRecommendation.settings.posZones[idx]) }}
        </b>
      </span>
      <span class="meta-chip">配比：<b>三字16(x2) + 二字2(x1) + 四字2(x1)</b></span>
      <span class="meta-chip">核心<b>4码</b> · 运气<b>30%</b> · 今日固定种子 <b>#{{ dailyRecommendation.settings.seed }}</b></span>
    </div>

    <div class="rec-reason">{{ dailyRecommendation.reason }}</div>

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
      提示：三字定16注x2为主力（单注2元、中一注¥1900），二字定2注、四字定2注轻仓搭配，每天按期号自动锁定一套参数，避免反复折腾；彩票每期独立且长期负期望，请仅作小额模拟参考。
    </div>
  </section>
</template>

<style scoped>
.rec-card {
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 9%, var(--surface)), var(--surface));
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 10px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 9px;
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
  font-size: 14px;
}
.rec-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent);
  color: #111;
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
  color: #111;
}
.copy-btn {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text-secondary);
}
.copy-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.rec-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-secondary);
}
.meta-chip {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 6px;
  padding: 3px 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.pos-tag {
  font-weight: 700;
}
.pos-tag.is-high {
  color: var(--accent);
}
.pos-tag.is-low {
  color: var(--info);
}
.rec-reason {
  font-size: 11px;
  color: var(--text-secondary);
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
}
.mono {
  font-family: var(--font-mono);
}
</style>
