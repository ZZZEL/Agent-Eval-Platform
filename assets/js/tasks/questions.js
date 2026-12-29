function wbSampleFilter() {
  return view.wbTaskFilter || 'all';
}
function wbVisibleTasks(r, filter = wbSampleFilter()) {
  return r.tasks.filter((t) => !Object.hasOwn(WB_SAMPLE_GROUPS, filter) || wbSampleGroup(t).key === filter);
}
function wbFilterSamples(filter) {
  view.wbTaskFilter = filter;
  view.collapsedSets = [];
  view.taskPages = {};
  renderApp();
}
function wbExecutionLabel(t) {
  const state = t.state || t.status;
  if (wbLegacyInterrupted(state)) return '未记录';
  return (
    {
      已完成: '执行完成',
      运行中: '执行中',
      failed: '执行失败',
      normal: '执行完成',
      completed: '执行完成',
      fatal: '执行失败',
      error: '执行异常',
      timeout: '执行超时',
      running: '执行中',
      queued: '排队中',
      pending: '待执行',
    }[state] ||
    state ||
    '未记录'
  );
}
function wbSampleScore(t) {
  if (!wbMachineValid(t)) return '—';
  return wbJudgeScore(Number.isFinite(t.machineMetrics?.score) ? t.machineMetrics.score : Number(t.correct))
    .main;
}
// One status for the entire automated sample lifecycle. Human review is independent.
const WB_SAMPLE_STATES = {
  waiting: { label: '待执行', tone: 'neutral' },
  running: { label: '执行中', tone: 'primary' },
  awaiting: { label: '待评分', tone: 'neutral' },
  scoring: { label: '评分中', tone: 'primary' },
  complete: { label: '已完成', tone: 'success', settled: true },
  executionError: { label: '执行失败', tone: 'error', settled: true },
  scoreError: { label: '评分失败', tone: 'error', settled: true },
  unknown: { label: '未记录', tone: 'neutral' },
};
function wbSampleState(t) {
  const state = (key) => ({ key, ...WB_SAMPLE_STATES[key] });
  const execution = wbExecutionLabel(t);
  if (['待执行', '排队中'].includes(execution)) return state('waiting');
  if (execution === '执行中') return state('running');
  if (execution === '未记录') return state('unknown');
  if (execution !== '执行完成') return state('executionError');
  if (t.scoreError || t.scoringError || ['failed', 'error', '评分失败'].includes(t.scoreStatus))
    return state('scoreError');
  if (['running', 'scoring', '评分中'].includes(t.scoreStatus)) return state('scoring');
  if (['pending', 'queued', '待评分'].includes(t.scoreStatus)) return state('awaiting');
  if (typeof t.correct === 'boolean' || Number.isFinite(t.machineMetrics?.score)) return state('complete');
  return state(t.badcaseFlags?.includes('评分失败') ? 'scoreError' : 'awaiting');
}
// Keep scoring phases for progress and diagnostics, group them for the sample list and trace.
const WB_SAMPLE_GROUPS = {
  waiting: '待执行',
  running: '执行中',
  complete: '已完成',
  failed: '失败',
  unknown: '未记录',
};
function wbSampleGroup(t) {
  const phase = wbSampleState(t);
  const key =
    phase.tone === 'error' ? 'failed' : ['awaiting', 'scoring'].includes(phase.key) ? 'running' : phase.key;
  return { key, label: WB_SAMPLE_GROUPS[key], tone: key === 'running' ? 'primary' : phase.tone };
}
function wbSetStatus(scope, runStatus) {
  const keys = scope.tasks.map((t) => wbSampleGroup(t).key);
  const all = (key) => keys.length === scope.total && keys.every((k) => k === key);
  if (all('complete')) return wbRunStatus({ status: '已完成' });
  if (runStatus === '运行中' || runStatus === '待执行') {
    if (all('waiting')) return wbRunStatus({ status: '待执行' });
    if (keys.length < scope.total || keys.some((k) => k === 'waiting' || k === 'running'))
      return wbRunStatus({ status: '运行中' });
  }
  if (all('unknown')) return UI.status('未记录');
  return wbRunStatus({ status: '执行失败' });
}
function wbTaskScoreState(t) {
  const { key, label } = wbSampleState(t);
  if (key === 'complete') return '已评分';
  return ['awaiting', 'scoring', 'scoreError'].includes(key) ? label : '—';
}
const WB_TABLE_PAGE_SIZE = 20;
function wbTaskGroups(r, scopes = wbBenchScopes(r)) {
  const visible = new Set(wbVisibleTasks(r));
  const groups = [];
  for (const scope of scopes) {
    const matches = scope.tasks.filter((t) => visible.has(t));
    if (!matches.length) continue;
    const pages = Math.ceil(matches.length / WB_TABLE_PAGE_SIZE);
    const page = Math.min(pages, Number(view.taskPages?.[scope.id]) || 1),
      start = (page - 1) * WB_TABLE_PAGE_SIZE;
    const open = !view.collapsedSets?.includes(scope.id);
    groups.push({
      ...scope,
      matches,
      page,
      pages,
      open,
      rows: open ? matches.slice(start, start + WB_TABLE_PAGE_SIZE) : [],
    });
  }
  return groups;
}
function wbTaskSamples(r) {
  return wbTaskGroups(r).flatMap((g) => g.rows);
}
function wbSetGroupPage(id, page) {
  view.taskPages = { ...view.taskPages, [id]: page };
  const groups = wbTaskGroups(wbRun(view.runId)),
    group = groups.find((g) => g.id === id);
  if (!group) return;
  wbSetTaskSelection(view.sampleSelected);
  const root = document.getElementById('wbTaskRows');
  const target =
    Array.from(root.querySelectorAll('.wb-set-toggle')).find((b) => b.dataset.set === id) || root;
  target.scrollIntoView?.({ block: 'nearest' });
}

function wbGroupPager(g) {
  if (!g?.open) return '';
  return wbTablePager(g.page, g.pages, g.name, (page) => `wbSetGroupPage(${JSON.stringify(g.id)},${page})`);
}
function wbTaskReviewable(t) {
  return (
    wbExecutionLabel(t) === '执行完成' || !!(t.finalAnswer || t.finalActions?.length || t.documents?.length)
  );
}
function wbSetTaskSelection(keys) {
  view.sampleSelected = keys;
  const r = wbRun(view.runId);
  wbRefreshTaskRows(r);
  wbSyncSampleActions(r);
}
function wbToggleTaskSet(id) {
  const r = wbRun(view.runId),
    scope = wbBenchScopes(r).find((s) => s.id === id);
  if (!scope) return;
  const collapsed = new Set(view.collapsedSets);
  if (!collapsed.delete(id)) collapsed.add(id);
  view.collapsedSets = [...collapsed];
  wbSetTaskSelection(view.sampleSelected);
  document
    .getElementById('wbTaskRows')
    .querySelectorAll('.wb-set-toggle')
    .forEach((button) => {
      if (button.dataset.set === id) button.focus({ preventScroll: true });
    });
}
function wbToggleTaskPage(checked) {
  const selected = new Set(view.sampleSelected);
  for (const t of wbTaskSamples(wbRun(view.runId)).filter(wbTaskReviewable)) {
    if (checked) selected.add(t.taskKey);
    else selected.delete(t.taskKey);
  }
  wbSetTaskSelection([...selected]);
}
function wbSampleStatusOptions(scopes) {
  const includeUnknown = scopes.some((s) => s.tasks.some((t) => wbSampleGroup(t).key === 'unknown'));
  return [
    ['all', '全部状态'],
    ...Object.entries(WB_SAMPLE_GROUPS).filter(([key]) => key !== 'unknown' || includeUnknown),
  ];
}
function wbRefreshTaskRows(r) {
  document.getElementById('wbTaskRows').innerHTML = wbTaskRows(r);
}
function wbTaskToolbar(r, scopes) {
  return UI.listToolbar({
    filter: {
      label: '题目状态',
      items: wbSampleStatusOptions(scopes),
      selected: wbSampleFilter(),
      onChange: 'wbFilterSamples(this.value)',
    },
    actions: wbHasReport(r) ? `<span id="wbSampleActions">${wbSampleActions(r)}</span>` : '',
  });
}
function wbTaskRows(r, scopes = wbBenchScopes(r)) {
  const groups = wbTaskGroups(r, scopes),
    multi = scopes.length > 1,
    byTask = new Map();
  // A collapsed group keeps its selections but is excluded from visible-page selection.
  const tasks = groups.flatMap((g) => {
    const rows = g.open ? g.rows : [g.matches[0]];
    for (const t of rows) byTask.set(t, g);
    return rows;
  });
  const batch = wbHasReport(r) && wbActiveBatch(r),
    selected = new Set(view.sampleSelected);
  const { col, actions, link, selectRow } = UI,
    hasPrompt = r.tasks.some((t) => wbQuestionText(t) !== '—');
  const track = (t) => `wbOpenTask(${JSON.stringify(r.id)},${JSON.stringify(t.taskKey)})`;
  const eligible = groups.flatMap((g) => g.rows).filter(wbTaskReviewable);
  const groupHeader = (t, prev, width) => {
    const s = byTask.get(t);
    if (s === byTask.get(prev)) return '';
    const { open } = s,
      label = (open ? '折叠' : '展开') + s.name;
    const toggle = multi
      ? `<button type="button" class="wb-set-toggle" data-set="${esc(s.id)}" aria-label="${esc(label)}" title="${esc(label)}" aria-expanded="${open}" onclick="wbToggleTaskSet(this.dataset.set)">${wbIcon('chevronDown')}</button>`
      : '';
    const meta = wbScopeMeta(s, s.matches.length);
    const status = open
      ? ''
      : `<th class="wb-set-status" colspan="2">${UI.cell(wbSetStatus(s, r.status))}</th>`;
    return `<tr class="wb-set-row"><th colspan="${open ? width : width - 2}">${multi ? wbGroupPager(s) : ''}${toggle}<strong>${esc(s.name)}</strong>${meta}</th>${status}</tr>`;
  };
  const table = UI.table({
    label: '题目执行明细',
    rows: tasks,
    groupHeader,
    skipRow: (t) => !byTask.get(t).open,
    flexMin: 200,
    columns: [
      ...(batch && tasks.some(wbTaskReviewable)
        ? [
            {
              ...col(
                '选择',
                (t) =>
                  wbTaskReviewable(t)
                    ? selectRow(
                        `选择题目 ${t.taskId}`,
                        selected.has(t.taskKey),
                        `wbSelectSample(${JSON.stringify(t.taskKey)},this.checked)`,
                      )
                    : '',
                54,
                'check',
              ),
              selectAll: {
                ...selectRow(
                  '全选可见的可评题目',
                  !!eligible.length && eligible.every((t) => selected.has(t.taskKey)),
                  'wbToggleTaskPage(this.checked)',
                ),
                disabled: !eligible.length,
              },
            },
          ]
        : []),
      UI.questionId((t) => t.taskId, hasPrompt ? 146 : 0),
      ...(hasPrompt
        ? [col('题目内容', (t) => ({ type: 'sampleText', text: wbQuestionText(t), action: track(t) }))]
        : []),
      col(
        '状态',
        (t) => {
          const { label, tone } = wbSampleGroup(t);
          return UI.status(label, tone);
        },
        120,
      ),
      actions(
        (t) =>
          !t.steps?.length && ['waiting', 'unknown'].includes(wbSampleState(t).key)
            ? []
            : [link('详情', track(t))],
        104,
      ),
    ],
    empty: r.tasks.length
      ? {
          title: '暂无匹配题目',
          desc: '请调整题目状态筛选条件。',
          primaryBtn: wbBtn('显示全部题目', "wbFilterSamples('all')"),
        }
      : {
          title: '暂无题目记录',
          desc: r.status === '运行中' ? '题目执行完成后会自动显示在这里。' : '本次运行没有返回题目记录。',
        },
  });
  const pager = multi ? '' : wbGroupPager(groups[0]);
  return table + pager;
}

function wbScopeIds(bench) {
  if (!canDemoBench(bench)) return [];
  return (
    benchById(bench)[8]?.samples?.map((s) => s.id) ??
    Array.from({ length: 8 }, (_, i) => `${bench}-sample-${String(i + 1).padStart(3, '0')}`)
  );
}

function wbSelectSample(id, checked) {
  const ids = view.sampleSelected || [];
  view.sampleSelected = checked ? [...new Set([...ids, id])] : ids.filter((x) => x !== id);
  wbSyncSampleActions(wbRun(view.runId));
}
function wbSyncSampleActions(r) {
  const node = document.getElementById('wbSampleActions');
  if (node) node.innerHTML = wbSampleActions(r);
  wbSyncSelectionHeader();
}
function wbSyncSelectionHeader() {
  const table = document.getElementById('wbTaskRows'),
    master = table?.querySelector?.('thead input');
  if (master) {
    const boxes = [...table.querySelectorAll('tbody input[type=checkbox]')],
      count = boxes.filter((box) => box.checked).length;
    master.checked = count > 0 && count === boxes.length;
    master.indeterminate = count > 0 && !master.checked;
  }
}
