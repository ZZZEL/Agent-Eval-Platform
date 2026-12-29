const WB_INBOX_LABELS = { pending: '待评审', reviewed: '已提交' };
function wbInboxStatus(q) {
  return q?.done ? 'reviewed' : q?.edit?.ready ? 'ready' : 'pending';
}
// Working scores live only on the current workspace rows. Never serialize them into job summaries.
function wbClearReviewEdits() {
  wbCancelAdvance();
  for (const q of wbInboxRows) delete q.edit;
  view.businessForm = null;
  const submit = document.getElementById('wbConfirmSubmit');
  if (submit) submit.onclick = null;
}
function wbReviewReady(rubric, form) {
  return rubric
    ? rubric.dimensions.every((d) => wbRubricValid(d, form.ratings?.[d.id]))
    : wbRatingValid(WB_DECISION, form.decision);
}
function wbReviewLocked() {
  const batch = wbCurrentBatch();
  return (
    wbWriting ||
    !batch ||
    !view.businessForm ||
    wbHumanSampleStatus(batch, view.businessCase.key) === 'reviewed'
  );
}
function wbReviewQueue() {
  return wbInboxRows.filter((q) => !q.done);
}
function wbQueueIndex(queue) {
  return queue.indexOf(wbInboxRows[wbInboxIndex()]);
}
let wbAdvanceTimer;
function wbCancelAdvance() {
  if (wbAdvanceTimer != null) clearTimeout(wbAdvanceTimer);
  wbAdvanceTimer = null;
}
function wbScheduleAdvance(q, numeric) {
  // A new digit restarts the pause. Revisiting a completed question never starts it.
  wbAdvanceTimer = setTimeout(
    () => {
      wbAdvanceTimer = null;
      if (document.hidden || wbInboxRows[wbInboxIndex()] !== q || !q.edit?.ready || wbReviewLocked()) return;
      const queue = wbReviewQueue(),
        index = queue.indexOf(q);
      const next = queue.findIndex((row, i) => i > index && !row.edit?.ready);
      if (index >= 0 && next >= 0) return wbPickInbox(next);
    },
    numeric ? 1200 : 450,
  );
}
function wbQuestionStatus(ready) {
  return ready ? { state: 'ready', label: '已完成' } : { state: 'pending', label: '未完成' };
}
function wbCompletionIcon() {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m7.5 12 3 3 6-6" stroke="white" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
let wbGridExpanded = false;
function wbToggleQuestionGrid(button) {
  wbGridExpanded = !wbGridExpanded;
  button.setAttribute('aria-expanded', String(wbGridExpanded));
  button.setAttribute('aria-label', wbGridExpanded ? '收起题号列表' : '展开题号列表');
  document.getElementById('wbGridFold').inert = !wbGridExpanded;
  if (wbGridExpanded) wbRevealQuestion();
}
function wbQuestionGrid(queue, index) {
  const buttons = queue.map((row, i) => {
    const status = wbQuestionStatus(row.edit?.ready);
    return `<button type="button" data-state="${status.state}" aria-label="第 ${i + 1} 题，${status.label}"
      ${i === index ? 'aria-current="step"' : ''} onclick="wbPickInbox(${i},true)">${i + 1}</button>`;
  });
  return `<nav class="wb-question-grid" id="wbQuestionGrid" aria-label="题号导航" onfocusin="wbCancelAdvance()">${buttons.join('')}</nav>`;
}
function wbRevealQuestion() {
  const grid = document.getElementById('wbQuestionGrid');
  const current = grid?.querySelector?.('[aria-current]');
  if (!current || grid.scrollHeight <= grid.clientHeight) return;
  const delta = current.getBoundingClientRect().top - grid.getBoundingClientRect().top;
  if (delta < 0 || delta + current.offsetHeight > grid.clientHeight)
    grid.scrollTop += delta + (current.offsetHeight - grid.clientHeight) / 2;
}
function wbQuestionPager(index, total) {
  return `<form class="wb-business-pager wb-review-pager" id="wbQuestionPager" tabindex="-1" onfocusin="wbCancelAdvance()" aria-label="题目翻页" onsubmit="event.preventDefault();wbJumpQuestion(this.elements.page)">
    ${wbPagerArrow(-1, '上一题', 'wbBusinessMove(-1,true)', index <= 0, 'wbPrevQuestion')}
    <input name="page" aria-label="当前题号" aria-describedby="wbPageTotal" inputmode="numeric" enterkeyhint="go" autocomplete="off"
      value="${index + 1}" style="--digits:${String(total).length}" title="输入题号后按回车跳转"
      onfocus="this.select()" onblur="this.value=this.defaultValue" onkeydown="if(event.key==='Escape')this.blur()">
    <span id="wbPageTotal" aria-live="polite">/ ${total}</span>
    ${wbPagerArrow(1, '下一题', 'wbBusinessMove(1,true)', index >= total - 1, 'wbNextQuestion')}
  </form>`;
}
function wbJumpQuestion(input) {
  const queue = wbReviewQueue(),
    value = input.value.trim(),
    page = Number(value);
  if (!/^[0-9]+$/.test(value) || page < 1 || page > queue.length) {
    input.value = input.defaultValue;
    input.select();
    UI.snackbar(`请输入 1 至 ${queue.length} 之间的题号`);
    return;
  }
  input.blur();
  return wbPickInbox(page - 1, true);
}

function wbBusinessDirty() {
  return wbInboxRows.some((q) => !q.done && q.edit);
}
function wbBusinessCanLeave() {
  wbCancelAdvance();
  const count = wbInboxRows.filter((q) => !q.done && q.edit).length;
  return !count || confirm(`还有 ${count} 道题的评分未提交。离开工作台会清空这些评分，确定离开？`);
}
function wbShowBusiness(runId, key) {
  if (!wbExpertMode || wbExpert?.runId !== runId || !wbExpert.keys.includes(key)) return;
  const r = wbRun(runId),
    t = r?.tasks.find((t) => t.taskKey === key);
  if (!r || r.status !== '已完成' || !t) return UI.snackbar('任务完成后才能发起专家评审');
  const b = wbActiveBatch(r);
  if (!b || !b.sampleKeys.includes(key)) return UI.snackbar('暂无可评题目');
  view.samplePage = null;
  UI.closeSheet();
  view.businessCase = { runId, key, batchId: b.id };
  wbLoadReviewForm(b, key);
  view.module = 'reviews';
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbCurrentBatch() {
  return (state.humanBatches || []).find((b) => b.id === view.businessCase?.batchId);
}
function wbReturnReport() {
  const target = view.reportReturn || { module: 'results', runId: null };
  UI.closeSheet();
  const { scrollTop = 0, ...origin } = target;
  Object.assign(view, origin);
  renderApp();
  document.getElementById('pageCanvas').scrollTop = scrollTop;
}

function wbSubmittedDetail(task, run, batch) {
  const key = task.taskKey,
    rubric = wbRubric(batch, key),
    review = batch.reviews[key];
  const vote = wbReviewVote(batch, key, { reviews: batch.reviews });
  const info = [
    ['来源任务', run.name],
    ['评测集', wbReportBench(wbTaskBench(task) || run.benchmark)],
    ['题目 ID', task.taskId ?? key],
    ['提交时间', review.updatedAt && wbDate(review.updatedAt)],
  ];
  const rows = rubric
    ? rubric.dimensions.filter((d) => !d.overall).map((d) => [d.label, wbReviewDimensionScore(d, vote)])
    : [['评审结论', vote.score]];
  return `<div class="wb-sample-page wb-grade wb-submitted-detail">
    ${wbConversation(task, rubric)}
    <aside class="m3-card wb-grade-header" aria-label="我的评分">
      <div class="wb-business-heading"><h3>我的评分</h3>${UI.chip('已提交', 'success')}</div>
      <div class="wb-grade-info">${info
        .filter(([, value]) => value != null)
        .map(([label, value]) => `<span>${label}<b>${esc(value)}</b></span>`)
        .join('')}</div>
      <div class="wb-grade-matrix"><table aria-label="我的评分明细">
        <thead><tr><th scope="col">评分维度</th><th scope="col">我的评分</th></tr>
        ${vote.points === '—' ? '' : `<tr><th scope="row">总分</th><td><strong>${esc(vote.points)}</strong></td></tr>`}</thead>
        <tbody>${rows.map(([label, value]) => `<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`).join('')}</tbody>
      </table></div>
      ${wbEvaluationReference(task)}
    </aside>
  </div>`;
}
function wbReaderSwipe(reader, touches) {
  const start = reader.readerTouch,
    touch = touches.length === 1 ? touches[0] : null;
  if (!touch || !start || touch.identifier !== start.identifier) {
    reader.readerTouch = null;
    return;
  }
  const dx = start.clientX - touch.clientX,
    dy = start.clientY - touch.clientY;
  if (Math.abs(dy) < 8 || Math.abs(dy) <= Math.abs(dx)) return;
  reader.readerTouch = touch;
  wbReaderMove(reader, dy);
}
// A short answer can receive a scroll gesture without firing a scroll event.
function wbReaderMove(reader, dy) {
  if (dy > 0) wbReaderInfo(reader, false);
  else if (dy < 0 && reader.scrollTop <= 0) wbReaderInfo(reader, true);
}
function wbReaderScroll(reader) {
  // Collapsing the card can remove the last few pixels of overflow by itself.
  if (reader.scrollTop > 0) wbReaderInfo(reader, false);
  else if (reader.scrollHeight > reader.clientHeight) wbReaderInfo(reader, true);
}
function wbReaderInfo(reader, expand = false) {
  const button = reader.querySelector('.wb-reader-content>button');
  // Reopening over a scrolled answer must keep the reading position.
  if (expand) button.closest('.wb-reader-toggle').toggleAttribute('data-floating', reader.scrollTop > 0);
  if ((button.getAttribute('aria-expanded') === 'true') === expand) return;
  button.setAttribute('aria-expanded', String(expand));
  reader.querySelector('.wb-reader-info').setAttribute('aria-hidden', String(!expand));
}
function wbBusinessLayout({ task, run, rubric, inputs }) {
  const queue = wbReviewQueue(),
    index = wbQueueIndex(queue);
  const benchmark = wbReportBench(wbTaskBench(task) || run.benchmark) || '未指定';
  const id = task.taskId ?? view.businessCase.key,
    status = wbQuestionStatus(queue[index]?.edit?.ready);
  const completed = wbSubmissionRows().length;
  return `<div class="wb-expert-work">
    <div class="wb-review-reader" onscroll="wbReaderScroll(this)"
      onwheel="if(!event.ctrlKey&&!event.metaKey&&Math.abs(event.deltaY)>Math.abs(event.deltaX))wbReaderMove(this,event.deltaY)"
      ontouchstart="this.readerTouch=event.touches.length===1?event.touches[0]:null"
      ontouchmove="wbReaderSwipe(this,event.touches)"
      onkeydown="if(event.key==='Escape')wbReaderInfo(this)">
      <div class="wb-reader-bar">
        ${UI.button({ icon: 'back', label: '', title: '返回首页', action: 'wbMyTasks()' })}
        <div class="wb-reader-toggle">
          <div class="wb-reader-content">
            <span class="wb-reader-info" id="wbReaderInfo" aria-hidden="false">
              <span>任务名称</span><span>${esc(run.name)}</span>
              <span>评测集</span><span>${esc(benchmark)}</span>
              <span>题目 ID</span><span><bdi dir="ltr">${esc(id)}</bdi></span>
            </span>
            <span class="wb-reader-badge" aria-hidden="true">${wbIcon('readerInfo')}</span>
            <button type="button" aria-expanded="true" aria-controls="wbReaderInfo" aria-label="题目信息" title="题目信息"
              onclick="wbReaderInfo(this.closest('.wb-review-reader'),this.getAttribute('aria-expanded')!=='true')"></button>
          </div>
        </div>
      </div>
      ${wbConversation(task, rubric)}
    </div>
    <aside class="wb-expert-rail" aria-label="评审操作">
      <section class="wb-question-info">
        <header class="wb-expert-heading">
          <div class="wb-question-summary">
            <h2 aria-live="polite">已完成 <span id="wbCompletedCount">${completed}</span> 题</h2>
            <button type="button" class="wb-grid-toggle" aria-controls="wbGridFold" aria-expanded="${wbGridExpanded}"
              aria-label="${wbGridExpanded ? '收起题号列表' : '展开题号列表'}" onclick="wbToggleQuestionGrid(this)">${wbIcon('chevronDown')}</button>
          </div>
          ${UI.button({ id: 'wbSubmitReviews', label: '提交', variant: 'filled', action: 'wbConfirmReviews()', disabled: !completed })}
        </header>
        <div id="wbGridFold" class="wb-grid-fold" ${wbGridExpanded ? '' : 'inert'}>
          <div class="wb-grid-clip">${wbQuestionGrid(queue, index)}</div>
        </div>
      </section>
      <section class="wb-business-form" aria-label="评分">
        <div class="wb-business-scroll"><section class="wb-business-inputs">${wbEvaluationReference(task)}${inputs}</section></div>
        <footer class="wb-review-footer">
          <span id="wbReviewReady" class="wb-review-ready" role="status" data-state="${status.state}">
            ${wbCompletionIcon()}
            <span id="wbReviewLabel">${status.label}</span>
          </span>
          ${wbQuestionPager(index, queue.length)}
        </footer>
      </section>
    </aside>
  </div>`;
}
function renderBusinessWorkspace() {
  const c = view.businessCase,
    run = wbRun(c?.runId),
    batch = wbCurrentBatch();
  const task = run?.tasks.find((t) => t.taskKey === c.key);
  if (!task || !batch) return UI.empty({ title: '案例不存在' });
  if (wbHumanSampleStatus(batch, c.key) === 'reviewed') return wbSubmittedDetail(task, run, batch);
  const rubric = wbRubric(batch, c.key),
    form = view.businessForm;
  let inputs;
  if (rubric) {
    // Use the neutral prompt for previously saved BrowseComp forms, without changing their scores.
    const legacyPrompt =
      rubric.id === 'browsecomp' &&
      rubric.dimensions[0]?.criterion ===
        '任职的起止年份都与参考答案一致，选“正确”；缺少或写错任一年份，选“错误”。年份可简写。';
    const prompt = legacyPrompt && task.humanRubric?.dimensions[0]?.criterion;
    inputs = wbRatingFields(
      prompt
        ? { ...rubric, dimensions: rubric.dimensions.map((d, i) => (i ? d : { ...d, criterion: prompt })) }
        : rubric,
      form.ratings,
    );
  } else {
    inputs =
      '<p class="muted">回答是否满足用户要求？</p>' +
      wbScoreOptions({
        dim: WB_DECISION,
        name: 'business-decision',
        value: form.decision,
        onChange: (v) => `wbBusinessChoose(${JSON.stringify(v)})`,
      });
  }
  return wbBusinessLayout({ task, run, rubric, inputs });
}

function wbBusinessMove(delta, focus = false) {
  const index = wbQueueIndex(wbReviewQueue());
  if (index >= 0) return wbPickInbox(index + delta, focus);
}
