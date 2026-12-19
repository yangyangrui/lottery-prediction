<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import DashboardView from '@/components/DashboardView.vue'
import DrawPage from '@/components/DrawPage.vue'
import FastPickView from '@/components/FastPickView.vue'
import QuantAlgoHubView from '@/components/QuantAlgoHubView.vue'
import SimHubView from '@/components/SimHubView.vue'
import { useLotteryData } from '@/composables/useLotteryData'
import { buildLinesSummaryLabel, useSimLedger, type AddTicketInput } from '@/composables/useSimLedger'

type BoardTab = 'dashboard' | 'fastpick' | 'draw' | 'algo' | 'sim'

const TAB_STORAGE_KEY = 'plw_active_tab_v4'
function loadInitialTab(): BoardTab {
  try {
    const saved = localStorage.getItem(TAB_STORAGE_KEY)
    if (
      saved === 'dashboard' ||
      saved === 'fastpick' ||
      saved === 'draw' ||
      saved === 'algo' ||
      saved === 'sim'
    ) {
      return saved
    }
  } catch {
    // ignore
  }
  return 'dashboard'
}

const tab = ref<BoardTab>(loadInitialTab())
const drawOpened = ref(tab.value === 'draw')
const fastPickRef = ref<InstanceType<typeof FastPickView> | null>(null)
const {
  records,
  latestRecord,
  dataSource,
  isFallbackSource,
  loading,
  dailyRecommendation,
  dailyLedger,
  unitPrice,
  odds,
  refresh,
} = useLotteryData()

const sourceBadge = computed(() => {
  if (dataSource.value === 'sporttery') return '体彩官方'
  if (dataSource.value === 'huiniao') return '备用实时'
  if (dataSource.value === 'snapshot') return '同源快照'
  return '本地缓存'
})
const {
  players,
  summary: simSummary,
  hasTicketForPlayerPeriod,
  addTicketsBatch,
} = useSimLedger(() => records.value)

const BACKFILL_KEY = 'plw_daily_bot_backfill_v1'

// 自动为「每日推荐号」账户：① 首次打开自动补齐近 30 期历史模拟单；② 每天新期号打开自动记入今日待开推荐单
watch(
  [dailyRecommendation, dailyLedger],
  ([rec, ledger]) => {
    const bot = players.value.find((p) => p.id === 'daily_bot')
    if (!bot) return
    const batch: AddTicketInput[] = []

    // 1. 首次自动加载近 30 期历史每日推荐记录
    let alreadyBackfilled = false
    try {
      alreadyBackfilled = localStorage.getItem(BACKFILL_KEY) === '1'
    } catch {
      alreadyBackfilled = false
    }
    if (!alreadyBackfilled && ledger && ledger.rowsNewestFirst.length > 0) {
      const recent30 = ledger.rowsNewestFirst.slice(0, 30)
      for (const row of recent30) {
        if (hasTicketForPlayerPeriod(bot.id, row.period, 'daily')) continue
        batch.push({
          playerId: bot.id,
          playerName: bot.name,
          source: 'daily',
          note: `${ledger.profileName} · ${row.zoneSummary} · 自动回填`,
          targetPeriod: row.period,
          summaryLabel: buildLinesSummaryLabel(row.lines),
          lines: row.lines,
          unitPrice: unitPrice.value,
          odds: odds.value,
        })
      }
      try {
        localStorage.setItem(BACKFILL_KEY, '1')
      } catch {
        // ignore
      }
    }

    // 2. 每日首次打开自动记录「下期待开奖」每日推荐单（同一期号绝不重复记录）
    if (rec && rec.targetPeriod && !hasTicketForPlayerPeriod(bot.id, rec.targetPeriod, 'daily')) {
      batch.push({
        playerId: bot.id,
        playerName: bot.name,
        source: 'daily',
        note: `${rec.profileName} · ${rec.patternLabel} · 自动记单`,
        targetPeriod: rec.targetPeriod,
        summaryLabel: rec.prediction.summaryLabel,
        lines: rec.prediction.lines,
        unitPrice: unitPrice.value,
        odds: odds.value,
      })
    }

    if (batch.length > 0) {
      addTicketsBatch(batch)
    }
  },
  { immediate: true },
)

const NAV_ITEMS: Array<{ id: BoardTab; icon: string; label: string; desc: string }> = [
  { id: 'dashboard', icon: '◫', label: '总览看板', desc: '今日推荐与核心指标' },
  { id: 'fastpick', icon: '⚡', label: '快选打码', desc: '铁卒/全转/合分/兄弟' },
  { id: 'draw', icon: '▤', label: '画规奖表', desc: '大公鸡找规与划线表' },
  { id: 'algo', icon: '◈', label: '概率算法', desc: '排除队列与7天回测' },
  { id: 'sim', icon: '❖', label: '模拟账本', desc: '多人排行与历史账本' },
]

function openTab(next: BoardTab) {
  if (next === 'draw') drawOpened.value = true
  tab.value = next
  try {
    localStorage.setItem(TAB_STORAGE_KEY, next)
  } catch {
    // ignore
  }
}

function onRulerSendToFastPick(payload: {
  tier: 3
  mode: 'pool_box'
  poolDigits: string
  tiezuDigits: string
}) {
  openTab('fastpick')
  fastPickRef.value?.applyExternalPick(payload)
}
</script>

<template>
  <div class="shell">
    <!-- 桌面左侧高级玻璃导航栏 -->
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">P5</div>
        <div>
          <h1>排列五量化台</h1>
          <p>QUANT SIM LAB</p>
        </div>
      </div>

      <nav class="side-nav" aria-label="主导航">
        <button
          v-for="item in NAV_ITEMS"
          :key="item.id"
          type="button"
          class="side-btn"
          :class="{ 'is-on': tab === item.id }"
          @click="openTab(item.id)"
        >
          <span class="side-ic">{{ item.icon }}</span>
          <div class="side-txt">
            <b>{{ item.label }}</b>
            <small>{{ item.desc }}</small>
          </div>
          <span v-if="item.id === 'sim' && simSummary.total > 0" class="nav-badge mono">
            {{ simSummary.total }}
          </span>
        </button>
      </nav>

      <div class="side-foot">
        <div class="live-status">
          <span class="live-dot" :class="{ 'is-fallback': isFallbackSource }" />
          <span class="mono">最新 {{ latestRecord?.period ?? '—' }} 期</span>
          <span class="src-tag">{{ sourceBadge }}</span>
        </div>
        <button type="button" class="sync-btn" :disabled="loading" @click="refresh">
          {{ loading ? '同步中…' : '↻ 刷新开奖数据' }}
        </button>
      </div>
    </aside>

    <!-- 主内容区 -->
    <div class="main-col">
      <header class="mobile-bar">
        <div class="m-brand">
          <span class="brand-mark sm">P5</span>
          <strong>排列五量化台</strong>
        </div>
        <button type="button" class="sync-sm" :disabled="loading" @click="refresh">
          {{ loading ? '同步中…' : `第${latestRecord?.period ?? '—'}期 ↻` }}
        </button>
      </header>

      <main class="stage">
        <DashboardView v-show="tab === 'dashboard'" @navigate="openTab" />
        <FastPickView ref="fastPickRef" v-show="tab === 'fastpick'" />
        <DrawPage v-if="drawOpened" v-show="tab === 'draw'" @send-to-fastpick="onRulerSendToFastPick" />
        <QuantAlgoHubView v-show="tab === 'algo'" @go-sim="openTab('sim')" />
        <SimHubView v-show="tab === 'sim'" />
      </main>

      <nav class="tabbar" aria-label="底部导航">
        <button
          v-for="item in NAV_ITEMS"
          :key="item.id"
          type="button"
          :class="{ 'is-on': tab === item.id }"
          @click="openTab(item.id)"
        >
          <span class="tb-ic">{{ item.icon }}</span>
          <span>{{ item.label.slice(0, 4) }}</span>
        </button>
      </nav>
    </div>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  height: 100dvh;
  min-height: 0;
}

.sidebar {
  width: 232px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  padding: 18px 14px;
  border-right: 1px solid var(--border);
  background: rgba(11, 17, 32, 0.88);
  backdrop-filter: blur(16px);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 6px 18px;
  border-bottom: 1px solid var(--border-subtle);
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-weight: 800;
  font-size: 14px;
  color: #0b1120;
  background: linear-gradient(135deg, #fbbf24, #d97706);
  box-shadow: 0 4px 12px rgba(245, 158, 11, 0.35);
}

.brand-mark.sm {
  width: 26px;
  height: 26px;
  font-size: 11px;
  border-radius: 6px;
}

.brand h1 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.brand p {
  margin: 2px 0 0;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.14em;
  color: var(--text-muted);
}

.side-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 16px;
  flex: 1;
}

.side-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  text-align: left;
  padding: 10px 10px;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  color: var(--text-secondary);
}

.side-btn:hover {
  background: rgba(255, 255, 255, 0.04);
  color: var(--text);
}

.side-btn.is-on {
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.16), rgba(245, 158, 11, 0.05));
  border-color: rgba(245, 158, 11, 0.36);
  color: var(--text);
}

.side-ic {
  font-size: 16px;
  width: 22px;
  text-align: center;
  color: var(--text-muted);
}

.side-btn.is-on .side-ic {
  color: var(--accent);
}

.side-txt {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin-right: auto;
}

.side-txt b {
  font-size: 13px;
  font-weight: 600;
}

.side-txt small {
  font-size: 10px;
  color: var(--text-muted);
}

.nav-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(56, 189, 248, 0.16);
  color: var(--info);
}

.side-foot {
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.live-status {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11px;
  color: var(--text-secondary);
  padding: 0 4px;
}

.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 8px var(--success);
}

.live-dot.is-fallback {
  background: var(--accent);
  box-shadow: 0 0 8px var(--accent);
}

.src-tag {
  margin-left: auto;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  color: var(--text-muted);
}

.sync-btn {
  width: 100%;
  padding: 7px 10px;
  border-radius: var(--radius-sm);
  font-size: 12px;
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.03);
  color: var(--text-secondary);
}

.sync-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.main-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.mobile-bar {
  display: none;
  align-items: center;
  justify-content: space-between;
  padding: calc(8px + env(safe-area-inset-top)) 14px 8px;
  border-bottom: 1px solid var(--border);
  background: rgba(11, 17, 32, 0.92);
}

.m-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.sync-sm {
  font-family: var(--font-mono);
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid var(--border);
  color: var(--accent);
}

.stage {
  flex: 1;
  min-height: 0;
}

.stage > :deep(*) {
  height: 100%;
}

.tabbar {
  display: none;
  grid-template-columns: repeat(5, 1fr);
  flex-shrink: 0;
  border-top: 1px solid var(--border);
  background: rgba(11, 17, 32, 0.96);
  padding-bottom: env(safe-area-inset-bottom);
}

.tabbar button {
  min-height: 52px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  color: var(--text-secondary);
  font-size: 11px;
}

.tabbar button.is-on {
  color: var(--accent);
  font-weight: 700;
}

.tb-ic {
  font-size: 15px;
}

.mono {
  font-family: var(--font-mono);
}

@media (max-width: 860px) {
  .sidebar {
    display: none;
  }
  .mobile-bar {
    display: flex;
  }
  .tabbar {
    display: grid;
  }
}
</style>
