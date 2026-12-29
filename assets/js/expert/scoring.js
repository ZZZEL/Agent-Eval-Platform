// The three human inputs are independent of benchmark and machine metric types.
const WB_DECISION = {
  type: 'choice',
  label: '业务结论',
  options: [
    { value: 'acceptable', label: '可以直接用' },
    { value: 'revise', label: '修改后可用' },
    { value: 'reject', label: '不能用' },
  ],
};
function wbRatingOptions(d) {
  if (d.type === 'choice')
    return (d.options || []).map((o) => (typeof o === 'object' ? o : { value: o, label: String(o) }));
  if (d.type !== 'scale') return [];
  const { max = 5, step = 1 } = d;
  if (
    !Number.isInteger(step) ||
    step < 1 ||
    !Number.isInteger(max) ||
    max > 100 ||
    max < step * 2 ||
    max % step
  )
    return [];
  return Array.from({ length: max / step }, (_, i) => ({
    value: (i + 1) * step,
    label: String((i + 1) * step),
  }));
}
function wbRatingValid(d, value) {
  if (d.type === 'number') return Number.isInteger(value) && value >= (d.min ?? 1) && value <= 100;
  return wbRatingOptions(d).some((o) => o.value === value);
}
function wbRatingTitle(d) {
  if (d.type === 'choice') return d.options.length === 2 ? '二元判断' : `${d.options.length} 项单选`;
  if (d.type === 'scale') return `${d.step ?? 1}–${d.max ?? 5} 分`;
  return `${d.min ?? 1}–100 分`;
}
function wbRatingSummary(dim, rating) {
  if (!rating.values) return wbRatingText(dim, rating.value);
  if (dim.type !== 'choice')
    return `${+rating.value.toFixed(2)} / ${dim.type === 'number' ? 100 : (dim.max ?? 5)}`;
  return [...new Set(rating.values)]
    .map((v) => `${wbRatingText(dim, v)} × ${rating.values.filter((x) => x === v).length}`)
    .join(' · ');
}
function wbRatingText(d, value) {
  if (!wbRatingValid(d, value)) return '待评审';
  if (d.type === 'choice') return String(wbRatingOptions(d).find((o) => o.value === value).label);
  if (d.type === 'scale') return `${value} / ${d.max ?? 5}`;
  return `${value} / 100`;
}
function wbNumberInput(id, input) {
  const raw = input.value,
    valid = /^(?:[1-9]\d?|100)$/.test(raw) || (raw === '0' && input.min === '0');
  const invalid = !valid && (!!raw || !!input.validity?.badInput);
  // Clear rejected values so neither a truncated score nor an old score can advance the queue.
  if (invalid) input.value = '';
  input.setAttribute('aria-invalid', String(invalid));
  document.getElementById('error-' + input.id).hidden = !invalid;
  wbRubricSet(id, valid ? Number(raw) : null);
}
function wbScoreOptions({ dim, name, value, onChange }) {
  const controlId = 'score-' + name,
    change = (v) => esc(onChange(v)),
    label = esc(dim.label);
  let main;
  if (dim.type === 'number') {
    const min = dim.min ?? 1,
      current = wbRatingValid(dim, value) ? value : '';
    main = `<input class="m3-input wb-number-score" id="${esc(controlId)}" type="number" inputmode="numeric"
      min="${min}" max="100" step="1" autocomplete="off" aria-label="${label}" aria-describedby="error-${esc(controlId)}"
      value="${current}" oninput="wbNumberInput(${esc(JSON.stringify(dim.id))},this)">
      <div hidden class="wb-number-error" id="error-${esc(controlId)}" role="alert">仅接受 ${min}–100 的整数</div>`;
  } else {
    const options = wbRatingOptions(dim);
    const columns =
      options.length <= 5 ? options.length : Math.ceil(options.length / Math.ceil(options.length / 5));
    const weighted =
      dim.type === 'choice' &&
      Number.isFinite(dim.weight) &&
      options.length === 2 &&
      options.every((o) => [0, 1].includes(o.value));
    main = `<div class="wb-score-main" role="radiogroup" aria-label="${label}" style="--score-option-count:${columns}">${options
      .map((o, i) => {
        const checked = value === o.value;
        const points = weighted ? dim.weight * o.value : o.score;
        const score = Number.isFinite(points) ? ` · ${points} 分` : '';
        return `<label class="wb-score-option"><input type="radio" id="${esc(controlId)}-${i}" name="${esc(name)}" value="${i}" ${checked ? 'checked' : ''} onchange="${change(o.value)}"><strong>${esc(o.label)}${score}</strong></label>`;
      })
      .join('')}</div>`;
  }
  return `<div class="wb-score-options" data-score-component="standard" data-scorer="${esc(dim.type)}">${main}</div>`;
}
function wbSyncScore(dim, name, value) {
  if (dim.type === 'number') return;
  const base = 'score-' + name;
  const options = wbRatingOptions(dim),
    selected = options.findIndex((o) => o.value === value);
  options.forEach((_, i) => {
    const el = document.getElementById(base + '-' + i);
    if (el) el.checked = i === selected;
  });
  if (selected >= 0) document.getElementById(base + '-' + selected)?.focus?.({ preventScroll: true });
}
function wbBusinessChoose(decision) {
  if (wbReviewLocked() || !wbRatingValid(WB_DECISION, decision)) return;
  view.businessForm.decision = decision;
  wbSyncReviewAction();
  wbSyncScore(WB_DECISION, 'business-decision', decision);
}

// The form only contains editable scores, separate from the submitted record.
function wbReviewFields(rubric, review) {
  if (!rubric) return { decision: wbRatingValid(WB_DECISION, review?.decision) ? review.decision : '' };
  const ratings = Object.fromEntries(
    rubric.dimensions
      .filter((d) => wbRubricValid(d, review?.ratings?.[d.id]))
      .map((d) => [d.id, { value: review.ratings[d.id].value }]),
  );
  return { ratings };
}
function wbLoadReviewForm(batch, key) {
  const q = wbInboxRows[wbInboxIndex()],
    submitted = wbHumanSampleStatus(batch, key) === 'reviewed';
  if (submitted) {
    if (q) {
      q.done = true;
      delete q.edit;
    }
    view.businessForm = null;
    return;
  }
  view.businessForm = wbReviewFields(wbRubric(batch, key), q?.edit?.review || batch.reviews[key]);
}

function wbSyncReviewAction(numeric = false) {
  const q = wbInboxRows[wbInboxIndex()];
  if (!q || q.done || wbReviewLocked()) return;
  const rubric = wbRubric(wbCurrentBatch(), q.key),
    review = wbReviewFields(rubric, view.businessForm);
  const ready = wbReviewReady(rubric, review),
    advance = ready && (!q.edit?.ready || wbAdvanceTimer != null);
  wbCancelAdvance();
  if (ready || Object.keys(review.ratings || {}).length) q.edit = { review, ready };
  else delete q.edit;
  const indicator = document.getElementById('wbReviewReady');
  if (indicator) {
    const status = wbQuestionStatus(ready);
    indicator.dataset.state = status.state;
    const current = document.getElementById('wbQuestionGrid')?.querySelector?.('[aria-current]');
    if (current) {
      current.dataset.state = status.state;
      current.setAttribute('aria-label', `第 ${current.textContent} 题，${status.label}`);
    }
    const label = document.getElementById('wbReviewLabel');
    if (label.textContent !== status.label) label.textContent = status.label;
  }
  wbSyncSubmission();
  if (advance) wbScheduleAdvance(q, numeric);
}
function wbBusinessHas(value) {
  return (
    value !== null &&
    value !== undefined &&
    (typeof value === 'string'
      ? !!value.trim()
      : Array.isArray(value)
        ? value.some(wbBusinessHas)
        : typeof value === 'object'
          ? Object.values(value).some(wbBusinessHas)
          : true)
  );
}
function wbBusinessReadable(value) {
  if (!wbBusinessHas(value)) return '<span class="muted">未提供</span>';
  if (Array.isArray(value))
    return (
      '<ul class="wb-business-list">' +
      value.map((v) => '<li>' + wbBusinessReadable(v) + '</li>').join('') +
      '</ul>'
    );
  if (typeof value === 'object') {
    const labels = {
      role: '角色',
      content: '内容',
      user: '用户',
      assistant: '助手',
      system: '任务设定',
      goal: '目标',
      constraints: '约束',
      context: '背景',
      request: '需求',
      question: '问题',
      answer: '回答',
      result: '结果',
      status: '状态',
      title: '标题',
      text: '正文',
      description: '说明',
      url: '链接',
      source: '来源',
      name: '名称',
      expected: '预期',
      rules: '规则',
      steps: '步骤',
      input: '输入',
      output: '输出',
      message: '信息',
    };
    return (
      '<dl class="wb-business-fields">' +
      Object.entries(value)
        .filter(([, v]) => wbBusinessHas(v))
        .map(
          ([k, v]) =>
            '<div><dt>' +
            esc(labels[k] || k) +
            '</dt><dd>' +
            wbBusinessReadable(
              k === 'role' ? { user: '用户', assistant: '助手', system: '任务设定' }[v] || v : v,
            ) +
            '</dd></div>',
        )
        .join('') +
      '</dl>'
    );
  }
  return '<div class="wb-business-text">' + esc(String(value)) + '</div>';
}
