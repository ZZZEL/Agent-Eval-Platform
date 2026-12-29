/* Expert assignments. A personal code identifies an expert. Each assignment limits the visible questions. */

function wbNewCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (v) => alphabet[v % 32]).join('');
}
function wbDispatchRun(run, keys) {
  const fields = [
    'taskKey',
    'taskId',
    'benchmarkId',
    'benchmark',
    'bench',
    'humanRubric',
    'prompt',
    'question',
    'instruction',
    'input',
    'businessTask',
    'businessContext',
    'businessGoal',
    'constraints',
    'businessCriteria',
    'steps',
    'finalAnswer',
    'finalActions',
    'documents',
    'missingFiles',
    'operationEvidence',
    'artifactEvidence',
  ];
  const selected = new Set(keys);
  const tasks = run.tasks.flatMap((t, i) => {
    if (!selected.has(t.taskKey)) return [];
    const evidence = Object.fromEntries(fields.filter((f) => t[f] !== undefined).map((f) => [f, t[f]]));
    evidence.sourceNumber = i + 1;
    if (evidence.businessCriteria === t.groundTruth) delete evidence.businessCriteria;
    return evidence;
  });
  return {
    id: run.id,
    name: run.name,
    status: '已完成',
    bench: run.benchmark,
    benchmarks: [...new Set(tasks.map(wbTaskBench))],
    tasks,
  };
}
function wbLocalDispatch(action, data) {
  if (action === 'roster') return wbLocalRoster();
  if (action === 'profile') return wbLocalProfile(data.profile, data.reset);
  // Preserve retired assignments and submitted scores when updating active jobs.
  const stored = JSON.parse(localStorage.getItem(WB_DISPATCH_STORE) || '[]');
  const retired = stored.filter((job) => WB_RETIRED_PRESETS.has(job.runId));
  const list = stored.filter((job) => !WB_RETIRED_PRESETS.has(job.runId));
  const persist = (jobs) => localStorage.setItem(WB_DISPATCH_STORE, JSON.stringify([...jobs, ...retired]));
  let upgraded = false;
  for (const job of list) if (wbUpgradeReviewRecords(job.reviews)) upgraded = true;
  if (upgraded) persist(list);
  if (action === 'list') return list;
  const d = list.find((x) => x.id === data.id);
  if (action === 'removeRun') {
    const { runId, versions } = data;
    if (wbExpertMode || !wbCanDeleteRun(runById(runId))) throw Error('请确认任务状态');
    if (JSON.stringify(versions) !== JSON.stringify(wbAssignmentVersions(list, runId)))
      throw Error('分发或评分已更新，请重新确认删除');
    const remaining = list.filter((d) => d.runId !== runId);
    if (versions.length) persist(remaining);
    if (!wbSaveRunRemoval(runId)) {
      if (versions.length) persist(list);
      throw Error('未能保存删除操作，请检查本地存储后重试');
    }
    return remaining;
  }
  if (action === 'removeProfile') {
    const roster = wbLocalRoster(),
      person = roster.find((p) => p.id === data.id);
    if (!person || person.version !== data.version) throw Error('账号已变更，请刷新后重试');
    const original = JSON.stringify(stored);
    for (const job of list)
      if (job.profileId === person.id) {
        job.removed = true;
        job.disabled = true;
        job.version++;
      }
    const next = roster.filter((p) => p !== person);
    persist(list);
    try {
      localStorage.setItem(WB_ROSTER_KEY, JSON.stringify(next));
    } catch (e) {
      localStorage.setItem(WB_DISPATCH_STORE, original);
      throw e;
    }
    return { roster: next, items: list };
  }
  if (action === 'create') {
    const roster = wbLocalRoster(),
      removed = load()?.removedRunIds;
    for (const item of [...data.items].reverse()) {
      if (WB_RETIRED_PRESETS.has(item.runId) || removed?.includes(item.runId))
        throw Error('来源任务已删除，请刷新页面');
      const person = roster.find((p) => p.id === item.profileId);
      if (!wbCanAssign(person)) throw Error('专家不可分发，请重新选择');
      if (!item.keys.length || list.some((x) => x.id === item.id || wbOverlaps(item, x)))
        throw Error('该专家已收到部分所选题目，请重新预览');
      list.unshift({ ...item, name: person.name, reviews: {} });
    }
  } else if (action === 'toggle' && d) {
    if (d.removed) throw Error('分发记录不可用，请刷新后重试');
    if (!data.disabled && d.profileId && list.some((other) => other !== d && wbOverlaps(d, other)))
      throw Error('该专家已有相同题目的任务');
    d.disabled = data.disabled;
    d.version++;
  } else {
    const person = wbLocalRoster().find((p) => p.loginCode === data.code);
    const allowed = list.filter(
      (x) =>
        !x.disabled && (person ? x.profileId === person.id : !x.profileId && x.code && x.code === data.code),
    );
    if (person?.enabled === false || (!person && !allowed.length))
      throw Error('登录码无效，请检查后重试或联系管理员');
    if (!['login', 'open', 'submit', 'submitMany'].includes(action)) throw Error('无效的评审操作');
    const name = person?.name || allowed[0]?.name;
    if (
      action === 'login' &&
      data.known &&
      JSON.stringify(data.known) === JSON.stringify(wbInboxRevision(name, allowed))
    )
      return { unchanged: true };
    const source = load();
    if (source) wbImportReal(source);
    const runs = new Map((source?.runs || []).map((r) => [r.id, r]));
    const summary = (x) => {
      const run = runs.get(x.runId),
        tasks = new Map(run?.tasks.map((t) => [t.taskKey, t]));
      const questions = x.keys.map((key) => {
        const task = tasks.get(key),
          review = x.reviews[key];
        return {
          key,
          taskId: task?.taskId ?? key,
          bench: (task && wbTaskBench(task)) || run?.bench,
          input: task ? wbQuestionText(task).slice(0, 320) : '—',
          done: !!review,
          updatedAt: review?.updatedAt,
        };
      });
      return {
        id: x.id,
        profileId: x.profileId,
        version: x.version,
        title: run?.name || x.title || x.runId,
        createdAt: x.createdAt,
        questions,
        updatedAt:
          x.updatedAt ||
          questions
            .map((q) => q.updatedAt)
            .filter(Boolean)
            .sort()
            .at(-1),
        total: x.keys.length,
        done: Object.keys(x.reviews).length,
      };
    };
    if (action === 'login') return { name, jobs: allowed.map(summary) };
    if (action === 'submitMany') {
      if (!Array.isArray(data.entries) || !data.entries.length) throw Error('请选择待提交的题目');
      const byId = new Map(allowed.map((job) => [job.id, job])),
        changed = new Set();
      for (const entry of data.entries) {
        const job = byId.get(entry.id);
        if (!job || job.version !== entry.version) throw Error('分发或评分已变更，请刷新题目列表');
        changed.add(job);
      }
      // Mutate an isolated copy. Publish once after every question passes validation.
      for (const entry of data.entries) {
        const job = byId.get(entry.id);
        wbRecordSubmission(job, runs.get(job.runId), entry);
      }
      const jobs = Array.from(changed, summary);
      persist(list);
      return jobs;
    }
    if (!allowed.includes(d)) throw Error('此任务已停用或不在你的评审范围内');
    if (action === 'open') {
      const run = runs.get(d.runId);
      if (!run) throw Error('来源任务不存在');
      return { assignment: d, run: wbDispatchRun({ ...run, benchmark: run.bench }, d.keys) };
    }
    if (action !== 'submit' || !d.keys.includes(data.key)) throw Error('无效的评审范围');
    if (d.version !== data.version) throw Error('评审记录已变更，请重新登录后再提交');
    wbRecordSubmission(d, runs.get(d.runId), data);
  }
  persist(list);
  return action === 'submit' ? d : list;
}
function wbRecordSubmission(d, run, data) {
  if (!d.keys.includes(data.key)) throw Error('无效的评审范围');
  if (Object.hasOwn(d.reviews, data.key)) throw Error('该题已提交，不能修改');
  const task = run?.tasks.find((t) => t.taskKey === data.key);
  if (!task || !data.review || data.review.averageCount || data.review.originalScale)
    throw Error('请完整填写评分');
  const rubric = wbRubric({ rubrics: { [data.key]: task.humanRubric } }, data.key);
  const fields = wbReviewFields(rubric, data.review);
  if (rubric ? Object.keys(fields.ratings).length !== rubric.dimensions.length : !fields.decision)
    throw Error('请完整填写评分');
  d.updatedAt = new Date().toISOString();
  d.reviews[data.key] = {
    ...fields,
    purpose: 'batch',
    batchId: 'HUMAN-' + d.runId,
    reviewer: d.name,
    updatedAt: d.updatedAt,
    criteriaVersion: rubric?.version || 'human-batch-v1',
    source: { runId: d.runId, taskKey: data.key },
  };
  d.version++;
}
async function wbDispatchRequest(action, data = {}) {
  if (!WB_SERVICE) {
    const local = () => wbLocalDispatch(action, data);
    return globalThis.navigator?.locks?.request ? navigator.locks.request(WB_DISPATCH_STORE, local) : local();
  }
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '评审服务不可用');
  return result;
}
function wbPanelRows(runId = '') {
  const rows = new Map(),
    sources = new Map();
  for (const d of wbDispatches) {
    if (runId && d.runId !== runId) continue;
    if (!sources.has(d.runId)) {
      const run = wbRun(d.runId),
        batch = wbActiveBatch(run);
      sources.set(d.runId, { run, batch, indices: new Map(batch?.sampleKeys.map((key, i) => [key, i])) });
    }
    const { run, batch, indices } = sources.get(d.runId);
    if (!batch) continue;
    for (const key of d.keys) {
      const index = indices.get(key);
      if (index === undefined) continue;
      const id = JSON.stringify([run.id, key]);
      if (!rows.has(id)) rows.set(id, { run, batch, key, index, experts: [], submitted: [] });
      const row = rows.get(id),
        review = d.reviews[key];
      row.experts.push(d);
      if (review && wbHumanSampleStatus({ ...batch, reviews: d.reviews }, key) === 'reviewed')
        row.submitted.push(d);
    }
  }
  for (const row of rows.values()) {
    const unique = new Map();
    for (const d of row.submitted) {
      const id = d.profileId || d.id,
        old = unique.get(id);
      if (!old || old.reviews[row.key].updatedAt < d.reviews[row.key].updatedAt) unique.set(id, d);
    }
    row.submitted = [...unique.values()];
    row.expected = new Set(
      [...row.experts.filter((d) => !d.disabled), ...row.submitted].map((d) => d.profileId || d.id),
    ).size;
  }
  return [...rows.values()].filter((row) => row.expected);
}
function wbMean(values) {
  return values.reduce((a, b) => a + b, 0) / values.length;
}
function wbAverageReview({ batch, key, submitted }) {
  const records = submitted.map((d) => d.reviews[key]),
    rubric = wbRubric(batch, key);
  const result = {
    purpose: 'batch',
    batchId: batch.id,
    reviewer: '专家平均分',
    averageCount: records.length,
    criteriaVersion: records[0].criteriaVersion,
    source: { runId: batch.runId, taskKey: key },
    updatedAt: records
      .map((v) => v.updatedAt)
      .sort()
      .at(-1),
  };
  if (!rubric) {
    result.decisionScores = records.map((v) => v.decision);
    result.ratio = wbMean(result.decisionScores.map(wbDecisionRatio));
    return result;
  }
  result.ratings = Object.fromEntries(
    rubric.dimensions.map((dim) => {
      const values = records.map((v) => v.ratings[dim.id].value);
      const value = values.every(Number.isFinite)
        ? wbMean(values)
        : values.every((v) => v === values[0])
          ? values[0]
          : null;
      return [dim.id, { value, values }];
    }),
  );
  return result;
}
function wbReconcile() {
  let changed = false;
  const scored = new Map();
  for (const row of wbPanelRows()) {
    const { batch, key, submitted } = row;
    if (!submitted.length) continue;
    if (!scored.has(batch)) scored.set(batch, new Set());
    scored.get(batch).add(key);
    const old = batch.reviews[key],
      next = wbAverageReview(row);
    if (JSON.stringify(old) === JSON.stringify(next)) continue;
    batch.reviews[key] = next;
    changed = true;
  }
  // A full assignment snapshot can omit a question entirely. Only discard derived averages.
  for (const batch of state.humanBatches || []) {
    const keys = scored.get(batch);
    for (const [key, review] of Object.entries(batch.reviews || {})) {
      if (review?.averageCount > 0 && !keys?.has(key)) {
        delete batch.reviews[key];
        changed = true;
      }
    }
  }
  if (changed) save();
  return changed;
}
async function wbRefreshDispatch(action = 'list', data = {}) {
  const version = ++wbSyncVersion;
  try {
    const list = await wbDispatchRequest(action, data);
    if (version !== wbSyncVersion) return false;
    if (!Array.isArray(list)) throw Error('评审记录格式异常');
    const changed = JSON.stringify(list) !== JSON.stringify(wbDispatches);
    wbDispatches = list;
    const scoresChanged = wbReconcile();
    if (changed) wbRefreshAllocation();
    if ((changed || scoresChanged) && ['overview', 'results', 'runs', 'reviews'].includes(view.module))
      renderApp();
    return true;
  } catch (e) {
    UI.snackbar('同步失败，请重试。' + e.message);
    return false;
  }
}
