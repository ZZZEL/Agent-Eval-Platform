const WB_RESOURCES = [
  ['models', '模型'],
  ['images', '智能体'],
  ['benchmarks', '评测集'],
];
const WB_NAV = [
  {
    section: '评测',
    items: [
      ['runs', '评测任务'],
      ['reviews', '专家评审'],
      ['results', '评测结果'],
    ],
  },
  { section: '资源', items: WB_RESOURCES },
  { section: '人员', items: [['directory', '专家管理']] },
];

function wbOpenRun(id, tab = 'overview', origin = 'runs') {
  if (origin !== 'results') view.sourceReport = null;
  UI.closeSheet();
  Object.assign(view, {
    detailReturn: origin,
    runId: id,
    runTab: tab === 'logs' ? 'logs' : 'overview',
    module: 'runs',
    wbTaskFilter: 'all',
    collapsedSets: [],
    taskPages: {},
    samplePage: null,
    sampleSelected: [],
  });
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbOpenResult(id, focus = 'machine', bench) {
  if (view.module !== 'results' || !view.runId) {
    const task = view.module === 'runs';
    view.reportReturn = {
      sampleSelected: view.sampleSelected,
      module: task ? 'runs' : 'results',
      runId: task ? view.runId : null,
      runTab: view.runTab,
      detailReturn: view.detailReturn,
      scrollTop: document.getElementById('pageCanvas').scrollTop,
    };
  }
  UI.closeSheet();
  Object.assign(view, {
    samplePage: null,
    sampleSelected: [],
    analysis: wbAnalysisState(bench ?? (view.module === 'results' && !view.runId ? view.resultBench : null)),
    detailReturn: 'results',
    runId: id,
    reportFocus: focus === 'human' ? 'human' : 'machine',
    module: 'results',
  });
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
}
// A return to the same task/result restores its state without building a navigation loop.
function wbSourceTask() {
  view.sourceReport = {
    runId: view.runId,
    analysis: view.analysis,
    sampleSelected: view.sampleSelected,
    reportFocus: view.reportFocus,
    reportReturn: view.reportReturn,
    scrollTop: document.getElementById('pageCanvas').scrollTop,
  };
  if (view.reportReturn?.module === 'runs' && view.reportReturn.runId === view.runId) return wbReturnReport();
  wbOpenRun(view.runId, 'overview', 'results');
}
function wbBackToResult() {
  const { scrollTop, ...report } = view.sourceReport;
  if (report.reportReturn?.module === 'runs')
    report.reportReturn = {
      ...report.reportReturn,
      sampleSelected: view.sampleSelected,
      runTab: view.runTab,
      scrollTop: document.getElementById('pageCanvas').scrollTop,
    };
  Object.assign(view, report, { module: 'results', sourceReport: null });
  renderApp();
  document.getElementById('pageCanvas').scrollTop = scrollTop;
}
function wbTaskTab(tab) {
  if (!['overview', 'logs'].includes(tab)) return;
  view.runTab = tab === 'logs' ? 'logs' : 'overview';
  renderApp();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbHasReport(r) {
  return !!r && r.status === '已完成' && r.tasks.length > 0;
}
function wbResultRuns() {
  return wbRuns().filter(wbHasReport);
}

function navTo(id, tab) {
  if (wbExpertMode || (!WB_NAV.some((group) => group.items.some(([key]) => key === id)) && id !== 'overview'))
    return;
  if (id === 'overview') id = 'runs';
  if (view.module === 'reviewEditor' && wbPlan) {
    if (!wbDiscardPlan()) return;
    wbPlan = null;
  }

  if (imageDraft) {
    if (!imageLeaveAllowed()) return;
    releaseImagePicture();
    imageDraft = null;
  }
  if (typeof location !== 'undefined' && location.hash === '#images/new') wbPageHash(id);
  Object.assign(view, {
    reviewTab: 'experts',
    detailExpert: '',
    detailRun: '',
    reviewPage: 1,
    questionPage: 1,
    samplePage: null,
  });
  UI.closeSheet();
  view.module = id;
  if (id === 'runs' || id === 'results') {
    view.runId = null;
    if (tab && tab !== 'runs') view.runTab = tab;
  }
  renderApp();
  const canvas = document.getElementById('pageCanvas');
  if (canvas) canvas.scrollTop = 0;
}
function wbSampleActions(r) {
  if (view.module !== 'runs' || !wbHasReport(r)) return '';
  const selected = new Set(view.sampleSelected);
  const keys = r.tasks.filter((t) => selected.has(t.taskKey) && wbTaskReviewable(t));
  if (!wbActiveBatch(r)) return '';
  return UI.button({
    label: '分发' + (keys.length ? `（${keys.length}）` : ''),
    variant: 'filled',
    disabled: !keys.length,
    action: 'wbOpenDispatchPage()',
  });
}
// Keep controls mounted while filtering so input focus and toolbar positions stay stable.
function wbUpdateList(key, value) {
  view[key] = value;
  if (view.module === 'reviews') {
    view[wbReviewPageKey()] = 1;
    document.getElementById('pageCanvas').scrollTop = 0;
  }
  if (view.module === 'results' && ['resultBench', 'resultJudge', 'resultReview'].includes(key))
    return renderApp();
  document.getElementById('pageBody').innerHTML = wbRenderList(wbList(view.module));
}
function wbHeaderToolbar({ search, filters }, actions) {
  return UI.listToolbar({
    search: search && {
      label: search[1],
      value: view[search[0]] || '',
      onInput: `wbUpdateList('${search[0]}',this.value)`,
    },
    filters: filters.map((f) => ({ ...f, onChange: `wbUpdateList('${f.key}',this.value)` })),
    actions,
  });
}

function wbViewResultsButton(run, action) {
  return wbHasReport(run) ? wbBtn('查看结果', action, true) : '';
}
function renderShell(list) {
  document.getElementById('navDrawer').innerHTML = WB_NAV.map(
    (g) =>
      `${g.section ? `<div class="m3-nav-section">${g.section}</div>` : ''}${g.items.map(([id, name]) => `<button class="m3-nav-item ${view.module === id || (id === 'runs' && view.module === 'create') || (id === 'runs' && view.module === 'reviewEditor') ? 'active' : ''}" title="${name}" aria-label="${name}" onclick="navTo('${id}')"><span class="m3-nav-label"><span class="m3-nav-icon">${wbIcon(id)}</span>${name}</span></button>`).join('')}`,
  ).join('');
  const name =
    view.module === 'create'
      ? '新建评测'
      : WB_NAV.flatMap((g) => g.items).find((x) => x[0] === view.module)?.[1] || '工作台';
  const r = ['runs', 'results'].includes(view.module) && view.runId ? wbRun(view.runId) : null;
  const crumbs =
    view.module === 'create'
      ? [{ label: '评测任务', action: "navTo('runs')" }, { label: '新建评测' }]
      : r
        ? [{ label: name, action: `navTo('${view.module}')` }, { label: r.name }]
        : [{ label: name }];
  if (r && view.samplePage) return wbSampleShell(r, crumbs);
  document.getElementById('topBreadcrumb').innerHTML = UI.breadcrumb(crumbs);
  let cta = '';
  if (view.module === 'overview' || (view.module === 'runs' && !r))
    cta = wbBtn('+ 新建评测', 'openRunWizard()', true);
  if (view.module === 'images') cta = wbBtn('+ 添加智能体', 'openImagePage()', true);
  if (view.module === 'benchmarks') cta = wbBtn('+ 添加评测集', 'openRegisterBenchSheet()', true);
  if (view.module === 'models') cta = wbBtn('+ 添加模型', 'openRegisterModelSheet()', true);
  if (view.module === 'directory') cta = wbBtn('+ 新增专家', 'wbProfileEditor()', true);
  let back = '';
  if (r) {
    const id = JSON.stringify(r.id);
    if (view.module === 'results') {
      back = 'wbReturnReport()';
      cta = UI.button({ label: '来源任务', variant: 'outlined', action: 'wbSourceTask()' });
    } else {
      const fromReport = view.detailReturn === 'results' && view.sourceReport;
      back = fromReport ? 'wbBackToResult()' : "navTo('runs')";
      cta = '';
      if (r.status === '执行失败' && view.runTab !== 'logs')
        cta += wbBtn('查看日志', "wbTaskTab('logs')", true);
      cta += wbViewResultsButton(
        r,
        view.sourceReport?.runId === r.id ? 'wbBackToResult()' : `wbOpenResult(${id})`,
      );
    }
  }
  const title = r ? r.name : name;
  document.getElementById('pageHeader').innerHTML =
    UI.pageHeader({
      title,
      back,
      toolbar: list && view.module !== 'reviews' ? wbHeaderToolbar(list, cta) : '',
      actions: list ? '' : cta,
    }) + (view.module === 'reviews' && list ? wbReviewControls(list) : '');
}
function renderApp() {
  if (wbExpertMode) {
    if (wbExpert) return wbExpertShell();
    if (wbLoginCode) return wbRenderInboxHome();
    return;
  }
  if (view.module === 'reviewEditor' && wbPlan) return;
  if (view.module === 'create') {
    renderRunWizard();
    return;
  }
  const detail = ['runs', 'results'].includes(view.module) && view.runId;
  const list = detail ? null : wbList(view.module);
  renderShell(list);
  document.body.classList.remove('wb-review-active');
  const pages = { overview: renderWorkbenchOverview, runs: renderTaskWorkspace, results: renderReportDetail };
  document.getElementById('pageBody').innerHTML = list
    ? wbRenderList(list)
    : view.samplePage && ['runs', 'results'].includes(view.module)
      ? renderSamplePage()
      : (pages[view.module] || renderWorkbenchOverview)();
  if (view.module === 'runs' && view.runId && !view.samplePage) {
    const run = wbRun(view.runId);
    if (view.runTab !== 'logs' && view.sampleSelected?.length) wbSyncSelectionHeader();
    const clock = document.getElementById('wbDuration');
    if (clock && run?.status === '运行中')
      setTimeout(function tick() {
        if (!clock.isConnected || run.original.status !== '运行中') return;
        clock.textContent = wbTaskDuration(run);
        setTimeout(tick, 1000);
      }, 1000);
  }
}

function wbPageHash(name) {
  if (typeof history === 'undefined' || typeof location === 'undefined' || location.hash === '#' + name)
    return;
  history.replaceState(history.state, '', '#' + name);
}
function wbVisitPageLink() {
  const name = location.hash.slice(1);
  if (name === 'images/new') {
    navTo('images');
    if (view.module === 'images') openImagePage();
  } else if (['directory', 'runs', 'reviews', 'images'].includes(name)) navTo(name);
}
