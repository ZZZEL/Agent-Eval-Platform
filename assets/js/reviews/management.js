function renderBusinessQueue() {
  return wbRenderList(wbList('reviews'));
}
function wbDispatchedQuestions(run) {
  return new Map(run ? wbPanelRows(run.id).map((x) => [x.key, x]) : []);
}
function wbReviewUpdate(row, d) {
  const review = row.submitted.includes(d) ? d.reviews[row.key] : null;
  return Math.max(Date.parse(d.createdAt) || 0, Date.parse(review?.updatedAt) || 0);
}
function wbReviewDate(time) {
  return time ? wbDate(new Date(time).toISOString()) : '—';
}
// Both views start with exactly the same set of effective, assigned questions.
function wbReviewQuestions() {
  const runs = new Map();
  for (const row of wbPanelRows()) {
    if (!runs.has(row.run.id)) runs.set(row.run.id, { run: row.run, rows: new Map() });
    runs.get(row.run.id).rows.set(row.key, row);
  }
  return [...runs.values()].flatMap(({ run, rows }) =>
    wbQuestionAllocation(run, { rows, assignedOnly: true }),
  );
}
function wbReviewExperts(questions) {
  const experts = new Map();
  for (const q of questions)
    for (const person of q.people) {
      const { id, name, assignment, pending } = person;
      if (!experts.has(id)) experts.set(id, { id, name, runs: new Map(), done: 0, total: 0, updated: 0 });
      const expert = experts.get(id);
      expert.runs.set(q.run.id, q.run);
      expert.total++;
      if (!pending) expert.done++;
      expert.updated = Math.max(expert.updated, wbReviewUpdate(q.row, assignment));
    }
  return [...experts.values()]
    .map((x) => ({ ...x, distribution: wbReviewCode(x.done, x.total) }))
    .sort((a, b) => b.updated - a.updated);
}
function wbReviewList() {
  const questions = wbReviewQuestions(),
    byQuestion = view.reviewTab === 'questions';
  const empty = questions.length
    ? { title: byQuestion ? '暂无匹配题目' : '暂无匹配专家', desc: '请调整搜索词或筛选条件。' }
    : { title: '暂无评审任务', desc: '在评测任务详情勾选题目并分发后，可在这里查看进度。' };
  const runs = [...new Set(questions.map((q) => q.run))];
  const benches = [...new Set(runs.flatMap((r) => wbRunBenches(r)))].map((id) => [id, wbReportBench(id)]);
  const benchKey = byQuestion ? 'detailBench' : 'reviewBench';
  const bench = benches.some(([id]) => id === view[benchKey]) ? view[benchKey] : '';
  const visible = questions.filter((q) => !bench || q.bench === bench);
  const filters = [
    [benchKey, '评测集', [['', '全部评测集'], ...benches], () => true],
    [
      byQuestion ? 'detailStatus' : 'reviewStatus',
      '评审状态',
      [
        ['', '全部状态'],
        ['pending', '未完成'],
        ['done', '已完成'],
      ],
      (row, value) => wbReviewComplete(row) === (value === 'done'),
    ],
  ];
  if (byQuestion) {
    const experts = new Map();
    for (const q of questions) for (const p of q.people) experts.set(p.id, `${p.id} · ${p.name}`);
    filters.unshift([
      'detailExpert',
      '评审专家',
      [['', '全部专家'], ...experts],
      (row, v) => row.person.id === v,
    ]);
    if (runs.length > 1)
      filters.splice(1, 0, [
        'detailRun',
        '来源任务',
        [['', '全部任务'], ...runs.map((r) => [r.id, r.name])],
        (q, v) => q.run.id === v,
      ]);
    return wbQuestionSummary(visible, filters, empty);
  }
  const { col, actions, link } = UI;
  const action = (x) => `wbRelatedQuestions(${JSON.stringify(x.id)})`;
  return wbManageTable({
    label: '专家进度',
    rows: wbReviewExperts(visible),
    empty,
    filters,
    flexMin: 148,
    search: [
      'reviewSearch',
      '搜索编号、姓名或任务',
      (x) => [x.id, x.name, ...[...x.runs.values()].flatMap((r) => [r.name, r.id, wbRunTarget(r)])],
    ],
    columns: [
      col('编号', (x) => x.id, [88, 136]),
      col('姓名', (x) => link(x.name, action(x)), [88, 168], 'name'),
      col('题目', (x) => x.total, [60, 92], 'number'),
      {
        ...col('进度', (x) => ({ type: 'progress', label: '评审进度', done: x.done, total: x.total })),
        maxWidth: 320,
      },
      col('状态', wbCompletionBadge, [94, 122]),
      col('更新时间', (x) => wbReviewDate(x.updated), [136, 196], 'date'),
      actions((x) => [link('查看题目', action(x))], 104),
    ],
  });
}
function wbQuestionSummary(questions, filters, empty) {
  const rows = questions.flatMap((q) => {
    const rubric = wbRubric(q.row.batch, q.key);
    // Dimension IDs are local to a rubric. Match visible labels, retaining repeated labels separately.
    const dimensions = new Map();
    for (const d of rubric?.dimensions || []) {
      if (d.overall) continue;
      const label = d.label || d.id;
      let name = label;
      for (let n = 2; dimensions.has(name); n++) name = `${label}（${n}）`;
      dimensions.set(name, d);
    }
    return q.people.map((person) => ({
      run: q.run,
      key: q.key,
      task: q.task,
      bench: q.bench,
      title: q.title,
      person,
      dimensions,
      hasDecision: !rubric,
      vote: person.pending ? null : wbReviewVote(q.row.batch, q.key, person.assignment),
    }));
  });
  return wbManageTable({
    label: '题目汇总',
    rows,
    filters,
    empty,
    flexMin: 184,
    search: [
      'detailSearch',
      '题目、任务或专家',
      (q) => [q.task.taskId, q.title, q.run.name, q.run.id, wbRunTarget(q.run), q.person.id, q.person.name],
    ],
    columnsForRows: wbQuestionScoreColumns,
  });
}
function wbQuestionScoreColumns(rows) {
  const labels = new Set();
  for (const row of rows) for (const name of row.dimensions.keys()) labels.add(name);
  const { col } = UI;
  return [
    UI.questionId((q) => q.task.taskId ?? q.key, 136),
    col('题目', (q) => q.title),
    col('评测集', (q) => wbReportBench(q.bench), [128, 164]),
    col('来源任务', (q) => q.run.name, [134, 192]),
    col('专家编号', (q) => q.person.id, 96, 'expert-id'),
    col('专家姓名', (q) => q.person.name, 92, 'expert-name'),
    col('状态', wbCompletionBadge, 88, 'review-status'),
    col('总分', (q) => q.vote?.points, 80, 'score'),
    ...Array.from(labels, (label) =>
      col(
        label,
        (q) => {
          const dim = q.dimensions.get(label);
          return dim && q.vote ? wbReviewDimensionScore(dim, q.vote) : null;
        },
        Math.max(80, Math.min(196, label.length * 14 + 28)),
        'rating',
      ),
    ),
    ...(rows.some((q) => q.hasDecision) ? [col('评审结论', (q) => q.vote?.score, 128, 'rating')] : []),
  ];
}

function wbReviewPageKey() {
  return view.reviewTab === 'questions' ? 'questionPage' : 'reviewPage';
}
function wbReviewTab(tab) {
  if (!['experts', 'questions'].includes(tab)) return;
  view.reviewTab = tab;
  if (tab === 'experts') Object.assign(view, { detailExpert: '', detailRun: '', questionPage: 1 });
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
  document.querySelector?.('.wb-review-tabs [aria-selected=true]')?.focus?.({ preventScroll: true });
}
function wbSetQuestionScope(scope, bench = '') {
  Object.assign(view, {
    detailExpert: scope?.expertId || '',
    detailRun: scope?.runId || '',
    questionPage: 1,
    detailSearch: '',
    detailStatus: '',
    detailBench: bench,
  });
  wbReviewTab('questions');
}
function wbRelatedQuestions(id) {
  const person = wbReviewList().rows.find((x) => x.id === id);
  if (person) wbSetQuestionScope({ expertId: id }, view.reviewBench);
}
function wbReviewPage(page) {
  view[wbReviewPageKey()] = page;
  document.getElementById('pageBody').innerHTML = renderBusinessQueue();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbManageTable(spec) {
  return {
    ...spec,
    render(rows) {
      const size = WB_TABLE_PAGE_SIZE,
        pages = Math.max(1, Math.ceil(rows.length / size)),
        page = Math.max(1, Math.min(view[wbReviewPageKey()] || 1, pages));
      const pager = wbTablePager(page, pages, spec.label, (n) => `wbReviewPage(${n})`, rows.length);
      const content = wbRenderList({
        ...spec,
        columns: this.columns,
        rows: rows.slice((page - 1) * size, page * size),
      });
      return `<div class="stack" id="wbManagement" role="tabpanel" aria-label="${spec.label}">${content}${pager}</div>`;
    },
  };
}
function wbReviewControls(list) {
  const tabs = UI.tabs({
    label: '评审视图',
    items: [
      ['experts', '专家进度'],
      ['questions', '题目汇总'],
    ],
    active: view.reviewTab || 'experts',
    panel: 'wbManagement',
    onSelect: (v) => `wbReviewTab('${v}')`,
  });
  return `<div class="wb-review-tabs">${tabs}${wbHeaderToolbar(list, '')}</div>`;
}
