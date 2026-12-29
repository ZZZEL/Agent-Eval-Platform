/* AgentCompass Built-in Catalogs (from open-compass/AgentCompass, 2026-12) */
const DIMS = ['工具调用', '网页与研究', '科学推理', '智能体编程', '生产力', 'GUI 与系统'];

/* Built-in benchmarks: [id, name, dim, 交互性, 裁判类型, 模态] */
const BENCHMARKS = [
  ['taubench', 'τ-bench', '工具调用', '交互', 'LLM', 'text'],
  ['bfcl', 'BFCL 函数调用', '工具调用', '静态', '', 'text'],
  ['automationbench', 'AutomationBench', '工具调用', '长程', '', 'text'],
  ['workspacebench', 'WorkspaceBench', '工具调用', '长程', 'Agentic', 'text'],
  ['browsecomp', 'BrowseComp', '网页与研究', '长程', 'LLM', 'text'],
  ['browsecomp_zh', 'BrowseComp-ZH', '网页与研究', '长程', 'LLM', 'text'],
  ['deepsearchqa', 'DeepSearchQA', '网页与研究', '长程', 'LLM', 'text'],
  ['gaia', 'GAIA', '网页与研究', '交互', 'LLM', 'text,image'],
  ['hle', 'HLE', '网页与研究', '静态', 'LLM', 'text,image'],
  ['hle_verified', 'HLE-Verified', '网页与研究', '静态', 'LLM', 'text,image'],
  ['deepresearch_bench', 'DeepResearch Bench', '网页与研究', '长程', 'LLM', 'text'],
  ['scholarqa', 'ScholarQA', '网页与研究', '长程', 'LLM', 'text'],
  ['widesearch', 'WideSearch', '网页与研究', '长程', 'LLM', 'text'],
  ['xbench_deepsearch', 'xbench-DeepSearch', '网页与研究', '长程', 'LLM', 'text'],
  ['sealqa', 'SEALQA', '网页与研究', '静态', 'LLM', 'text'],
  ['sgi_deep_research', 'SGI-Bench (Deep Research)', '网页与研究', '长程', 'LLM', 'text'],
  ['researchclawbench', 'ResearchClawBench', '网页与研究', '长程', 'LLM', 'text'],
  ['wildclawbench', 'WildClawBench', '网页与研究', '长程', '', 'text'],
  ['researchrubrics', 'ResearchRubrics', '网页与研究', '长程', 'LLM', 'text'],
  ['discoverybench', 'DiscoveryBench', '网页与研究', '长程', 'LLM', 'text'],
  ['frontierscience', 'FrontierScience', '科学推理', '静态', 'LLM', 'text'],
  ['scicode', 'SciCode', '科学推理', '交互', '', 'text'],
  ['scienceagentbench', 'ScienceAgentBench', '科学推理', '交互', 'LLM', 'text'],
  ['llm_srbench', 'LLM-SRBench', '科学推理', '静态', '', 'text'],
  ['mlebench', 'MLE-bench', '科学推理', '长程', '', 'text'],
  ['core_bench', 'CoreBench', '科学推理', '长程', '', 'text'],
  ['terminal_bench_science', 'Terminal-Bench Science', '科学推理', '长程', '', 'text'],
  ['brainarena', 'BrainArena', '科学推理', '长程', 'LLM', 'text'],
  ['swebench_verified', 'SWE-bench Verified', '智能体编程', '长程', '', 'text'],
  ['swebench_pro', 'SWE-bench Pro', '智能体编程', '长程', '', 'text'],
  ['swebench_pro_verified', 'SWE-bench Pro Verified', '智能体编程', '长程', '', 'text'],
  ['swebench_multilingual', 'SWE-bench Multilingual', '智能体编程', '长程', '', 'text'],
  ['terminal_bench_2', 'Terminal-Bench 2', '智能体编程', '长程', '', 'text'],
  ['terminal_bench_2_1', 'Terminal-Bench 2.1', '智能体编程', '长程', '', 'text'],
  ['terminal_bench_2_verified', 'Terminal-Bench 2 Verified', '智能体编程', '长程', '', 'text'],
  ['terminal_bench_4', 'Terminal-Bench 4', '智能体编程', '长程', '', 'text'],
  ['deepswe', 'DeepSWE', '智能体编程', '长程', '', 'text'],
  ['swe_atlas', 'SWE-Atlas', '智能体编程', '长程', 'LLM', 'text'],
  ['swe_marathon', 'SWE-Marathon', '智能体编程', '长程', 'LLM', 'text'],
  ['frontier_swe', 'Frontier-SWE', '智能体编程', '长程', '', 'text'],
  ['frontier_engineering', 'Frontier Engineering', '智能体编程', '长程', '', 'text'],
  ['paperbench', 'PaperBench', '智能体编程', '长程', 'LLM', 'text'],
  ['harbor', '交互任务文件夹', '智能体编程', '长程', '', 'text'],
  ['cybergym', 'CyberGym', '智能体编程', '长程', '', 'text'],
  ['gdpval_ac', 'GDPVal-AC', '生产力', '长程', 'Agentic', 'text'],
  ['skillsbench', 'SkillsBench', '生产力', '长程', '', 'text'],
  ['pinchbench', 'PinchBench', '生产力', '长程', 'LLM', 'text'],
  ['aa_briefcase_lite_ac', 'AA Briefcase Lite AC', '生产力', '长程', 'Agentic', 'text'],
  ['androidworld', 'AndroidWorld', 'GUI 与系统', '交互', '', 'text,image'],
  ['osworld', 'OSWorld', 'GUI 与系统', '交互', '', 'text,image'],
  ['osworld_g', 'OSWorld-G', 'GUI 与系统', '交互', '', 'text,image'],
  ['screenspot', 'ScreenSpot', 'GUI 与系统', '静态', '', 'text,image'],
  ['vision2web', 'Vision2Web', 'GUI 与系统', '交互', 'LLM + Agentic', 'text,image'],
];

// Platform choices are independent of the source catalogue of historical runs.
const PLATFORM_HARNESSES = [
  ['codex', 'Codex'],
  ['claude_code', 'Claude Code'],
  ['openhands', 'OpenHands'],
  ['pi', 'Pi'],
  ['deepseekharness', 'deepseekharness'],
];
const HARNESSES = PLATFORM_HARNESSES.map(([id, name]) => [id, name, 'Docker', '', true, '{}']);

const WB_ENVIRONMENT = 'docker';

/* Explicit configuration templates, not built-in models or connected endpoints. */
const MODELS = [
  {
    id: 'MODEL_NAME',
    name: '模型（待配置）',
    protocol: 'openai-chat',
    endpoint: '',
    temp: 0.7,
    status: '配置模板 · 未连接',
    template: true,
  },
  {
    id: 'gpt-5.5',
    name: 'GPT-5.5',
    judgeTemplate: true,
    protocol: 'openai-chat',
    endpoint: '',
    temp: 0.7,
    status: '配置模板 · 未连接',
    template: true,
  },
];
