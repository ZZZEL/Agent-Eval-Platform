function wbCriteriaGroups(rubric) {
  const groups = new Map();
  for (const dim of rubric.dimensions) {
    if (!groups.has(dim.group)) groups.set(dim.group, []);
    groups.get(dim.group).push(dim);
  }
  return [...groups];
}
function wbCriteriaScore(dims, getPoints) {
  const earned = dims.reduce((total, d) => total + getPoints(d), 0);
  const max = dims.reduce((total, d) => total + Math.max(0, d.weight), 0);
  return { earned, max, label: `${+earned.toFixed(2)} / ${max}` };
}
function wbCriteriaTotal(dims, getPoints) {
  return wbCriteriaScore(dims, getPoints).label;
}
function wbCriteriaComplete(t) {
  const dims = t.humanRubric?.dimensions;
  return (
    wbMachineValid(t) &&
    dims?.length &&
    dims.every((d) => Number.isFinite(t.machineItems?.[d.id]?.earned) && Number.isFinite(d.weight))
  );
}
function wbRatingField(dim, ratings) {
  const options = wbScoreOptions({
    dim,
    name: 'rubric-' + dim.id,
    value: ratings[dim.id]?.value,
    onChange: (v) => `wbRubricSet(${JSON.stringify(dim.id)},${JSON.stringify(v)})`,
  });
  if (dim.type === 'number')
    return `<div class="wb-rating-field wb-score-row">
    <strong>${esc(dim.label)}</strong>${options}
    ${dim.criterion ? `<p>${esc(dim.criterion)}</p>` : ''}
  </div>`;
  return `<fieldset class="wb-rating-field"><legend><strong>${esc(dim.label)}</strong></legend>
    ${dim.criterion ? `<p>${esc(dim.criterion)}</p>` : ''}${options}</fieldset>`;
}
function wbRatingProgress(dims, ratings) {
  return `${dims.filter((d) => wbRubricValid(d, ratings[d.id])).length} / ${dims.length}`;
}
function wbUpdateRatingProgress(rubric) {
  if (!rubric.dimensions.some((d) => d.group)) return;
  wbCriteriaGroups(rubric).forEach(([, dims], i) => {
    const node = document.getElementById('wbRated-' + i);
    if (node) node.textContent = wbRatingProgress(dims, view.businessForm.ratings);
  });
}
function wbRatingFields(rubric, ratings) {
  const fields = (dims) => dims.map((d) => wbRatingField(d, ratings)).join('');
  if (!rubric.dimensions.some((d) => d.group)) return fields(rubric.dimensions);
  const groups = wbCriteriaGroups(rubric);
  const first = groups.findIndex(([, dims]) => dims.some((d) => !wbRubricValid(d, ratings[d.id])));
  return groups
    .map(
      ([name, dims], i) =>
        `<details class="wb-criteria-group" ${i === Math.max(0, first) ? 'open' : ''}><summary>${esc(name || '其他')}<strong id="wbRated-${i}">${wbRatingProgress(dims, ratings)}</strong></summary>${fields(dims)}</details>`,
    )
    .join('');
}
function wbCloneData(value) {
  return JSON.parse(JSON.stringify(value));
}
// Read old local snapshots without changing their stored value keys.
function wbRubric(b, key) {
  const r = b?.rubrics?.[key];
  if (!r) return null;
  if (!r.dimensions.some((d) => d.type === 'binary' || d.type === 'scalar')) return r;
  return {
    ...r,
    dimensions: r.dimensions.map((d) => {
      if (d.type === 'binary')
        return { ...d, type: 'choice', options: d.options.map((label, value) => ({ value, label })) };
      if (d.type === 'scalar') return { ...d, type: 'scale', max: 5, step: 1 };
      return d;
    }),
  };
}
function wbRubricSet(id, value) {
  if (wbReviewLocked()) return;
  const c = view.businessCase,
    rubric = wbRubric(wbCurrentBatch(), c?.key),
    dim = rubric?.dimensions.find((d) => d.id === id);
  if (!dim) return;
  if (!wbRatingValid(dim, value)) {
    if (dim.type !== 'number') return;
    value = null;
  }
  view.businessForm.ratings[id] = { value };
  wbSyncScore(dim, 'rubric-' + id, value);
  wbUpdateRatingProgress(rubric);
  wbSyncReviewAction(dim.type === 'number');
}
function wbRubricValid(dim, rating) {
  return !!rating && wbRatingValid(dim, rating.value);
}
function wbResultEvidence(t, rubric) {
  if (t.documents)
    return `<section class="wb-chat-evidence"><h4>交付文件</h4>
    ${t.missingFiles?.length ? `<p>归档中缺少 ${esc(t.missingFiles.join('、'))}。以下为工作区保留的 Markdown 文件。</p>` : ''}
    ${t.documents.map((doc) => `<h4>${esc(doc.name)}</h4>${wbAnswerText(doc.text)}`).join('')}</section>`;
  const evidence = (title, value) =>
    `<section class="wb-chat-evidence"><h4>${title}</h4>${wbBusinessReadable(value)}</section>`;
  if (rubric?.contentType === 'operation') {
    const e = t.operationEvidence || {};
    return (
      evidence('操作前状态', e.before) +
      evidence('确认与操作记录', { 确认: e.confirmation, 操作: e.actions }) +
      evidence('操作后状态', e.after) +
      evidence('完成凭证', e.receipt)
    );
  }
  if (rubric?.contentType === 'artifact' && t.artifactEvidence) {
    const a = t.artifactEvidence;
    return `<section class="wb-chat-evidence"><h4>${esc(a.title)}</h4>
      ${a.sections.map(([h, text]) => `<h5>${esc(h)}</h5><p>${esc(text)}</p>`).join('')}
      <h4>预算表预览</h4>${UI.table({ label: '预算表预览', columns: a.columns.map((label, i) => UI.col(label, (row) => row[i])), rows: a.rows, flexMin: 100 })}
      <p>合计 ${esc(a.total)} 元 / 预算 ${esc(a.budget)} 元 · 余量 ${a.budget - a.total} 元</p></section>`;
  }
  return wbBusinessHas(t.finalActions)
    ? evidence('操作记录', t.finalActions) + '<p class="muted">未提供独立完成凭证，不代表动作已成功。</p>'
    : '';
}
function wbRubricGroups(b) {
  const groups = new Map();
  for (const key of b.sampleKeys) {
    const rubric = wbRubric(b, key);
    if (!rubric) continue;
    const submitted = wbHumanSampleStatus(b, key) === 'reviewed';
    for (const d of rubric.dimensions) {
      const id = JSON.stringify([rubric.version, rubric.contentType, d]);
      const content = { question: '问答', operation: '操作', artifact: '产物' }[rubric.contentType];
      if (!groups.has(id))
        groups.set(id, {
          dim: d,
          label: content ? content + ' · ' + d.label : d.label,
          total: 0,
          valid: 0,
          pending: 0,
          sum: 0,
          counts: new Map(),
        });
      const g = groups.get(id),
        rating = b.reviews[key]?.ratings?.[d.id];
      g.total++;
      if (!submitted || !rating) {
        g.pending++;
        continue;
      }
      const { value } = rating;
      const votes = rating.values || [value];
      g.valid++;
      for (const v of votes) g.counts.set(v, (g.counts.get(v) || 0) + 1);
      if (d.type !== 'choice') g.sum += value;
      else if (wbRatingOptions(d).length === 2)
        g.sum += votes.filter((v) => v === wbRatingOptions(d)[1].value).length / votes.length;
    }
  }
  return Array.from(groups.values(), (g) => {
    const d = g.dim,
      options = wbRatingOptions(d);
    // A choice is categorical, even when its labels or stored keys are numbers.
    const binary = d.type === 'choice' && options.length === 2;
    const mean = !g.valid ? null : binary ? g.sum / g.valid : d.type === 'choice' ? null : g.sum / g.valid;
    const distribution = Array.from(g.counts, ([v, n]) => `${wbRatingText(d, v)} × ${n}`).join(' · ');
    let result = '暂无有效评审';
    if (g.valid) {
      if (binary) result = `${options[1].label}占比 ${(mean * 100).toFixed(1)}%`;
      else if (d.type === 'choice') result = `已选 ${g.valid} 次`;
      else if (d.type === 'number') result = `均分 ${mean.toFixed(2)} / 100`;
      else result = `均分 ${mean.toFixed(2)} / ${d.max ?? 5}`;
    }
    return {
      label: g.label,
      type: d.type,
      title: wbRatingTitle(d),
      result,
      distribution,
      mean,
      total: g.total,
      valid: g.valid,
      pending: g.pending,
    };
  });
}
