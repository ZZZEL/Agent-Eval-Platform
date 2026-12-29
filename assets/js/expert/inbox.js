// Identify the row in the full list separately from its position among unsubmitted questions.
function wbInboxIndex() {
  return wbInboxRows.findIndex((q) => q.job.id === wbExpert?.id && q.key === view.businessCase?.key);
}
function wbSubmissionRows() {
  return wbInboxRows.filter((q) => wbInboxStatus(q) === 'ready');
}
function wbSyncInbox(batch, assignment = wbExpert) {
  const rows = wbInboxRows.filter((q) => q.job.id === assignment.id);
  const job = rows[0]?.job;
  if (!job) return;
  job.version = assignment.version;
  const summaries = new Map(job.questions?.map((q) => [q.key, q]));
  for (const q of rows) {
    q.done = wbHumanSampleStatus(batch, q.key) === 'reviewed';
    if (q.done) delete q.edit;
    q.updatedAt = batch.reviews[q.key]?.updatedAt;
    const summary = summaries.get(q.key);
    if (summary) Object.assign(summary, { done: q.done, updatedAt: q.updatedAt });
  }
}
function wbUpdateInbox(jobs) {
  const updates = new Map(
    jobs.map((job) => [job.id, { job, questions: new Map(job.questions.map((q) => [q.key, q])) }]),
  );
  for (const q of wbInboxRows) {
    const update = updates.get(q.job.id),
      item = update?.questions.get(q.key);
    if (!item) continue;
    Object.assign(q, { job: update.job, done: item.done, updatedAt: item.updatedAt });
    if (q.done) delete q.edit;
  }
}
function wbInboxJobs() {
  return [...new Map(wbInboxRows.map((q) => [q.job.id, q.job])).values()];
}
function wbInboxRevision(name, jobs) {
  return [name, jobs.map((job) => [job.id, job.version ?? 0])];
}
// Only the inbox follows live assignments. The current work session keeps its queue and edits.
async function wbRefreshInbox() {
  if (!wbExpertMode || !wbLoginCode || wbWriting || wbExpert || document.hidden) return;
  const version = ++wbLoginVersion;
  const known = wbInboxRevision(wbInboxName, wbInboxJobs());
  let inbox;
  try {
    inbox = await wbDispatchRequest('login', { code: wbLoginCode, known });
  } catch (e) {
    if (version === wbLoginVersion && e.message.includes('登录码无效')) wbLoginPage(e.message);
    return; // Keep the last successful list during a network interruption.
  }
  if (version !== wbLoginVersion || document.hidden) return;
  if (inbox.unchanged) {
    const time = document.querySelector('.wb-inbox-recent time');
    if (time?.dateTime) time.textContent = wbSubmissionTime(new Date(time.dateTime));
    return;
  }
  const active = document.activeElement;
  const range = active?.type === 'search' ? [active.selectionStart, active.selectionEnd] : null;
  wbInboxFilter.scroll = document.getElementById('pageCanvas').scrollTop;
  wbShowInbox(inbox, true);
  if (range) {
    const input = document.querySelector('.wb-inbox-tools input[type=search]');
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(...range);
  } else if (active?.getAttribute('role') === 'tab') wbFocusInboxTab();
  else if (active?.tagName === 'SELECT')
    document.querySelector('.wb-inbox-tools select')?.focus({ preventScroll: true });
}
async function wbFinishWorkspace() {
  const version = wbLoginVersion;
  let inbox;
  try {
    inbox = await wbDispatchRequest('login', { code: wbLoginCode });
  } catch (e) {
    if (version !== wbLoginVersion) return;
    if (e.message.includes('登录码无效')) return wbLoginPage(e.message);
    // A successful submission remains final even if the subsequent refresh fails.
    inbox = { name: wbInboxName, jobs: wbInboxJobs() };
  }
  if (version === wbLoginVersion) wbShowInbox(inbox, true);
}
async function wbStartReview() {
  if (wbExpert || wbWriting || !wbReviewQueue().length) return;
  wbGridExpanded = false;
  // Refresh the entire inbox so work submitted elsewhere stays out of the queue.
  if (await wbMyTasks()) await wbPickInbox(0);
}
async function wbPickInbox(index, focus = false) {
  wbCancelAdvance();
  const queue = wbReviewQueue(),
    q = queue[index];
  if (!q || index === wbQueueIndex(queue) || wbWriting || (wbExpert && !view.businessForm)) return;
  const direction = index - wbQueueIndex(queue);
  const focused = await wbEnterJob(q.job.id, q.key);
  if (focus && !focused && wbInboxRows[wbInboxIndex()] === q) {
    const prev = document.getElementById('wbPrevQuestion'),
      next = document.getElementById('wbNextQuestion');
    const target = direction < 0 ? prev : next;
    (target?.disabled ? document.getElementById('wbQuestionPager') : target)?.focus({ preventScroll: true });
  }
}
async function wbEnterJob(id, key) {
  const target = wbInboxRows.find((q) => q.job.id === id && q.key === key);
  if (wbWriting || !target) return;
  const openingReview = !target.done;
  const version = ++wbLoginVersion,
    canvas = document.getElementById('pageCanvas');
  wbWriting = true;
  canvas.inert = true;
  try {
    const { assignment: d, run } = await wbDispatchRequest('open', { code: wbLoginCode, id });
    if (version !== wbLoginVersion) return;
    const keys = new Set(run.tasks.map((t) => t.taskKey));
    if (
      d.id !== id ||
      d.runId !== run.id ||
      !keys.has(key) ||
      keys.size !== d.keys.length ||
      run.tasks.length !== keys.size ||
      !d.keys.every((k) => keys.has(k))
    )
      throw Error('分发的题目已变更，请返回列表刷新');
    const next = { runs: [run], humanBatches: [], models: [] };
    const batch = wbEnsureLedger(next, run);
    batch.reviews = d.reviews;
    wbSyncInbox(batch, d);
    if (!wbExpert) wbInboxFilter.scroll = canvas.scrollTop;
    if (openingReview && target.done) {
      // A submission in another tab must not discard edits on unrelated questions.
      UI.snackbar('该题已提交，题目列表已刷新');
      await wbAfterSubmission();
      return;
    }
    state = next;
    wbExpert = d;
    wbShowBusiness(run.id, key);
    if (openingReview && view.businessForm) {
      // A child cannot receive focus until the canvas leaves its loading state.
      canvas.inert = false;
      const control = document.querySelector(
        '.wb-business-inputs .wb-number-score:not(details:not([open]) *)',
      );
      if (control?.type === 'number') {
        control.focus({ preventScroll: true });
        if (control.value) control.select();
        return true;
      }
    }
  } catch (e) {
    if (version === wbLoginVersion) UI.snackbar(e.message);
  } finally {
    wbWriting = false;
    canvas.inert = false;
  }
}
async function wbMyTasks() {
  if (wbWriting || !wbBusinessCanLeave()) return;
  const version = ++wbLoginVersion,
    canvas = document.getElementById('pageCanvas');
  if (!wbExpert) wbInboxFilter.scroll = canvas.scrollTop;
  wbWriting = true;
  canvas.inert = true;
  try {
    const inbox = await wbDispatchRequest('login', { code: wbLoginCode });
    if (version !== wbLoginVersion) return;
    wbShowInbox(inbox, true);
    return true;
  } catch (e) {
    if (version === wbLoginVersion) UI.snackbar(e.message);
  } finally {
    wbWriting = false;
    canvas.inert = false;
  }
}

function wbSyncSubmission() {
  const count = wbSubmissionRows().length;
  const heading = document.getElementById('wbCompletedCount'),
    button = document.getElementById('wbSubmitReviews');
  if (heading) heading.textContent = String(count);
  if (button) button.disabled = !count;
}
function wbInboxGreeting() {
  const name = wbInboxName?.trim() || '';
  return `您好，${name.endsWith('专家') ? name : name + '专家'}`;
}
function wbSubmissionTime(date, now = new Date()) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  if (date.toDateString() === now.toDateString()) return `今天 ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${time}`;
  const day = `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
  return date.getFullYear() === now.getFullYear() ? `${day} ${time}` : `${date.getFullYear()} 年 ${day}`;
}
function wbInboxCards() {
  let done = 0,
    latest = null;
  for (const q of wbInboxRows) {
    if (!q.done) continue;
    done++;
    if (!q.updatedAt) continue;
    const date = new Date(q.updatedAt);
    if (Number.isFinite(date.getTime()) && (!latest || date > latest)) latest = date;
  }
  const pending = wbInboxRows.length - done;
  const headline = pending ? `当前共<b>${pending}</b>题待评审` : done ? '当前评审已全部完成' : '暂无评审安排';
  const recent = latest
    ? `最近提交<time datetime="${latest.toISOString()}" title="${esc(wbDate(latest))}">${wbSubmissionTime(latest)}</time>`
    : done
      ? '暂无提交时间'
      : '暂无提交记录';
  return `<div class="wb-inbox-cards" role="group" aria-label="我的评审题目">
    <section class="wb-inbox-start">
      <h1>${esc(wbInboxGreeting())}</h1>
      <p>${headline}</p>
      ${UI.button({ id: 'wbStartReviews', label: '开始评审', action: 'wbStartReview()', variant: 'filled', icon: 'forward', disabled: !pending })}
    </section>
    <section class="wb-inbox-history">
      <h2>已累计完成</h2>
      <button type="button" class="m3-btn" ${done ? '' : 'disabled '}onclick="wbViewSubmitted()"><span>查看</span>${wbIcon('forward')}</button>
      <div class="wb-inbox-stats">
        <p class="wb-inbox-total"><b>${done}</b>题</p>
        <p class="wb-inbox-recent">${recent}</p>
      </div>
    </section>
  </div>`;
}
function wbViewSubmitted() {
  if (wbWriting || wbExpert || !wbInboxRows.some((q) => q.done)) return;
  wbInboxFilter = { status: 'reviewed' };
  wbRenderInboxHome();
  wbFocusInboxTab();
}
function wbFocusInboxTab() {
  document
    .getElementById('wbInboxTabs')
    ?.querySelector?.('[aria-selected=true]')
    ?.focus({ preventScroll: true });
}
function wbShowInbox({ name, jobs }, notifyNew = false) {
  const previous = notifyNew ? new Set(wbInboxRows.map((q) => JSON.stringify([q.job.id, q.key]))) : null;
  wbClearReviewEdits();
  wbInboxName = name;
  wbExpert = null;
  state = { models: [], runs: [], humanBatches: [] };
  Object.assign(view, { businessCase: null, businessForm: null });
  document.body.classList.remove('wb-login', 'wb-review-active');
  wbExpertHeader(name);
  wbInboxRows = jobs.flatMap((job) =>
    job.questions.map((q) => ({ ...q, task: { taskId: q.taskId }, title: q.input, job })),
  );
  wbRenderInboxHome();
  if (previous) {
    const added = wbInboxRows.filter(
      (q) => !q.done && !previous.has(JSON.stringify([q.job.id, q.key])),
    ).length;
    if (added) UI.snackbar(`新收到 ${added} 道评审题`);
  }
}
function wbRenderInboxHome() {
  if (!wbInboxRows.length) wbInboxFilter = {};
  const benches = [...new Set(wbInboxRows.map((q) => q.bench).filter(Boolean))];
  const options = (key, label, items) => ({
    label,
    items,
    selected: wbInboxFilter[key] || '',
    onChange: `wbFilterInbox('${key}',this.value)`,
  });
  if (benches.length < 2 || !benches.includes(wbInboxFilter.bench)) wbInboxFilter.bench = '';
  const matches = wbInboxMatches();
  const toolbar = UI.listToolbar({
    search: wbInboxRows.length
      ? {
          label: '搜索题目或任务',
          value: wbInboxFilter.query || '',
          onInput: "wbFilterInbox('query',this.value)",
        }
      : null,
    filters:
      benches.length > 1
        ? [options('bench', '评测集', [['', '全部评测集'], ...benches.map((id) => [id, wbReportBench(id)])])]
        : [],
    actions: `<button class="m3-btn m3-btn-sm wb-expert-refresh" aria-label="刷新" title="刷新题目列表" onclick="wbMyTasks()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6"/></svg></button>`,
  });
  document.getElementById('pageHeader').innerHTML =
    wbInboxCards() +
    `<div class="wb-inbox-tools"><div id="wbInboxTabs">${wbInboxTabs(matches)}</div>${toolbar}</div>`;
  wbRenderInboxTable(matches);
  document.getElementById('pageCanvas').scrollTop = wbInboxFilter.scroll || 0;
}
function wbInboxMatches() {
  const { query = '', bench } = wbInboxFilter,
    term = query.trim().toLowerCase();
  return wbInboxRows.filter(
    (q) =>
      (!bench || q.bench === bench) &&
      (!term || [q.task.taskId, q.title, q.job.title].join(' ').toLowerCase().includes(term)),
  );
}
function wbInboxTabs(matches) {
  const pending = matches.filter((q) => !q.done).length,
    total = matches.length;
  const filtered = wbInboxFilter.bench || wbInboxFilter.query?.trim();
  const label = (text, n) => (filtered ? `${text}（${n}）` : text);
  return UI.tabs({
    label: '评审状态',
    active: wbInboxFilter.status || '',
    panel: 'wbInboxTable',
    items: [
      ['', `全部（${total}）`],
      ['pending', label('待评审', pending)],
      ['reviewed', label('已提交', total - pending)],
    ],
    onSelect: (status) => `wbFilterInbox('status','${status}')`,
  });
}
function wbFilterInbox(key, value) {
  wbInboxFilter[key] = value;
  wbInboxFilter.scroll = 0;
  document.getElementById('pageCanvas').scrollTop = 0;
  const matches = wbInboxMatches(),
    tabs = document.getElementById('wbInboxTabs');
  tabs.innerHTML = wbInboxTabs(matches);
  if (key === 'status') wbFocusInboxTab();
  wbRenderInboxTable(matches);
}
function wbRenderInboxTable(matches) {
  const { status } = wbInboxFilter;
  const rows = status ? matches.filter((q) => wbInboxStatus(q) === status) : matches;
  const columns = [
    ...wbQuestionColumns(),
    UI.col('来源任务', (q) => q.job.title, [144, 234]),
    UI.col('状态', (q) => wbReviewBadge(WB_INBOX_LABELS[wbInboxStatus(q)]), 90),
    UI.col('创建时间', (q) => (q.job.createdAt ? wbDate(q.job.createdAt) : '—'), [142, 166], 'date'),
    UI.col('完成时间', (q) => (q.done && q.updatedAt ? wbDate(q.updatedAt) : '—'), [142, 166], 'date'),
    UI.actions(
      (q) => [
        q.done
          ? UI.link('详情', `wbEnterJob(${JSON.stringify(q.job.id)},${JSON.stringify(q.key)})`)
          : { ...UI.link('详情', ''), disabled: true },
      ],
      72,
    ),
  ];
  const empty = {
    title: !wbInboxRows.length
      ? '暂无题目'
      : !matches.length
        ? '暂无匹配题目'
        : status === 'pending'
          ? '暂无待评审题目'
          : '暂无已提交题目',
  };
  document.getElementById('pageBody').innerHTML =
    `<div id="wbInboxTable" role="tabpanel" aria-label="${WB_INBOX_LABELS[status] || '全部题目'}">${wbRenderList(
      { label: '我的评审题目', rows, columns, empty, flexMin: 164 },
    )}</div>`;
}
function wbCanSubmitReviews() {
  return wbExpertMode && !wbWriting && !!wbExpert && !!view.businessForm;
}
function wbConfirmReviews() {
  wbCancelAdvance();
  if (!wbCanSubmitReviews()) return;
  const selected = wbSubmissionRows();
  if (!selected.length) return;
  const partial = wbReviewQueue().some((q) => q.edit && !q.edit.ready);
  const pending = partial ? '未填完的评分会留在工作台。' : '';
  UI.openSheet({
    title: '提交评审',
    showClose: false,
    bodyHtml: `<p class="wb-submit-message">确认提交已评完的 ${selected.length} 道题？提交后无法修改。${pending}</p>`,
    footerHtml:
      wbBtn('取消', 'UI.closeSheet()') +
      UI.button({ id: 'wbConfirmSubmit', label: '确认提交', variant: 'filled' }),
  });
  const entries = selected.map((q) => ({
    id: q.job.id,
    version: q.job.version,
    key: q.key,
    review: q.edit.review,
  }));
  const submit = document.getElementById('wbConfirmSubmit');
  submit.onclick = () => {
    submit.onclick = null;
    return wbSubmitReviews(entries);
  };
}
async function wbSubmitReviews(entries) {
  if (!wbCanSubmitReviews() || !entries.length) return;
  UI.closeSheet();
  const current = wbSubmissionRows(),
    version = wbLoginVersion;
  if (
    current.length !== entries.length ||
    current.some((q, i) => q.edit.review !== entries[i].review || q.job.version !== entries[i].version)
  )
    return UI.snackbar('待提交题目已变更，请重新确认');
  const canvas = document.getElementById('pageCanvas');
  wbWriting = true;
  canvas.inert = true;
  try {
    const changed = await wbDispatchRequest('submitMany', { code: wbLoginCode, entries });
    if (version !== wbLoginVersion) return;
    wbUpdateInbox(changed);
    UI.snackbar(`已提交 ${entries.length} 道题`);
    await wbAfterSubmission();
  } catch (e) {
    if (version !== wbLoginVersion) return;
    // Another window may have submitted some of this selection. Keep all other edits.
    try {
      const { jobs } = await wbDispatchRequest('login', { code: wbLoginCode });
      if (version !== wbLoginVersion) return;
      wbUpdateInbox(jobs);
      if (current.some((q) => q.done)) {
        UI.snackbar('部分题目已在其他窗口提交，已刷新评审范围');
        await wbAfterSubmission();
        return;
      }
    } catch {
      /* Keep the original error and the current session if offline. */
    }
    UI.snackbar(e.message);
  } finally {
    wbWriting = false;
    canvas.inert = false;
  }
}
async function wbAfterSubmission() {
  if (!wbBusinessDirty()) return wbFinishWorkspace();
  const active = wbInboxRows[wbInboxIndex()];
  if (!active || active.done) return wbResumeReview();
  // Keep the partially filled form and its scroll position intact.
  wbExpert.version = active.job.version;
  const queue = wbReviewQueue(),
    index = wbQueueIndex(queue);
  const pager = document.getElementById('wbQuestionPager');
  if (pager) pager.outerHTML = wbQuestionPager(index, queue.length);
  const grid = document.getElementById('wbQuestionGrid');
  if (grid) grid.outerHTML = wbQuestionGrid(queue, index);
  wbRevealQuestion();
  wbSyncSubmission();
}
async function wbResumeReview() {
  const next = wbReviewQueue().find((q) => q.edit);
  if (!next) return wbFinishWorkspace();
  // The previous question is final even if loading the next one fails.
  view.businessCase = null;
  view.businessForm = null;
  wbExpertHeader(wbExpert.name);
  document.getElementById('pageBody').innerHTML =
    `<div class="m3-card">${wbBtn('继续评审', 'wbResumeReview()')}</div>`;
  wbWriting = false;
  await wbEnterJob(next.job.id, next.key);
}
function wbExpertShell() {
  const submitted = wbHumanSampleStatus(wbCurrentBatch(), view.businessCase.key) === 'reviewed';
  wbExpertHeader(wbExpert.name, submitted ? '评审详情' : '');
  document.getElementById('pageHeader').innerHTML = '';
  document.body.classList.add('wb-review-active');
  document.getElementById('pageBody').innerHTML = renderBusinessWorkspace();
  if (!submitted) wbRevealQuestion();
}
function wbExpertExit() {
  if (!wbWriting && wbBusinessCanLeave()) {
    UI.closeSheet();
    wbLoginPage();
  }
}
