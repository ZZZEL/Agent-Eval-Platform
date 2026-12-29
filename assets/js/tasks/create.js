const officialBench = (id) => OFFICIAL_CATALOG.benchmarks.find((b) => b.id === id);
function defaultBenchmarkParams(id) {
  return id === 'taubench'
    ? {
        category: 'retail',
        task_split: 'base',
        max_steps: 200,
        max_errors: 10,
        judge_model: { id: 'gpt-5.5', api_protocol: 'openai-chat' },
      }
    : {};
}
function selectBenchmarkDefaults(id) {
  const agent = agentPresets().find((a) => !agentProblem(a)) || allAgents().find((a) => !agentProblem(a));
  wbChooseAgent(agent?.id || '');
  wbSelectBench(id);
}
function modelSpec(m) {
  return {
    id: m?.modelId || m?.id || 'MODEL_NAME',
    base_url: m?.base_url || m?.endpoint || '',
    api_protocol: m?.api_protocol || m?.protocol || 'openai-chat',
    params: m?.params || (m?.custom ? {} : { temperature: m?.temp ?? 0.7 }),
  };
}

/* ---- Run Wizard (RunRequest) ---- */
const wiz = { bench: '', harness: '', model: '' };

function openRunWizardForBench(benchId) {
  openRunWizard('native');
  wiz.bench = benchId;
  selectBenchmarkDefaults(benchId);
  renderRunWizard();
}

function imageMode() {
  return wiz.access === 'image';
}
function taskBenchOptions() {
  return wiz.imageId ? availableTaskBenches() : [];
}
function needsVision(b) {
  if (b?.[5] !== 'text,image') return false;
  const modality = agentInputMode(agentById(wiz.imageId));
  return modality !== 'text,image';
}
function wbChooseAgent(id) {
  const first = !wiz.imageId,
    previous = first ? [] : wbWizardConfigs();
  if (wiz.imageId) wiz.drafts[wiz.imageId] = { configs: previous, configIndex: wiz.configIndex };
  const a = agentById(id);
  Object.assign(wiz, {
    imageId: id,
    access: a ? agentKind(a) : '',
    model: a?.model || '',
    harness: a?.harness || '',
  });
  const saved = wiz.drafts[id],
    choices = taskBenchOptions();
  const available = new Set(choices.map((b) => b[0]));
  const configs = (saved?.configs || previous).filter((c) => available.has(c.bench)).map((c) => ({ ...c }));
  const initial = first && choices.find((b) => !needsVision(b));
  if (!configs.length && initial) configs.push({ bench: initial[0], judgeId: '' });
  const configIndex = Math.max(0, Math.min(saved?.configIndex ?? wiz.configIndex, configs.length - 1));
  Object.assign(wiz, { configs, configIndex, bench: '', judgeId: '' }, configs[configIndex]);
}
async function wbVerifyImagePackage(agent) {
  const file = await imageCache('get', agent.package.key);
  imageAssert(file, '缺少文件');
  if (agent.kind === 'resource') {
    const archive = await inspectAgentAttachment(file);
    checkAgentParams(archive.config, agent.harness);
    imageAssert(
      archive.metadata.configId === agent.package.configId &&
        JSON.stringify(archive.config) === JSON.stringify(agent.plan),
      '资源包或配置已变化',
    );
  } else {
    const archive = await inspectAgentArchive(file);
    imageAssert(
      archive.metadata.configId === agent.package.configId &&
        archive.metadata.ref === agent.ref &&
        !archive.extraVolumes,
      '镜像文件缺失或配置不匹配',
    );
  }
}

let wbCreateReturnView = null;
function wbLeaveCreate() {
  UI.closeSheet();
  if (wbCreateReturnView) {
    Object.keys(view).forEach((key) => delete view[key]);
    Object.assign(view, JSON.parse(JSON.stringify(wbCreateReturnView)));
  } else {
    view.module = 'runs';
    view.runId = null;
  }
  renderApp();
}
function openRunWizard(access) {
  document.body.classList.remove('wb-review-active');
  if (view.module !== 'create') wbCreateReturnView = JSON.parse(JSON.stringify(view));
  const agents = allAgents().filter((a) => !access || agentKind(a) === access);
  Object.assign(wiz, {
    submitted: false,
    drafts: Object.create(null),
    imageId: '',
    configs: [],
    configIndex: 0,
    name: '',
    description: '',
  });
  wbChooseAgent((agents.find((a) => !agentProblem(a)) || agents[0])?.id || '');
  UI.closeSheet();
  renderRunWizard();
  document.getElementById('pageCanvas').scrollTop = 0;
}
function wbEnvironment() {
  return { environment: WB_ENVIRONMENT, environmentConfig: { id: WB_ENVIRONMENT, params: {}, setup: {} } };
}
function wbFormIssues() {
  const errors = {};
  const agent = agentById(wiz.imageId);
  if (!wiz.name?.trim()) errors.wbFieldName = '请输入任务名称';
  const problem = agentProblem(agent);
  if (problem) errors.wbFieldImage = problem;
  else if (
    agentKind(agent) !== wiz.access ||
    (agent.model || '') !== wiz.model ||
    (agent.harness || '') !== wiz.harness
  )
    errors.wbFieldImage = '智能体已变更，请重新选择';
  if (!taskBenchOptions().some(([id]) => id === wiz.bench)) errors.wbFieldBench = '请选择评测集';
  if (needsVision(benchById(wiz.bench))) errors.wbFieldBench = '该评测集需要图像输入，请更换智能体或评测集';
  if (wiz.configs?.some((c, i) => i !== wiz.configIndex && c.bench === wiz.bench))
    errors.wbFieldBench = '评测集不能重复';
  const judge = !errors.wbFieldBench && wbJudgeResource();
  if (judge && !judge.model)
    errors.wbFieldJudge = judge.fixed ? '指定模型不可用，请编辑评测集' : '请选择裁判模型';
  return errors;
}
function wbValidate() {
  return Object.values(wbFormIssues());
}
// Keep the current snapshot cursor in sync with the selected rows.
function wbWizardConfigs() {
  if (!wiz.bench) return wiz.configs;
  const { bench, judgeId } = wiz;
  const judge = wbJudgeResource(bench, judgeId);
  wiz.configs[wiz.configIndex] = { bench, judgeId: judge && !judge.fixed ? judgeId : '' };
  return wiz.configs;
}
function wbSelectBench(id) {
  wiz.bench = id;
  wiz.judgeId = '';
}
function wbRemainingBenches(configs) {
  const selected = new Set(configs.map((c) => c.bench));
  return taskBenchOptions().filter((b) => !selected.has(b[0]) && !needsVision(b));
}
function wbConfigureBench(index, benchId) {
  const configs = wbWizardConfigs();
  if (index === configs.length) {
    const available = wbRemainingBenches(configs);
    const next = benchId === undefined ? available[0] : available.find((b) => b[0] === benchId);
    if (!next) return;
    wbSelectBench(next[0]);
  } else if (configs[index]) Object.assign(wiz, configs[index]);
  else return;
  wiz.configIndex = index;
  renderRunWizard('wbFieldBench');
  document.getElementById('wbFieldBench')?.scrollIntoView?.({ block: 'nearest' });
}
function wbRemoveBench(index = wiz.configIndex) {
  const row = wbWizardConfigs()[index];
  if (!row) return;
  wbToggleBench(row.bench, false);
  renderRunWizard('wbFieldBench');
}
function wbToggleBench(id, checked) {
  const configs = wbWizardConfigs(),
    index = configs.findIndex((c) => c.bench === id);
  if (checked && index < 0 && wbRemainingBenches(configs).some((b) => b[0] === id))
    configs.push({ bench: id, judgeId: '' });
  if (!checked && index >= 0) configs.splice(index, 1);
  wiz.configIndex = Math.max(
    0,
    configs.findIndex((c) => c.bench === wiz.bench),
  );
  Object.assign(wiz, { bench: '', judgeId: '' }, configs[wiz.configIndex]);
  document.getElementById('wbBenchCount').textContent = wbBenchCount(configs);
  document.getElementById('wbBenchSummary').innerHTML = wbBenchSelection(configs);
  document.getElementById('wbBenchRows').innerHTML = wbBenchRows(configs);
  document.getElementById('wbSubmitTask').disabled = !configs.length;
  const popup = document.getElementById('wbBenchPopup');
  if (popup?.matches?.(':popover-open')) wbPositionPicker(popup, document.getElementById('wbFieldBench'));
  for (const box of document.querySelectorAll('#wbBenchOptions input')) {
    if (box.value === id) {
      box.checked = configs.some((c) => c.bench === id);
      box.disabled = !box.checked && needsVision(benchById(id));
    }
  }
}
function wbChangeJudge(index, id) {
  const c = wiz.configs[index];
  const judge = c && wbJudgeResource(c.bench, id);
  if (!judge || judge.fixed) return;
  c.judgeId = id;
  if (index === wiz.configIndex) wiz.judgeId = id;
  document.getElementById('wbFieldJudge' + (index || ''))?.setAttribute('aria-invalid', String(!judge.model));
}
function wbBenchCount(configs) {
  return `已选 ${configs.length} 个`;
}
function wbBenchSelection(configs) {
  if (!configs.length) return '请选择评测集（可多选）';
  const tags = configs.map(({ bench }) => {
    const name = esc(wbReportBench(bench));
    return `<span class="m3-chip chip-primary" title="${name}">${name}</span>`;
  });
  return tags.join('');
}
function wbBenchRows(configs) {
  const models = judgeModels();
  return configs
    .map(({ bench, judgeId }, i) => {
      const b = benchById(bench),
        name = esc(wbReportBench(bench)),
        judge = wbJudgeResource(bench, judgeId || '');
      const options =
        judge && !judge.fixed
          ? models
              .map(
                (m) =>
                  `<option value="${esc(m.id)}"${judge.model?.id === m.id ? ' selected' : ''}>${esc(m.name)}</option>`,
              )
              .join('')
          : '';
      const field = judge?.fixed
        ? `<span class="wb-fixed-judge" id="wbFieldJudge${i || ''}" tabindex="-1">指定裁判<strong class="${judge.model ? '' : 'ai-invalid'}">${esc(judge.model?.name || '模型不可用，请编辑评测集')}</strong></span>`
        : judge
          ? `<label>裁判模型<select id="wbFieldJudge${i || ''}" aria-label="${name} 裁判模型" aria-invalid="${!judge.model}" class="m3-select" required onchange="wbChangeJudge(${i},this.value)"${models.length ? '' : ' disabled'}>${judge.model ? '' : `<option value="" disabled selected>${models.length ? '请选择裁判模型' : '暂无可用模型'}</option>`}${options}</select></label>`
          : '';
      return `<section class="wb-config-item" aria-label="${name}">
      <div><button type="button" aria-label="移除 ${name}" title="移除 ${name}" onclick="wbRemoveBench(${i})">${wbIcon('close')}</button><strong title="${name}">${name}</strong>${needsVision(b) ? '<span class="ai-invalid" title="需要图像输入，请更换智能体或移除该评测集">需要图像输入</span>' : ''}</div>
      <span class="cb-note">${wbScopeIds(bench).length} 题</span>
      <div>${field}</div></section>`;
    })
    .join('');
}
function wbFilterBenches(query) {
  const keyword = query.trim().toLowerCase();
  let count = 0;
  for (const row of document.querySelectorAll('#wbBenchOptions label')) {
    row.hidden = !row.dataset.search.includes(keyword);
    if (!row.hidden) count++;
  }
  document.getElementById('wbBenchEmpty').hidden = count > 0;
}
function wbBenchPopupChanged(event) {
  const open = event.newState === 'open',
    button = document.getElementById('wbFieldBench');
  if (!button) return;
  button.setAttribute('aria-expanded', String(open));
  if (!open) return;
  wbPositionPicker(event.target, button);
  const search = document.getElementById('wbBenchSearch');
  search.value = '';
  wbFilterBenches('');
  document.getElementById('wbBenchOptions').scrollTop = 0;
  search.focus({ preventScroll: true });
}
function wbBenchConfiguration(configs) {
  const selected = new Set(configs.map((c) => c.bench));
  const options = taskBenchOptions()
    .map((b) => {
      const [key, name] = b,
        checked = selected.has(key),
        disabled = needsVision(b) && !checked;
      return `<label data-search="${esc((name + ' ' + key).toLowerCase())}"><input type="checkbox" value="${esc(key)}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} onchange="wbToggleBench(this.value,this.checked)">${esc(name)}<small>${disabled ? '需要图像输入' : wbScopeIds(key).length + ' 题'}</small></label>`;
    })
    .join('');
  return UI.card({
    title: '评测集配置',
    actionsHtml: `<span id="wbBenchCount" role="status">${wbBenchCount(configs)}</span>`,
    bodyHtml: `
    <button class="wb-picker-button" type="button" id="wbFieldBench" popovertarget="wbBenchPopup" aria-expanded="false" aria-label="选择评测集" aria-describedby="wbBenchCount wbBenchSummary"><span id="wbBenchSummary">${wbBenchSelection(configs)}</span>${wbIcon('chevronDown')}</button>
    <div id="wbBenchPopup" popover="auto" role="group" aria-label="评测集多选" ontoggle="wbBenchPopupChanged(event)">
      <input type="search" class="m3-input" id="wbBenchSearch" aria-label="搜索评测集" placeholder="搜索评测集名称或 ID" oninput="wbFilterBenches(this.value)">
      <div id="wbBenchOptions">${options}<div class="cb-note" id="wbBenchEmpty" hidden>没有匹配的评测集</div></div>
    </div>
    <div id="wbBenchRows">${wbBenchRows(configs)}</div>`,
  });
}
function wbNameInput(input) {
  wiz.name = input.value;
  if (wiz.name.trim()) {
    input.removeAttribute('aria-invalid');
    document.getElementById('wbNameError').hidden = true;
  }
}
function renderRunWizard(focusId) {
  view.module = 'create';
  renderShell();
  const errors = wbFormIssues();
  const agents = allAgents();
  const placeholder = agents.some((a) => a.id === wiz.imageId)
    ? ''
    : '<option value="" disabled selected>请选择评测对象</option>';
  const options = agents
    .map(
      (a) =>
        `<option value="${esc(a.id)}"${agentProblem(a) ? ' disabled' : ''}${wiz.imageId === a.id ? ' selected' : ''}>${esc(a.name)}</option>`,
    )
    .join('');
  const target = `<select id="wbFieldImage" aria-label="评测对象" class="m3-select" required onchange="wbChooseAgent(this.value);renderRunWizard(this.id)">${placeholder}${options}</select>`;
  const missing = wiz.submitted && !wiz.name.trim();
  const name = UI.field(
    '任务名称',
    'wbFieldName',
    `<input class="m3-input" required value="${esc(wiz.name)}" aria-describedby="wbNameError" ${missing ? 'aria-invalid="true"' : ''} oninput="wbNameInput(this)" placeholder="请输入任务名称"><span class="ai-invalid" id="wbNameError" ${missing ? '' : 'hidden'}>请输入任务名称</span>`,
  );
  const description = UI.field(
    '任务描述',
    'wbFieldDescription',
    `<textarea class="m3-textarea" rows="2" maxlength="200" oninput="wiz.description=this.value" placeholder="记录评测目的或关注点">${esc(wiz.description)}</textarea>`,
  );
  const configs = wbWizardConfigs();
  const issue = (message, action = '') =>
    message ? `<div class="wb-create-issue" role="alert">${esc(message)}${action}</div>` : '';
  document.getElementById('pageHeader').innerHTML = UI.pageHeader({
    title: '新建评测',
    back: 'wbLeaveCreate()',
  });
  document.getElementById('pageBody').innerHTML = `<section class="wb-create-page" aria-label="新建评测">
    ${UI.card({ title: '基础信息', bodyHtml: name + description })}
    ${UI.card({ title: '评测对象', bodyHtml: target + issue(errors.wbFieldImage) })}
    ${errors.wbFieldImage ? '' : wbBenchConfiguration(configs)}
    <footer class="wb-create-footer">${wbBtn('取消', 'wbLeaveCreate()')}${UI.button({ id: 'wbSubmitTask', label: '创建任务', action: 'submitRunWizard()', variant: 'filled', disabled: !!errors.wbFieldImage || !configs.length })}</footer>
  </section>`;
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}
// Resolve defaults from the selected benchmark and harness at creation time.
function wbExecutionDefaults(benchId, harnessId) {
  const bench = officialBench(benchId);
  const command = (
    bench?.integrations.find((i) => i.harness === harnessId) || bench?.integrations.find((i) => i.recommended)
  )?.commandConfig;
  return {
    concurrency: Number(command?.defaultTaskConcurrency ?? 4),
    retries: command?.maxRetries ?? 3,
    timeoutSeconds: bench?.recommendedConfig?.executionParams?.run_timeout_seconds ?? 3600,
  };
}
function wbJudgeResource(benchId = wiz.bench, judgeId = wiz.judgeId) {
  const b = benchById(benchId),
    mode = benchJudgeMode(b);
  if (mode === 'none') return null;
  const fixed = mode === 'fixed';
  const preset =
    b[7] && b[8]?.judgeMode
      ? b[8].judgeId
      : b[8]?.judgeId ||
        state.benchOverrides?.[benchId]?.judgeId ||
        defaultBenchmarkParams(benchId).judge_model?.id ||
        MODELS.find((m) => m.judgeTemplate)?.id;
  const id = fixed ? preset : judgeId || preset;
  return { fixed, model: judgeModels().find((m) => m.id === id) || null };
}
function wbResourceSettings() {
  const bench = officialBench(wiz.bench),
    defaults = bench?.recommendedConfig || {};
  const pair = bench?.integrations.find((i) => i.harness === wiz.harness);
  const command = pair?.commandConfig || {};

  const benchmarkParams = {
    ...defaultBenchmarkParams(wiz.bench),
    ...defaults.benchmarkParams,
    ...pair?.benchmarkParams,
    ...command.benchmarkParams,
  };
  // Catalog examples must not restrict a full benchmark run.
  delete benchmarkParams.sample_ids;
  delete benchmarkParams.sampleIds;
  const judge = wbJudgeResource()?.model;
  const judgeKeys = ['judge_model', 'fact_judge_model', 'visual_judge_model'];
  const configured = judgeKeys.filter((k) => benchmarkParams[k]);
  if (!judge) for (const key of judgeKeys) delete benchmarkParams[key];
  if (judge)
    for (const key of configured.length ? configured : ['judge_model']) {
      if (judge.custom) {
        benchmarkParams[key] = { ...modelSpec(judge), params: benchmarkParams[key]?.params || {} };
      } else if (benchmarkParams[key]?.id !== judge.id) {
        benchmarkParams[key] = {
          params: benchmarkParams[key]?.params,
          id: judge.id,
          api_protocol: judge.api_protocol || judge.protocol,
        };
      }
    }
  // Never persist catalog credential placeholders as effective resource settings.
  const a = agentById(wiz.imageId);
  const agent = {
    id: a.id,
    name: a.name,
    kind: agentKind(a),
    builtin: !!a.builtin,
    model: a.model,
    modality: agentInputMode(a),
  };
  const service = agentModel(a.model),
    model = { ...modelSpec(service), name: service?.name };
  const settings = { benchmarkParams, agent, modelConfig: model };
  if (imageMode()) {
    settings.agentImage = { ...a };
    if (a.package) {
      const { filename, configId, platform, command } = a.package;
      settings.agentImage.package = { filename, configId, platform, command };
    }
    settings.taskWorkspace = { benchmark: wiz.bench, provider: 'benchmark' };
  } else {
    Object.assign(agent, { harness: a.harness, format: a.format, filename: a.filename });
    if (a.package) {
      const { filename, configId, counts, count } = a.package;
      agent.package = { filename, configId, counts, count };
    }
    const plan = a.kind === 'native' ? null : a.plan;
    model.params = { ...model.params, ...defaults.modelParams, ...plan?.modelParams };
    if (plan?.prompt) settings.systemPrompt = plan.prompt;
    const harness = harnessById(wiz.harness);
    const harnessParams = {
      ...JSON.parse(harness?.[5] || '{}'),
      ...defaults.harnessParams,
      ...command.harnessParams,
      ...plan?.harnessParams,
    };
    Object.assign(settings, { harnessParams, harnessVersion: 'configuration-snapshot' });
  }
  return JSON.parse(
    JSON.stringify(settings, (key, value) =>
      /(?:api[_-]?key|password|secret|access[_-]?token|authorization)$/i.test(key) ||
      value === '[REDACTED]' ||
      (typeof value === 'string' && /^\$\{[^}]+\}$/.test(value))
        ? undefined
        : value,
    ),
  );
}
const WB_DEMO_VERSION = 'demo-v1';
function wbSnapshot() {
  return {
    benchmark: wiz.bench,
    benchmarkVersion: WB_DEMO_VERSION,
    scoringVersion: WB_DEMO_VERSION,
    scopeMode: 'all',
    scopeUniverse: 'demo',
    sampleIds: wbScopeIds(wiz.bench),
    access: wiz.access,
    model: wiz.model,
    ...wbResourceSettings(),
    ...(imageMode()
      ? {}
      : { harness: wiz.harness, harnessConfig: wbCloneData(harnessById(wiz.harness) || []) }),
    benchmarkConfig: wbCloneData(benchById(wiz.bench) || []),
    ...wbEnvironment(),
    execution: wbExecutionDefaults(wiz.bench, wiz.harness),
  };
}
async function submitRunWizard() {
  wiz.submitted = true;
  const configs = wbWizardConfigs(),
    snaps = [],
    current = wiz.configIndex;
  const common = Object.keys(wbFormIssues()).find((key) => ['wbFieldName', 'wbFieldImage'].includes(key));
  if (common) {
    if (common === 'wbFieldImage') UI.snackbar(wbFormIssues()[common], 'top');
    renderRunWizard(common);
    document.getElementById(common)?.scrollIntoView?.({ block: 'center' });
    return;
  }
  if (!configs.length) {
    UI.snackbar('请选择评测集');
    renderRunWizard('wbFieldBench');
    return;
  }
  for (const [i, config] of configs.entries()) {
    Object.assign(wiz, config, { configIndex: i });
    const first = Object.entries(wbFormIssues())[0];
    if (first) {
      const field = first[0] === 'wbFieldJudge' ? 'wbFieldJudge' + (i || '') : first[0];
      renderRunWizard(field);
      document.getElementById(field)?.scrollIntoView?.({ block: 'center' });
      return;
    }
    snaps.push(wbSnapshot());
  }
  const selected = agentImage(wiz.imageId);
  if (selected?.package) {
    Object.assign(wiz, configs[current], { configIndex: current });
    const button = document.querySelector('.wb-create-page .wb-create-footer button:last-child');
    if (button?.disabled) return;
    if (button) {
      button.disabled = true;
      button.textContent = '校验文件中…';
    }
    const draft = JSON.stringify(wiz);
    try {
      await wbVerifyImagePackage(selected);
    } catch {
      if (view.module === 'create' && selected === agentImage(wiz.imageId)) {
        UI.snackbar('文件缺失或已变化，请编辑智能体并重新上传', 'top');
      }
      return;
    } finally {
      if (button?.isConnected) {
        button.disabled = false;
        button.textContent = '创建任务';
      }
    }
    if (
      view.module !== 'create' ||
      button?.isConnected === false ||
      draft !== JSON.stringify(wiz) ||
      selected !== agentImage(wiz.imageId) ||
      agentProblem(selected)
    )
      return;
  }
  const first = snaps[0],
    multi = snaps.length > 1,
    id = 'RUN-' + Date.now().toString(36).toUpperCase();
  const sampleIds = snaps.flatMap((s) => s.sampleIds);
  const snapshot = multi
    ? {
        agent: first.agent,
        access: first.access,
        ...wbEnvironment(),
        model: first.model,
        modelConfig: first.modelConfig,
        ...(first.agentImage
          ? { agentImage: first.agentImage }
          : { harness: first.harness, harnessConfig: first.harnessConfig }),
        scopeMode: 'all',
        scopeUniverse: 'demo',
        sampleIds,
        benchmarks: snaps.map((s) => ({ ...s, id: s.benchmark })),
      }
    : first;
  const r = {
    id,
    name: wiz.name.trim(),
    description: wiz.description.trim(),
    bench: first.benchmark,
    model: first.model,
    harness: first.harness,
    env: first.environment,
    created: new Date().toISOString(),
    status: '运行中',
    score: null,
    tasks: [],
    sampleIds,
    snapshot,
    exec: multi
      ? undefined
      : {
          concurrency: first.execution.concurrency,
          attempts: first.execution.retries,
          timeout: first.execution.timeoutSeconds,
        },
    progress: { total: sampleIds.length, done: 0, failed: 0 },
    events: [
      {
        at: new Date().toISOString(),
        text: first.agentImage ? '镜像配置已保存，任务已排队' : '配置已保存，任务已排队',
      },
    ],
    badCases: {},
    failures: [],
  };
  r.demoStages = true;
  r.tasks = wbDemoSamples(r);
  // The run already stores each imported question and answer on its task.
  for (const snap of snaps) if (snap.benchmarkConfig[7]) delete snap.benchmarkConfig[8].samples;
  state.runs.unshift(r);
  if (!save()) {
    state.runs.shift();
    Object.assign(wiz, configs[current], { configIndex: current });
    return;
  }
  UI.closeSheet();
  wbOpenRun(id);
  wbSchedule(id);
  UI.snackbar('评测已创建');
}
