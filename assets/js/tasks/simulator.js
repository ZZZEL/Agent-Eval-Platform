const wbTimers = new Set();
// Only the local simulator advances samples. Imported results stay immutable.
function wbSampleMaterial(config, taskId, ok, task, indexInSet) {
  const bench = config?.benchmarkConfig,
    id = config?.benchmark || config?.id;
  const position = () => indexInSet ?? Math.max(0, config?.sampleIds?.indexOf(taskId) ?? 0);
  if (bench?.[7]) {
    // Custom snapshots drop the original sample array after the tasks have been built.
    const source = task
      ? { question: task.prompt, answer: task.groundTruth }
      : bench[8]?.samples?.[position()];
    const answer = source?.answer;
    if (answer)
      return {
        prompt: source.question,
        groundTruth: answer,
        finalAnswer: ok ? answer : '现有信息不足以确定答案。',
      };
    return {
      prompt: source?.question,
      finalAnswer: ok ? '已按任务说明完成操作并提交结果。' : '操作结束，未能提交完整结果。',
    };
  }
  const index = position() % 8;
  if (Object.hasOwn(WB_TOUR_CASES, id)) {
    const material = wbTourMaterial(id, index, ok);
    material.groundTruth ??= wbTourMaterial(id, index, true).finalAnswer;
    return material;
  }
  const n = index + 1,
    area = ['东区', '西区', '南区', '北区', '中心区', '沿江区', '新城区', '高新区'][index];
  const entry = (prompt, groundTruth, wrong) => ({
    prompt,
    groundTruth,
    finalAnswer: ok ? groundTruth : wrong,
  });
  switch (bench?.[2]) {
    case '工具调用':
      return entry(
        `${area}仓库有 ${30 + n} 件库存，其中 ${n + 3} 件已预留。查询可用库存并判断能否一次发出 28 件，请勿创建订单。`,
        '可用库存为 27 件，还差 1 件，不能一次发出。未创建订单。',
        `当前有 ${30 + n} 件，可以一次发出。`,
      );
    case '科学推理':
      return entry(
        `一辆小车用 ${n + 2} 秒行驶了 ${(n + 2) * (n + 3)} 米。求全程平均速度并列出计算过程。`,
        `平均速度 = 总路程 ÷ 总时间 = ${(n + 2) * (n + 3)} ÷ ${n + 2} = ${n + 3} 米/秒。`,
        `平均速度是 ${n + 2} 米/秒。`,
      );
    case '智能体编程':
      return entry(
        `用 Python 对列表 [${n + 2}, ${n}, ${n + 2}] 去重，保持首次出现顺序。写出表达式及结果。`,
        `list(dict.fromkeys([${n + 2}, ${n}, ${n + 2}])) 得到 [${n + 2}, ${n}]。`,
        `sorted(set([${n + 2}, ${n}, ${n + 2}])) 得到 [${n}, ${n + 2}]。`,
      );
    case 'GUI 与系统':
      return entry(
        `在日历中为${area}团队安排 12 月 ${n + 8} 日 14:00 的进度会，时长 45 分钟，提前 10 分钟提醒。列出保存的设置。`,
        `${area}进度会已保存，12 月 ${n + 8} 日 14:00–14:45，13:50 提醒。`,
        `已保存 12 月 ${n + 8} 日 14:00–14:45 的${area}进度会，未开启提醒。`,
      );
    case '生产力':
      return entry(
        `${area}本月计划交付 ${n * 20} 份报告，已交 ${n * 15} 份。请写一行周报，包含完成率和剩余量。`,
        `${area}本月交付进度为 75%，还需完成 ${n * 5} 份报告。`,
        `${area}已完成 75%。`,
      );
    default:
      return entry(
        `根据${area}图书馆上月公告（周四闭馆）与本月公告（周二闭馆），确认本月闭馆日并注明采用的来源。`,
        `根据${area}图书馆本月公告，本月每周二闭馆。`,
        `根据${area}图书馆上月公告，每周四闭馆。`,
      );
  }
}
function wbDemoSamples(r) {
  const configs = r.snapshot?.benchmarks;
  const ids = r.sampleIds?.length
    ? r.sampleIds
    : r.snapshot?.sampleIds?.length
      ? r.snapshot.sampleIds
      : wbScopeIds(r.bench);
  return (configs || [r.snapshot]).flatMap((config) =>
    (config?.sampleIds || ids).map((sample, i) => {
      const benchmarkId = config?.benchmark || r.bench;
      const taskKey = (configs ? benchmarkId + '/' : '') + sample + '--' + hash32(r.id + sample);
      const { prompt, groundTruth, dimensions } = wbSampleMaterial(config, sample, true, null, i);
      const task = {
        benchmarkId,
        taskKey,
        taskId: sample,
        prompt,
        groundTruth,
        state: 'pending',
        status: 'pending',
        steps: [],
        stepsCount: 0,
      };
      if (dimensions && ['deepresearch_bench', 'researchrubrics'].includes(benchmarkId))
        task.humanRubric = wbDemoRubric(benchmarkId, dimensions);
      return task;
    }),
  );
}
function wbAdvanceSample(r, t) {
  const stage = wbSampleState(t).key;
  const config = r.snapshot?.benchmarks?.find((c) => c.id === t.benchmarkId) || r.snapshot;
  const base = config?.agentImage
    ? config.agentImage.ref + (config.model || '')
    : r.model + (config?.harness || r.harness);
  const target = config?.agent
    ? base +
      JSON.stringify([
        config.modelConfig?.params,
        config.harnessParams,
        config.systemPrompt,
        config.agent.package?.configId,
        config.agentImage?.command,
        config.agentImage?.package?.configId,
      ])
    : base;
  const ok = hash32(t.taskId + target) % 4 !== 0;
  const material = wbSampleMaterial(config, t.taskId, ok, t);
  const now = new Date().toISOString();
  if (stage === 'waiting') {
    t.state = t.status = 'running';
    t.steps.push({ id: 1, started_at: now, assistant: '读取任务与约束', obs: t.prompt });
  } else if (stage === 'running') {
    t.state = 'normal';
    t.status = 'completed';
    t.scoreStatus = 'scoring';
    t.steps.at(-1).finished_at = now;
    t.finalAnswer = material.finalAnswer;
    t.steps.push({ id: 2, started_at: now, assistant: '生成回答', obs: t.finalAnswer });
  } else if (stage === 'scoring') {
    t.scoreStatus = 'completed';
    t.correct = ok;
    if (t.humanRubric) wbDemoDimensionScores(t, Math.max(0, config?.sampleIds?.indexOf(t.taskId) ?? 0) % 8);
    const answer = t.steps.at(-1);
    const started = Date.parse(answer.started_at);
    answer.finished_at = Number.isFinite(started)
      ? new Date(started + (Date.parse(now) - started) * 0.75).toISOString()
      : now;
    t.steps.push({
      id: 3,
      started_at: answer.finished_at,
      finished_at: now,
      assistant: '评分完成',
      obs: '已记录裁判评分',
    });
    t.issues = [];
    t.badcaseFlags = [];
  }
  t.steps.at(-1).stageLabel = t.steps.at(-1).assistant;
  t.stepsCount = t.steps.length;
}
function wbRefreshDemo(r) {
  if (view.module === 'create' || (view.runId && view.runId !== r.id)) return;
  if (
    !['overview', 'runs'].includes(view.module) &&
    !(r.status === '已完成' && ['results', 'reviews'].includes(view.module))
  )
    return;
  if (view.module === 'runs' && view.runId === r.id && r.status === '运行中') {
    // Leave the status filter and elapsed-time clock mounted.
    if (!view.samplePage) {
      const run = wbRun(r.id),
        { done, total } = wbTaskProgress(run);
      document.getElementById('wbExecutionProgress').innerHTML = wbProgressLine('执行进度', done, total);
      if (view.runTab !== 'logs') wbRefreshTaskRows(run);
      return;
    }
    const current = r.tasks.find((t) => t.taskKey === view.samplePage.taskKey);
    if (current && wbSampleState(current).settled && current.stepsCount === view.samplePage.renderedSteps)
      return;
    view.samplePage.renderedSteps = current?.stepsCount;
  }
  const focused = document.activeElement;
  const search =
    focused?.type === 'search'
      ? {
          label: focused.getAttribute('aria-label'),
          start: focused.selectionStart,
          end: focused.selectionEnd,
        }
      : null;
  renderApp();
  if (search) {
    const input = Array.from(document.querySelectorAll('input[type=search]')).find(
      (x) => x.getAttribute('aria-label') === search.label,
    );
    input?.focus({ preventScroll: true });
    input?.setSelectionRange(search.start, search.end);
  }
}
function wbSchedule(id) {
  const r = runById(id);
  if (!r || r.source === 'real' || r.status !== '运行中' || wbTimers.has(id)) return;
  wbTimers.add(id);
  setTimeout(() => {
    wbTimers.delete(id);
    if (runById(id) !== r || r.status !== '运行中') return;
    wbAdvanceRun(r);
    if (r.status === '运行中') wbSchedule(id);
  }, 800);
}
function wbAdvanceRun(r) {
  if (r.source === 'real' || r.status !== '运行中') return;
  // Once created, a run owns its questions even if the source is edited or deleted.
  const configs = r.snapshot?.benchmarks || [r.snapshot];
  if (
    configs.some(
      (c) =>
        !(c?.benchmarkConfig?.[7] && c.sampleIds?.length && r.tasks.length) &&
        !canDemoBench(c?.benchmark || c?.id || r.bench),
    )
  ) {
    r.status = '执行失败';
    r.score = null;
    r.completedAt = new Date().toISOString();
    for (const t of r.tasks) if (!wbSampleState(t).settled) t.state = t.status = 'failed';
    (r.events ||= []).push({ at: r.completedAt, text: '评测集不可用，无法执行评测' });
  } else {
    if (!r.tasks.length) r.tasks = wbDemoSamples(r);
    let available = Math.ceil(r.tasks.length / 4);
    for (const t of r.tasks) {
      const { key } = wbSampleState(t);
      if (key === 'waiting' && available-- <= 0) continue;
      if (['waiting', 'running', 'scoring'].includes(key)) wbAdvanceSample(r, t);
    }
    if (r.tasks.every((t) => wbSampleState(t).settled)) {
      const valid = r.tasks.filter(wbMachineValid);
      const ratio = (t) => t.machineMetrics?.score ?? Number(t.correct);
      r.score = !r.snapshot?.benchmarks && valid.length ? wbMean(valid.map(ratio)) * 100 : null;
      for (const entry of r.snapshot?.benchmarks || []) {
        const scored = valid.filter((t) => t.benchmarkId === entry.id);
        if (scored.length && scored.some((t) => t.machineMetrics)) entry.score = wbMean(scored.map(ratio));
      }
      r.status = valid.length ? '已完成' : '执行失败';
      r.completedAt = new Date().toISOString();
      if (valid.length) wbEnsureLedger(state, r);
      (r.events ||= []).push({
        at: r.completedAt,
        text: valid.length ? '任务已结束并生成结果' : '任务执行失败',
      });
    }
  }
  const phases = r.tasks.map(wbSampleState);
  r.progress = {
    total: phases.length,
    done: phases.filter((x) => x.settled).length,
    failed: phases.filter((x) => x.tone === 'error').length,
  };
  save();
  wbRefreshDemo(r);
}
function wbComplete(id) {
  const r = runById(id);
  if (!r || r.source === 'real' || r.status !== '运行中') return;
  // Finish the four simulated batches synchronously when explicitly requested.
  for (let tick = 0; tick < 6 && r.status === '运行中'; tick++) wbAdvanceRun(r);
}
