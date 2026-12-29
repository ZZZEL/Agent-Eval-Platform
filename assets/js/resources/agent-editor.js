// A simulated receipt is only valid for the exact draft tested here, never for production execution.
function comboTrialKey(image, modelId) {
  return JSON.stringify([
    image.kind,
    image.model,
    modelId,
    image.harness,
    image.modality,
    image.format,
    image.configId || image.package?.configId,
  ]);
}
function imageTrialKey(image) {
  if (agentMode(image) === 'native') return comboTrialKey(image, serviceId(agentModel(image.model) || {}));
  return JSON.stringify([
    image.protocol,
    image.ref,
    image.package?.configId || null,
    image.modality,
    image.model,
    serviceId(agentModel(image.model) || {}),
  ]);
}
function imageTrialSteps(image) {
  if (agentMode(image) === 'native')
    return [
      'model',
      'harness',
      ...(image.kind === 'native' ? [] : ['attachment']),
      'text',
      ...(image.modality === 'text,image' ? ['vision'] : []),
      'result',
    ];
  return [
    'model',
    image.package ? 'inspect' : 'pull',
    'start',
    'text',
    ...(image.modality === 'text,image' ? ['vision'] : []),
    'result',
    'exit',
  ];
}
function demoImageReceipt(image) {
  return { mode: 'simulation-v1', key: imageTrialKey(image), passed: true, checks: imageTrialSteps(image) };
}
function imageTrialPassed(image) {
  if (!image || agentModelIssue(image)) return false;
  if (agentMode(image) === 'native') {
    if (!demoHarness(image.harness)) return false;
    if (image.kind === 'config' && !/^[a-f0-9]{64}$/.test(image.configId)) return false;
  } else if (!image.ref || needsDefaultLaunch(image)) return false;
  return (
    ['text', 'text,image'].includes(image.modality) &&
    (!image.package || /^[a-f0-9]{64}$/.test(image.package.configId)) &&
    image.trial?.mode === 'simulation-v1' &&
    image.trial.passed === true &&
    image.trial.key === imageTrialKey(image) &&
    Array.isArray(image.trial.checks) &&
    imageTrialSteps(image).every((step) => image.trial.checks.includes(step))
  );
}
function resetImageTrial() {
  imageDraft.trial = null;
  imageDraft.failure = '';
  imageDraft.phase = '';
}
function imageFormData() {
  const d = imageDraft,
    meta = d.archive?.metadata;
  return {
    kind: 'image',
    id: aiEl('aiName').dataset.edit,
    name: assetValue('aiName'),
    ref: meta ? meta.ref : assetValue('aiRef'),
    protocol: IMAGE_PROTOCOL,
    model: assetValue('aiModel'),
    modality: aiEl('aiVision').checked ? 'text,image' : 'text',
    trial: d.trial,
    ...(meta
      ? {
          package: {
            filename: meta.filename,
            configId: meta.configId,
            platform: meta.platform,
            command: meta.command,
          },
        }
      : {}),
  };
}
async function simulateImageTrial(image, progress) {
  const sampleId = '9a23ccd73e59b8f1b5dc44454ced7f98ca63d81157751d96b36d5ee9af56c19e';
  const tag = image.package || !image.ref ? '' : image.ref.split(':').pop();
  const phases = {
    model: '检查模型',
    harness: '检查运行框架',
    attachment: '检查扩展文件',
    inspect: '检查镜像',
    pull: '拉取镜像',
    start: '启动容器',
    text: '验证文本输入',
    vision: '验证图像输入',
    result: '检查任务回答',
    exit: '检查退出状态',
  };
  const failures = {
    pull: tag === 'missing' && '未找到镜像，请检查仓库地址和版本',
    start: tag === 'startup-error' && '容器启动失败，请检查镜像默认启动命令',
    text: tag === 'timeout' && '任务执行超时，请检查模型服务和外部依赖',
    vision:
      (tag === 'text-only' || image.package?.configId === sampleId) &&
      '该镜像仅支持文本，请取消图像输入或更换镜像',
    result: tag === 'bad-result' && '未收到有效回答，请检查 result.json 的 final_answer 字段',
    exit: tag === 'exit-error' && '容器异常退出，请检查运行日志',
  };
  for (const step of imageTrialSteps(image)) {
    if (!progress(phases[step])) return null;
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (failures[step]) throw Error(failures[step]);
  }
  return demoImageReceipt(image);
}
async function trialAgentImage() {
  const d = imageDraft;
  if (!d) return;
  const current = () => (d.kind === 'image' ? imageFormData() : frameworkAgentData(d));
  checkAgentImage();
  if (aiEl('aiTest').disabled) return;
  const image = current();
  resetImageTrial();
  d.running = true;
  d.dirty = true;
  try {
    const receipt = await simulateImageTrial(image, (phase) => {
      if (imageDraft !== d) return false;
      d.phase = phase;
      checkAgentImage();
      return true;
    });
    if (imageDraft === d && imageTrialKey(image) === imageTrialKey(current())) {
      imageAssert(imageTrialPassed({ ...image, trial: receipt }), '测试结果与当前配置不符，请重试');
      d.trial = receipt;
      d.lastTest = probeResult(true);
    }
  } catch (error) {
    d.failure = error.message || '请重新测试';
  } finally {
    d.running = false;
    if (imageDraft === d) checkAgentImage();
  }
}

function imageLeaveAllowed(discard = false) {
  const d = imageDraft;
  if (!d) return true;
  if (d.saving) {
    UI.snackbar('正在保存，请稍候', 'top');
    return false;
  }
  if (d.running) return confirm('离开将取消本次测试，确定离开？');
  return discard || !d.dirty || confirm('当前修改尚未保存，确定离开？');
}
function leaveImagePage(savedId, discard = false) {
  const d = imageDraft;
  if (!d || (!savedId && !imageLeaveAllowed(discard))) return;
  releaseImagePicture();
  imageDraft = null;
  UI.closeSheet();
  view.module = 'images';
  wbPageHash('images');
  if (savedId) {
    view.imageSearch = view.agentKind = view.agentModality = '';
  }
  renderApp();
  aiEl('pageCanvas').scrollTop = savedId && !d.previous ? 0 : d.scroll;
}
function openImagePage(id, kind = 'native') {
  const image = agentImage(id);
  if ((id && !image) || wbExpertMode) return;
  const examplePath = document.querySelector?.('meta[name="image-probe"]')?.content
    ? '/agent-review-example.tar'
    : './examples/image-agent/agent-review-example.tar';
  kind = image ? agentMode(image) : kind === 'image' ? 'image' : 'native';
  imageDraft = {
    kind,
    previous: image,
    examplePath,
    forms: {},
    name: image?.name || '',
    model: image ? image.model || '' : agentModels()[0]?.id || '',
    harness: image?.harness || agentHarnesses()[0]?.[0] || '',
    ref: image?.package ? '' : image?.ref || '',
    vision: image?.modality === 'text,image',
    scroll: aiEl('pageCanvas').scrollTop,
    archive: null,
    trial: imageTrialPassed(image) && image.lastTest?.ok !== false ? image.trial : null,
    failure: image?.lastTest?.ok === false ? '请重新测试' : '',
    phase: '',
  };
  renderAgentForm();
  if (image?.package || image?.kind === 'config') return chooseImageFile(null, true);
}
function agentFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const mib = bytes >= AGENT_MIB;
  return `${+(bytes / (mib ? AGENT_MIB : 1024)).toFixed(2)} ${mib ? 'MiB' : 'KiB'}`;
}
function agentFileSummary(meta) {
  return Object.entries(meta.counts)
    .map(([label, n]) => `${label} ${n}`)
    .join(' · ');
}
function changeAgentKind(kind) {
  const d = imageDraft;
  if (!d || kind === d.kind || d.loading || d.running || d.saving || !Object.hasOwn(AGENT_MODES, kind))
    return;
  d.name = aiEl('aiName').value;
  d.model = assetValue('aiModel');
  d.vision = aiEl('aiVision').checked;
  if (d.kind === 'image') d.ref = aiEl('aiRef').value;
  else d.harness = assetValue('aiHarness');
  d.forms[d.kind] = { archive: d.archive, restored: d.restored, fileError: d.fileError };
  releaseImagePicture();
  resetImageTrial();
  Object.assign(
    d,
    {
      kind,
      dirty: true,
      archive: null,
      displayed: null,
      restored: false,
      fileError: '',
      rows: [],
      active: -1,
    },
    d.forms[kind],
  );
  renderAgentForm();
}
function agentModelFields(d) {
  const models = agentModels();
  const original = d.previous?.model;
  if (original?.startsWith('builtin-demo-') && agentModel(original)) {
    const m = agentModel(original);
    models.unshift({ ...m, name: m.name + '（内置）' });
  }
  const select = (label, id, choices, current) =>
    UI.field(
      label,
      id,
      `<select class="m3-select" required onchange="resetImageTrial();checkAgentImage()">
    ${choices.some(([k]) => k === current) ? '' : `<option value="" selected disabled>${choices.length ? '请选择' + label : '暂无可用' + label}</option>`}
    ${choices.map(([k, v]) => `<option value="${esc(k)}" ${current === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`,
    );
  const model = select(
    '模型',
    'aiModel',
    models.map((m) => [m.id, m.name + ' · ' + modelModality(m)]),
    d.model,
  );
  if (d.kind === 'image') return model;
  const harness = select(
    '运行框架',
    'aiHarness',
    agentHarnesses().map(([id]) => [id, agentHarnessLabel(id)]),
    d.harness,
  );
  return `<div class="ai-pair">${model}${harness}</div>`;
}
function agentPackageFields(d) {
  const image = d.kind === 'image',
    label = image ? '镜像文件' : '扩展文件';
  const accept = image ? '.tar' : '.json,.yaml,.yml,.txt,.md,.prompt,.zip,.pdf,.docx,.xlsx,.csv,.jsonl';
  const examples = image
    ? `<button type="button" id="aiExample" onclick="loadExampleImage()">载入模板包</button><a href="${d.examplePath}" download="agent-review-example.tar">下载模板包</a>`
    : `<button type="button" onclick="loadExampleImage('config')">配置模板</button><button type="button" onclick="loadExampleImage('resource')">资源包模板</button>`;
  return `<fieldset class="ai-source${image ? '' : ' ai-attachment'}">
      ${image ? '<legend class="m3-label">镜像</legend>' : ''}
      <div role="group" aria-labelledby="aiSourceLabel">
        <div class="ai-heading"><span id="aiSourceLabel">${label}${image ? '' : '<small>（可选）</small>'}</span>
          <div class="ai-examples" id="aiExamples">${examples}</div>
        </div>
        <input hidden id="aiFile" type="file" accept="${accept}" onchange="chooseImageFile(this.files[0])">
        <div id="aiDrop" ondragover="imageDrop(event)" ondragleave="this.classList.remove('dragging')" ondrop="imageDrop(event)">
          <button id="aiUpload" type="button" onclick="aiEl('aiFile').click()">${wbIcon('images')}点击或拖入${image ? label : '文件'}<small>${image ? 'docker image save 导出的 Linux 镜像 · .tar · 最大 256 MiB' : 'JSON、YAML、Prompt、知识文件（PDF、Word、Excel、CSV、JSONL）或 ZIP'}</small></button>
        </div>
        <div id="aiFileMessage" class="cb-note" role="status"></div>
        <div id="aiSummary" hidden>
          <span class="ai-file-icon">${wbIcon('answer')}</span>
          <div><strong id="aiFileLabel"></strong><span id="aiFileInfo"></span></div>
          <div class="ai-tools">
            ${UI.button({ id: 'aiView', label: '', icon: 'eye', title: '预览' + label, action: 'showImageFiles(true)' })}
            ${UI.button({ id: 'aiRemove', label: '', icon: 'trash', title: '移除' + label, action: 'removeImageFile()' })}
          </div>
        </div>
      </div>
      ${
        image
          ? `<div id="aiAddress">
        <div class="ai-or">或</div>
        <label class="ai-heading" for="aiRef">镜像地址</label>
        <input class="m3-input" id="aiRef" maxlength="512" spellcheck="false" placeholder="registry.example.com/team/agent:v1.0" value="${esc(d.ref)}" oninput="imageFileMessage('');resetImageTrial();checkAgentImage()">
      </div>`
          : ''
      }
    </fieldset>`;
}
function renderAgentForm() {
  const d = imageDraft,
    { kind } = d,
    container = kind === 'image';
  UI.openSheet({
    title: d.previous ? '编辑智能体' : '添加智能体',
    bodyHtml: `<div class="ai-layout" id="aiLayout">
    <section id="aiSetup" class="ai-config" aria-label="接入信息" oninput="if(event.target.type!=='file')imageDraft.dirty=true">
    ${UI.field('智能体名称', 'aiName', `<input class="m3-input" required maxlength="80" placeholder="请输入智能体名称" value="${esc(d.name)}" oninput="checkAgentImage()">`)}
    <fieldset class="ai-methods"><legend class="m3-label">接入方式</legend>
      ${Object.entries(AGENT_MODES)
        .map(
          ([key, label]) =>
            `<label><input type="radio" name="aiMode" value="${key}" ${key === kind ? 'checked' : ''} onchange="changeAgentKind('${key}')">${label}接入</label>`,
        )
        .join('')}
    </fieldset>
    ${agentModelFields(d)}
    ${UI.modality('aiVision', d.vision, 'resetImageTrial();checkAgentImage()')}
    ${agentPackageFields(d)}
    <div id="aiSetupError" class="ai-invalid" role="alert" hidden></div>
  </section>${imageFileViewer()}</div>`,
    footerHtml: `
  <footer id="aiFooter"><div id="aiTrial" role="status"><span id="aiTrialStatus"></span></div>
    <button type="button" class="m3-btn m3-btn-text" id="aiCancel" onclick="leaveImagePage(null,true)">取消</button>
    <button type="button" class="m3-btn m3-btn-outlined" id="aiTest" onclick="trialAgentImage()" disabled>测试</button>
    <button type="button" class="m3-btn m3-btn-filled" id="aiSave" onclick="saveAgentImage()" disabled>保存</button></footer>`,
  });
  aiEl('aiName').dataset.edit = d.previous?.id || '';
  const modelSelect = aiEl('aiModel');
  modelSelect.value = d.model;
  if (modelSelect.selectedIndex === -1) modelSelect.value = '';
  if (!container) aiEl('aiHarness').value = d.harness;
  aiEl('aiVision').checked = d.vision;
  renderImageReview();
}
async function loadExampleImage(example) {
  const d = imageDraft;
  if (!d || d.archive || d.loading || d.running || d.saving) return;
  d.loading = true;
  checkAgentImage();
  imageFileMessage('正在载入模板包…');
  try {
    const combo = d.kind !== 'image';
    let file;
    if (combo && example === 'config') file = new File([agentConfigExample('yaml')], 'agent.yaml');
    else if (combo)
      file = new File(
        [Uint8Array.from(atob(AGENT_EXAMPLE_ZIP), (c) => c.charCodeAt(0))],
        'agent-example.zip',
      );
    else {
      const response = await fetch(d.examplePath);
      if (!response.ok) throw Error();
      file = new File([await response.blob()], 'agent-review-example.tar');
    }
    if (d !== imageDraft) return;
    d.loading = false;
    if (!assetValue('aiName')) {
      const base = combo ? (example === 'config' ? '研究问答助手' : '研究分析助手') : '文档处理助手';
      let name = base,
        i = 1;
      while (state.agentImages.some((row) => row.name === name)) name = base + ' ' + ++i;
      aiEl('aiName').value = name;
    }
    await chooseImageFile(file);
  } catch {
    if (d === imageDraft) {
      d.loading = false;
      checkAgentImage();
      imageFileMessage('模板包加载失败', true);
    }
  }
}
function frameworkAgentData(d) {
  const model = assetValue('aiModel'),
    harness = assetValue('aiHarness'),
    kind = d.archive?.match?.kind || 'native';
  const agent = {
    id: d.previous?.id,
    name: assetValue('aiName'),
    kind,
    model,
    harness,
    modality: aiEl('aiVision').checked ? 'text,image' : 'text',
    trial: d.trial,
  };
  if (kind === 'config') {
    const { sourceText, format, config, metadata } = d.archive;
    Object.assign(agent, {
      sourceText,
      format,
      plan: config,
      filename: metadata.filename,
      configId: metadata.configId,
    });
  } else if (kind === 'resource') {
    agent.package = { ...d.archive.metadata };
    agent.plan = d.archive.config;
  }
  return agent;
}
function syncAgentTrial(d, agent, busy, ready, error) {
  const passed = imageTrialPassed(agent),
    status = aiEl('aiTrialStatus'),
    test = aiEl('aiTest');
  status.dataset.state = d.running || d.loading ? '' : d.failure ? 'failed' : passed ? 'passed' : '';
  status.textContent =
    '测试：' +
    (d.loading
      ? '正在校验文件…'
      : d.running
        ? d.phase + '中…'
        : d.failure
          ? '失败，' + d.failure
          : passed
            ? '通过'
            : !ready
              ? '未就绪'
              : '待测试');
  test.disabled = busy || !ready;
  test.setAttribute('aria-busy', String(!!d.running));
  aiEl('aiCancel').disabled = !!(d.saving || d.running);
  aiEl('aiSave').disabled = !!(busy || !ready || error || !agent.name || !passed);
  if (aiEl('aiSave').disabled) return null;
  return { ...agent, id: agent.id || (d.kind === 'image' ? 'image-' : 'agent-') + Date.now().toString(36) };
}
function checkAgentImage() {
  const d = imageDraft;
  if (!d) return null;
  const busy = !!(d.running || d.loading || d.saving),
    container = d.kind === 'image';
  for (const el of document.querySelectorAll(
    '#aiSetup input[id],.ai-methods input,#aiSetup select,#aiSetup button',
  ))
    el.disabled = busy;
  const vision = aiEl('aiVision'),
    supportsVision = agentModality(agentModel(assetValue('aiModel'))) === 'text,image';
  if (!supportsVision) vision.checked = false;
  vision.disabled = busy || !supportsVision;
  const agent = container ? imageFormData() : frameworkAgentData(d);
  const { id, name, ref, harness } = agent;
  let issue = agentModelIssue(agent);
  if (container) {
    if (ref && !validImageRef(ref)) issue = '请填写有效的镜像地址，例如 team/agent:v1.0';
    else if (d.archive?.extraVolumes) issue = '暂不支持声明额外卷的镜像，请更换镜像文件';
  } else {
    try {
      checkAgentParams(agent.plan, harness);
      if (!issue && !demoHarness(harness)) issue = '请选择运行框架';
    } catch (e) {
      issue = e.message;
    }
  }
  const duplicate = name && allAgents().some((a) => a.id !== id && a.name === name);
  const error = duplicate ? '名称已存在' : issue;
  aiEl('aiSetupError').textContent = error;
  aiEl('aiSetupError').hidden = !error;
  const ready = !issue && !d.fileError && (container ? !!ref : !duplicate);
  return syncAgentTrial(d, agent, busy, ready, error);
}
async function saveAgentImage() {
  const d = imageDraft,
    image = checkAgentImage();
  if (!image) return;
  image.lastTest = d.lastTest || d.previous?.lastTest || probeResult(true);
  const old = d.previous?.package?.key;
  if (image.package) {
    d.saving = true;
    checkAgentImage();
    const key = d.restored ? old : crypto.randomUUID();
    image.package.key = key;
    if (key !== old) {
      try {
        await imageCache('put', key, d.archive.file);
      } catch {
        d.saving = false;
        if (imageDraft === d) {
          checkAgentImage();
          imageFileMessage('本地存储空间不足或不可用，未保存文件');
        }
        return;
      }
      if (d !== imageDraft) {
        imageCache('delete', key);
        return;
      }
    }
  }
  const previous = state.agentImages;
  state.agentImages = agentImage(image.id)
    ? previous.map((row) => (row.id === image.id ? image : row))
    : [image, ...previous];
  if (!save()) {
    state.agentImages = previous;
    d.saving = false;
    checkAgentImage();
    if (image.package && old !== image.package.key) imageCache('delete', image.package.key);
    return;
  }
  if (old && !state.agentImages.some((x) => x.package?.key === old)) imageCache('delete', old);
  leaveImagePage(image.id);
  UI.snackbar('已保存', 'top');
}
function deleteAgentImage(id) {
  const image = agentById(id);
  if (!image || !confirm(`删除智能体「${image.name}」？已有任务和结果将保留。`)) return;
  const previous = state.agentImages;
  state.agentImages = previous.filter((row) => row.id !== id);
  if (!save({ deletion: true })) {
    state.agentImages = previous;
    return;
  }
  if (image.package?.key && !state.agentImages.some((x) => x.package?.key === image.package.key))
    imageCache('delete', image.package.key);
  renderApp();
  UI.snackbar('已删除', 'top');
}
