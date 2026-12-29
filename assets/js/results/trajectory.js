function wbText(value) {
  return value == null || value === ''
    ? '未提供'
    : typeof value === 'string'
      ? value
      : JSON.stringify(value, null, 2);
}
// The parent stays mounted in view state so a sample round trip keeps filters and selection.
function wbOpenTask(runId, taskKey, fromGrid = false) {
  const run = wbRun(runId);
  if (!run?.tasks.some((t) => t.taskKey === taskKey)) return UI.snackbar('找不到该题目');
  if (view.runId !== runId || !['runs', 'results'].includes(view.module)) {
    wbOpenRun(runId);
    if (view.module !== 'runs' || view.runId !== runId) return;
  }
  UI.closeSheet();
  const scopes = view.module === 'results' ? wbBenchScopes(run) : null;
  const scope = scopes && (fromGrid ? wbActiveScope(scopes) : wbSampleScope(scopes));
  const table = scope && document.querySelector?.('#wbScoreRows .m3-table-wrap');
  const rows = !scope ? wbTaskSamples(run) : fromGrid ? scope.tasks : wbScoreTasks(run, scope);
  const visible = scope?.names
    ? rows.filter((t) => !view.analysis.collapsed?.includes(scope.names.get(t.taskKey).id))
    : rows;
  view.samplePage = {
    taskKey,
    tableTop: table?.scrollTop || 0,
    tableLeft: table?.scrollLeft || 0,
    keys: visible.some((t) => t.taskKey === taskKey) ? visible.map((t) => t.taskKey) : [taskKey],
    kind: view.module === 'results' ? 'score' : 'trace',
    index: 0,
    scroll: document.getElementById('pageCanvas').scrollTop,
  };
  wbShowSample();
}
function wbShowSample() {
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
  wbRevealStep();
}
function wbTaskTrace() {
  return view.module === 'runs' && view.samplePage?.kind === 'trace';
}
function wbSwitchSample() {
  if (view.module !== 'runs') return;
  const p = view.samplePage;
  if (!p || (p.kind === 'trace' && !wbHasReport(wbRun(view.runId)))) return;
  p.kind = p.kind === 'trace' ? 'score' : 'trace';
  wbShowSample();
}
function wbTaskClose() {
  const page = view.samplePage;
  view.samplePage = null;
  renderApp();
  document.getElementById('pageCanvas').scrollTop = page?.scroll || 0;
  const table = page?.kind === 'score' && document.querySelector?.('#wbScoreRows .m3-table-wrap');
  if (!table) return;
  table.scrollLeft = page.tableLeft || 0;
  table.scrollTop = page.tableTop || 0;
  const row = table.querySelectorAll('tbody tr')[page.keys.indexOf(page.taskKey)];
  if (!row) return;
  const rect = row.getBoundingClientRect(),
    bounds = table.getBoundingClientRect();
  const top = table.querySelector('thead').getBoundingClientRect().bottom;
  if (rect.top < top) table.scrollTop += rect.top - top;
  else if (rect.bottom > bounds.bottom) table.scrollTop += rect.bottom - bounds.bottom;
  row.querySelector('.col-actions button')?.focus({ preventScroll: true });
}
const WB_QUESTION_DETAIL = '题目详情';
function wbSampleShell(r, crumbs) {
  const p = view.samplePage,
    t = r.tasks.find((t) => t.taskKey === p.taskKey),
    trace = wbTaskTrace();
  const bench = !trace && t && (wbTaskBench(t) || r.benchmark);
  const title = trace ? WB_QUESTION_DETAIL : (bench ? wbReportBench(bench) + ' · ' : '') + '题目评分';
  crumbs[crumbs.length - 1].action = 'wbTaskClose()';
  document.getElementById('topBreadcrumb').innerHTML = UI.breadcrumb([...crumbs, { label: title }]);
  const toggle =
    view.module === 'runs' && t && (!trace || wbHasReport(r))
      ? wbBtn(trace ? '查看结果' : WB_QUESTION_DETAIL, 'wbSwitchSample()', true)
      : '';
  document.getElementById('pageHeader').innerHTML = UI.pageHeader({
    title,
    back: 'wbTaskClose()',
    backLabel: view.module === 'runs' ? '返回评测任务详情' : '返回评测结果详情',
    actions: toggle,
  });
}
function wbTraceTime(steps) {
  if (!steps?.length) return '';
  const parse = (v) =>
    Date.parse(
      String(v || '')
        .replace(' ', 'T')
        .replace(/(\.\d{3})\d+/, '$1'),
    );
  const ms = parse(steps[steps.length - 1].finished_at) - parse(steps[0].started_at);
  if (!Number.isFinite(ms) || ms < 0) return '';
  if (ms >= 60000) return `${Math.floor(ms / 60000)} 分 ${Math.floor(ms / 1000) % 60} 秒`;
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(2)} 秒`;
}
function wbBlock(text) {
  return `<pre class="wb-trace-text">${esc(wbText(text))}</pre>`;
}
function wbQuestionText(t) {
  return wbText([t.prompt, t.businessTask, t.question, t.instruction, t.input].find(wbBusinessHas) ?? '—');
}
function wbStepData(s) {
  const list = (v) => (v == null || v === '' ? [] : [].concat(v));
  const assistant = s.assistant ?? s.assistant_content;
  const calls = list(s.action ?? assistant?.tool_calls).map((a) => a?.function || a);
  const observations = list(s.obs ?? s.observation);
  const text = typeof assistant === 'object' ? assistant?.content : assistant;
  const names = [...new Set(calls.map((a) => a?.name).filter(Boolean))];
  const label =
    s.stageLabel ||
    names.join('、') ||
    (observations.length ? '工具返回' : text ? '模型输出' : s.type || s.role || '执行记录');
  return { calls, observations, text, label, names };
}
function wbToolOutput(obs) {
  let data = obs?.content ?? obs;
  if (Array.isArray(data) && data.length && data.every((x) => typeof x?.text === 'string'))
    data = data.map((x) => x.text).join('\n');
  if (typeof data === 'string' && /^[\s]*[\[{]/.test(data)) {
    try {
      return JSON.parse(data);
    } catch {
      /* Keep incomplete tool output readable. */
    }
  }
  return data;
}

function wbStepDetail(t, index) {
  const steps = t.steps;
  const step = steps[index],
    { calls, observations, text } = wbStepData(step);
  const section = (title, v) => `<section><h4>${esc(title)}</h4>${wbBlock(v)}</section>`;
  const pager = wbArrowPager(
    index + 1,
    steps.length,
    '切换步骤',
    '上一步',
    '下一步',
    (delta) => `wbPickStep(${index + delta})`,
  );
  const answer = index === steps.length - 1 && t.finalAnswer ? wbText(t.finalAnswer) : '';
  const same = answer && wbText(text || '').trim() === answer.trim();
  const content = [
    !step.stageLabel && text && !same && section('模型输出', text),
    ...calls.map((a, i) => section(`工具调用 ${i + 1} · ${a?.name || '未命名'}`, a?.arguments ?? a)),
    ...observations.map((o, i) =>
      section(
        step.stageLabel || `返回内容 ${i + 1}${o?.name || o?.toolName ? ' · ' + (o.name || o.toolName) : ''}`,
        wbToolOutput(o),
      ),
    ),
    answer && section('最终回答', answer),
  ]
    .filter(Boolean)
    .join('');
  return `<header class="wb-business-heading"><h3>步骤明细</h3>${pager}</header>
    ${content || '<p class="muted">该步骤未记录调用或输出。</p>'}`;
}
function wbRevealStep() {
  if (!wbTaskTrace()) return;
  const nav = document.getElementById('wbTraceNav'),
    active = nav?.querySelector?.('[aria-current="step"]');
  if (active) nav.scrollTop = active.offsetTop - (nav.clientHeight - active.offsetHeight) / 2;
}
function wbPickStep(index) {
  const p = view.samplePage;
  if (!wbTaskTrace() || (p.material && p.material !== 'trace') || !Number.isInteger(index)) return;
  const t = wbRun(view.runId)?.tasks.find((t) => t.taskKey === p.taskKey);
  if (!t?.steps?.[index]) return;
  p.index = index;
  const nav = document.getElementById('wbTraceNav');
  nav
    .querySelectorAll('button')
    .forEach((btn, i) =>
      i === index ? btn.setAttribute('aria-current', 'step') : btn.removeAttribute('aria-current'),
    );
  const detail = document.getElementById('wbStepDetail');
  detail.innerHTML = wbStepDetail(t, index);
  detail.scrollTop = 0;
  wbRevealStep();
}
function wbTraceTags(step) {
  const { names, label, observations, text } = wbStepData(step);
  const tag = (kind, name) =>
    `<strong class="wb-trace-tag" data-tool="${kind}" title="${esc(name)}">${esc(name)}</strong>`;
  const tags = names.length
    ? names.map((name) => tag(wbToolKind(name), name)).join('')
    : tag(observations.length ? 'result' : text ? 'answer' : 'record', label);
  return `<span class="wb-trace-tags">${tags}</span>`;
}
function wbTraceTab(key) {
  if (!wbTaskTrace() || !['trace', 'output', 'golden'].includes(key)) return;
  view.samplePage.material = key;
  wbShowSample();
  document.querySelector?.('.wb-trace-tabs [aria-selected=true]')?.focus({ preventScroll: true });
}
function wbTrajectory(t, index) {
  const active = view.samplePage?.material || 'trace';
  const materials = { trace: '执行轨迹', output: '评审材料', golden: '参考答案' };
  const tabs = UI.tabs({
    label: '题目材料',
    items: Object.entries(materials),
    active,
    panel: 'wbTraceMaterial',
    onSelect: (v) => `wbTraceTab('${v}')`,
  });
  let panel;
  if (active === 'trace') panel = wbTraceSteps(t, index);
  else if (active === 'output') panel = wbConversation(t, t.humanRubric);
  else {
    const golden = wbGoldenAnswer(t);
    const answer = wbBusinessHas(golden)
      ? wbAnswerContent({ finalAnswer: golden })
      : '<p class="muted">该题目未提供参考答案</p>';
    panel = `<article class="wb-business-materials wb-chat-answer" aria-label="参考答案" tabindex="0">${answer}</article>`;
  }
  return `<div class="wb-sample-page wb-trace-layout">
    <div class="wb-trace-tabs">${tabs}</div>
    <div id="wbTraceMaterial" role="tabpanel" aria-label="${materials[active]}" class="wb-trace-material${active === 'trace' ? ' m3-card no-pad wb-trace-steps' : ''}">${panel}</div>
  </div>`;
}
function wbTraceSteps(t, index) {
  const steps = Array.isArray(t.steps) ? t.steps : [];
  const issues = [].concat(
    t.issues || [],
    (t.badcaseFlags || []).filter((flag) => flag !== '评分失败' || !wbMachineValid(t)),
  );
  if (wbExecutionAnomaly(t)) issues.unshift(wbExecutionLabel(t));
  if (wbSampleState(t).key === 'scoreError' && !issues.includes('评分失败')) issues.unshift('评分失败');
  if (t.scoreError || t.scoringError) issues.push(t.scoreError || t.scoringError);
  const issueHtml = issues.length
    ? `<section class="wb-trace-issues"><strong>异常记录</strong>${issues.map(wbBlock).join('')}</section>`
    : '';
  const { key } = wbSampleGroup(t);
  const ended = ['complete', 'failed', 'unknown'].includes(key);
  const start = steps[0]?.started_at,
    end = ended ? steps.at(-1)?.finished_at : null;
  const stamp = (value) => {
    const date = new Date(
      String(value || '')
        .replace(' ', 'T')
        .replace(/(\.\d{3})\d+/, '$1'),
    );
    if (!Number.isFinite(date.getTime())) return '—';
    return date.toLocaleString('sv-SE', { hour12: false });
  };
  const info = `<section class="wb-trace-info"><h3>执行信息</h3>
    <dl class="m3-facts"><div><dt>步骤</dt><dd>${steps.length}</dd></div>
      <div><dt>开始时间</dt><dd>${stamp(start)}</dd></div><div><dt>完成时间</dt><dd>${stamp(end)}</dd></div>
      <div><dt>耗时</dt><dd>${esc((end && wbTraceTime(steps)) || '—')}</dd></div></dl></section>`;
  const nav = steps
    .map(
      (s, i) =>
        `<button type="button" onclick="wbPickStep(${i})" ${index === i ? 'aria-current="step"' : ''}><span>${String(i + 1).padStart(2, '0')}</span>${wbTraceTags(s)}<small>${esc(wbTraceTime([s]))}</small></button>`,
    )
    .join('');
  const detail = steps.length
    ? wbStepDetail(t, index)
    : UI.empty({ title: '暂无可用轨迹', desc: '此题目没有记录具体执行步骤。' });
  return `<aside class="wb-trace-side">${info}${steps.length ? `<nav id="wbTraceNav" aria-label="轨迹步骤">${nav}</nav>` : ''}</aside>
    <div class="wb-trace-main">${issueHtml}<div id="wbStepDetail" aria-live="polite">${detail}</div></div>`;
}
