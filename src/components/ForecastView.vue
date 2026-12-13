<script setup lang="ts">
import { computed, ref } from 'vue'

import { useLotteryData } from '@/composables/useLotteryData'

const {
  latestRecord,
  loading,
  errorText,
  topK,
  nextPrediction,
  setTopK,
  refresh,
} = useLotteryData()

const copyNotice = ref('')
const activeStage1Pos = ref(0)

const factorLabels = [
  { key: 'heat', name: '近期热度' },
  { key: 'omission', name: '遗漏回补' },
  { key: 'markov', name: '状态转移' },
  { key: 'neighbor', name: '邻重信号' },
] as const

const activePosForecast = computed(() => {
  if (!nextPrediction.value) return null
  return nextPrediction.value.stage1.positions[activeStage1Pos.value] ?? null
})

function formatNextTime(raw: string | undefined): string {
  if (!raw) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(raw)
  if (!m) return raw
  return `${Number(m[2])}/${Number(m[3])} ${m[4]}:${m[5]}`
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    copyNotice.value = `已复制${label}`
    window.setTimeout(() => {
      if (copyNotice.value === `已复制${label}`) copyNotice.value = ''
    }, 1800)
  } catch {
    copyNotice.value = '浏览器不支持自动复制，请手动选择'
  }
}

function copyDuplex() {
  if (!nextPrediction.value) return
  const p = nextPrediction.value
  const d = p.final.duplex
  const text = `第 ${p.targetPeriod} 期 前四位定位复式\n万: ${d[0].join(' ')}\n千: ${d[1].join(' ')}\n百: ${d[2].join(' ')}\n十: ${d[3].join(' ')}`
  void copyText(text, '定位复式')
}

function copyDirects() {
  if (!nextPrediction.value) return
  const p = nextPrediction.value
  const codes = p.final.directCombos.map((c) => c.code).join('  ')
  const text = `第 ${p.targetPeriod} 期 前四位精选直选 Top ${p.final.directCombos.length}\n${codes}`
  void copyText(text, '精选直选')
}

function tagClass(tag: string): string {
  if (tag === '热号') return 'tag-hot'
  if (tag === '回补') return 'tag-omit'
  if (tag === '转移强') return 'tag-markov'
  if (tag === '邻重') return 'tag-neighbor'
  return 'tag-neutral'
}
</script>

<template>
  <div class="page-scroll">
    <div class="page-inner">
      <!-- 顶部期号与控制栏 -->
      <section class="hero-card">
        <div class="hero-left">
          <div class="hero-badge">两阶段推算 · 仅输出前四位</div>
          <div class="hero-title-row">
            <h2>
              第 <span class="mono accent">{{ nextPrediction?.targetPeriod ?? '—' }}</span> 期预测
            </h2>
            <span v-if="latestRecord?.nextOpenTime" class="hero-time">
              开奖 {{ formatNextTime(latestRecord.nextOpenTime) }}
            </span>
          </div>
          <div v-if="latestRecord" class="latest-bar">
            <span class="latest-label">上期 {{ latestRecord.period }}</span>
            <span class="mini-balls">
              <i v-for="(d, idx) in latestRecord.digits.slice(0, 4)" :key="idx" class="mini-ball">{{ d }}</i>
              <i class="mini-ball is-fifth" title="第五位（个位不参与预测）">{{ latestRecord.digits[4] }}</i>
            </span>
            <span class="sample-meta">基于近 {{ nextPrediction?.sampleSize ?? 0 }} 期</span>
          </div>
        </div>

        <div class="hero-controls">
          <div class="control-group">
            <span class="control-label">每位胆码</span>
            <div class="segmented">
              <button
                v-for="k in [3, 4, 5]"
                :key="k"
                type="button"
                class="seg-btn"
                :class="{ 'is-on': topK === k }"
                @click="setTopK(k)"
              >
                {{ k }}码
              </button>
            </div>
          </div>
          <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
            {{ loading ? '拉取中…' : '刷新数据' }}
          </button>
        </div>
      </section>

      <div v-if="errorText" class="status-banner is-error">
        <span>{{ errorText }}</span>
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </div>

      <div v-if="loading && !nextPrediction" class="loading-box">
        正在拉取排列五历史开奖并运行两阶段预测模型…
      </div>

      <template v-if="nextPrediction">
        <!-- 最终结果总览：定位复式 + 精选直选（两者都要） -->
        <section class="panel-card final-card">
          <div class="panel-head">
            <div>
              <div class="step-pill is-final">最终输出 · 前四位方案</div>
              <h3>定位复式 &amp; 精选直选 Top {{ nextPrediction.final.directCombos.length }}</h3>
            </div>
            <div class="head-actions">
              <span v-if="copyNotice" class="copy-toast">{{ copyNotice }}</span>
              <button type="button" class="chip-btn" @click="copyDuplex">复制复式</button>
              <button type="button" class="chip-btn" @click="copyDirects">复制直选</button>
            </div>
          </div>

          <div class="final-grid">
            <!-- 左侧：四位定位复式 -->
            <div class="sub-box">
              <div class="sub-box-head">
                <span>定位复式（每位置 {{ nextPrediction.topK }} 码）</span>
                <span class="mono muted">{{ nextPrediction.final.duplexBets }} 注</span>
              </div>
              <div class="duplex-rows">
                <div
                  v-for="(posLabel, idx) in ['万位', '千位', '百位', '十位']"
                  :key="posLabel"
                  class="duplex-row"
                  :class="{ 'is-fourth': idx === 3 }"
                >
                  <span class="pos-name">
                    {{ posLabel }}
                    <small v-if="idx < 3">排三</small>
                    <small v-else>定第四</small>
                  </span>
                  <div class="ball-row">
                    <span
                      v-for="(d, rIdx) in nextPrediction.final.duplex[idx]"
                      :key="d"
                      class="digit-ball"
                      :class="[idx === 3 ? 'is-cyan' : 'is-gold', { 'is-primary': rIdx === 0 }]"
                    >
                      {{ d }}
                    </span>
                  </div>
                </div>
              </div>
              <div class="weights-strip">
                <span class="weights-title">自适应权重</span>
                <span>热度 {{ Math.round(nextPrediction.weights.heat * 100) }}%</span>
                <span>遗漏 {{ Math.round(nextPrediction.weights.omission * 100) }}%</span>
                <span>转移 {{ Math.round(nextPrediction.weights.markov * 100) }}%</span>
                <span>邻重 {{ Math.round(nextPrediction.weights.neighbor * 100) }}%</span>
              </div>
            </div>

            <!-- 右侧：精选直选 Top 10 -->
            <div class="sub-box">
              <div class="sub-box-head">
                <span>精选直选前四位（由前三位→定第四位合成）</span>
                <span class="mono muted">Top {{ nextPrediction.final.directCombos.length }}</span>
              </div>
              <div class="direct-grid">
                <div
                  v-for="(combo, idx) in nextPrediction.final.directCombos"
                  :key="combo.code"
                  class="direct-item"
                  :class="{ 'is-top': idx < 3 }"
                >
                  <span class="rank-num mono">#{{ idx + 1 }}</span>
                  <div class="direct-code mono">
                    <span class="s1-part">{{ combo.stage1Code }}</span>
                    <span class="s2-part">{{ combo.fourthDigit }}</span>
                  </div>
                  <div class="direct-meta">
                    <span>和{{ combo.sum4 }}</span>
                    <span>跨{{ combo.span4 }}</span>
                    <span class="score-pill">{{ combo.score }}分</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 第一阶段：排列三（前三位） -->
        <section class="panel-card">
          <div class="panel-head">
            <div>
              <div class="step-pill is-stage1">第一阶段 · 排列三（前三位）</div>
              <h3>万 · 千 · 百位多因子评分与前三位候选</h3>
            </div>
            <div class="pattern-pills">
              <span class="meta-pill">推荐和值 {{ nextPrediction.stage1.preferredSumRange[0] }}–{{ nextPrediction.stage1.preferredSumRange[1] }}</span>
              <span class="meta-pill">推荐跨度 {{ nextPrediction.stage1.preferredSpanRange[0] }}–{{ nextPrediction.stage1.preferredSpanRange[1] }}</span>
              <span class="meta-pill">奇偶 {{ nextPrediction.stage1.preferredOddRatio }}</span>
              <span class="meta-pill">大小 {{ nextPrediction.stage1.preferredBigRatio }}</span>
            </div>
          </div>

          <!-- 排列三精选前三位 -->
          <div class="stage1-combos">
            <div
              v-for="(c, idx) in nextPrediction.stage1.topCombos"
              :key="c.code"
              class="s1-card"
              :class="{ 'is-lead': idx < 3 }"
            >
              <div class="s1-code mono">{{ c.digits.join(' ') }}</div>
              <div class="s1-info">
                <span>和 {{ c.sum }}</span>
                <span>跨 {{ c.span }}</span>
                <span class="accent mono">{{ c.score }}分</span>
              </div>
            </div>
          </div>

          <!-- 分位 0-9 打分详情 -->
          <div class="pos-tabs">
            <button
              v-for="(pos, idx) in nextPrediction.stage1.positions"
              :key="pos.label"
              type="button"
              class="chip-btn"
              :class="{ 'is-on': activeStage1Pos === idx }"
              @click="activeStage1Pos = idx"
            >
              {{ pos.label }}位评分（推荐：{{ pos.picks.join(' ') }}）
            </button>
          </div>

          <div v-if="activePosForecast" class="score-table-wrap">
            <table class="score-table">
              <thead>
                <tr>
                  <th>数字</th>
                  <th>综合分</th>
                  <th>近期热度</th>
                  <th>遗漏回补</th>
                  <th>状态转移</th>
                  <th>邻重信号</th>
                  <th>当前遗漏</th>
                  <th>特征</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, rIdx) in activePosForecast.ranked"
                  :key="row.digit"
                  :class="{ 'is-picked': rIdx < nextPrediction.topK }"
                >
                  <td>
                    <span class="tbl-ball" :class="{ 'is-gold': rIdx < nextPrediction.topK }">{{ row.digit }}</span>
                  </td>
                  <td>
                    <div class="bar-cell">
                      <div class="bar-track">
                        <div class="bar-fill is-gold" :style="{ width: `${row.score}%` }" />
                      </div>
                      <span class="mono">{{ row.score }}</span>
                    </div>
                  </td>
                  <td v-for="fl in factorLabels" :key="fl.key" class="mono muted">
                    {{ row.factors[fl.key] }}
                  </td>
                  <td class="mono">{{ row.currentOmit }}期</td>
                  <td>
                    <span class="tag-pill" :class="tagClass(row.tag)">{{ row.tag }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 第二阶段：定第四位（十位） -->
        <section class="panel-card">
          <div class="panel-head">
            <div>
              <div class="step-pill is-stage2">第二阶段 · 定第四位（十位）</div>
              <h3>前三位条件关联 × 第四位自身走势融合</h3>
            </div>
            <div class="stage2-picks-inline">
              <span class="muted">第四位推荐：</span>
              <span
                v-for="d in nextPrediction.stage2.picks"
                :key="d"
                class="digit-ball is-cyan is-sm"
              >
                {{ d }}
              </span>
            </div>
          </div>

          <!-- 前三位主推组合 -> 对应最佳第四位映射 -->
          <div class="cond-map-grid">
            <div
              v-for="item in nextPrediction.stage2.perStage1TopFourth"
              :key="item.stage1Code"
              class="cond-map-card"
            >
              <span class="mono s1-part">{{ item.stage1Code }}</span>
              <span class="arrow">→</span>
              <div class="cond-targets">
                <span v-for="f in item.topFourth" :key="f.digit" class="cond-chip mono">
                  <strong>{{ f.digit }}</strong>
                  <small>{{ Math.round(f.prob * 100) }}%</small>
                </span>
              </div>
            </div>
          </div>

          <!-- 第四位 0-9 综合得分柱图 + 拆解 -->
          <div class="fourth-bars">
            <div
              v-for="(item, idx) in nextPrediction.stage2.ranked"
              :key="item.digit"
              class="fourth-row"
              :class="{ 'is-picked': idx < nextPrediction.topK }"
            >
              <span class="tbl-ball" :class="{ 'is-cyan': idx < nextPrediction.topK }">{{ item.digit }}</span>
              <div class="fourth-mid">
                <div class="fourth-top-line">
                  <span class="mono strong">综合 {{ item.score }}</span>
                  <span class="muted small-txt">
                    自身走势 {{ item.selfScore }} · 前三位关联 {{ item.condScore }} · 遗漏 {{ item.currentOmit }}期
                  </span>
                </div>
                <div class="dual-bar">
                  <div class="dual-fill-self" :style="{ width: `${item.selfScore * 0.58}%` }" title="自身走势贡献" />
                  <div class="dual-fill-cond" :style="{ width: `${item.condScore * 0.42}%` }" title="前三位条件关联贡献" />
                </div>
              </div>
              <span class="cond-hint">{{ item.condHint }}</span>
            </div>
          </div>

          <p class="disclaimer">
            算法说明：两阶段模型融合指数衰减热度、遗漏回补、一阶马尔可夫转移、邻重信号以及「百位/前三位和尾 → 第四位」条件概率。彩票开奖为独立随机事件，预测结果仅作历史统计分析与参考。
          </p>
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

.hero-card,
.panel-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
}

.hero-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  background: linear-gradient(135deg, var(--surface) 0%, #1a2130 100%);
}

.hero-badge {
  display: inline-block;
  font-size: 11px;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
  padding: 2px 8px;
  border-radius: 999px;
  margin-bottom: 6px;
}

.hero-title-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.hero-title-row h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
}

.hero-time {
  font-size: 12px;
  color: var(--text-secondary);
}

.latest-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.latest-label,
.sample-meta {
  font-size: 12px;
  color: var(--text-muted);
}

.mini-balls {
  display: inline-flex;
  gap: 4px;
}

.mini-ball {
  font-style: normal;
  font-family: var(--font-mono);
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  background: var(--inset);
  border: 1px solid var(--border);
  color: var(--text);
}

.mini-ball.is-fifth {
  opacity: 0.4;
  border-style: dashed;
}

.hero-controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.control-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.control-label {
  font-size: 12px;
  color: var(--text-secondary);
}

.segmented {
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
  font-weight: 600;
}

.status-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, transparent);
  color: var(--text);
  font-size: 13px;
}

.loading-box {
  padding: 40px 16px;
  text-align: center;
  color: var(--text-secondary);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
}

.panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.panel-head h3 {
  margin: 4px 0 0;
  font-size: 16px;
  font-weight: 600;
}

.step-pill {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 4px;
}

.step-pill.is-final {
  color: var(--success);
  background: color-mix(in srgb, var(--success) 14%, transparent);
}

.step-pill.is-stage1 {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}

.step-pill.is-stage2 {
  color: var(--info);
  background: color-mix(in srgb, var(--info) 14%, transparent);
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.copy-toast {
  font-size: 12px;
  color: var(--success);
}

.final-grid {
  display: grid;
  grid-template-columns: 1fr 1.25fr;
  gap: 14px;
}

.sub-box {
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 12px;
}

.sub-box-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 10px;
}

.duplex-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.duplex-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--border-subtle);
}

.duplex-row.is-fourth {
  border-color: color-mix(in srgb, var(--info) 40%, var(--border-subtle));
}

.pos-name {
  display: flex;
  flex-direction: column;
  font-size: 13px;
  font-weight: 600;
  min-width: 48px;
}

.pos-name small {
  font-size: 10px;
  font-weight: 400;
  color: var(--text-muted);
}

.ball-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.digit-ball {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: 15px;
  font-weight: 700;
}

.digit-ball.is-sm {
  width: 26px;
  height: 26px;
  font-size: 13px;
}

.digit-ball.is-gold {
  background: color-mix(in srgb, var(--accent) 18%, var(--inset));
  border: 1px solid color-mix(in srgb, var(--accent) 60%, transparent);
  color: var(--accent);
}

.digit-ball.is-gold.is-primary {
  background: var(--accent);
  color: #111;
}

.digit-ball.is-cyan {
  background: color-mix(in srgb, var(--info) 18%, var(--inset));
  border: 1px solid color-mix(in srgb, var(--info) 60%, transparent);
  color: var(--info);
}

.digit-ball.is-cyan.is-primary {
  background: var(--info);
  color: #0b1320;
}

.weights-strip {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 11px;
  color: var(--text-muted);
}

.weights-title {
  color: var(--text-secondary);
  font-weight: 600;
}

.direct-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.direct-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--surface);
  border: 1px solid var(--border-subtle);
}

.direct-item.is-top {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border-subtle));
  background: color-mix(in srgb, var(--accent) 6%, var(--surface));
}

.rank-num {
  font-size: 11px;
  color: var(--text-muted);
  min-width: 24px;
}

.direct-code {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.14em;
}

.s1-part {
  color: var(--accent);
}

.s2-part {
  color: var(--info);
}

.direct-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--text-muted);
}

.score-pill {
  color: var(--success);
  font-family: var(--font-mono);
  font-weight: 600;
}

.pattern-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.meta-pill {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--inset);
  color: var(--text-secondary);
  border: 1px solid var(--border-subtle);
}

.stage1-combos {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.s1-card {
  padding: 10px;
  border-radius: 8px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.s1-card.is-lead {
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
}

.s1-code {
  font-size: 18px;
  font-weight: 700;
  color: var(--accent);
}

.s1-info {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-muted);
}

.pos-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.score-table-wrap {
  overflow-x: auto;
}

.score-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.score-table th,
.score-table td {
  padding: 7px 8px;
  text-align: left;
  border-bottom: 1px solid var(--border-subtle);
  white-space: nowrap;
}

.score-table th {
  color: var(--text-muted);
  font-weight: 500;
}

.score-table tr.is-picked {
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.tbl-ball {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-weight: 700;
  background: var(--inset);
  color: var(--text-secondary);
}

.tbl-ball.is-gold {
  background: var(--accent);
  color: #111;
}

.tbl-ball.is-cyan {
  background: var(--info);
  color: #0b1320;
}

.bar-cell {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 110px;
}

.bar-track {
  flex: 1;
  height: 7px;
  background: var(--inset);
  border-radius: 99px;
  overflow: hidden;
}

.bar-fill.is-gold {
  height: 100%;
  background: var(--accent);
  border-radius: 99px;
}

.tag-pill {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
}

.tag-hot {
  color: #ff9b42;
  background: rgba(255, 155, 66, 0.14);
}
.tag-omit {
  color: #f85149;
  background: rgba(248, 81, 73, 0.14);
}
.tag-markov {
  color: #58a6ff;
  background: rgba(88, 166, 255, 0.14);
}
.tag-neighbor {
  color: #3fb950;
  background: rgba(63, 185, 80, 0.14);
}
.tag-neutral {
  color: var(--text-muted);
  background: var(--inset);
}

.stage2-picks-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.cond-map-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 14px;
}

.cond-map-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
}

.arrow {
  color: var(--text-muted);
}

.cond-targets {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.cond-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--info) 12%, transparent);
  color: var(--info);
  font-size: 12px;
}

.cond-chip small {
  font-size: 10px;
  opacity: 0.8;
}

.fourth-bars {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fourth-row {
  display: grid;
  grid-template-columns: 32px 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
}

.fourth-row.is-picked {
  border-color: color-mix(in srgb, var(--info) 45%, var(--border-subtle));
}

.fourth-mid {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.fourth-top-line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}

.small-txt {
  font-size: 11px;
}

.dual-bar {
  display: flex;
  height: 7px;
  background: var(--inset);
  border-radius: 99px;
  overflow: hidden;
  gap: 2px;
}

.dual-fill-self {
  background: var(--accent);
  height: 100%;
}

.dual-fill-cond {
  background: var(--info);
  height: 100%;
}

.cond-hint {
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.disclaimer {
  margin: 14px 0 0;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.6;
}

.mono {
  font-family: var(--font-mono);
}

.accent {
  color: var(--accent);
}

.muted {
  color: var(--text-muted);
}

.strong {
  font-weight: 600;
}

@media (max-width: 820px) {
  .final-grid {
    grid-template-columns: 1fr;
  }
  .stage1-combos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .cond-map-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .page-scroll {
    padding: 10px;
  }
  .direct-grid,
  .cond-map-grid {
    grid-template-columns: 1fr;
  }
  .fourth-row {
    grid-template-columns: 28px 1fr;
  }
  .cond-hint {
    grid-column: 2;
  }
}
</style>
