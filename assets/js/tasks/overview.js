// Persisted state keys drive both the status badges and the list filter.
const WB_RUN_STATES = {
  待执行: ['待执行', 'neutral'],
  运行中: ['执行中', 'primary'],
  已完成: ['已完成', 'success'],
  执行失败: ['执行失败', 'error'],
};
// Read legacy records without rewriting their logs, scores or progress.
function wbLegacyInterrupted(status) {
  return ['已中断', '已取消', 'cancelled', 'canceled'].includes(status);
}
function wbRunState(r) {
  return wbLegacyInterrupted(r.status) ? '执行失败' : r.status;
}
function wbCanDeleteRun(r) {
  return !!r && ['已完成', '执行失败'].includes(wbRunState(r));
}
function wbRunStatusOptions() {
  return [['', '全部状态'], ...Object.entries(WB_RUN_STATES).map(([key, [label]]) => [key, label])];
}

function wbBenchEntries(r) {
  const items = [].concat(r.original?.benchmarks ?? r.snapshot?.benchmarks ?? r.benchmark);
  const entries = new Map();
  for (const item of items) {
    const bench = typeof item === 'string' ? { id: item } : item;
    if (bench?.id && !entries.has(bench.id)) entries.set(bench.id, bench);
  }
  return [...entries.values()];
}
function wbRunBenches(r) {
  return wbBenchEntries(r).map((b) => b.id);
}
function wbRunTarget(r) {
  if (r.snapshot?.agent?.name) return r.snapshot.agent.name;
  if (r.snapshot?.agentImage) return r.snapshot.agentImage.name;
  return r.source === 'real' ? r.model : r.snapshot?.modelConfig?.name || modelById(r.model)?.name || r.model;
}
function wbRunColumns(compact = false) {
  const { col, link, actions } = UI;
  return [
    UI.titleCol('任务名称', (r) => link(r.name, `wbOpenRun(${JSON.stringify(r.id)})`)),
    col('被测对象', wbRunTarget, [74, 108]),
    ...(compact
      ? [
          col('评测集', wbBenchNames, 168),
          col('进度', (r) => ({ type: 'progress', ...wbTaskProgress(r) }), 140),
          col('执行状态', wbRunStatus, 98),
        ]
      : [
          col('评测集', (r) => wbRunBenches(r).length, [54, 72]),
          col('题目', (r) => wbTaskProgress(r).total, [41, 66]),
          col('已分发', (r) => (wbHasReport(r) ? wbDispatchedQuestions(r).size : '—'), [54, 80]),
          col('进度', (r) => ({ type: 'progress', ...wbTaskProgress(r) }), [86, 118]),
          col('执行状态', wbRunStatus, [74, 96]),
        ]),
    col('发起时间', (r) => wbDate(r.created), [92, 148], 'date'),
    col(
      '完成时间',
      (r) => (r.original.completedAt ? wbDate(r.original.completedAt) : '—'),
      [92, 148],
      'date',
    ),
    actions(
      (r) => {
        const id = JSON.stringify(r.id);
        const ready = wbHasReport(r);
        if (compact) {
          if (ready) return [link('查看结果', `wbOpenResult(${id})`)];
          return [link('详情', `wbOpenRun(${id})`)];
        }
        const items = [link('详情', `wbOpenRun(${id})`)];
        if (ready) items.push(link('结果', `wbOpenResult(${id})`));
        if (wbCanDeleteRun(r)) items.push(UI.remove(`wbDeleteRun(${id})`));
        return items;
      },
      compact ? 104 : [132, 156],
    ),
  ];
}

function wbProgressPercent(done, total) {
  return total > 0 ? Math.max(0, Math.min(done < total ? 99 : 100, Math.round((done / total) * 100))) : 0;
}
function wbTaskProgress(r) {
  const p = r.original?.progress,
    total = Math.max(r.tasks.length, p?.total ?? r.snapshot?.sampleIds?.length ?? 0);
  // A partial import may have counters for samples whose traces are not present.
  const settled = r.tasks.filter((t) => wbSampleState(t).settled).length;
  const missing = total - r.tasks.length;
  const done = Math.min(settled + missing, Math.max(settled, p?.done || 0));
  return { done, total };
}
function wbTaskDuration(r) {
  const end = r.status === '运行中' ? Date.now() : Date.parse(r.original.completedAt);
  const seconds = Math.floor((end - Date.parse(r.created)) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const h = Math.floor(seconds / 3600),
    m = Math.floor(seconds / 60) % 60;
  return [h && `${h} 小时`, m && `${m} 分钟`, (seconds % 60 || !seconds) && `${seconds % 60} 秒`]
    .filter(Boolean)
    .join(' ');
}
function wbHarnessName(id, label) {
  return PLATFORM_HARNESSES.find(([key]) => key === id)?.[1] || label || id;
}
function wbTaskInfo(r, scopes = wbBenchScopes(r)) {
  const judges = [
    ...new Set(
      scopes
        .filter((s) => s.judgeType !== '无需')
        .map(wbScopeJudge)
        .filter((v) => v && v !== '—'),
    ),
  ];
  const description = r.description || r.original?.description;
  const fields = [
    ['被测对象', wbRunTarget(r)],
    ['评测集', scopes.map((s) => s.name).join('、'), true],
    ...(judges.length ? [['裁判', judges.join('、'), true]] : []),
    ['任务描述', description?.trim() || '—'],
  ];
  const id = esc(wbRunId(r));
  const copy = `<button type="button" class="wb-task-id" title="点击复制任务 ID：${id}" aria-label="复制任务 ID" onclick="wbCopyId(this,'任务 ID')">ID：<span>${id}</span>
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/></svg></button>`;
  return UI.card({ title: '任务信息', actionsHtml: copy, bodyHtml: UI.facts(fields) });
}
function wbExecutionAnomaly(t) {
  return wbSampleState(t).key === 'executionError';
}
function wbProgressLine(label, done, total) {
  const percent = wbProgressPercent(done, total);
  return `<div class="wb-task-pair"><span>${label}</span><strong>${percent}%</strong></div>
    <div class="wb-task-progress" role="progressbar" aria-label="${label}" aria-valuenow="${percent}">${UI.bar(percent / 100)}</div>`;
}
function wbExecutionSummary(r) {
  const { done, total } = wbTaskProgress(r),
    status = wbRunStatus(r);
  return UI.card({
    title: '执行概况',
    actionsHtml: UI.chip(status.label, status.tone),
    bodyHtml: `<div id="wbExecutionProgress">${wbProgressLine('执行进度', done, total)}</div>
    <dl class="m3-facts wb-task-times">
      <div><dt>发起时间</dt><dd>${esc(wbDate(r.created))}</dd></div>
      <div><dt>完成时间</dt><dd>${r.original.completedAt ? esc(wbDate(r.original.completedAt)) : '—'}</dd></div>
      <div><dt>执行耗时</dt><dd id="wbDuration">${wbTaskDuration(r)}</dd></div>
    </dl>`,
  });
}
function wbRunStatus(r) {
  const status = wbRunState(r);
  const [label, tone] = Object.hasOwn(WB_RUN_STATES, status) ? WB_RUN_STATES[status] : [status, 'warning'];
  return UI.status(label, tone);
}

function renderTaskWorkspace() {
  const r = wbRun(view.runId);
  if (!r) return UI.empty({ title: '任务不存在', desc: '记录可能已重置。' });
  const logs = view.runTab === 'logs';
  const tabs = UI.tabs({
    label: '评测任务详情',
    items: [
      ['overview', '题目明细'],
      ['logs', '执行日志'],
    ],
    active: logs ? 'logs' : 'overview',
    panel: 'wbTaskPanel',
    onSelect: (v) => `wbTaskTab('${v}')`,
  });
  const scopes = wbBenchScopes(r);
  const tools = logs ? '' : `<div class="wb-score-tools wb-task-tools">${wbTaskToolbar(r, scopes)}</div>`;
  const content = logs
    ? renderTaskLogs(r)
    : UI.card({ noPad: true, bodyHtml: `<div id="wbTaskRows">${wbTaskRows(r, scopes)}</div>` });
  return `<div class="stack"><div class="wb-task-summary">${wbTaskInfo(r, scopes)}${wbExecutionSummary(r)}</div>
    <div class="wb-result-tabs">${tabs}${tools}</div><div id="wbTaskPanel" role="tabpanel" aria-label="${logs ? '执行日志' : '题目明细'}">${content}</div></div>`;
}
function wbLogLine(line) {
  const prefix = line.match(
    /^((?:\d{4}[/-]\d\d[/-]\d\d[ T])?\d\d:\d\d(?::\d\d(?:[.,]\d+)?)?)(\s+)(?:(INFO|DEBUG|TRACE|WARN(?:ING)?|ERROR|CRITICAL|FATAL)\b(\s+)?([\w-]+(?:\.[\w-]+)+)?\b)?/,
  );
  let html = esc(line);
  if (prefix) {
    const [raw, time, gap, level, padding = '', module] = prefix;
    html = `<span class="wb-log-time">${time}</span>${gap}`;
    if (level) html += `<span class="wb-log-level wb-log-${level}">${level}</span>${padding}`;
    if (module) html += `<span class="wb-log-module">${esc(module)}</span>`;
    html += esc(line.slice(raw.length));
  }
  return `<span class="wb-log-line">${html}</span>`;
}
function renderTaskLogs(r) {
  const { sourceFiles: files = {}, events = [] } = r.original;
  const raw = files?.['run.log'];
  let text = typeof raw === 'string' && raw.trim() ? raw.replace(/\r?\n$/, '') : '';
  if (!text) {
    text = [...events]
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .map((e) => [e.at && wbDate(e.at), e.level, e.text].filter(Boolean).join('  '))
      .join('\n');
  }
  if (!text && typeof files?.['progress.jsonl'] === 'string') {
    text = files['progress.jsonl']
      .split(/\r?\n/)
      .map((line) => {
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          return '';
        }
        if (!e?.event) return '';
        const date = new Date(typeof e.timestamp === 'number' ? e.timestamp * 1000 : (e.timestamp ?? NaN));
        return [
          Number.isFinite(date.getTime()) ? wbDate(date.toISOString()) : '',
          e.event,
          e.task_id != null ? `题目 ${e.task_id}` : '',
          e.status,
        ]
          .filter(Boolean)
          .join('  ');
      })
      .filter(Boolean)
      .join('\n');
  }
  return text
    ? `<pre class="wb-task-log" tabindex="0" aria-label="执行日志"><code>${text.split(/\r?\n/).map(wbLogLine).join('')}</code></pre>`
    : UI.empty({ title: '暂无执行日志' });
}

// Dashboard segments are not execution states. Drill into them in the activity card.
function wbInvalidOutcome(t) {
  return wbSampleState(t).tone === 'error';
}
function wbActiveRun(r) {
  return r.status === '运行中';
}
function wbOverviewTasks(runs, scope) {
  const title = scope === 'active' ? '执行中的任务' : scope === 'invalid' ? '含无效机评的任务' : '任务动态';
  const rows =
    scope === 'active'
      ? runs.filter(wbActiveRun)
      : scope === 'invalid'
        ? runs.filter((r) => r.tasks.some(wbInvalidOutcome))
        : runs.slice(0, 6);
  const empty = scope
    ? { title: `暂无${title}` }
    : {
        title: '开始第一次评测',
        desc: '选择智能体与评测集，创建评测任务。',
        primaryBtn: wbBtn('新建评测', 'openRunWizard()', true),
      };
  const actions =
    (scope ? wbBtn('返回动态', 'wbShowActivity()') : '') +
    wbBtn('全部任务', "view.wbSearch=view.wbStatus='';navTo('runs')");
  return UI.card({
    title,
    noPad: true,
    actionsHtml: actions,
    bodyHtml: UI.table({ label: title, columns: wbRunColumns(true), rows, empty }),
  });
}
function wbShowActivity(scope) {
  document.getElementById('wbActivity').innerHTML = wbOverviewTasks(wbRuns(), scope);
}
function renderWorkbenchOverview() {
  const runs = wbRuns(),
    active = runs.filter(wbActiveRun);
  const pending = wbPanelRows().reduce((n, row) => n + row.expected - row.submitted.length, 0);
  const invalid = runs.reduce((n, r) => n + r.tasks.filter(wbInvalidOutcome).length, 0);
  const metrics = [
    ['执行中', active.length, '查看运行进度', 'clock', 'primary', "wbShowActivity('active')"],
    [
      '专家待评审',
      pending,
      '查看待评审的题目',
      'reviews',
      'purple',
      "view.reviewSearch=view.reviewBench='';view.reviewStatus='pending';navTo('reviews')",
    ],
    ['无有效机评', invalid, '查看相关任务', 'alert', 'warning', "wbShowActivity('invalid')"],
    [
      '已生成结果',
      wbResultRuns().length,
      '查看评测分析',
      'results',
      'success',
      "view.resultSearch=view.resultBench=view.resultJudge=view.resultReview='';navTo('results')",
    ],
  ];
  const stats = metrics
    .map(([label, value, sub, icon, tone, onClickJs]) =>
      UI.statCard({
        label,
        value,
        sub,
        onClickJs,
        chipHtml: `<span class="m3-stat-icon chip-${tone}">${wbIcon(icon)}</span>`,
      }),
    )
    .join('');
  const links = [
    ['查看评测结果', 'results'],
    ['进入专家评审', 'reviews'],
    ['管理评测资源', 'benchmarks'],
  ];
  return `<div class="stack"><div class="g-4">${stats}</div><div id="wbActivity">${wbOverviewTasks(runs)}</div><div class="row m3-shortcuts"><strong>快捷操作</strong>${links.map(([label, id]) => UI.button({ label, variant: 'link', action: `navTo('${id}')` })).join('')}</div></div>`;
}

// Results, review ledgers and question annotations belong to the same run.
function wbWithoutRun(data, id) {
  const next = {
    ...data,
    runs: data.runs.filter((r) => r.id !== id),
    removedRunIds: [...new Set([...(data.removedRunIds || []), id])],
    humanBatches: (data.humanBatches || []).filter((b) => b.runId !== id),
  };
  return next;
}
function wbAssignmentVersions(list, runId) {
  return list
    .filter((d) => d.runId === runId)
    .map((d) => [d.id, d.version || 0])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}
async function wbDeleteRun(id) {
  const r = wbRun(id);
  if (wbExpertMode || view.module !== 'runs' || view.runId || !wbCanDeleteRun(r)) return;
  try {
    if (!wbDeletionCurrent()) return;
    const list = await wbDispatchRequest('list');
    const versions = wbAssignmentVersions(list, id);
    const impact = versions.length ? '题目、评测结果、专家评审任务及评分' : '题目和评测结果';
    const identity = state.runs.some((x) => x.id !== id && x.name === r.name) ? `${r.name}（${id}）` : r.name;
    if (
      !confirm(`删除评测任务「${identity}」？关联的${impact}将一并删除，此操作无法撤销。`) ||
      !wbDeletionCurrent()
    )
      return;
    const remaining = await wbDispatchRequest('removeRun', { runId: id, versions });
    ++wbSyncVersion;
    wbDispatches = remaining;
    if (WB_SERVICE && !wbSaveRunRemoval(id)) {
      UI.snackbar('协作端已清理分发，本地任务保存失败，请重试删除。');
      return;
    }
    if (view.runId === id) Object.assign(view, { runId: null, samplePage: null, sampleSelected: [] });
    if (view.detailRun === id) view.detailRun = '';
    renderApp();
    UI.snackbar('评测任务已删除');
  } catch (e) {
    UI.snackbar(e.message || '删除失败，请重试');
  }
}
function wbSaveRunRemoval(id) {
  const previous = state;
  state = wbWithoutRun(state, id);
  if (save({ deletion: true })) return true;
  state = previous;
  return false;
}

function wbRunList() {
  return {
    label: '评测任务',
    rows: wbRuns(),
    flexMin: 98,
    search: [
      'wbSearch',
      '搜索任务、被测对象或评测集',
      (r) => [
        r.name,
        r.id,
        wbRunId(r),
        wbRunTarget(r),
        ...wbRunBenches(r),
        ...wbRunBenches(r).map(wbReportBench),
      ],
    ],
    filters: [['wbStatus', '执行状态', wbRunStatusOptions(), (r, v) => r.status === v]],
    columns: wbRunColumns(),
    empty: { title: '没有匹配的评测任务', desc: '调整筛选，或创建一次评测。' },
  };
}

function wbRuns() {
  return state.runs
    .map((r) => ({
      id: r.id,
      name: r.name || r.id,
      source: r.source || 'demo',
      machineMetric: r.machineMetric,
      benchmark: r.bench,
      harness: r.harness,
      model: r.model,
      env: r.env,
      status: wbRunState(r),
      score: typeof r.score === 'number' ? (r.source === 'real' ? r.score : r.score / 100) : null,
      created: r.created,
      tasks: r.tasks || [],
      snapshot: r.snapshot || null,
      original: r,
    }))
    .sort(
      (a, b) =>
        Date.parse(b.created) - Date.parse(a.created) || String(b.created).localeCompare(String(a.created)),
    );
}
function wbRun(id) {
  return wbRuns().find((r) => r.id === id);
}

function wbRunId(r) {
  const o = r.original || {};
  return (
    o.run_id ||
    o.sourceFiles?.['run_info.json']?.run_id ||
    o.sourceFiles?.['run_info.json']?.request?.output?.run_id ||
    r.snapshot?.run_id ||
    r.id
  );
}
