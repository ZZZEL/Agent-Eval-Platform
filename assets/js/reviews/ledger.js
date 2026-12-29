// Global IA: explicit, bounded navigation state; all screens reference the same batch.
// One review ledger per run. Keep the old storage key so local reviews survive upgrades.
function wbEnsureLedger(data, r) {
  const ledgers = (data.humanBatches ??= []),
    prior = ledgers.filter((b) => b.runId === r.id);
  if (prior.length === 1 && prior[0].schema === 2) return prior[0];
  const keys = r.tasks.map((t) => t.taskKey),
    known = new Set(keys);
  const rubrics = Object.fromEntries(
    r.tasks.filter((t) => t.humanRubric).map((t) => [t.taskKey, wbCloneData(t.humanRubric)]),
  );
  const b = {
    schema: 2,
    id: 'HUMAN-' + r.id,
    runId: r.id,
    sampleKeys: keys,
    sampleIds: r.tasks.map((t) => t.taskId),
    createdAt: r.original?.completedAt || r.completedAt || r.created,
    reviews: {},
  };
  // Historical runs can have overlapping selections. Use the newest valid submission per key.
  for (const old of prior) {
    for (const k of old.sampleKeys) {
      if (!known.has(k)) continue;
      if (!rubrics[k] && old.rubrics?.[k]) rubrics[k] = old.rubrics[k];
      if (wbHumanSampleStatus(old, k) !== 'reviewed') {
        if (old.reviews[k] && !b.reviews[k]) b.reviews[k] = old.reviews[k];
        continue;
      }
      const v = old.reviews[k],
        prev = b.reviews[k];
      if (
        prev &&
        wbHumanSampleStatus({ ...b, rubrics }, k) === 'reviewed' &&
        Date.parse(prev.updatedAt) > Date.parse(v.updatedAt)
      )
        continue;
      b.reviews[k] = v;
      if (old.rubrics?.[k]) rubrics[k] = old.rubrics[k];
    }
  }
  if (Object.keys(rubrics).length) b.rubrics = rubrics;
  data.humanBatches = ledgers.filter((x) => x.runId !== r.id).concat(b);
  return b;
}
function wbBatches(r) {
  return wbHasReport(r) ? [wbEnsureLedger(state, r)] : [];
}
function wbActiveBatch(r) {
  return wbBatches(r)[0];
}
function wbMachineValid(t) {
  return wbSampleState(t).key === 'complete';
}
function wbAccuracySample(t) {
  return wbMachineValid(t) && typeof t.correct === 'boolean' && wbTaskBench(t) === 'browsecomp';
}
function wbTaskMachine(t) {
  return wbMachineValid(t) && typeof t.correct === 'boolean' && !Number.isFinite(t.machineMetrics?.score)
    ? t.correct
      ? '正确'
      : '错误'
    : wbSampleScore(t);
}

// Remove obsolete free text from stored expert records, never from task or judge data.
function wbUpgradeReviewRecords(reviews) {
  let changed = false;
  function drop(record, key) {
    if (record && typeof record === 'object' && Object.hasOwn(record, key)) {
      delete record[key];
      changed = true;
    }
  }
  for (const review of Object.values(reviews || {})) {
    for (const key of ['history', 'comment', 'note', 'suggestion']) drop(review, key);
    for (const ratings of [review?.ratings, review?.originalScale?.ratings]) {
      for (const rating of Object.values(ratings || {})) drop(rating, 'note');
    }
  }
  return changed;
}

function wbBatchProgress(b, keys = b.sampleKeys) {
  let valid = 0;
  for (const key of keys) {
    const status = wbHumanSampleStatus(b, key);
    if (status === 'reviewed') valid++;
  }
  return { total: keys.length, valid, processed: valid, pending: keys.length - valid };
}
function wbHumanSampleStatus(b, key) {
  const review = b.reviews[key],
    rubric = wbRubric(b, key);
  if (!review) return 'pending';
  if (review.averageCount > 0) return 'reviewed';
  const complete = rubric
    ? rubric.dimensions.every(
        (d) =>
          (d.overall && review.originalScale && !review.ratings[d.id]) ||
          wbRubricValid(d, review.ratings?.[d.id]),
      )
    : wbRatingValid(WB_DECISION, review.decision);
  return complete ? 'reviewed' : 'pending';
}

// Only formally submitted reviews count in either admin view.
function wbReviewComplete(row) {
  return row.person ? !row.person.pending : row.distribution === 'done';
}
function wbCompletionBadge(row) {
  return wbReviewComplete(row) ? UI.status('已完成', 'success') : UI.status('未完成', 'neutral');
}
function wbReviewCode(done, total) {
  return done === total ? 'done' : done ? 'active' : 'waiting';
}
function wbReviewBadge(status) {
  return UI.status(status, status === '已提交' ? 'success' : 'neutral');
}
// Use the same effective question/expert pairs as the task totals and reports.
// Keep only submitted work from historical, disabled assignments.
function wbEffectiveAssignments(row) {
  const unique = new Map();
  for (const d of [...row.submitted, ...row.experts]) {
    const id = d.profileId || d.id;
    if (!unique.has(id) && (!d.disabled || row.submitted.includes(d))) unique.set(id, d);
  }
  return [...unique.values()];
}
function wbReviewVote(batch, key, d) {
  const review = d.reviews[key],
    rubric = wbRubric(batch, key),
    individual = { ...batch, reviews: d.reviews };
  const score = rubric ? null : wbSampleHumanResult(individual, key),
    points = wbJudgeScore(wbHumanRatio(individual, key)).main;
  return { score, points, ratings: review.ratings };
}
function wbReviewDimensionScore(dim, vote) {
  const value = vote?.ratings?.[dim.id]?.value;
  if (!wbRatingValid(dim, value)) return '—';
  if (dim.type === 'number') return value;
  const label = wbRatingText(dim, value);
  if (dim.type === 'choice' && Number.isFinite(dim.weight) && Number.isFinite(value)) {
    return `${label}（${+(dim.weight * value).toFixed(2)}）`;
  }
  return label;
}
