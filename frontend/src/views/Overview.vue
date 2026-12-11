<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>运营概览</h2>
        <p class="page-desc">汇总各业务模块的安全指标，查看整体安全态势。</p>
      </div>
      <div class="page-actions">
        <button class="btn" type="button" @click="refresh">重新统计</button>
        <button class="btn primary" type="button" @click="downloadJson">导出JSON</button>
        <button class="btn" type="button" @click="downloadCsv">导出CSV</button>
        <button class="btn" type="button" @click="downloadReport">安全报告</button>
      </div>
    </header>
    <div class="stat-row">
      <article v-for="card in cards" :key="card.label" class="stat-card">
        <span class="stat-label">{{ card.label }}</span>
        <strong class="stat-value">{{ card.value }}</strong>
      </article>
      <article class="stat-card">
        <span class="stat-label">整体安全率</span>
        <strong class="stat-value" :class="overallSafeRateClass">{{ overallSafeRate }}%</strong>
      </article>
    </div>
    <h3>模块安全概览</h3>
    <table class="data-table">
      <thead>
        <tr><th>业务模块</th><th>记录总数</th><th>待处理</th><th>异常量</th><th>安全率</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in securitySummary" :key="row.module">
          <td>{{ row.module }}</td>
          <td>{{ row.total }}</td>
          <td>{{ row.pending }}</td>
          <td>{{ row.dangerous }}</td>
          <td>
            <span :class="row.safeRate >= 80 ? 'pass-tag' : row.safeRate >= 50 ? 'warn-tag' : 'fail-tag'">
              {{ row.safeRate }}%
            </span>
          </td>
        </tr>
      </tbody>
    </table>
    <h3>安全评分排行</h3>
    <table class="data-table" v-if="securityScores.length > 0">
      <thead>
        <tr><th>模块</th><th>评分</th><th>等级</th><th>安全条目</th><th>危险条目</th><th>建议</th></tr>
      </thead>
      <tbody>
        <tr v-for="score in securityScores" :key="score.module">
          <td>{{ score.name }}</td>
          <td>{{ score.score }}</td>
          <td>
            <span :class="gradeClass(score.grade)">{{ score.grade }}级</span>
          </td>
          <td>{{ score.safeEntries }}</td>
          <td>{{ score.dangerousEntries }}</td>
          <td style="max-width:300px;">{{ score.recommendations.join('; ') || '—' }}</td>
        </tr>
      </tbody>
    </table>
    <h3>威胁类别分析</h3>
    <table class="data-table" v-if="threatCategories.length > 0">
      <thead>
        <tr><th>威胁类别</th><th>数量</th><th>严重度</th><th>影响模块数</th></tr>
      </thead>
      <tbody>
        <tr v-for="threat in threatCategories" :key="threat.category">
          <td>{{ threat.category }}</td>
          <td>{{ threat.count }}</td>
          <td>
            <span :class="threat.severity === 'Critical' ? 'fail-tag' : threat.severity === 'High' ? 'warn-tag' : 'pass-tag'">{{ threat.severity }}</span>
          </td>
          <td>{{ threat.affectedModules.length }}</td>
        </tr>
      </tbody>
    </table>
    <footer class="page-foot">
      <span>数据保存在本机浏览器里，换浏览器或清缓存会回到示例数据</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  loadOverview, aggregateSecuritySummary, type SecurityAggregation,
  downloadAllJson, downloadCrossModuleCsv, downloadSecurityReport,
  getSecurityScores, getThreatCategories,
} from '@/api/local-service'
import { recordEvidence } from '@/handover/pageEvidence'
import type { ModuleSecurityScore, ThreatCategoryBreakdown } from '@/domain/analysis'
import type { OverviewResult } from '@/data/types'

const cards = ref<OverviewResult['cards']>([])
const moduleRows = ref<OverviewResult['modules']>([])
const securitySummary = ref<SecurityAggregation[]>([])
const securityScores = ref<ModuleSecurityScore[]>([])
const threatCategories = ref<ThreatCategoryBreakdown[]>([])

const overallSafeRate = computed(() => {
  const total = securitySummary.value.reduce((s, m) => s + m.total, 0)
  const safe = securitySummary.value.reduce((s, m) => s + m.safe, 0)
  return total > 0 ? Math.round((safe / total) * 100) : 0
})

const overallSafeRateClass = computed(() => {
  if (overallSafeRate.value >= 80) return 'pass-tag'
  if (overallSafeRate.value >= 50) return 'warn-tag'
  return 'fail-tag'
})

function gradeClass(grade: string): string {
  if (grade === 'A' || grade === 'B') return 'pass-tag'
  if (grade === 'C') return 'warn-tag'
  return 'fail-tag'
}

function refresh() {
  const payload = loadOverview()
  cards.value = payload.cards
  moduleRows.value = payload.modules
  try { securitySummary.value = aggregateSecuritySummary() } catch { securitySummary.value = [] }
  try { securityScores.value = getSecurityScores() } catch { securityScores.value = [] }
  try { threatCategories.value = getThreatCategories() } catch { threatCategories.value = [] }
}

function downloadJson() { try { downloadAllJson() } catch { /* noop */ } }
function downloadCsv() { try { downloadCrossModuleCsv() } catch { /* noop */ } }
function downloadReport() {
  try { downloadSecurityReport(); recordEvidence('report') } catch { /* noop */ }
}

onMounted(() => { refresh(); recordEvidence('opened') })
</script>