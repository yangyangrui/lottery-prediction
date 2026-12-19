import { readonly, shallowRef } from 'vue'

import { DRAW_PAGE_SIZE, fetchPlwHistory, type PlwRecord } from '@/api/history'

/**
 * 排列五开奖页。一次只拿一页，新的在前。
 * 第一页的第一条记成最新开奖，翻到更早的页时顶上的最新一期还留着。
 */
export function useDrawPage() {
  const pageIndex = shallowRef(1)
  const records = shallowRef<PlwRecord[]>([])
  const totalPages = shallowRef(1)
  const totalCount = shallowRef(0)
  const latest = shallowRef<PlwRecord | null>(null)
  const loading = shallowRef(false)
  const failed = shallowRef(false)
  const failureText = shallowRef('')

  /** 只采纳最后一次翻页，连点时旧页不能盖住新页 */
  let requestSeq = 0

  /** 拉取指定页。失败时留下原来的表，由页面提示这次没换成 */
  async function load(index: number, force = false) {
    const seq = ++requestSeq
    loading.value = true
    failed.value = false
    failureText.value = ''
    try {
      const page = await fetchPlwHistory(index, DRAW_PAGE_SIZE, { force })
      if (seq !== requestSeq) return
      pageIndex.value = index
      records.value = page.records
      totalCount.value = page.totalCount
      totalPages.value = Math.max(1, page.totalPage)
      if (index === 1 && page.records[0]) latest.value = page.records[0]
      if (page.records.length === 0) {
        failed.value = true
        failureText.value = '这一页没有开奖'
      }
    } catch (error) {
      if (seq !== requestSeq) return
      failed.value = true
      failureText.value = error instanceof Error && error.message ? error.message : '开奖没有取到'
    } finally {
      if (seq === requestSeq) loading.value = false
    }
  }

  /** 翻页。越界和重复页都不请求 */
  function goPage(index: number) {
    if (index < 1 || index === pageIndex.value) return
    if (index > totalPages.value) return
    void load(index)
  }

  /** 再拉当前这一页 */
  function refresh() {
    void load(pageIndex.value, true)
  }

  void load(1)

  return {
    pageIndex: readonly(pageIndex),
    records: readonly(records),
    totalPages: readonly(totalPages),
    totalCount: readonly(totalCount),
    latest: readonly(latest),
    loading: readonly(loading),
    failed: readonly(failed),
    failureText: readonly(failureText),
    goPage,
    refresh,
  }
}
