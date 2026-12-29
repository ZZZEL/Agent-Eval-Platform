/* Resource configuration and connectivity tests. */
function assetArg(value) {
  return JSON.stringify(String(value));
}
function assetValue(id) {
  return (document.getElementById(id)?.value || '').trim();
}
function serviceId(m) {
  return m.modelId || (m.custom ? '' : m.id);
}
const MODEL_PROTOCOL = 'openai-chat';
const sessionModelKeys = new Map();
function modelProblem(m, key = sessionModelKeys.get(m.id)) {
  if (!m.name) return '请填写模型名称';
  if (!serviceId(m) || /\s/.test(serviceId(m))) return '请填写服务商提供的模型 ID，不能包含空格';
  if (m.protocol !== MODEL_PROTOCOL) return '仅支持 OpenAI Chat 协议';
  if (!m.endpoint?.trim()) return '请填写 API 地址';
  if (m.endpoint) {
    try {
      const u = new URL(m.endpoint);
      if (!/^https?:\/\//i.test(m.endpoint) || /\s|[?#]/.test(m.endpoint) || u.username || u.password)
        throw Error();
      if (/\/(chat\/completions|responses|messages)\/?$/i.test(u.pathname))
        return '请填写基础地址，去掉末尾的接口路径';
    } catch {
      return '请填写 HTTP 或 HTTPS 基础地址，不要包含凭据、查询参数或片段';
    }
  }
  if (!key || /\s/.test(key)) return '请填写有效的 API Key';
  return '';
}
function modelStatus(m) {
  return m.simulated
    ? '连接成功'
    : m.template
      ? '模板'
      : m.source === 'real'
        ? '已脱敏'
        : modelProblem(m)
          ? '待补全'
          : m.status || '未验证连接';
}
function demoModel(m) {
  return !!m && (m.simulated || !m.custom || modelStatus(m) === '连接成功');
}
function demoHarness(id) {
  return PLATFORM_HARNESSES.some(([key]) => key === id);
}
function resourceSummary(rows) {
  return `<div class="cb-summary">${rows.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v || '—')}</b>`).join('')}</div>`;
}
function modelModality(m) {
  return m?.imageInput || m?.capabilities?.includes('图片输入') ? '文本，图像' : '文本';
}
function modelDraft() {
  return {
    imageInput: !!document.getElementById('rgImage')?.checked,
    name: assetValue('rgName'),
    modelId: assetValue('rgId'),
    protocol: MODEL_PROTOCOL,
    endpoint: assetValue('rgEndpoint'),
    custom: true,
  };
}
function checkResourceDraft(submit = false) {
  const box = document.getElementById('resourceDraft'),
    old = box.dataset.id;
  const m = modelDraft(),
    key = wbPresetConnection(box) ? 'preset' : assetValue('rgKey');
  const incomplete = !m.name || !m.modelId || !m.endpoint || !key;
  let issue = modelProblem(m, key);
  if (!issue && m.endpoint === WB_MODEL_ENDPOINT && !wbPresetConnection(box))
    issue = '请填写模型服务的 API 地址';
  if (!issue && state.models.some((x) => x.id !== old && x.name === m.name))
    issue = '模型名称已存在，请换一个名称';
  showModelProbe(box, incomplete && !submit ? '' : issue);
  document.getElementById('rgProbe').disabled = !!issue || !!box.controller;
  const saveButton = document.getElementById('sheetFoot').querySelector?.('button:last-child');
  if (saveButton) saveButton.disabled = !!issue || !isVerified(box);
  return !issue && !box.controller && (!submit || isVerified(box));
}

const runningProbes = new Set();
function resourceProbeKey(page, item) {
  return page + '/' + item.id;
}
function resourceTestColumns(page) {
  const busy = (item) => runningProbes.has(resourceProbeKey(page, item));
  return [
    UI.col(
      '连通状态',
      (item) =>
        busy(item)
          ? UI.status('测试中', 'primary')
          : page === 'images' &&
              item.lastTest?.ok !== false &&
              (needsDefaultLaunch(item) || !item.model || (item.trial && !imageTrialPassed(item)))
            ? UI.status('需重测', 'warning')
            : !item.lastTest
              ? UI.status('未测试', 'neutral')
              : item.lastTest.ok
                ? UI.status('连接成功', 'success')
                : UI.status('连接失败', 'error'),
      [86, 130],
    ),
    UI.col(
      '测试时间',
      (item) => (!busy(item) && item.lastTest ? wbDate(item.lastTest.at, true) : '—'),
      [94, 194],
      'date',
    ),
  ];
}
function resourceTestAction(page, item) {
  return {
    ...UI.link('测试', `probeResource('${page}',${assetArg(item.id)})`),
    busy: runningProbes.has(resourceProbeKey(page, item)),
  };
}
function modalityFilter(key, get) {
  return [
    key,
    '模态',
    [
      ['', '全部模态'],
      ['文本', '文本'],
      ['文本，图像', '文本，图像'],
    ],
    (item, v) => get(item) === v,
  ];
}
function resourceAgentModality(a) {
  return modalityLabel(agentInputMode(a));
}
function probeResult(ok, at = new Date().toISOString()) {
  return { ok, at };
}
function removeSavedModel(id) {
  const m = modelById(id);
  const users = state.agentImages.filter((a) => a.model === id);
  if (users.length)
    return UI.snackbar(
      `模型被「${users[0].name}」${users.length > 1 ? '等 ' + users.length + ' 个智能体' : ''}引用，请先更换关联模型`,
      'top',
    );
  const fixed = BENCHMARKS.find((b) => benchJudgeMode(b) === 'fixed' && b[8].judgeId === id);
  if (fixed) return UI.snackbar(`「${fixed[1]}」已指定此模型为裁判，请先修改评测集`, 'top');
  if (!m?.custom || !confirm(`删除模型「${m.name}」？删除后无法恢复，已有任务和结果将保留。`)) return;
  const previous = state;
  state = { ...state, models: state.models.filter((item) => item !== m) };
  if (state.benchOverrides) {
    state.benchOverrides = Object.fromEntries(
      Object.entries(state.benchOverrides).map(([key, config]) => {
        if (config?.judgeId !== id) return [key, config];
        const { judgeId, ...rest } = config;
        return [key, rest];
      }),
    );
  }
  const refs = BENCHMARKS.filter((b) => b[7] && b[8]?.judgeId === id);
  for (const b of refs) delete b[8].judgeId;
  if (!save({ deletion: true })) {
    for (const b of refs) b[8].judgeId = id;
    state = previous;
    return;
  }
  sessionModelKeys.delete(id);
  renderApp();
  UI.snackbar('模型已删除');
}
async function probeResource(page, id) {
  const model = page === 'models',
    lookup = () => (model ? modelById(id) : agentById(id));
  const item = lookup();
  if (!item || (model && !item.custom)) return;
  const key = resourceProbeKey(page, item);
  if (runningProbes.has(key)) return;
  const linkedModel = item.model && !item.model.startsWith('builtin-') ? agentModel(item.model) : null;
  const active = () =>
    state && !wbExpertMode && lookup() === item && (!linkedModel || agentModel(item.model) === linkedModel);
  const refresh = () => {
    if (!wbExpertMode && view.module === page) aiEl('pageBody').innerHTML = wbRenderList(wbList(page));
  };
  const issue = model && !item.simulated && modelProblem(item);
  if (issue) {
    openRegisterModelSheet(id);
    aiEl('rgKey').focus();
    return UI.snackbar(issue, 'top');
  }
  runningProbes.add(key);
  refresh();
  let result;
  try {
    if (model) {
      result = item.simulated
        ? await new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 650))
        : await requestModelTest(item, sessionModelKeys.get(id));
    } else {
      const agent = { ...item, lastTest: null, trial: null, modality: agentInputMode(item) };
      if (agent.ref) useDefaultLaunch(agent);
      const configIssue = item.ref
        ? agentModelIssue(agent) || (!validImageRef(item.ref) && '请检查镜像地址')
        : agentProblem(agent);
      if (configIssue) throw Error(configIssue);
      const testedKey = imageTrialKey(agent);
      if (agent.package) await wbVerifyImagePackage(agent);
      const receipt = await simulateImageTrial(agent, active);
      if (!active() || !receipt) return;
      imageAssert(
        testedKey === imageTrialKey(agent) && imageTrialPassed({ ...agent, trial: receipt }),
        '配置已变化，请重新测试',
      );
      result = { ok: true, receipt, modality: agent.modality };
    }
  } catch (error) {
    result = { ok: false, message: '测试失败，' + (error.message || '请检查配置') };
  } finally {
    if (result && active()) {
      const lastTest = probeResult(result.ok);
      const previous = { ...item };
      item.lastTest = lastTest;
      if (model) item.status = result.ok ? '连接成功' : '连接失败';
      else if (result.ok) {
        if (item.ref) useDefaultLaunch(item);
        item.trial = result.receipt;
        item.modality = result.modality;
      }
      if (save()) UI.snackbar(result.ok ? '测试成功' : result.message || '测试失败', 'top');
      else {
        for (const field of ['lastTest', 'trial', 'status', 'modality', 'protocol'])
          if (!(field in previous)) delete item[field];
        Object.assign(item, previous);
      }
    }
    runningProbes.delete(key);
    refresh();
  }
}
function openRegisterModelSheet(id) {
  const m = modelById(id),
    edit = m?.custom;
  const field = (label, key, value = '', type = 'text') =>
    UI.field(
      label,
      key,
      `<input class="m3-input" required type="${type}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" value="${esc(value || '')}" oninput="modelInputChanged(this.id)">`,
    );
  UI.resourceDialog({
    title: edit ? '编辑模型' : '添加模型',
    actionLabel: '保存',
    footerStart: '<span id="rgStatus" role="status" aria-live="polite"></span>',
    submit: 'submitRegisterModel()',
    bodyHtml: `
    ${field('模型名称', 'rgName', edit ? m.name : '')}
    ${field('模型 ID', 'rgId', m && m.id !== 'MODEL_NAME' ? serviceId(m) : '')}
    ${field('API 地址', 'rgEndpoint', m?.endpoint, 'url').replace('API 地址</label>', 'API 地址<span class="cb-note">（OpenAI 协议）</span></label>')}
    <div id="resourceDraft" class="m3-field">
      <label class="m3-label" for="rgKey">API Key</label>
      <div class="model-key-row">
        <input id="rgKey" class="m3-input" required type="password" autocomplete="new-password" oninput="modelInputChanged(this.id)">
        <button id="rgProbe" type="button" class="m3-btn m3-btn-text" aria-live="polite" onclick="testModelConnection()">连通性测试</button>
      </div>
    </div>
    ${UI.modality('rgImage', modelModality(m) === '文本，图像')}`,
  });
  const draft = document.getElementById('resourceDraft');
  draft.dataset.kind = 'model';
  draft.dataset.id = edit ? id : '';
  const key = document.getElementById('rgKey');
  key.value = edit ? sessionModelKeys.get(id) || '' : '';
  draft.preset = m?.simulated ? { url: m.endpoint, model: serviceId(m) } : null;
  syncPresetKey(draft);
  draft.verified = edit && demoModel(m) && m.lastTest?.ok !== false ? currentConnection() : null;
  draft.lastTest = m?.lastTest;
  draft.testStatus = draft.verified ? '连接成功' : m?.lastTest?.ok === false ? '连接失败' : null;
  draft.reason = '';
  draft.controller = null;
  checkResourceDraft();
}
// Managed credentials are visual placeholders only, never form values or request headers.
function wbPresetConnection(box) {
  return (
    !!box.preset && box.preset.url === assetValue('rgEndpoint') && box.preset.model === assetValue('rgId')
  );
}
function syncPresetKey(box) {
  const key = document.getElementById('rgKey'),
    preset = wbPresetConnection(box);
  if (preset) key.value = '';
  key.disabled = preset;
  key.required = !preset;
  key.placeholder = preset ? '••••••••••••' : '';
}
function currentConnection() {
  return { model: assetValue('rgId'), url: assetValue('rgEndpoint'), key: assetValue('rgKey') };
}
function isVerified(box) {
  const current = currentConnection(),
    v = box.verified;
  return (
    !!v && !box.controller && v.model === current.model && v.url === current.url && v.key === current.key
  );
}
function showModelProbe(box, issue) {
  const running = !!box.controller,
    button = document.getElementById('rgProbe'),
    status = document.getElementById('rgStatus');
  button.disabled = running || !!issue;
  button.setAttribute('aria-busy', String(running));
  const state = running
    ? '测试中'
    : isVerified(box)
      ? '连接成功'
      : box.testStatus === '连接失败'
        ? '连接失败'
        : '未测试';
  const reason = issue || box.reason;
  status.dataset.state = state;
  status.textContent = '连通状态：' + state + (reason ? ' · ' + reason : '');
}
function modelInputChanged(id) {
  const draft = document.getElementById('resourceDraft');
  if (id !== 'rgName') {
    draft.controller?.abort();
    draft.controller = null;
    draft.testStatus = null;
    draft.verified = null;
    draft.reason = '';
    if (id === 'rgEndpoint' && draft.dataset.id) document.getElementById('rgKey').value = '';
    syncPresetKey(draft);
  }
  checkResourceDraft();
}
async function testModelConnection() {
  if (!checkResourceDraft()) return;
  const box = document.getElementById('resourceDraft'),
    connection = currentConnection();
  box.verified = null;
  box.reason = '';
  const controller = new AbortController();
  box.controller = controller;
  box.testStatus = null;
  checkResourceDraft();
  const { ok, message } = wbPresetConnection(box)
    ? await new Promise((resolve) => setTimeout(() => resolve({ ok: true }), 450))
    : await requestModelTest(modelDraft(), connection.key, controller);
  if (box.controller !== controller || box !== document.getElementById('resourceDraft')) return;
  box.lastTest = probeResult(ok);
  box.controller = null;
  box.verified = ok ? connection : null;
  box.testStatus = ok ? '连接成功' : '连接失败';
  box.reason = ok ? '' : message;
  checkResourceDraft();
  return box.testStatus;
}
async function requestModelTest(m, key, controller = new AbortController()) {
  const url = new URL(m.endpoint);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    return { ok: false, message: '请使用 HTTPS 或本地地址测试' };
  const timeout = setTimeout(() => controller.abort(), 15000);
  let message = '请检查地址、网络或跨域设置',
    ok = false;
  try {
    const response = await fetch(m.endpoint.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: m.modelId,
        messages: [{ role: 'user', content: 'Reply OK.' }],
        stream: false,
      }),
    });
    if (!response.ok)
      message =
        {
          401: '认证失败，请检查 API Key',
          403: '没有访问权限',
          404: '请检查 API 地址和模型ID',
          429: '请求受限，请检查额度或稍后重试',
        }[response.status] || `请求失败（${response.status}）`;
    else {
      const body = await response.json().catch(() => null);
      ok = body?.choices?.[0]?.message?.role === 'assistant';
      message = ok ? '连接成功' : '响应不符合 Chat Completions 格式';
    }
  } catch {
    if (controller.signal.aborted) message = '连接超时';
  } finally {
    clearTimeout(timeout);
  }
  return { ok, message };
}

function submitRegisterModel() {
  if (!checkResourceDraft(true)) return;
  const old = document.getElementById('resourceDraft').dataset.id,
    prev = state.models;
  const next = { ...modelDraft(), id: old || 'model-' + Date.now().toString(36), status: '连接成功' };
  const draft = document.getElementById('resourceDraft');
  next.lastTest = draft.lastTest || probeResult(true);
  if (wbPresetConnection(draft)) next.simulated = true;
  state.models = old ? prev.map((m) => (m.id === old ? next : m)) : [next, ...prev];
  if (!save()) {
    state.models = prev;
    return;
  }
  if (!next.simulated) sessionModelKeys.set(next.id, assetValue('rgKey'));
  UI.closeSheet();
  if (view.module === 'create') {
    if (wbJudgeResource()?.fixed === false) wiz.judgeId = next.id;
    renderRunWizard('wbFieldJudge');
  } else {
    view.modelSearch = view.modelModality = '';
    navTo('models');
  }
  UI.snackbar('已保存');
}

function wbModelList() {
  const { col, actions, link } = UI;
  return {
    label: '模型',
    rows: state.models.filter((m) => m.custom && m.id && m.name),
    search: ['modelSearch', '搜索模型名称或 ID', (m) => [m.name, serviceId(m)]],
    filters: [modalityFilter('modelModality', modelModality)],
    columns: [
      UI.titleCol('模型名称', (m) => m.name),
      col('模型 ID', (m) => serviceId(m) || '—', [120, 200]),
      col('模态', modelModality, [96, 145]),
      ...resourceTestColumns('models'),
      actions(
        (m) => [
          link('编辑', `openRegisterModelSheet(${assetArg(m.id)})`),
          resourceTestAction('models', m),
          UI.remove(`removeSavedModel(${assetArg(m.id)})`),
        ],
        [150, 170],
      ),
    ],
    empty: state.models.some((m) => m.custom)
      ? { title: '无匹配模型', desc: '调整筛选条件或搜索词。' }
      : { title: '暂无模型', desc: '添加模型并通过连通性测试后，将在这里显示。' },
  };
}
