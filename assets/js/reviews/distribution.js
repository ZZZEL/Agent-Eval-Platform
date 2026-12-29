function wbOverlaps(d, other) {
  return (
    other.runId === d.runId &&
    other.profileId === d.profileId &&
    other.keys.some((k) => d.keys.includes(k) && (!other.disabled || other.reviews[k]))
  );
}
// Each row is one question. Its set contains the newly assigned profile IDs.
let wbPlan = null;
function wbNewDispatchKeys(p) {
  return p.keys.filter((k) => p.matrix.get(k)?.size);
}
function wbPlanDirty() {
  return !!wbPlan && wbNewDispatchKeys(wbPlan).length > 0;
}
function wbDiscardPlan() {
  if (wbPlan?.busy) {
    UI.snackbar('正在分发，请稍候');
    return false;
  }
  return !wbPlanDirty() || confirm('当前分配尚未确认，确定放弃修改？');
}
function wbLeaveDispatch() {
  if (!wbPlan || !wbDiscardPlan()) return;
  const scroll = wbPlan.scroll;
  wbPlan = null;
  view.module = 'runs';
  wbPageHash('runs');
  renderApp();
  document.getElementById('pageCanvas').scrollTop = scroll;
}
function wbOpenDispatchPage() {
  if (wbExpertMode || view.module !== 'runs' || !view.runId || view.samplePage) return;
  const run = wbRun(view.runId),
    selected = new Set(view.sampleSelected);
  if (!wbHasReport(run) || !wbActiveBatch(run) || !selected.size) return;
  const keys = run.tasks.filter((t) => selected.has(t.taskKey) && wbTaskReviewable(t)).map((t) => t.taskKey);
  if (keys.length !== selected.size) return UI.snackbar('题目范围已变更，请重新选择');
  wbPlan = {
    run,
    keys,
    scroll: document.getElementById('pageCanvas').scrollTop,
    matrix: new Map(keys.map((k) => [k, new Set()])),
    index: -1,
    busy: false,
  };
  wbDispatchData(wbPlan);
  view.module = 'reviewEditor';
  wbPageHash('runs');
  renderShell();
  const title = '分发题目';
  document.getElementById('topBreadcrumb').innerHTML = UI.breadcrumb([
    { label: '评测任务', action: 'wbLeaveDispatch()' },
    { label: title },
  ]);
  document.getElementById('pageHeader').innerHTML = UI.pageHeader({
    title,
    back: 'wbLeaveDispatch()',
    backLabel: '返回任务详情',
  });
  document.getElementById('pageCanvas').scrollTop = 0;
  document.getElementById('pageBody').innerHTML =
    `<section id="wbStudio" class="m3-card no-pad" aria-label="分发题目">
    <div class="wb-dispatch-tools"><strong title="${esc(run.name)}">${esc(run.name)}</strong>
      <span>已选 ${keys.length} 题</span>${keys.length > 1 ? wbPickerButton(-1) : ''}</div>
    <div id="wbDispatchRows">${wbDispatchTable(wbPlan)}</div>
      <div id="wbExpertPopup" popover="auto" role="group" aria-label="专家多选" onbeforetoggle="wbToggleExpertPopup(event)">
        <input class="m3-input" id="wbExpertSearch" type="search" placeholder="搜索编号、姓名或组织" aria-label="搜索专家" autocomplete="off" autofocus oninput="wbFilterExperts()">
        <label class="wb-select-all"><input type="checkbox" id="wbExpertAll" onchange="wbSelectAllExperts(this.checked)">全选</label>
        <div id="wbExpertOptions"></div>
        <div id="wbExpertEmpty" hidden></div>
      </div>
  </section><footer id="wbDispatchFooter" class="wb-create-footer">
    <span id="wbDispatchHint" role="status"></span>${wbBtn('取消', 'wbLeaveDispatch()')}
    <button type="button" class="m3-btn m3-btn-filled" id="wbDispatchConfirm" disabled onclick="wbCreateDispatch(this)">确认分发</button>
  </footer>`;
  wbSyncPicker();
}
function wbDispatchTable(p) {
  return UI.table({
    label: '所选题目',
    rows: p.rows,
    columns: [
      ...wbQuestionColumns(),
      UI.col('专家', (q) => ({ type: 'dispatchPicker', index: q.index }), [304, 402]),
    ],
  });
}
function wbPickerButton(index) {
  const label = index < 0 ? '批量选择专家' : '选择专家';
  const button = `<button type="button" class="wb-picker-button" id="wbPick${index}" aria-expanded="false"
    aria-controls="wbExpertPopup" aria-label="${index < 0 ? label : esc(wbPlan.rows[index].task.taskId + ' ' + label)}"
    onclick="wbOpenPicker(${index})"><span>${label}</span>${wbIcon('chevronDown')}</button>`;
  if (index < 0) return button;
  const row = wbPlan.rows[index];
  return `<div class="wb-picker-row"><span class="wb-picker-count" id="wbPickedCount${index}">${row.total + wbPlan.matrix.get(row.key).size} 人</span>${button}</div>`;
}
function wbExpertLabels(team) {
  const counts = new Map();
  for (const { name } of team) counts.set(name, (counts.get(name) || 0) + 1);
  return new Map(team.map(({ id, name }) => [id, counts.get(name) > 1 ? `${id} · ${name}` : name]));
}
function wbDispatchData(p) {
  p.rows = wbQuestionAllocation(p.run, { include: p.matrix }).map((q, index) => ({ ...q, index }));
  p.blocked = new Map(p.rows.map((q) => [q.key, new Set(q.people.map((x) => x.id))]));
  p.team = wbRoster.filter(wbCanAssign);
  // Historical assignments are visible but can never become new selections.
  const members = new Map(p.team.map((x) => [x.id, x]));
  for (const q of p.rows)
    for (const { id, name } of q.people) {
      if (!members.has(id)) members.set(id, { id, name, org: wbProfile(id)?.org, locked: true });
    }
  p.options = [...members.values()];
  const active = new Set(p.team.map((x) => x.id));
  let removed = false;
  for (const [key, ids] of p.matrix) {
    for (const id of ids)
      if (!active.has(id) || p.blocked.get(key)?.has(id)) {
        ids.delete(id);
        removed = true;
      }
  }
  return removed;
}
function wbOpenPicker(index) {
  if (!wbPlan || wbPlan.busy) return;
  const popup = document.getElementById('wbExpertPopup');
  if (popup.matches(':popover-open')) {
    popup.hidePopover();
    if (wbPlan.index === index) return;
  }
  wbPlan.index = index;
  popup.showPopover({ source: document.getElementById('wbPick' + index) });
}
function wbPickerKeys(p, id) {
  const keys = p.index === -1 ? p.keys : [p.rows[p.index].key];
  return keys.filter((k) => !p.blocked.get(k).has(id));
}
function wbPositionExpertPopup() {
  const popup = document.getElementById('wbExpertPopup');
  if (!popup) return;
  wbPositionPicker(popup, document.getElementById('wbPick' + wbPlan.index), 460);
}
function wbPositionPicker(popup, button, width) {
  const rect = button.getBoundingClientRect();
  width = width || rect.width;
  const below = innerHeight - rect.bottom - 16,
    above = rect.top - 16,
    down = below >= 300 || below >= above;
  Object.assign(popup.style, {
    left: Math.max(12, Math.min(innerWidth - width - 12, rect.right - width)) + 'px',
    width: width + 'px',
    top: down ? rect.bottom + 5 + 'px' : 'auto',
    bottom: down ? 'auto' : innerHeight - rect.top + 5 + 'px',
    maxHeight: Math.min(384, Math.max(120, down ? below : above)) + 'px',
  });
}
function wbToggleExpertPopup(event) {
  if (!wbPlan) return;
  const open = event.newState === 'open';
  document.getElementById('wbPick' + wbPlan.index)?.setAttribute('aria-expanded', String(open));
  if (!open) return;
  document.getElementById('wbExpertOptions').innerHTML = wbExpertOptions(wbPlan);
  wbSyncPicker();
  wbPositionExpertPopup();
  document.getElementById('wbExpertSearch').value = '';
  wbFilterExperts();
  document.getElementById('wbExpertOptions').scrollTop = 0;
}
window.addEventListener('resize', () => {
  if (document.querySelector('#wbExpertPopup:popover-open')) wbPositionExpertPopup();
  const benches = document.querySelector('#wbBenchPopup:popover-open');
  if (benches) wbPositionPicker(benches, document.getElementById('wbFieldBench'));
});
document.addEventListener('focusin', (event) => {
  if (wbPlan && !event.target.closest('#wbExpertPopup,.wb-picker-button'))
    document.querySelector('#wbExpertPopup:popover-open')?.hidePopover();
});
document.addEventListener(
  'scroll',
  (event) => {
    if (view.module === 'create' && event.target.id === 'pageCanvas')
      document.querySelector('#wbBenchPopup:popover-open')?.hidePopover?.();
    if (wbPlan && (event.target.id === 'pageCanvas' || event.target.matches?.('#wbStudio .m3-table-wrap')))
      document.querySelector('#wbExpertPopup:popover-open')?.hidePopover();
  },
  true,
);
function wbFilterExperts() {
  const query = document.getElementById('wbExpertSearch').value.trim().toLowerCase();
  const empty = document.getElementById('wbExpertEmpty');
  let count = 0;
  for (const row of document.querySelectorAll('#wbExpertOptions label')) {
    row.hidden = !row.textContent.toLowerCase().includes(query);
    if (!row.hidden) count++;
  }
  empty.hidden = !!count;
  empty.textContent = query ? '未找到匹配的专家' : '暂无可分发的专家';
  wbSyncSelectAll();
}
function wbPickerState(p, id) {
  const keys = wbPickerKeys(p, id),
    total = p.index === -1 ? p.keys.length : 1;
  const locked = total - keys.length;
  const count = locked + keys.filter((k) => p.matrix.get(k).has(id)).length;
  return { locked, checked: count === total, mixed: count > 0 && count < total, disabled: locked === total };
}
function wbExpertOptions(p) {
  return p.options
    .map((x) => {
      const id = esc(x.id),
        name = esc(x.name),
        org = esc(x.org || '—'),
        state = wbPickerState(p, x.id);
      if (x.locked && !state.locked) return '';
      const hint = state.disabled
        ? '已分发，无法取消'
        : state.locked
          ? '部分题目已分发，只能调整新增选择'
          : '';
      return `<label title="${hint}"><input type="checkbox" value="${id}" ${state.checked ? 'checked' : ''} ${state.disabled || x.locked ? 'disabled' : ''}
        aria-label="${id} ${name}" aria-description="${hint}" onchange="wbSelectExpert(this.value,this.checked)">
      <span>${id}</span><b title="${name}">${name}</b><span title="${org}">${org}</span></label>`;
    })
    .join('');
}
function wbSetExpertChecked(p, id, checked) {
  for (const key of wbPickerKeys(p, id)) {
    const ids = p.matrix.get(key);
    if (checked) ids.add(id);
    else ids.delete(id);
  }
}
function wbSelectExpert(id, checked) {
  const p = wbPlan;
  if (!p || p.busy || !p.team.some((x) => x.id === id)) return;
  wbSetExpertChecked(p, id, checked);
  wbSyncPicker();
}
function wbSelectableOptions() {
  return document.querySelectorAll('#wbExpertOptions label:not([hidden]) input:enabled');
}
function wbSelectAllExperts(checked) {
  const p = wbPlan;
  if (!p || p.busy) return;
  for (const input of wbSelectableOptions()) wbSetExpertChecked(p, input.value, checked);
  wbSyncPicker();
}
function wbSyncSelectAll() {
  const p = wbPlan,
    all = document.getElementById('wbExpertAll');
  let total = 0,
    selected = 0;
  for (const { value: id } of wbSelectableOptions()) {
    for (const key of wbPickerKeys(p, id)) {
      total++;
      if (p.matrix.get(key).has(id)) selected++;
    }
  }
  all.disabled = p.busy || !total;
  all.checked = total > 0 && selected === total;
  all.indeterminate = selected > 0 && selected < total;
}
function wbSyncPicker() {
  const p = wbPlan;
  const labels = wbExpertLabels(p.options);
  for (const field of document.querySelectorAll('#wbExpertOptions input')) {
    const state = wbPickerState(p, field.value);
    field.checked = state.checked;
    field.indeterminate = state.mixed;
  }
  wbSyncSelectAll();
  for (const q of p.rows) {
    const ids = p.matrix.get(q.key);
    const count = document.getElementById('wbPickedCount' + q.index);
    count.textContent = `${q.total + ids.size} 人`;
    count.title = `已分发 ${q.total} 人，本次新增 ${ids.size} 人`;
    const field = document.getElementById('wbPick' + q.index)?.querySelector?.('span');
    if (field) {
      const added = [...ids].map((id) => labels.get(id)).join('、');
      const prior = q.people.map((x) => labels.get(x.id)).join('、');
      const names = [added, prior].filter(Boolean).join('、');
      field.innerHTML = names
        ? esc(added) +
          (added && prior ? '、' : '') +
          (prior ? `<em class="wb-locked-names">${esc(prior)}</em>` : '')
        : '选择专家';
      field.classList.toggle('muted', !names);
      field.title = [prior && '已分发 ' + prior, added && '本次新增 ' + added].filter(Boolean).join(' · ');
      field.parentElement.setAttribute(
        'aria-description',
        count.title + (field.title ? '。' + field.title : ''),
      );
    }
  }
  const unavailable = p.rows.every((q) => !p.team.some((x) => !p.blocked.get(q.key).has(x.id)));
  document.getElementById('wbDispatchHint').textContent = unavailable ? '所选题目暂无可新增的专家' : '';
  document.getElementById('wbDispatchConfirm').disabled = p.busy || !wbPlanDirty();
}
function wbRefreshAllocation() {
  const p = wbPlan;
  if (view.module !== 'reviewEditor' || !p || p.busy) return;
  document.querySelector?.('#wbExpertPopup:popover-open')?.hidePopover?.();
  const removed = wbDispatchData(p);
  document.getElementById('wbDispatchRows').innerHTML = wbDispatchTable(p);
  wbSyncPicker();
  if (removed) UI.snackbar('部分专家已不可分发，已移除对应选择，请核对。');
}
async function wbCreateDispatch(button) {
  if (!wbPlan || wbPlan.busy || button.disabled) return;
  const { run, matrix } = wbPlan,
    keys = wbNewDispatchKeys(wbPlan);
  if (!keys.length) return;
  const fail = (text) => UI.snackbar(text);
  const byExpert = new Map(),
    createdAt = new Date().toISOString();
  for (const key of keys)
    for (const profileId of matrix.get(key)) {
      if (!byExpert.has(profileId)) byExpert.set(profileId, []);
      byExpert.get(profileId).push(key);
    }
  const items = Array.from(byExpert, ([profileId, assigned]) => ({
    id: wbNewCode() + wbNewCode(),
    runId: run.id,
    title: run.name,
    keys: assigned,
    profileId,
    name: wbProfile(profileId)?.name,
    createdAt,
    reviews: {},
    version: 0,
  }));
  if (!items.length || items.some((d) => !wbCanAssign(wbProfile(d.profileId))))
    return fail('请选择可分发的专家');
  if (items.some((d) => wbDispatches.some((x) => wbOverlaps(d, x))))
    return fail('该专家已收到部分所选题目，请检查范围');
  button.disabled = true;
  const plan = wbPlan;
  plan.busy = true;
  try {
    const payload = { items };
    if (WB_SERVICE) payload.run = wbDispatchRun(run, keys);
    const list = await wbDispatchRequest('create', payload);
    ++wbSyncVersion;
    wbDispatches = list;
    wbReconcile();
    wbPlan = null;
    wbPageHash('reviews');
    document.getElementById('pageCanvas').scrollTop = 0;
    Object.assign(view, {
      module: 'reviews',
      runId: null,
      reviewBench: '',
      reviewStatus: '',
      reviewSearch: '',
      reviewPage: 1,
      samplePage: null,
      sampleSelected: [],
    });
    wbSetQuestionScope({ runId: run.id });
    UI.snackbar(`分发成功，共 ${items.reduce((n, d) => n + d.keys.length, 0)} 份评审`);
  } catch (e) {
    fail(e.message);
    plan.busy = false;
    wbRefreshAllocation();
    await wbRefreshDispatch();
  }
}
function wbQuestionAllocation(
  run,
  { include, assignedOnly = false, rows = wbDispatchedQuestions(run) } = {},
) {
  const scopes = new Map(wbBenchScopes(run).flatMap((s) => s.tasks.map((t) => [t.taskKey, s.id])));
  const result = [];
  run.tasks.forEach((task, i) => {
    const key = task.taskKey;
    if ((include && !include.has(key)) || (assignedOnly && !rows.has(key))) return;
    const row = rows.get(key),
      experts = row ? wbEffectiveAssignments(row) : [];
    const state = !row ? 'free' : row.submitted.length === row.expected ? 'done' : 'pending';
    const people = experts.map((d) => {
      const id = d.profileId || d.id,
        profile = wbProfile(d.profileId),
        name = profile?.name || d.name || id;
      const pending = !row.submitted.includes(d);
      return { id, name, pending, assignment: d, status: pending ? '待评审' : '已提交' };
    });
    const done = row?.submitted.length || 0,
      total = row?.expected || 0;
    result.push({
      run,
      key,
      i,
      title: wbQuestionText(task),
      task,
      row,
      bench: scopes.get(key),
      state,
      people,
      done,
      total,
      distribution: total ? wbReviewCode(done, total) : 'free',
    });
  });
  return result;
}
