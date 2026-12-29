/* Demo Data Store (localStorage persistence, resettable) */
// Keep the standalone Agent demo isolated from older local builds and from the
// full platform. A new namespace lets the public demo restore its bundled
// examples instead of inheriting a previously emptied browser state.
const STORE_KEY = 'agenteval_agent_demo_v1';

function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const DEMO_SCHEMA_VERSION = 2;
function demoState() {
  const state = {
    schemaVersion: DEMO_SCHEMA_VERSION,
    agentImages: initialAgentImages(),
    models: MODELS.map(({ scores, ...m }) => ({ ...m, status: '未验证连接' })),
    runs: [],
    customBenchmarks: [],
  };
  return state;
}
function migrateDemoState(previous) {
  if (previous?.schemaVersion === DEMO_SCHEMA_VERSION) {
    migrateModelTemplates(previous);
    return previous;
  }
  const fresh = demoState();
  // One-time replacement of evaluation-linked data. Preserve user resource definitions only.
  for (const field of ['models', 'customBenchmarks', 'agentImages'])
    if (Array.isArray(previous?.[field])) fresh[field] = previous[field];
  migrateModelTemplates(fresh);
  return fresh;
}
function migrateModelTemplates(data) {
  if (data.wbEmpty) return;
  const old = {
    'qwen3.5-397b': 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    'kimi-k2.6': 'https://api.moonshot.cn/v1',
    'deepseek-v4-pro': 'https://api.deepseek.com/v1',
    'glm-5.2-fp8': 'https://open.bigmodel.cn/api/paas/v4',
    'gemini-3.1-pro': 'https://generativelanguage.googleapis.com/v1beta',
    'gpt-5.5': 'https://api.openai.com/v1',
    'claude-opus-4.8': 'https://api.anthropic.com/v1',
  };
  data.models = (data.models || []).filter(
    (m) => !old[m.id] || m.endpoint !== old[m.id] || m.custom === true,
  );
  MODELS.forEach((m) => {
    if (!data.models.some((x) => x.id === m.id)) data.models.push({ ...m });
  });
}

let state = null;
function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return null;
}

const benchById = (id) => BENCHMARKS.find((b) => b[0] === id);
const harnessById = (id) => HARNESSES.find((h) => h[0] === id);
const modelById = (id) => state.models.find((m) => m.id === id);
const runById = (id) => state.runs.find((r) => r.id === id);

const view = { module: 'runs', tabs: {}, benchDim: '全部', benchSearch: '', runSrc: 'all' };

// Imported trajectories and files are immutable and loaded from the static data file.
function wbStoredState() {
  const runs = state.runs.map((r) =>
    r.source === 'real' && REAL_IMPORT_RUNS.some((x) => x.id === r.id) ? { id: r.id, name: r.name } : r,
  );
  return { ...state, runs };
}
// An older tab must not write a deleted task, model or agent back to storage.
function wbDeletionCurrent() {
  if ((load()?.deletionRevision || 0) === (state.deletionRevision || 0)) return true;
  UI.snackbar('其他页面已删除记录，请刷新后再操作。');
  return false;
}
function save({ deletion = false } = {}) {
  if (wbExpertMode || !wbDeletionCurrent()) return false;
  state.customBenchmarks = BENCHMARKS.filter((b) => b[7]);
  try {
    const next = wbStoredState();
    if (deletion) next.deletionRevision = (state.deletionRevision || 0) + 1;
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
    if (deletion) state.deletionRevision = next.deletionRevision;
    return true;
  } catch (e) {
    UI.snackbar('本地保存失败，请检查浏览器可用存储空间后重试。');
    return false;
  }
}
