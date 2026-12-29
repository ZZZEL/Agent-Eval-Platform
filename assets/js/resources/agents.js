// Docker resolves the default entrypoint. The platform owns the workspace contract.
const IMAGE_PROTOCOL = 'workspace-json-v1';
function needsDefaultLaunch(image) {
  return !!image?.ref && !!(image.command || image.entry || image.protocol !== IMAGE_PROTOCOL);
}
function useDefaultLaunch(image) {
  delete image.command;
  delete image.entry;
  image.protocol = IMAGE_PROTOCOL;
}
const PLATFORM_IMAGE = {
  id: 'image-research',
  name: '政策研究助手',
  model: 'builtin-demo-text',
  ref: 'registry.example.com/agents/policy-research:1.0',
  protocol: IMAGE_PROTOCOL,
  modality: 'text',
};
function initialAgentImages() {
  const image = { ...PLATFORM_IMAGE };
  return [{ ...image, trial: demoImageReceipt(image) }];
}
function agentImage(id) {
  return state.agentImages.find((image) => image.id === id);
}
const agentById = agentImage;

// An agent is a saved evaluation target. Old records without a kind are Docker images.
const AGENT_MODES = { native: '组合', image: '镜像' };
const agentKind = (a) => a?.kind || 'image';
const agentMode = (a) => (agentKind(a) === 'image' ? 'image' : 'native');
const agentHarnessLabel = (id) => wbHarnessName(id, harnessById(id)?.[1]);
// The built-in combinations do not depend on users retaining their editable example connections.
const WB_MODEL_ENDPOINT = 'https://api.sage.example/v1';
const platformAgentModels = [
  ['demo-text', 'Sage Text', false],
  ['demo-vision', 'Sage Vision', true],
].map(([id, name, imageInput]) => ({
  id,
  name,
  modelId: id.replace('demo-', 'sage-'),
  imageInput,
  custom: true,
  simulated: true,
  protocol: 'openai-chat',
  endpoint: WB_MODEL_ENDPOINT,
}));
function agentModels() {
  return state.models.filter((m) => m.custom && demoModel(m));
}
function agentModel(id) {
  if (!id?.startsWith('builtin-demo-')) return modelById(id);
  const model = platformAgentModels.find((m) => 'builtin-' + m.id === id);
  return model && { ...model, id };
}
const agentHarnesses = () => PLATFORM_HARNESSES;
function agentModality(model) {
  return modelModality(model) === '文本，图像' ? 'text,image' : 'text';
}
// Migrate virtual combinations once so edits, tests and deletions use the same resource records.
function wbSeedAgents() {
  if (state.agentExamplesAdded) return;
  const m = agentModel('builtin-demo-vision');
  for (const [i, [harness, name]] of agentHarnesses().entries()) {
    const id = 'preset-' + harness;
    if (state.removedPresets?.includes(harness) || agentImage(id)) continue;
    const lastTest =
      state.presetTests?.[harness] || probeResult(true, `2026-12-10T10:${12 + 5 * i}:24+08:00`);
    const agent = {
      id,
      kind: 'native',
      builtin: true,
      name: name + ' · ' + m.name,
      model: m.id,
      harness,
      modality: agentModality(m),
      lastTest,
    };
    if (lastTest.ok) agent.trial = demoImageReceipt(agent);
    state.agentImages.push(agent);
  }
  state.agentExamplesAdded = true;
  delete state.removedPresets;
  delete state.presetTests;
}
function agentPresets() {
  return state.agentImages.filter((a) => a.builtin);
}
function allAgents() {
  return state.agentImages.slice();
}
function agentInputMode(a) {
  return a?.modality || agentModality(agentModel(a?.model));
}
function agentModelIssue(a) {
  const m = agentModel(a.model);
  if (!m?.custom || !demoModel(m))
    return agentModels().length ? '请在智能体管理中重新选择模型' : '请先在模型管理中接入可用模型';
  const mode = agentInputMode(a);
  if (mode !== 'text' && mode !== agentModality(m)) return '所选模型不支持该模态，请重新选择';
  return '';
}
function agentProblem(a) {
  if (!a) return '请选择智能体';
  if (a.lastTest?.ok === false || needsDefaultLaunch(a)) return '请在智能体管理中重新测试';
  const issue = agentModelIssue(a);
  if (issue) return issue;
  if (agentKind(a) === 'image')
    return validImageRef(a.ref) && imageTrialPassed(a) ? '' : '请在智能体管理中完成镜像测试';
  if (a.trial && !imageTrialPassed(a)) return '请在智能体管理中重新测试';
  if (!demoHarness(a.harness)) return '请在智能体管理中重新选择运行框架';
  if (!['native', 'config', 'resource'].includes(a.kind)) return '不支持的接入方式';
  if (a.kind === 'config') {
    try {
      const plan = parseAgentConfig(a.sourceText, a.format);
      checkAgentParams(plan, a.harness);
      if (JSON.stringify(plan) !== JSON.stringify(a.plan)) return '请在智能体管理中重新保存配置';
    } catch {
      return '请在智能体管理中检查配置';
    }
  }
  if (a.kind === 'resource' && !a.package?.key) return '请重新上传资源包';
  return '';
}

function wbAgentList() {
  const { col, actions, link } = UI;
  return {
    label: '智能体',
    rows: allAgents(),
    flexMin: 102,
    search: [
      'imageSearch',
      '搜索智能体、模型或运行框架',
      (a) => [
        a.name,
        a.ref,
        a.filename,
        a.package?.filename,
        agentModel(a.model)?.name,
        a.harness && agentHarnessLabel(a.harness),
      ],
    ],
    filters: [
      [
        'agentKind',
        '接入方式',
        [['', '全部方式'], ...Object.entries(AGENT_MODES)],
        (a, v) => agentMode(a) === v,
      ],
      modalityFilter('agentModality', resourceAgentModality),
    ],
    columns: [
      UI.titleCol('智能体名称', (a) => a.name),
      col('接入方式', (a) => AGENT_MODES[agentMode(a)], [72, 122]),
      col('模型', (a) => agentModel(a.model)?.name || (a.model ? '模型已移除' : '未选择'), [70, 174]),
      col(
        '运行框架',
        (a) => (agentMode(a) === 'image' ? '自定义' : agentHarnessLabel(a.harness)),
        [108, 260],
      ),
      col('模态', resourceAgentModality, [86, 122]),
      ...resourceTestColumns('images'),
      actions(
        (a) => [
          link('编辑', `openImagePage(${assetArg(a.id)})`),
          resourceTestAction('images', a),
          UI.remove(`deleteAgentImage(${assetArg(a.id)})`),
        ],
        [150, 170],
      ),
    ],
    empty: { title: '暂无匹配的智能体', desc: '请调整筛选条件或添加智能体。' },
  };
}
