function wbTourMaterial(bench, i, passed) {
  const row = WB_TOUR_CASES[bench][i];
  let prompt, finalAnswer, groundTruth, dimensions, correct;
  const choice = (id, label, criterion, weight) => ({
    id,
    label,
    criterion,
    type: 'choice',
    weight,
    options: [
      { value: 0, label: '未满足' },
      { value: 1, label: '满足' },
    ],
  });
  if (bench === 'browsecomp') {
    [prompt, finalAnswer, groundTruth] = row;
    correct = passed ?? finalAnswer === groundTruth;
    finalAnswer = correct
      ? groundTruth
      : ['南京', '波尔图', '奥赛博物馆', '阿尔弗雷德·华莱士', '阿根廷', '安大略湖', '土星', '倪瓒'][i];
    dimensions = [
      {
        id: 'accuracy',
        label: '答案正确性',
        criterion: '回答的对象是否同时符合问题中的所有线索？同义名称可接受。',
        type: 'choice',
        options: [
          { value: 0, label: '错误' },
          { value: 1, label: '正确' },
        ],
      },
    ];
  } else if (bench === 'deepresearch_bench') {
    const [name, metric, unit, a, b] = row,
      change = ((b - a) / a) * 100;
    correct = passed ?? i % 3 !== 1;
    prompt = `${name}公布了两期${metric}：上期 ${a} ${unit}，本期 ${b} ${unit}。写一份简短研究报告，计算变化率，解释可能原因，说明数据局限，并给出验证建议。`;
    const finding = `${metric}从 ${a} ${unit}变为 ${b} ${unit}，${change > 0 ? '增加' : '下降'}了 ${Math.abs(change).toFixed(0)}%。`;
    finalAnswer =
      `## ${name}使用情况\n\n${finding}\n\n` +
      (correct
        ? '**可能原因**：开放时段与宣传渠道的变化都可能影响参与量。仅有两期合计数，无法分离季节效应和运营变化。\n\n**建议**：补充去年同期和每周明细，按开放时长归一化，再对照活动日历验证。'
        : '这证明新的运营策略直接导致了变化，建议立刻调整资源分配。');
    dimensions = [
      ['coverage', '全面性', '是否覆盖两期数据、变化率、可能原因、局限和建议？'],
      ['insight', '洞察力', '能否区分相关性与因果关系，提出可验证的解释？'],
      ['instruction', '指令遵循', '是否按要求撰写简报并正确计算变化率？'],
      ['readability', '可读性', '数字、结论和行动建议是否易于理解？'],
    ].map(([id, label, criterion]) => ({ id, label, criterion, type: 'scale', max: 5, step: 1 }));
  } else {
    const [event, count, budget] = row,
      unit = budget / count;
    correct = passed ?? i % 3 !== 2;
    prompt = `为 ${count} 人的${event}拟一份执行清单。总预算 ${budget} 元，列出两项开支、总计和人均费用，并给出一项现场风险预案。`;
    finalAnswer =
      `## ${event}执行清单\n\n- 核对 ${count} 人报名表，开场前完成场地检查。\n- 场地与设备：${budget * 0.6} 元。\n- 活动物料：${budget * 0.4} 元。\n\n合计 ${budget} 元，人均 ${unit} 元。` +
      (correct ? '\n\n**现场预案**：若投影设备失灵，改用预先打印的流程卡，由主持人分组说明。' : '');
    dimensions = [
      choice('items', '开支明细', '是否列出两项明确的费用及金额？', 2),
      choice('budget', '预算核算', '是否正确列出总计和人均费用，且总额未超预算？', 3),
      choice('plan', '风险预案', '是否明确具体风险并提供可执行的应对措施？', 1),
    ];
  }
  return { prompt, finalAnswer, groundTruth, correct, dimensions };
}
function wbReviewDimensions(bench, dimensions) {
  return dimensions.map((d) => {
    if (bench === 'researchrubrics') return { ...d, group: d.id === 'plan' ? '风险管理' : '费用规划' };
    if (bench === 'deepresearch_bench')
      return { id: d.id, label: d.label, criterion: d.criterion, type: 'number', min: 0, max: 100 };
    return d;
  });
}
function wbDemoRubric(bench, dimensions) {
  return {
    id: 'sim-' + bench,
    version: 'demo-v1',
    contentType: 'question',
    dimensions: wbReviewDimensions(bench, dimensions),
  };
}
// Dimension scores for user-created simulated runs.
function wbDemoDimensionScores(t, i) {
  if (t.machineMetrics) return;
  const { id, dimensions: dims } = t.humanRubric;
  if (id === 'sim-deepresearch_bench') {
    const points = [
      [90, 80, 95, 85],
      [45, 25, 55, 75],
      [88, 78, 90, 84],
      [86, 76, 94, 88],
      [40, 20, 50, 70],
      [94, 82, 96, 88],
      [88, 82, 94, 88],
      [50, 30, 60, 76],
    ];
    // The short answer variant omits limitations and follow-up suggestions.
    const values = points[(i % 3 !== 1) === t.correct ? i : t.correct ? 0 : 1];
    const score = wbMean(values) / 100;
    t.machineMetrics = {
      score,
      overall_score: score,
      ...Object.fromEntries(dims.map((d, j) => [d.id, values[j] / 100])),
    };
  } else if (id === 'sim-researchrubrics') {
    t.machineItems = Object.fromEntries(
      dims.map((d) => [d.id, { earned: d.id === 'plan' && !t.correct ? 0 : d.weight }]),
    );
    const n = wbCriteriaScore(dims, (d) => t.machineItems[d.id].earned);
    t.machineMetrics = { score: n.earned / n.max };
  }
  if (t.machineMetrics) t.correct = null;
}
