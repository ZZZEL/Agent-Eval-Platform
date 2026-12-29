// Use the same dimension definitions for individual questions and benchmark aggregates.
function wbDimensionFields(rubric, weighted) {
  if (!rubric?.dimensions?.length) return [];
  if (weighted)
    return wbCriteriaGroups(rubric).map(([group]) => ({
      id: 'group:' + group,
      label: group || '其他',
      group: true,
      groupKey: group,
      read(t) {
        if (!wbCriteriaComplete(t)) return null;
        const dims = t.humanRubric.dimensions.filter((d) => d.group === group);
        return dims.length ? wbCriteriaScore(dims, (d) => t.machineItems[d.id].earned) : null;
      },
    }));
  return rubric.dimensions
    .filter((d) => !d.overall)
    .map((d) => ({
      ...d,
      read(t) {
        const n = t.machineMetrics?.[d.id];
        return wbMachineValid(t) && Number.isFinite(n) && n >= 0 && n <= 1
          ? { earned: n, max: 1, label: wbJudgeScore(n).main }
          : null;
      },
    }));
}
function wbDimensionList(s) {
  const first = s.valid[0]?.humanRubric;
  if (
    !first?.dimensions?.length ||
    !s.valid.every((t) => t.humanRubric?.id === first.id && t.humanRubric.version === first.version)
  )
    return [];
  return wbDimensionFields(first, s.valid.every(wbCriteriaComplete)).flatMap((d) => {
    const scores = s.valid.map(d.read).filter(Boolean);
    if (!scores.length) return [];
    const earned = scores.reduce((sum, v) => sum + v.earned, 0),
      max = scores.reduce((sum, v) => sum + v.max, 0);
    const ratio = max ? earned / max : 0;
    const display = d.group ? (max ? `${earned} / ${max}` : `${earned} 分`) : wbJudgeScore(ratio).main;
    return [{ ...d, ratio, display, count: scores.length }];
  });
}
// Only compare scores that share the complete definition saved for this sample.
function wbAlignedRubrics(human, rubric) {
  return (
    !!human &&
    !!rubric &&
    human.id === rubric.id &&
    human.version === rubric.version &&
    human.contentType === rubric.contentType &&
    JSON.stringify(human.dimensions) === JSON.stringify(rubric.dimensions)
  );
}
function wbHumanDimension(b, t, d) {
  const key = t.taskKey;
  if (!b || wbHumanSampleStatus(b, key) !== 'reviewed') return null;
  const schema = wbRubric(b, key),
    ratings = b.reviews[key].ratings;
  if (!wbAlignedRubrics(schema, t.humanRubric)) return null;
  if (d.group) {
    const items = schema.dimensions.filter((x) => x.group === d.groupKey);
    if (!items.length || !items.every((x) => Number.isFinite(x.weight))) return null;
    return wbCriteriaScore(items, (x) => ratings[x.id].value * x.weight);
  }
  const field = schema.dimensions.find((x) => x.id === d.id);
  return field?.type === 'number' && field.min === 0 ? { earned: ratings[d.id].value / 100, max: 1 } : null;
}
function wbDimensionChart(s, dims, b) {
  if (!dims.length) return '';
  const rows = dims
    .map((d) => {
      const values = s.tasks.map((t) => wbHumanDimension(b, t, d)).filter(Boolean);
      const earned = values.reduce((n, x) => n + x.earned, 0),
        max = values.reduce((n, x) => n + x.max, 0);
      const label = !values.length
        ? '—'
        : d.group
          ? max
            ? `${earned} / ${max}`
            : `${earned} 分`
          : wbJudgeScore(earned / max).main;
      const bar = (v) =>
        Number.isFinite(v)
          ? UI.bar(Math.max(0, Math.min(1, v)))
          : '<span class="m3-bar" aria-hidden="true"></span>';
      return `<div><span>${esc(d.label)}</span>
      <strong>${esc(d.display)}</strong><strong>${esc(label)}</strong>
      <span class="wb-dual-bars" aria-hidden="true">${bar(d.ratio)}${bar(max ? earned / max : null)}</span></div>`;
    })
    .join('');
  return `<section class="wb-aligned" aria-label="维度得分"><header><b>${dims[0].group ? '评分项分组' : '评分维度'}</b><span>裁判评分</span><span>专家评分</span><span>得分对比</span></header>${rows}</section>`;
}
const WB_SCORE_BANDS = [
  ['1', '0–20 分'],
  ['2', '＞20–40 分'],
  ['3', '＞40–60 分'],
  ['4', '＞60–80 分'],
  ['5', '＞80–100 分'],
];
function wbMachinePanel(r, s, dims) {
  const batch = wbActiveBatch(r);
  const chart = wbDimensionChart(s, dims, batch);
  const failures = s.tasks
    .filter((t) => !wbMachineValid(t))
    .map((t) => t.scoreError || t.scoringError || wbTaskScoreState(t))
    .filter((v) => typeof v === 'string' && v !== '—');
  const empty = s.valid.length
    ? ''
    : `<p class="wb-score-note">${s.entry.unassigned ? '题目未记录所属评测集，已单独列出。' : s.tasks.length ? '该评测集没有有效评分，请在来源任务中核对执行记录。' : '未返回题目明细，请在来源任务中核对执行记录。'}${failures.length ? esc([...new Set(failures)].join('、')) : ''}</p>`;
  return `<article class="m3-card wb-bench-card" aria-label="${esc(s.name)}">${wbScopeHeading(s)}
    <div class="wb-bench-body"><section>${wbScopeStats(s, batch)}</section><section>${wbScopeStats(s, batch, true)}</section></div>
    ${empty}${chart}</article>`;
}
function wbDimensionPair(t, b, d) {
  const judge = d.read(t),
    human = wbHumanDimension(b, t, d);
  return {
    type: 'scorePair',
    machine: judge?.label ?? '—',
    human: d.group ? (human?.label ?? '—') : wbJudgeScore(human?.earned).main,
  };
}
function wbSampleBreakdown(s, b, dims) {
  if (s.names) return [];
  return dims.map((d) => UI.col(d.label, (t) => wbDimensionPair(t, b, d), d.group ? 108 : 88, 'number'));
}
function renderReportDetail() {
  const r = wbRun(view.runId);
  if (!wbHasReport(r)) return UI.empty({ title: '评测结果尚未生成', desc: '请在评测任务中查看执行进度。' });
  const scopes = wbBenchScopes(r),
    s = wbActiveScope(scopes);
  if (!view.analysis || view.analysis.bench !== s.id)
    view.analysis = { ...wbAnalysisState(s.id), all: scopes.length > 1 };
  const mode = view.analysis.mode;
  const tabs = UI.tabs({
    label: '结果视图',
    items: [
      ['bench', '评测集'],
      ['sample', '题目'],
    ],
    active: mode,
    panel: 'reportPanel',
    onSelect: (v) => `wbResultView('${v}')`,
  });
  const sample = mode === 'sample' ? wbScoreSamples(r, scopes) : null;
  const tabRow = `<div class="wb-result-tabs">${tabs}${sample ? `<div class="wb-score-tools">${sample.tools}</div>` : ''}</div>`;
  const body =
    sample?.body ?? scopes.map((scope) => wbMachinePanel(r, scope, wbDimensionList(scope))).join('');
  return `<div class="stack wb-result-detail">${wbResultOverview(r, scopes)}${tabRow}<div role="tabpanel" id="reportPanel">${body}</div></div>`;
}
function wbScoreOption(key, value) {
  if (key !== 'query') return;
  view.analysis[key] = value;
  view.analysis.collapsed = [];
  if (view.analysis.mode === 'sample') {
    const r = wbRun(view.runId),
      s = wbSampleScope(wbBenchScopes(r));
    const dims = wbSampleDims(s),
      rows = wbScoreTasks(r, s);
    document.getElementById('wbScoreRows').innerHTML = wbScoreRows(r, s, dims, rows);
  } else renderApp();
}
function wbSampleDims(s) {
  return s.names ? [] : wbDimensionList(s);
}
function wbScoreTasks(r, s) {
  const q = view.analysis.query.trim().toLowerCase();
  return s.tasks.filter(
    (t) => !q || [t.taskId, t.prompt, t.input].some((v) => v != null && wbText(v).toLowerCase().includes(q)),
  );
}
function wbDecisionRatio(decision) {
  return { acceptable: 1, revise: 0.5, reject: 0 }[decision] ?? null;
}
function wbHumanRatio(b, key) {
  if (!b || wbHumanSampleStatus(b, key) !== 'reviewed') return null;
  const rubric = wbRubric(b, key),
    dims = rubric?.dimensions,
    ratings = b.reviews[key].ratings;
  if (!dims?.length) return b.reviews[key].ratio ?? wbDecisionRatio(b.reviews[key].decision);
  const value = (d) => ratings?.[d.id]?.value;
  const overall = dims.find((d) => d.overall);
  if (overall && Number.isFinite(value(overall))) return value(overall) / 100;
  const parts = dims.filter((d) => !d.overall);
  if (parts.length && parts.every((d) => d.type === 'number' && Number.isFinite(value(d))))
    return wbMean(parts.map(value)) / 100;
  if (
    parts.length &&
    parts.every(
      (d) => d.type === 'scale' && (d.max ?? 5) === (parts[0].max ?? 5) && Number.isFinite(value(d)),
    )
  )
    return wbMean(parts.map(value)) / (parts[0].max ?? 5);
  if (['browsecomp', 'sim-browsecomp'].includes(rubric.id)) return value(dims[0]);
  if (
    dims.every(
      (d) => Number.isFinite(d.weight) && Number.isFinite(value(d)) && value(d) >= 0 && value(d) <= 1,
    )
  ) {
    const score = wbCriteriaScore(dims, (d) => d.weight * value(d));
    return score.max ? score.earned / score.max : null;
  }
  return null;
}
// 每题只计一次，专家均分已在题目层计算。零分是有效结果。
function wbHumanSummary(s, b) {
  const values = s.tasks.map((t) => wbHumanRatio(b, t.taskKey)).filter(Number.isFinite);
  const score = wbJudgeScore(values.length ? wbMean(values) : null);
  return { ...score, count: values.length, values };
}
function wbHumanTotal(s, b) {
  return wbHumanSummary(s, b).main;
}
function wbSampleHumanResult(b, key) {
  if (wbHumanSampleStatus(b, key) !== 'reviewed') return '—';
  const review = b.reviews[key],
    dims = wbRubric(b, key)?.dimensions;
  if (review.averageCount && Number.isFinite(wbHumanRatio(b, key)))
    return wbJudgeScore(wbHumanRatio(b, key)).main;
  if (!dims?.length) return WB_DECISION.options.find((o) => o.value === review.decision)?.label || '—';
  const ratio = wbHumanRatio(b, key);
  if (dims.some((d) => d.overall) || (Number.isFinite(ratio) && dims.length > 1))
    return wbJudgeScore(ratio).main;
  const value = (d) => review.ratings[d.id].value;
  if (
    dims.every(
      (d) =>
        d.type === 'choice' &&
        Number.isFinite(d.weight) &&
        Number.isFinite(value(d)) &&
        value(d) >= 0 &&
        value(d) <= 1,
    )
  )
    return wbCriteriaTotal(dims, (d) => value(d) * d.weight);
  if (review.averageCount && dims.every((d) => d.type === 'scale' && d.max === dims[0].max))
    return `${wbMean(dims.map(value)).toFixed(2)} / ${dims[0].max ?? 5}`;
  if (dims.length === 1) return wbRatingSummary(dims[0], review.ratings[dims[0].id]);
  if (dims.every((d) => d.type === 'scale' && d.max === dims[0].max))
    return `均分 ${(dims.reduce((sum, d) => sum + value(d), 0) / dims.length).toFixed(2)} / ${dims[0].max ?? 5}`;
  return `${dims.length} 项评分`;
}
function wbToggleScoreSet(button) {
  const id = button.dataset.set,
    a = view.analysis,
    collapsed = new Set(a.collapsed);
  if (collapsed.has(id)) collapsed.delete(id);
  else collapsed.add(id);
  a.collapsed = [...collapsed];
  const root = document.getElementById('wbScoreRows'),
    top = root.firstElementChild.scrollTop;
  const r = wbRun(view.runId),
    s = wbSampleScope(wbBenchScopes(r)),
    dims = wbSampleDims(s);
  root.innerHTML = wbScoreRows(r, s, dims, wbScoreTasks(r, s));
  root.firstElementChild.scrollTop = top;
  Array.from(root.querySelectorAll('.wb-set-toggle'))
    .find((el) => el.dataset.set === id)
    ?.focus({ preventScroll: true });
}
function wbScoreRows(r, s, dims, rows) {
  const a = view.analysis,
    b = wbActiveBatch(r);
  const { col, actions, link } = UI,
    runId = JSON.stringify(r.id);
  const hasText = s.tasks.some((t) => t.prompt || t.input);
  if (!s.tasks.length) return UI.empty({ title: '暂无题目明细', desc: '当前评测集没有返回题目记录。' });
  const binary = s.valid.length && s.valid.every(wbAccuracySample);
  const fields = binary ? [] : wbSampleBreakdown(s, b, dims);
  const open = (t) => `wbOpenTask(${runId},${JSON.stringify(t.taskKey)})`;
  const score = col(
    '总分',
    (t) => ({
      type: 'scorePair',
      machine: wbSampleScore(t),
      human: wbJudgeScore(wbHumanRatio(b, t.taskKey)).main,
    }),
    120,
    'number',
  );
  const counts = new Map();
  if (s.names)
    for (const t of rows) {
      const group = s.names.get(t.taskKey);
      counts.set(group, (counts.get(group) || 0) + 1);
    }
  const groupHeader = (t, prev, width) => {
    const group = s.names.get(t.taskKey);
    if (group === s.names.get(prev?.taskKey)) return '';
    const open = !a.collapsed?.includes(group.id),
      count = counts.get(group);
    const label = (open ? '折叠' : '展开') + group.name;
    return `<tr class="wb-set-row"><th colspan="${width}"><button type="button" class="wb-set-toggle" data-set="${esc(group.id)}" aria-label="${esc(label)}" aria-expanded="${open}" onclick="wbToggleScoreSet(this)">${wbIcon('chevronDown')}</button><strong>${esc(group.name)}</strong>${wbScopeMeta(group, count)}</th></tr>`;
  };
  const columns = [
    UI.questionId((t) => t.taskId, hasText ? 150 : 0),
    ...(hasText
      ? [
          col('题目内容', (t) => ({
            type: 'sampleText',
            text: wbText(t.prompt || t.input || '—'),
            action: open(t),
          })),
        ]
      : []),
    score,
    ...fields,
    actions((t) => [link('详情', open(t))], 104),
  ];
  return UI.table({
    label: '题目评分明细',
    rows,
    groupHeader: s.names ? groupHeader : null,
    skipRow: (t) => s.names && a.collapsed?.includes(s.names.get(t.taskKey).id),
    flexMin: 168,
    columns,
    empty: {
      title: '暂无匹配题目',
      desc: '请调整搜索内容或筛选条件。',
      primaryBtn: wbBtn('清除筛选', 'wbResetSamples()'),
    },
  });
}
function wbScoreSamples(r, scopes) {
  const s = wbSampleScope(scopes),
    dims = wbSampleDims(s),
    a = view.analysis;
  const filters = [];
  if (scopes.length > 1)
    filters.unshift({
      label: '选择评测集',
      selected: a.all ? '' : s.id,
      items: [['', '全部评测集'], ...scopes.map((x) => [x.id, x.name])],
      onChange: 'wbChooseScope(this.value)',
    });
  const rows = wbScoreTasks(r, s);
  const tools = UI.listToolbar({
    search: { label: '搜索题目 ID 或内容', value: a.query, onInput: "wbScoreOption('query',this.value)" },
    filters,
  });
  return {
    tools,
    body: UI.card({ noPad: true, bodyHtml: `<div id="wbScoreRows">${wbScoreRows(r, s, dims, rows)}</div>` }),
  };
}
document.addEventListener('keydown', (e) => {
  const review = wbExpertMode && wbExpert && view.businessForm;
  if (!review && (view.module !== 'results' || view.samplePage?.kind !== 'score')) return;
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.repeat)
    return;
  if (
    e.target.closest?.('input,select,textarea,[contenteditable],summary,table') ||
    document.querySelector('.m3-scrim.open,.acct-menu.open')
  )
    return;
  if (!window.getSelection()?.isCollapsed) return;
  const step = e.key === 'ArrowRight' ? 1 : -1;
  if (review) {
    if (wbWriting || e.target.closest?.('[role="radiogroup"]')) return;
    e.preventDefault();
    wbBusinessMove(step, true);
  } else if (view.samplePage.keys.length > 1) {
    e.preventDefault();
    wbStepSample(step);
  }
});
function wbStepSample(offset) {
  const p = view.samplePage,
    index = p.keys.indexOf(p.taskKey) + offset;
  if (!p.keys[index]) return;
  p.taskKey = p.keys[index];
  p.index = 0;
  wbShowSample();
}
function wbSamplePager(p) {
  if (!p?.keys || p.keys.length < 2) return '';
  return wbArrowPager(
    p.keys.indexOf(p.taskKey) + 1,
    p.keys.length,
    '题目翻页',
    '上一题',
    '下一题',
    (delta) => `wbStepSample(${delta})`,
  );
}

// Imported groundTruth may contain a rubric or scoring instructions rather than an answer.
function wbGoldenAnswer(t) {
  const explicit = [t.goldenAnswer, t.golden_answer, t.referenceAnswer, t.reference_answer].find(
    wbBusinessHas,
  );
  if (explicit !== undefined) return explicit;
  const value = t.groundTruth;
  if (
    !wbBusinessHas(value) ||
    t.machineItems ||
    value === t.businessCriteria ||
    (typeof value === 'string' && /^\s*评分要求[：:]/.test(value))
  )
    return null;
  return value;
}
function wbShowAnswer(button, golden) {
  const pane = button.closest('.wb-business-materials');
  if (button.disabled || button.getAttribute('aria-pressed') === 'true') return;
  for (const btn of pane.querySelectorAll('.wb-answer-switch button'))
    btn.setAttribute('aria-pressed', String(btn === button));
  pane.querySelector('.wb-actual').hidden = golden;
  pane.querySelector('.wb-golden').hidden = !golden;
  pane.scrollTop = 0;
}
function wbGradeScores(t, batch) {
  const key = t.taskKey,
    reviewed = batch && wbHumanSampleStatus(batch, key) === 'reviewed';
  const expert = reviewed ? wbSampleHumanResult(batch, key) : '—';
  const judge = wbMachineValid(t) ? wbTaskMachine(t) : wbSampleState(t).label;
  const expertLabel = batch?.reviews[key]?.averageCount > 1 ? '专家评分 · 均分' : '专家评分';
  const rubric = t.humanRubric;
  const weighted = rubric?.dimensions?.every((d) => Number.isFinite(d.weight));
  const fields = wbDimensionFields(rubric, weighted)
    .map((d) => ({ label: d.label, ...wbDimensionPair(t, batch, d) }))
    .filter((d) => d.machine !== '—' || d.human !== '—');
  const points =
    !fields.length &&
    wbMachineValid(t) &&
    typeof t.correct === 'boolean' &&
    !Number.isFinite(t.machineMetrics?.score)
      ? `<span class="wb-grade-points">（${esc(wbSampleScore(t))}）</span>`
      : '';
  return `<div class="wb-grade-matrix"><table aria-label="评分明细">
    <thead><tr><th scope="col">评分维度</th><th scope="col">裁判评分</th><th scope="col">${expertLabel}</th></tr>
      <tr><th scope="row">总分</th><td><strong>${esc(judge)}${points}</strong></td><td><strong>${esc(expert)}</strong></td></tr></thead>
    <tbody>${fields.map((d) => `<tr><th scope="row">${esc(d.label)}</th><td>${esc(d.machine)}</td><td>${esc(d.human)}</td></tr>`).join('')}</tbody>
  </table></div>`;
}
function wbSampleGrading(t, run) {
  const scope = wbBenchScopes(run).find((s) => s.tasks.includes(t)),
    batch = wbActiveBatch(run);
  const scores = wbGradeScores(t, batch);
  const golden = wbGoldenAnswer(t),
    available = wbBusinessHas(golden);
  const controls = `<div class="wb-answer-head"><div class="wb-answer-switch" role="group" aria-label="回答来源">
    <button type="button" aria-pressed="true" onclick="wbShowAnswer(this,false)">真实回答</button>
    <button type="button" aria-pressed="false" onclick="wbShowAnswer(this,true)" ${available ? '' : 'disabled title="该题目未提供参考答案"'}>参考答案</button>
    </div>${available ? '' : '<span>未提供参考答案</span>'}</div>`;
  const alternative = available
    ? `<article hidden class="wb-chat-answer wb-golden" aria-label="参考答案">${wbAnswerContent({ finalAnswer: golden })}</article>`
    : '';
  const info = [
    ['评测集', scope?.name || wbReportBench(wbTaskBench(t) || run.benchmark)],
    ['被测对象', wbRunTarget(run)],
    ['裁判', wbScopeJudge(scope)],
    ['题目 ID', t.taskId ?? '—'],
  ];
  return `<div class="wb-sample-page wb-grade wb-result-grade">
    ${wbConversation(t, t.humanRubric, { controls, alternative })}
    <aside class="m3-card wb-grade-header" aria-labelledby="wbGradeTitle">
      <header class="wb-grade-heading"><h2 class="m3-card-title" id="wbGradeTitle">评分详情</h2>${wbSamplePager(view.samplePage)}</header>
      <div class="wb-grade-info">${info
        .filter(([, value]) => value && value !== '—')
        .map(([name, value]) => `<span>${name} <b>${esc(value)}</b></span>`)
        .join('')}</div>
      ${scores}
    </aside>
  </div>`;
}
function renderSamplePage() {
  const p = view.samplePage,
    r = wbRun(view.runId),
    t = r?.tasks.find((t) => t.taskKey === p.taskKey);
  if (!t) return UI.empty({ title: '找不到该题目', desc: '请返回查看任务记录。' });
  if (wbTaskTrace()) return wbTrajectory(t, p.index);
  return wbSampleGrading(t, r);
}
