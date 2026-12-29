function wbAlignScores(data, run) {
  const batch = wbEnsureLedger(data, run),
    demo = run.id === 'SIM-THREE-BENCH-24';
  // Only the bundled tour receives synthetic scores. Never replace imported metrics.
  if (demo)
    for (const entry of run.snapshot.benchmarks) {
      const tasks = run.tasks.filter((t) => t.benchmarkId === entry.id);
      tasks.forEach((t, i) => {
        t.badcaseFlags = t.badcaseFlags.filter((x) => x !== '评分失败');
        wbDemoDimensionScores(t, i);
      });
      if (tasks.length && tasks.every((t) => t.machineMetrics))
        entry.score = tasks.reduce((a, t) => a + t.machineMetrics.score, 0) / tasks.length;
    }
  for (const t of run.tasks) {
    const schema = t.humanRubric,
      key = t.taskKey;
    if (!['deepresearch_bench', 'sim-deepresearch_bench', 'sim-researchrubrics'].includes(schema?.id))
      continue;
    const bench = schema.id.replace(/^sim-/, '');
    const dimensions = wbReviewDimensions(
      bench,
      schema.dimensions.filter((d) => !d.overall),
    );
    if (schema.id === 'deepresearch_bench')
      dimensions.unshift({
        id: 'overall_score',
        label: '总分',
        type: 'number',
        min: 0,
        max: 100,
        overall: true,
        criterion: '按整体表现独立评分，与裁判总分使用相同的百分制。',
      });
    t.humanRubric = { ...schema, dimensions };
    const old = batch.rubrics?.[key],
      review = batch.reviews[key];
    if (!old) continue;
    if (review?.ratings && old.dimensions.some((d) => d.type === 'scale' || d.type === 'scalar')) {
      review.originalScale = { rubric: old, ratings: wbCloneData(review.ratings) };
      for (const d of old.dimensions) {
        const item = review.ratings[d.id];
        if (Number.isFinite(item?.value)) item.value = Math.round((item.value * 100) / (d.max || 5));
      }
    }
    batch.rubrics[key] = wbCloneData(t.humanRubric);
  }
}
// Only upgrade known defaults. Keep user names, custom connections and imported evidence intact.
function wbUpgradeResources(data) {
  for (const [i, preset] of platformAgentModels.entries()) {
    const m = data.models.find((m) => m.id === preset.id && m.simulated);
    if (!m) continue;
    if (m.name === preset.name + '（模拟）') m.name = preset.name;
    m.endpoint ||= preset.endpoint;
    if (m.modelId === preset.id) m.modelId = preset.modelId;
    m.lastTest ??= probeResult(true, `2026-12-10T09:${24 + i * 7}:12+08:00`);
  }
  const judge = data.models.find((m) => m.judgeTemplate && m.id === 'gpt-5.5');
  if (judge?.name === 'GPT-5.5（裁判示例）') judge.name = 'GPT-5.5';
  function cleanAgent(a) {
    if (a?.id === 'image-research' && a.name === '政策研究助手（模拟）') a.name = '政策研究助手';
    if (a?.builtin && a.id === 'preset-' + a.harness) {
      const name = agentHarnessLabel(a.harness) + ' · Sage Vision';
      if (a.name === name + '（模拟）') a.name = name;
    }
  }
  for (const a of data.agentImages || []) {
    cleanAgent(a);
    // Only the original platform image has a known model. Custom images require an explicit binding.
    if (
      a.id === PLATFORM_IMAGE.id &&
      !a.model &&
      a.ref === PLATFORM_IMAGE.ref &&
      !a.package &&
      a.modality === PLATFORM_IMAGE.modality
    ) {
      a.model = PLATFORM_IMAGE.model;
      const oldKey = JSON.stringify([a.protocol, a.ref, null, a.modality]);
      if (
        !needsDefaultLaunch(a) &&
        a.trial?.mode === 'simulation-v1' &&
        a.trial.passed &&
        a.trial.key === oldKey &&
        imageTrialSteps(a).every((step) => step === 'model' || a.trial.checks?.includes(step))
      )
        a.trial = demoImageReceipt(a);
    }
    if (a.id === 'image-research' && a.trial?.passed)
      a.lastTest ??= probeResult(true, '2026-12-10T10:04:35+08:00');
    // Local agent IDs encode the save time, immediately after the required trial.
    if (!a.lastTest && a.trial?.passed && /^(agent|image)-[a-z0-9]{8,9}$/.test(a.id)) {
      const saved = parseInt(a.id.split('-')[1], 36);
      if (saved > 0 && saved <= Date.now()) a.lastTest = probeResult(true, new Date(saved).toISOString());
    }
    const m = data.models.find((m) => m.id === a.model && m.simulated);
    if (m && a.trial?.key === comboTrialKey(a, m.id)) {
      a.trial.key = comboTrialKey(a, m.modelId);
    }
  }
  for (const r of data.runs) {
    if (r.source === 'real' || !r.demoStages) continue;
    for (const snapshot of [r.snapshot, ...(r.snapshot?.benchmarks || [])]) {
      if (!snapshot) continue;
      cleanAgent(snapshot.agent);
      cleanAgent(snapshot.agentImage);
      for (const m of platformAgentModels) {
        if (snapshot.modelConfig?.id === m.id && snapshot.modelConfig.name === m.name + '（模拟）')
          snapshot.modelConfig.name = m.name;
        for (const key of ['judge_model', 'fact_judge_model', 'visual_judge_model']) {
          const judge = snapshot.benchmarkParams?.[key];
          if (judge?.id === m.id && !judge.base_url) judge.id = m.modelId;
        }
      }
    }
    for (const t of r.tasks || []) {
      const config = r.snapshot?.benchmarks?.find((c) => c.id === t.benchmarkId) || r.snapshot;
      if (!config?.benchmarkConfig || config.benchmarkConfig[7]) continue;
      const legacy = ['结果：满足评分规则。', '结果：部分要求未满足。'].includes(t.finalAnswer);
      if (t.prompt || (!legacy && t.finalAnswer)) continue;
      const material = wbSampleMaterial(
        config,
        t.taskId,
        t.correct ?? t.finalAnswer !== '结果：部分要求未满足。',
      );
      t.prompt = material.prompt;
      if (!t.groundTruth || t.groundTruth === '评分要求：输出满足任务约束并完成规定操作。')
        t.groundTruth = material.groundTruth;
      if (legacy) {
        t.finalAnswer = material.finalAnswer;
      }
      const [input, output] = t.steps || [];
      if (input) input.obs = t.prompt;
      if (output && legacy) Object.assign(output, { assistant: '生成回答', obs: t.finalAnswer });
      for (const step of t.steps || []) step.stageLabel = step.assistant;
    }
    for (const e of r.events || []) {
      if (e.text === '镜像配置已保存，模拟评测已排队') e.text = '镜像配置已保存，任务已排队';
      if (e.text === '评测集不可用，无法执行模拟评测') e.text = '评测集不可用，无法执行评测';
    }
  }
}

function wbImportReal(data) {
  if (data.wbEmpty) return;
  if (!data.modelExamplesAdded) {
    for (const m of platformAgentModels) {
      if (!data.models.some((x) => x.id === m.id || x.name === m.name)) data.models.push({ ...m });
    }
    data.modelExamplesAdded = true;
  }
  wbUpgradeResources(data);
  data.humanBatches ||= [];
  for (const record of REAL_IMPORT_RUNS) {
    if (data.removedRunIds?.includes(record.id)) continue;
    const i = data.runs.findIndex((r) => r.id === record.id);
    const run = { ...record, name: data.runs[i]?.name || record.name };
    if (i < 0) data.runs.push(run);
    else data.runs[i] = run;
    wbEnsureLedger(data, run);
  }
  wbSeedReviewTour(data);
  for (const run of data.runs) {
    if (run.id === 'SIM-THREE-BENCH-24') {
      wbCompleteTour(run);
      run.env = WB_ENVIRONMENT;
      Object.assign(run.snapshot, wbEnvironment());
      for (const b of run.snapshot.benchmarks) {
        Object.assign(b, wbEnvironment(), { harness: PLATFORM_HARNESSES[0][0] });
        if (b.benchmarkConfig?.length === 7) b.benchmarkConfig.pop();
      }
    }
    if (run.source === 'real' || run.id === 'SIM-THREE-BENCH-24') wbAlignScores(data, run);
    if (run.source === 'demo')
      for (const task of run.tasks) {
        if (!task.simulatedReason) continue;
        const score = task.steps?.find((step) => step.id === 3 && step.obs === task.simulatedReason);
        if (score)
          Object.assign(score, { assistant: '评分完成', stageLabel: '评分完成', obs: '已记录裁判评分' });
        task.issues =
          task.issues?.filter(
            (issue) => !['requirement_not_met', 'simulated_requirement_not_met'].includes(issue.code),
          ) || [];
        delete task.simulatedReason;
      }
  }
  if (!data.models.some((m) => m.id === 'Sage-A1.5'))
    data.models.push({
      id: 'Sage-A1.5',
      name: 'Sage-A1.5 · 导入配置',
      protocol: 'openai-chat',
      endpoint: '',
      params: {},
      status: '未验证连接',
      source: 'real',
      credential: '',
      note: '运行配置；凭据和端点均已脱敏，连接未经验证。',
    });
}
