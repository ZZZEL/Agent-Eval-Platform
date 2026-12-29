function wbDispatchInit() {
  if (!WB_SERVICE)
    window.addEventListener('hashchange', () => {
      if (!wbExpertMode && ['#expert', '#signed-out'].includes(location.hash)) location.reload();
      else if (!wbExpertMode) wbVisitPageLink();
    });
  if (wbExpertMode) {
    // Revalidate the current tab on history restoration without reviving unsent ratings.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && wbExpertMode) {
        UI.closeSheet();
        return wbRestoreExpert();
      }
    });
    wbRestoreExpert();
    window.addEventListener('focus', wbRefreshInbox);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) wbCancelAdvance();
      else wbRefreshInbox();
    });
    if (WB_SERVICE) setInterval(wbRefreshInbox, 15000);
    else
      window.addEventListener('storage', (event) => {
        if (event.key === WB_DISPATCH_STORE) return wbRefreshInbox();
        if (event.key !== WB_ROSTER_KEY || !wbLoginCode) return;
        const before = JSON.parse(event.oldValue || '[]').find((p) => p.loginCode === wbLoginCode);
        const after = JSON.parse(event.newValue || '[]').find((p) => p.id === before?.id);
        if (before && (!after || after.enabled === false || after.loginCode !== wbLoginCode)) {
          UI.closeSheet();
          wbLoginPage('请重新登录或联系管理员');
        } else if (before?.name !== after?.name) return wbRefreshInbox();
      });
    return;
  }
  wbStartAdmin();
}
function wbStartAdmin() {
  wbInitAdmin();
  if (WB_SERVICE) wbLoadRoster();
  else {
    wbRoster = wbLocalRoster();
    if (view.module === 'directory') renderApp();
  }
  if (WB_SERVICE || globalThis.navigator) wbRefreshDispatch();
  window.addEventListener('storage', (e) => {
    if (e.key === WB_DISPATCH_STORE) wbRefreshDispatch();
    if (e.key === WB_ROSTER_KEY) wbLoadRoster();
  });
  if (WB_SERVICE) {
    const refresh = () => {
      wbRefreshDispatch();
      wbLoadRoster();
    };
    window.addEventListener('focus', refresh);
    setInterval(() => {
      if (!document.hidden && ['reviews', 'directory', 'reviewEditor'].includes(view.module)) refresh();
    }, 5000);
  }
}

function wbInitAdmin() {
  renderAccountMenu();
  state = migrateDemoState(load());
  if (!state || !Array.isArray(state.models) || !Array.isArray(state.runs)) state = demoState();
  if (!Array.isArray(state.agentImages)) state.agentImages = state.wbEmpty ? [] : initialAgentImages();
  wbImportReal(state);
  wbSeedAgents();
  for (const b of WB_CATALOG_BENCH) {
    const edit = state.benchOverrides?.[b[0]];
    if (edit?.name && DIMS.includes(edit.dimension)) {
      b[1] = edit.name;
      b[2] = edit.dimension;
      if (['text', 'text,image'].includes(edit.modality)) b[5] = edit.modality;
    }
  }
  (state.customBenchmarks || []).forEach((b) => {
    if (!benchById(b[0])) {
      const custom = [...b];
      custom[7] = true;
      BENCHMARKS.push(custom);
    }
  });
  for (const key of [
    'customHarnesses',
    'humanScores',
    'reviewReasons',
    'businessReviews',
    'reviewQueue',
    'sampleAttention',
    'archivedReviewSets',
  ])
    delete state[key];
  for (const b of state.humanBatches || []) {
    delete b.drafts;
    wbUpgradeReviewRecords(b.reviews);
  }
  for (const r of wbResultRuns()) wbEnsureLedger(state, r);
  for (const r of state.runs) {
    if (r.demoStages && r.status === '运行中') wbSchedule(r.id);
  }
  save();
  if (
    typeof location !== 'undefined' &&
    ['#directory', '#runs', '#reviews', '#images', '#images/new'].includes(location.hash)
  )
    view.module = location.hash.slice(1).split('/')[0];
  renderApp();
  if (typeof location !== 'undefined' && location.hash === '#images/new') openImagePage();
}
function wbConfirmLeave(event) {
  if (
    wbBusinessDirty() ||
    wbWriting ||
    (view.module === 'reviewEditor' && (wbPlan?.busy || wbPlanDirty())) ||
    imageDraft?.dirty ||
    imageDraft?.saving
  ) {
    event.preventDefault();
    event.returnValue = '';
  }
}

document.getElementById('openExpert').onclick = wbOpenExpert;
document.getElementById('sheetClose').onclick = wbDismissSheet;
document.getElementById('sheetPanel').onclick = (event) => event.stopPropagation();
document.getElementById('sheetScrim').onclick = (event) => {
  if (event.target === event.currentTarget) wbDismissSheet();
};

window.addEventListener('beforeunload', wbConfirmLeave);
wbDispatchInit();
