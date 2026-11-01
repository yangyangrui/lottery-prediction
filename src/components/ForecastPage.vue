<script setup lang="ts">
import { computed, ref } from 'vue'

import ChartBoard from '@/components/ChartBoard.vue'
import { useForecast } from '@/composables/useForecast'
import {
  PLW_DIGITS,
  formatForecastExport,
  formatReplaySummary,
  forecastExportFileName,
  formatLift,
  formatPercent,
  presentUniformBaseline,
  type FixedPick,
  type PresentPick,
  type PlayReplay,
  type PositionForecast,
} from '@/utils/drawForecast'
import { downloadText } from '@/utils/download'

const replayPeriod = ref('')
const exportHint = ref('')

const {
  windowSize,
  windowOptions,
  pickCount,
  pickOptions,
  models,
  modelIds,
  replaySpan,
  forecast,
  loading,
  failed,
  failureText,
  replayReport,
  replayLoading,
  replayFailed,
  replayFailureText,
  selectWindow,
  selectPickCount,
  refresh,
  toggleModel,
  selectAllModels,
  selectFrequencyOnly,
  selectChartOnly,
  replay,
} = useForecast()

/** 选中画规时才展开连线图。混合时图仍只解释画规自己 */
const showChart = computed(() => modelIds.value.includes('chartRule'))

/** 二字定、三字定、四字定共用一张表，只是数据来源不同 */
const pickGroups = computed(() => {
  const current = forecast.value
  if (!current) return []
  return [
    {
      title: '二字定',
      picks: current.twoPicks,
      spread: spreadText(current.twoSpread),
      uniformCoverage: current.twoUniformCoverage,
      modelCoverage: current.twoModelCoverage,
    },
    {
      title: '三字定',
      picks: current.threePicks,
      spread: spreadText(current.threeSpread),
      uniformCoverage: current.threeUniformCoverage,
      modelCoverage: current.threeModelCoverage,
    },
    {
      title: '四字定',
      picks: current.fourPicks,
      spread: spreadText(current.fourSpread),
      uniformCoverage: current.fourUniformCoverage,
      modelCoverage: current.fourModelCoverage,
    },
  ]
})

/** 只选一个时写模型名；选多个时标明是混合 */
const modelTitle = computed(() => {
  const current = forecast.value
  if (!current) return ''
  if (current.modelIds.length === 1) return `模型：${current.modelNames}`
  return `混合模型：${current.modelNames}`
})

const replaySummary = computed(() => (replayReport.value ? formatReplaySummary(replayReport.value) : ''))

/** 二字现、三字现、四字现。组数不够页面上选的档位时，表格按实际组数显示 */
const presentGroups = computed(() => {
  const current = forecast.value
  if (!current) return []
  return [
    {
      title: '二字现',
      picks: current.twoPresent,
      spread: spreadText(current.twoPresentSpread, current.twoPresent.length),
      uniformCoverage: current.twoPresentUniformCoverage,
      modelCoverage: current.twoPresentModelCoverage,
    },
    {
      title: '三字现',
      picks: current.threePresent,
      spread: spreadText(current.threePresentSpread, current.threePresent.length),
      uniformCoverage: current.threePresentUniformCoverage,
      modelCoverage: current.threePresentModelCoverage,
    },
    {
      title: '四字现',
      picks: current.fourPresent,
      spread: spreadText(current.fourPresentSpread, current.fourPresent.length),
      uniformCoverage: current.fourPresentUniformCoverage,
      modelCoverage: current.fourPresentModelCoverage,
    },
  ]
})

/**
 * 导出当前结果。
 * 直接下载文本，不经过服务器。文件头带 BOM，记事本打开中文不乱码。
 */
function exportForecast() {
  const current = forecast.value
  if (!current) return
  const text = formatForecastExport(current)
  const fileName = forecastExportFileName(current)
  downloadText(fileName, text)
  exportHint.value = `已下载 ${fileName}`
}

/**
 * 单元格悬停说明。
 * 次数、频率、残差、遗漏都是这段样本的事实；格子里的百分数另由所选模型决定。
 */
function digitHint(digit: {
  count: number
  frequency: number
  omission: number
  omissionTail: number
  residual: number
}): string {
  const miss =
    digit.omission === 0
      ? '最新一期刚开出'
      : `已遗漏 ${digit.omission} 期。按每位 10% 的均匀概率，遗漏不少于这么长的概率是 ${formatPercent(digit.omissionTail)}`
  return `出现 ${digit.count} 次，频率 ${formatPercent(digit.frequency)}。格子里的百分数是所选模型算出来的。残差 ${digit.residual.toFixed(2)}。${miss}`
}

/** 概率条宽度。10% 画到一半，20% 及以上画满 */
function barWidth(probability: number): string {
  return `${Math.min(1, probability / 0.2) * 100}%`
}

/** 藏起输入框里的那一期来反推。留空则藏最新一期 */
function replayOnePeriod() {
  void replay(replayPeriod.value, 1)
}

/** 从最新一期往前，连续把每一期藏起来反推 */
function replayRecentPeriods() {
  void replay('', replaySpan)
}

/** 按钮上的短标注。正确基准和检验用分开上色，其余保持淡色 */
function basisClass(basis: string): string {
  if (basis === '正确基准') return 'basis basis-ok'
  if (basis === '检验用') return 'basis basis-check'
  return 'basis'
}

/** 出现最多或概率最高的数字。并列超过 3 个时不再逐个罗列 */
function hotText(digits: readonly number[]): string {
  if (digits.length > 3) return '多个数字并列'
  return digits.join('、')
}

/** 把某一位的模型概率、次数、卡方和游程写成一行 */
function positionLine(position: PositionForecast): string {
  const leader = position.digits[position.topDigits[0]]
  const head = `${position.name} 模型概率最高的是 ${hotText(position.topDigits)}，${formatPercent(leader?.probability ?? 0)}`
  const hot = `出现次数最多的是 ${hotText(position.hottestDigits)}`
  const chi = !position.chiSquareReady
    ? '有效期数少，卡方不作数'
    : position.aboveUniform
      ? `卡方 ${position.chiSquare.toFixed(1)}，这段历史偏离均匀`
      : `卡方 ${position.chiSquare.toFixed(1)}，这段历史与均匀开出相容`
  const runs = !position.runsNotable
    ? `游程 ${position.runsZ.toFixed(1)}，与独立开出相容`
    : position.runsZ < 0
      ? `游程 ${position.runsZ.toFixed(1)}，变化偏少，这段有粘连`
      : `游程 ${position.runsZ.toFixed(1)}，变化偏多，这段在来回跳`
  return `${head}。${hot}。${chi}。${runs}`
}

/** 字现一共就几十到两百组。页面选的组数超过全部组合时，标题写成全部 */
function presentCountText(count: number): string {
  if (count < pickCount.value) return `全部 ${count} 组`
  return `前 ${count} 组`
}

/** 这几组彼此拉开了多少。接近 1 倍时说明只是并列里按号码顺序取出的 */
function spreadText(spread: number, count = pickCount.value): string {
  if (spread < 1.05) {
    return `这 ${count} 组的概率几乎一样，只是按号码顺序把并列里的前 ${count} 组排出来。`
  }
  return `第 1 组相对第 ${count} 组大约 ${spread.toFixed(2)} 倍。差距来自所选模型，不是下一期的保证。`
}

/** 反推表格里的命中格。没中写未中，中了写组数，号码放在悬停里 */
function hitText(play: PlayReplay): string {
  if (!play.atLeastOne) return '未中'
  return `${play.hitCount} 组`
}

/** 表格行的稳定键。号码在同一玩法里不会重复 */
function pickKey(groupTitle: string, pick: FixedPick | PresentPick) {
  return `${groupTitle}-${pick.code}`
}
</script>

<template>
  <div class="tab-forecast">
    <div v-if="loading && !forecast" class="state-text">正在计算排列五下一期概率…</div>

    <div v-else-if="!forecast" class="state-text">
      <span>{{ failureText || '概率还没算出来' }}</span>
      <button type="button" class="chip-btn" @click="refresh">重试</button>
    </div>

    <template v-else-if="forecast">
      <header class="toolbar">
        <div class="title-block">
          <h1>排列五下一期概率</h1>
          <p class="meta">
            最新 {{ forecast.latestPeriod || '—' }}：{{ forecast.latestDigits.join(' ') }}
            <template v-if="forecast.nextPeriod">
              · 下一期 {{ forecast.nextPeriod }}
              <span class="hint">期号按最新一期加 1</span>
            </template>
          </p>
          <p class="meta">
            从 {{ forecast.latestPeriod || '最新一期' }} 往前 {{ forecast.sampleSize }} 期，直到
            {{ forecast.oldestPeriod || '更早' }}
          </p>
          <p class="meta">{{ modelTitle }}</p>
        </div>

        <div class="actions">
          <button
            v-for="size in windowOptions"
            :key="size"
            type="button"
            class="chip-btn"
            :class="{ 'is-on': size === windowSize }"
            @click="selectWindow(size)"
          >
            最近 {{ size }} 期
          </button>
          <button
            v-for="count in pickOptions"
            :key="`pick-${count}`"
            type="button"
            class="chip-btn"
            :class="{ 'is-on': count === pickCount }"
            @click="selectPickCount(count)"
          >
            前 {{ count }} 组
          </button>
          <button type="button" class="chip-btn" :disabled="loading" @click="refresh">
            {{ loading ? '计算中' : '重算' }}
          </button>
          <button type="button" class="chip-btn" @click="exportForecast">导出</button>
        </div>
      </header>

      <p v-if="exportHint" class="meta">{{ exportHint }}</p>

      <p v-if="failed" class="warn">
        {{ failureText }}，下面仍是上一份结果。
        <button type="button" class="chip-btn" @click="refresh">重试</button>
      </p>

      <div class="model-bar">
        <button
          v-for="model in models"
          :key="model.id"
          type="button"
          class="chip-btn"
          :class="{ 'is-on': modelIds.includes(model.id) }"
          :title="model.detail"
          @click="toggleModel(model.id)"
        >
          {{ model.name }}
          <span :class="basisClass(model.basis)">{{ model.basis }}</span>
        </button>
        <button type="button" class="chip-btn" @click="selectAllModels">全选混合</button>
        <button type="button" class="chip-btn" @click="selectFrequencyOnly">只留频率</button>
        <button type="button" class="chip-btn" @click="selectChartOnly">只看画规</button>
      </div>

      <p class="note">
        只选一个模型，就只用它的概率排二字定、三字定、四字定各 {{ pickCount }} 组。选中多个，就把同一位上各模型的概率取平均后再排。组数可以选 30、100、300，组数变多只是多列出一些号码。默认是出现频率，也就是原来的 (1+次数)/(10+期数)。画规连线固定只看最近 12 期，样本选得再长也不会让它看更远。琥珀色仍是历史残差，卡方和游程只说明这段历史像不像均匀随机。
      </p>

      <ChartBoard
        v-if="showChart"
        :board="forecast.chartBoard"
        :next-period="forecast.nextPeriod"
        :mixed="forecast.modelIds.length > 1"
      />

      <section>
        <div class="section-head">
          <span class="section-title">要上的号码</span>
          <span class="section-rule" />
        </div>
        <p class="note">
          先不看位置。每个数字的百分数，是它在万千百十个里至少出现一次的概率。二字现、三字现、四字现都从这些数字来组：一组里的数字都出现过才算中，谁在前谁在后不计。均匀开出时，二字现单组大约
          {{ formatPercent(presentUniformBaseline(2)) }}，三字现大约
          {{ formatPercent(presentUniformBaseline(3)) }}，四字现大约
          {{ formatPercent(presentUniformBaseline(4)) }}。
        </p>
        <div class="appear-row">
          <span v-for="item in forecast.appearingDigits" :key="item.digit" class="appear-digit">
            <b>{{ item.digit }}</b>
            <span>{{ formatPercent(item.probability) }}</span>
          </span>
        </div>
      </section>

      <div class="pick-grid">
        <section v-for="group in presentGroups" :key="group.title">
          <div class="section-head">
            <span class="section-title">{{ group.title }} · {{ presentCountText(group.picks.length) }}</span>
            <span class="section-rule" />
          </div>
          <div class="table-scroll">
            <table class="pick-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>号码</th>
                  <th>概率</th>
                  <th>相对均匀</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="pick in group.picks" :key="pickKey(group.title, pick)">
                  <td>{{ pick.rank }}</td>
                  <td class="code">{{ pick.code }}</td>
                  <td>{{ formatPercent(pick.probability) }}</td>
                  <td>{{ formatLift(pick.lift) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="check-line">{{ group.spread }}</p>
          <p class="check-line">
            均匀开奖下，这 {{ group.picks.length }} 组至少中一组的比例是 {{ formatPercent(group.uniformCoverage) }}。按当前模型估计是
            {{ formatPercent(group.modelCoverage) }}。均匀比例不到 100%，就不能保证至少中一组。
          </p>
        </section>
      </div>

      <section>
        <div class="section-head">
          <span class="section-title">各位数字概率</span>
          <span class="section-rule" />
        </div>
        <div class="table-scroll">
          <table class="prob-table">
            <thead>
              <tr>
                <th class="pos">位置</th>
                <th v-for="digit in PLW_DIGITS" :key="digit">{{ digit }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="position in forecast.positions" :key="position.name">
                <th class="pos">{{ position.name }}</th>
                <td
                  v-for="digit in position.digits"
                  :key="digit.digit"
                  :class="{ notable: digit.notable }"
                  :title="digitHint(digit)"
                >
                  <span class="percent">{{ formatPercent(digit.probability) }}</span>
                  <span class="sub">{{ digit.count }}次 · 漏{{ digit.omission }}</span>
                  <span class="bar"><i :style="{ width: barWidth(digit.probability) }" /></span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-for="position in forecast.positions" :key="`${position.name}-line`" class="check-line">
          {{ positionLine(position) }}
        </p>
      </section>

      <p v-if="forecast.compatibleWithUniform" class="note">
        五个位置的次数都与均匀开出相容。若这 30 组仍被拉开，那是所选模型自己的加权，不是这段历史证明了下一期会偏。
      </p>
      <p class="note">号码顺序是万千百十，个位不参与。X 表示这一注不买的位置。二字定的均匀基准是 1%，三字定是 0.1%，四字定是 0.01%。</p>

      <div class="pick-grid">
        <section v-for="group in pickGroups" :key="group.title">
          <div class="section-head">
            <span class="section-title">{{ group.title }} · 前 {{ pickCount }} 组</span>
            <span class="section-rule" />
          </div>
          <div class="table-scroll">
            <table class="pick-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>号码</th>
                  <th class="label">位置</th>
                  <th>概率</th>
                  <th>相对均匀</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="pick in group.picks" :key="pickKey(group.title, pick)">
                  <td>{{ pick.rank }}</td>
                  <td class="code">{{ pick.code }}</td>
                  <td class="label">{{ pick.label }}</td>
                  <td>{{ formatPercent(pick.probability) }}</td>
                  <td>{{ formatLift(pick.lift) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="check-line">{{ group.spread }}</p>
          <p class="check-line">
            均匀开奖下，这 {{ pickCount }} 组至少中一组的比例是 {{ formatPercent(group.uniformCoverage) }}。按当前模型估计是
            {{ formatPercent(group.modelCoverage) }}。均匀比例不到 100%，就不能保证至少中一组。
          </p>
        </section>
      </div>

      <section class="replay-box">
        <div class="section-head">
          <span class="section-title">反推验证</span>
          <span class="section-rule" />
        </div>
        <p class="note">
          把某一期当作还没开，只用它前面的开奖来排这 {{ pickCount }} 组，再和真实开奖比。期号留空就是最新一期。连续反推会从最新一期往前做
          {{ replaySpan }} 期。
        </p>
        <div class="replay-actions">
          <input
            v-model="replayPeriod"
            class="field-input period-input"
            type="text"
            inputmode="numeric"
            placeholder="例如 26287"
            :disabled="replayLoading"
          />
          <button type="button" class="chip-btn" :disabled="replayLoading" @click="replayOnePeriod">
            {{ replayLoading ? '反推中' : '反推这一期' }}
          </button>
          <button type="button" class="chip-btn" :disabled="replayLoading" @click="replayRecentPeriods">
            连续反推最近 {{ replaySpan }} 期
          </button>
        </div>
        <p v-if="replayFailed" class="warn">{{ replayFailureText }}</p>
        <template v-else-if="replayReport">
          <p class="check-line">{{ replaySummary }}</p>
          <div class="table-scroll replay-scroll">
            <table class="pick-table">
              <thead>
                <tr>
                  <th>期号</th>
                  <th>开奖</th>
                  <th>二字现</th>
                  <th>三字现</th>
                  <th>四字现</th>
                  <th>二字定</th>
                  <th>三字定</th>
                  <th>四字定</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in replayReport.periods" :key="row.period">
                  <td>{{ row.period || '—' }}</td>
                  <td class="code">{{ row.digits.join('') }}</td>
                  <td :class="row.twoPresent.atLeastOne ? 'hit' : 'miss'" :title="row.twoPresent.hitCodes.join(' ')">
                    {{ hitText(row.twoPresent) }}
                  </td>
                  <td :class="row.threePresent.atLeastOne ? 'hit' : 'miss'" :title="row.threePresent.hitCodes.join(' ')">
                    {{ hitText(row.threePresent) }}
                  </td>
                  <td :class="row.fourPresent.atLeastOne ? 'hit' : 'miss'" :title="row.fourPresent.hitCodes.join(' ')">
                    {{ hitText(row.fourPresent) }}
                  </td>
                  <td :class="row.two.atLeastOne ? 'hit' : 'miss'" :title="row.two.hitCodes.join(' ')">
                    {{ hitText(row.two) }}
                  </td>
                  <td :class="row.three.atLeastOne ? 'hit' : 'miss'" :title="row.three.hitCodes.join(' ')">
                    {{ hitText(row.three) }}
                  </td>
                  <td :class="row.four.atLeastOne ? 'hit' : 'miss'" :title="row.four.hitCodes.join(' ')">
                    {{ hitText(row.four) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="replayReport.periods.length === 1" class="check-line">
            二字现命中：{{ replayReport.periods[0].twoPresent.hitCodes.join(' ') || '无' }}。三字现命中：{{
              replayReport.periods[0].threePresent.hitCodes.join(' ') || '无'
            }}。四字现命中：{{ replayReport.periods[0].fourPresent.hitCodes.join(' ') || '无' }}。二字定命中：{{
              replayReport.periods[0].two.hitCodes.join(' ') || '无'
            }}。三字定命中：{{
              replayReport.periods[0].three.hitCodes.join(' ') || '无'
            }}。四字定命中：{{ replayReport.periods[0].four.hitCodes.join(' ') || '无' }}。
          </p>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.tab-forecast {
  height: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 12px 16px 28px;
  background: var(--bg);
  user-select: text;
}

.state-text {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  height: 100%;
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-faint);
}

.toolbar {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 10px;
}

.title-block h1 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}

.meta,
.note,
.check-line,
.warn {
  margin: 4px 0 0;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.hint {
  color: var(--text-faint);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.warn {
  color: var(--accent);
}

.note {
  margin: 8px 0;
}

section {
  margin-top: 14px;
}

.table-scroll {
  width: 0;
  min-width: 100%;
  overflow-x: auto;
  margin-top: 8px;
}

.prob-table,
.pick-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--font-mono);
  font-size: 12px;
}

.prob-table th,
.prob-table td,
.pick-table th,
.pick-table td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--border-subtle);
  text-align: center;
  vertical-align: middle;
  white-space: nowrap;
}

.prob-table thead th,
.pick-table thead th {
  color: var(--text-muted);
  font-weight: 600;
  background: var(--surface);
}

.pick-table thead th {
  position: sticky;
  top: 0;
}

.pos,
.label {
  text-align: left;
}

.percent {
  display: block;
}

.sub {
  display: block;
  margin-top: 2px;
  color: var(--text-faint);
  font-size: 10px;
}

.bar {
  display: block;
  height: 3px;
  margin-top: 4px;
  background: var(--inset);
  border-radius: 2px;
  overflow: hidden;
}

.bar i {
  display: block;
  height: 100%;
  background: var(--info);
}

.notable .percent {
  color: var(--accent);
}

.notable .bar i {
  background: var(--accent);
}

.code {
  letter-spacing: 0.04em;
}

.pick-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  align-items: start;
}

.appear-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 8px 0 4px;
}

.appear-digit {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 56px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
  font-family: var(--font-mono);
}

.appear-digit b {
  font-size: 16px;
  font-weight: 600;
}

.appear-digit span {
  margin-top: 2px;
  color: var(--text-secondary);
  font-size: 11px;
}

.model-bar,
.replay-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}

.basis {
  margin-left: 6px;
  color: var(--text-faint);
  font-size: 10px;
}

.basis-ok {
  color: var(--success);
}

.basis-check {
  color: var(--info);
}

.chip-btn.is-on .basis {
  color: inherit;
  opacity: 0.8;
}

.replay-box {
  padding: 10px 12px 12px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface);
}

.period-input {
  width: 140px;
  padding: 4px 8px;
}

.replay-scroll {
  max-height: 320px;
}

.hit {
  color: var(--success);
}

.miss {
  color: var(--text-faint);
}

.prob-table,
.pick-table {
  min-width: 520px;
}

@media (max-width: 1280px) {
  .pick-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
  .tab-forecast {
    padding: 12px 12px 20px;
  }

  .toolbar {
    flex-direction: column;
  }

  .actions {
    justify-content: flex-start;
  }

  .period-input {
    width: 100%;
    min-height: 40px;
    font-size: 16px;
  }
}
</style>
