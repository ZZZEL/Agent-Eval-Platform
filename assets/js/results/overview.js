// Each list defines its rows, filters and columns once.
function wbReportBench(id) {
  const b = benchById(id);
  if (b) return b[1];
  for (const r of state?.runs || []) {
    const config = (r.snapshot?.benchmarks || [r.snapshot]).find((c) => c?.benchmarkConfig?.[0] === id);
    if (config) return config.benchmarkConfig[1];
  }
  return id;
}
function wbBatchUpdated(batch, initial = batch.createdAt) {
  let latest = initial;
  if (batch.touchedAt && (!latest || Date.parse(batch.touchedAt) > Date.parse(latest)))
    latest = batch.touchedAt;
  for (const review of Object.values(batch.reviews)) {
    const date = review?.updatedAt;
    if (date && (!latest || Date.parse(date) > Date.parse(latest))) latest = date;
  }
  return latest;
}
function wbReportUpdated(r, batches) {
  let latest = r.original.completedAt || r.created;
  for (const batch of batches) {
    const date = wbBatchUpdated(batch);
    if (date && (!latest || Date.parse(date) > Date.parse(latest))) latest = date;
  }
  return latest;
}
// Convert only for display. Missing data is not a zero score.
function wbReportScore(points) {
  if (!Number.isFinite(points)) return { main: '—', value: null };
  const main = points.toFixed(2);
  return { main, value: Number(main) };
}
function wbJudgeScore(ratio) {
  return wbReportScore(Number.isFinite(ratio) ? ratio * 100 : null);
}
// A scope contains only the samples for one benchmark. The review ledger always belongs to the full run.
function wbTaskBench(t) {
  return t.benchmarkId || t.benchmark || t.bench || t.humanRubric?.id;
}
function wbBenchScopes(r) {
  const entries = wbBenchEntries(r),
    single = entries.length === 1;
  const buckets = new Map(entries.map((b) => [b.id, []]));
  const bySample = new Map();
  for (const entry of entries)
    for (const sample of entry.sampleIds || []) {
      bySample.set(sample, bySample.has(sample) ? null : entry.id);
    }
  const unmatched = [];
  for (const t of r.tasks) {
    const id = single ? entries[0].id : wbTaskBench(t) || bySample.get(t.taskId);
    (buckets.get(id) || unmatched).push(t);
  }
  if (unmatched.length) {
    entries.push({ id: '__unassigned', unassigned: true });
    buckets.set('__unassigned', unmatched);
  }
  return entries.map((entry) => {
    const tasks = buckets.get(entry.id),
      valid = tasks.filter(wbMachineValid);
    const snapshot = single ? r.snapshot : entry;
    const metric = entry.machineMetric ?? (single ? r.machineMetric : null);
    let ratio = metric?.value ?? entry.score ?? (single ? r.score : null);
    const binary = valid.length > 0 && valid.every((t) => typeof t.correct === 'boolean');
    if (!Number.isFinite(ratio) && binary && !entry.unassigned)
      ratio = valid.filter((t) => t.correct).length / valid.length;
    const total = Math.max(
      tasks.length,
      metric?.counts?.total || 0,
      entry.sampleIds?.length || 0,
      entry.total || 0,
    );
    const score = wbJudgeScore(!entry.unassigned && valid.length ? ratio : null);
    const saved = snapshot?.benchmarkConfig;
    const judgeType = benchJudgeType(saved || benchById(entry.id));
    return {
      id: entry.id,
      name: entry.unassigned ? '未关联评测集' : saved?.[1] || wbReportBench(entry.id),
      entry,
      tasks,
      valid,
      total,
      snapshot,
      metric,
      score,
      judgeType,
      indicator:
        metric?.display?.label ||
        metric?.metric_id ||
        entry.metricLabel ||
        (single && r.original?.metricLabel) ||
        (binary ? '正确率' : '—'),
    };
  });
}
function wbActiveScope(scopes) {
  return (
    scopes.find((s) => s.id === view.analysis?.bench) ||
    scopes.find((s) => s.score.value != null) ||
    scopes.find((s) => s.valid.length) ||
    scopes[0]
  );
}
function wbAnalysisState(bench) {
  return { bench, mode: 'bench', all: false, query: '' };
}
function wbResultView(mode) {
  if (!['bench', 'sample'].includes(mode) || view.analysis.mode === mode) return;
  view.analysis.mode = mode;
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbChooseScope(bench) {
  const { mode, query } = view.analysis;
  view.analysis = { ...wbAnalysisState(bench || view.analysis.bench), mode, all: !bench, query };
  renderApp();
}
function wbResetSamples() {
  const { bench, all } = view.analysis;
  view.analysis = { ...wbAnalysisState(bench), mode: 'sample', all };
  renderApp();
}
function wbDrillSamples(bench) {
  view.analysis = { ...wbAnalysisState(bench), mode: 'sample' };
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbSampleScope(scopes) {
  if (!view.analysis.all || scopes.length < 2) return wbActiveScope(scopes);
  const tasks = scopes.flatMap((s) => s.tasks),
    names = new Map();
  for (const s of scopes) for (const t of s.tasks) names.set(t.taskKey, s);
  return { name: '全部评测集', tasks, valid: tasks.filter(wbMachineValid), names };
}
// One selection per task. All aligned cells share the same ordered set of benchmark lines.
function wbBenchLines(id, entries, read = (x) => x.name, showMore = true) {
  if (!entries.length) return '—';
  const expanded = view.expandedBenches?.includes(id),
    limit = 3;
  const items = (expanded ? entries : entries.slice(0, limit)).map(read);
  const more =
    entries.length > limit &&
    (showMore
      ? UI.link(
          expanded ? '收起' : `展开其余 ${entries.length - limit} 个`,
          `wbToggleBenches(${JSON.stringify(id)})`,
        )
      : true);
  return { type: 'benchLines', items, more };
}
function wbToggleBenches(id) {
  const ids = new Set(view.expandedBenches);
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  view.expandedBenches = [...ids];
  document.getElementById('pageBody').innerHTML = wbRenderList(wbList(view.module));
}
function wbBenchNames(r) {
  return wbBenchLines(
    r.id,
    wbRunBenches(r).map((id) => ({ name: wbReportBench(id) })),
  );
}
const WB_SCORE_STATES = {
  pending: ['未完成', 'neutral'],
  partial: ['部分完成', 'primary'],
  complete: ['已完成', 'success'],
};
function wbCoverageKey(done, total, allowPartial = false) {
  if (!total) return null;
  if (done === total) return 'complete';
  return allowPartial && done > 0 ? 'partial' : 'pending';
}
function wbReportList() {
  const assignments = new Map(wbPanelRows().map((row) => [JSON.stringify([row.run.id, row.key]), row]));
  const rows = wbResultRuns()
    .map((r) => {
      const ledger = wbActiveBatch(r);
      const scopes = wbBenchScopes(r).map((s) => {
        const keys = s.tasks.map((t) => t.taskKey),
          human = wbBatchProgress(ledger, keys);
        const pairs = keys.map((key) => assignments.get(JSON.stringify([r.id, key]))).filter(Boolean);
        const submitted = pairs.reduce((n, row) => n + row.submitted.length, 0);
        const expected = pairs.reduce((n, row) => n + row.expected, 0);
        return {
          ...s,
          human,
          submitted: expected ? submitted : human.valid,
          expected: expected || (human.valid ? human.total : 0),
        };
      });
      return { ...r, updated: wbReportUpdated(r, [ledger]), scopes };
    })
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
  const names = new Map(rows.flatMap((r) => r.scopes.map((s) => [s.id, s.name])));
  const benchmarks = [...names];
  const bench = names.has(view.resultBench) ? view.resultBench : '';
  for (const r of rows) {
    r.lines = r.scopes.filter((s) => !bench || s.id === bench);
    const sum = (read) => r.lines.reduce((n, s) => n + read(s), 0);
    r.total = sum((s) => s.total);
    r.valid = sum((s) => s.valid.length);
    r.reviewed = sum((s) => s.human.valid);
    r.returned = sum((s) => s.human.total);
    r.submitted = sum((s) => s.submitted);
    r.expected = sum((s) => s.expected);
    r.judgeStatus = wbCoverageKey(r.valid, r.total);
    r.expertStatus = wbCoverageKey(r.submitted, r.expected, true);
  }
  const filters = [];
  if (benchmarks.length > 1)
    filters.push([
      'resultBench',
      '评测集',
      [['', '全部评测集'], ...benchmarks],
      (r, v) => r.lines.some((s) => s.id === v),
    ]);
  for (const [filter, field, label] of [
    ['resultJudge', 'judgeStatus', '裁判评分'],
    ['resultReview', 'expertStatus', '专家评分'],
  ]) {
    const states = new Set(rows.filter((r) => r.lines.length).map((r) => r[field]));
    const keys = field === 'expertStatus' ? ['pending', 'partial', 'complete'] : ['pending', 'complete'];
    const items = keys.map((key) => [key, WB_SCORE_STATES[key][0]]);
    if (states.size > 1 || view[filter])
      filters.push([filter, label, [['', `全部${label}`], ...items], (r, v) => r[field] === v]);
  }
  const { col, link, actions } = UI;
  const scoreCell = (status) => (status ? UI.status(...WB_SCORE_STATES[status]) : '—');
  const open = (r) => `wbOpenResult(${JSON.stringify(r.id)},'machine',${JSON.stringify(bench || null)})`;
  return {
    label: '评测结果',
    flexMin: 126,
    rows,
    search: ['resultSearch', '搜索名称、ID 或被测对象', (r) => [r.name, r.id, wbRunId(r), wbRunTarget(r)]],
    filters,
    columns: [
      { ...UI.titleCol('任务名称', (r) => link(r.name, open(r))), maxWidth: 375 },
      col('被测对象', wbRunTarget, [96, 150]),
      col('评测集', (r) => r.lines.length, [62, 96]),
      col('题目', (r) => r.total, [52, 100]),
      col('裁判评分', (r) => scoreCell(r.judgeStatus), [96, 132]),
      col('专家评分', (r) => scoreCell(r.expertStatus), [96, 132]),
      col('更新时间', (r) => wbDate(r.updated), [138, 166], 'date'),
      actions((r) => [link('详情', open(r))], [64, 80]),
    ],
    empty: {
      title: '暂无匹配的评测结果',
      desc: rows.length ? '请调整搜索词或筛选条件。' : '任务完成后，评测结果会显示在这里。',
    },
  };
}

function wbResultOverview(r, scopes) {
  const updated = wbReportUpdated(r, wbBatches(r));
  const fields = [
    ['被测对象', wbRunTarget(r)],
    ['评测集', scopes.map((s) => s.name).join('、'), true],
    ['题目', String(scopes.reduce((n, s) => n + s.total, 0))],
    ['更新时间', updated ? wbDate(updated) : '—'],
  ];
  return `<section class="m3-card wb-report-facts" aria-label="结果总览">${UI.facts(fields)}</section>`;
}
function wbJudgeModels(config) {
  const params = config.benchmarkParams || {};
  const models = [config.judgeModel, params.judge_model, params.fact_judge_model, params.visual_judge_model]
    .map((m) => (typeof m === 'string' ? m : m?.id))
    .filter((m) => m && m !== '[REDACTED]');
  return [...new Set(models)];
}
function wbScopeJudge(s) {
  if (!s) return '—';
  return wbJudgeModels({ ...s.snapshot, ...s.entry }).join('、') || s.judgeType || '—';
}
function wbScopeMeta(s, matches = s.total) {
  const judge = s.judgeType === '无需' ? '' : wbScopeJudge(s);
  const count = `共 ${s.total} 题` + (matches === s.total ? '' : `（匹配 ${matches} 题）`);
  return `<span class="wb-scope-meta"><span>${esc(count)}</span>${judge && judge !== '—' ? `<span>裁判：${esc(judge)}</span>` : ''}</span>`;
}
function wbScopeHeading(s) {
  const meta = wbScopeMeta(s);
  const samples = s.tasks.length ? wbBtn('查看题目', `wbDrillSamples(${JSON.stringify(s.id)})`) : '';
  return `<header class="wb-scope-heading"><h3>${esc(s.name)}</h3>${meta}${samples}</header>`;
}
function wbScopeStats(s, b, human = false) {
  const binary = s.valid.length
    ? s.valid.every((t) => typeof t.correct === 'boolean' && !Number.isFinite(t.machineMetrics?.score))
    : s.id === 'browsecomp';
  const score = human ? wbHumanSummary(s, b).main : s.score.main;
  const unit = score === '—' ? '' : binary ? '%' : ' / 100';
  return `<div class="wb-bench-kpi"><span>${human ? '专家' : '裁判'}评分</span><strong>${esc(score)}<small>${unit}</small></strong></div>`;
}
