function modalityLabel(value) {
  return value === 'text,image' ? '文本，图像' : value === 'text' ? '文本' : '—';
}
function benchModality(b) {
  return modalityLabel(b[5]);
}
function benchVisible([id]) {
  return !state.removedBenchIds?.includes(id);
}
function catalogBenches() {
  return [...BENCHMARKS.filter((b) => b[7]), ...WB_CATALOG_BENCH].filter(benchVisible);
}
function availableTaskBenches() {
  return catalogBenches().filter((b) => canDemoBench(b[0]));
}
function benchSource(b) {
  return b[7] ? '自定义' : '内置';
}
function wbBenchDetails(id) {
  const b = catalogBenches().find((row) => row[0] === id);
  if (!b) return;
  const rows = [
    ['评测集 ID', id],
    ['来源', benchSource(b)],
    ['能力维度', b[2]],
    ['模态', benchModality(b)],
    ['题目', benchCount(b)],
    ['裁判类型', benchJudgeType(b)],
  ];
  if (b[7]) rows.push(['评测数据', b[8]?.source || '—']);
  if (b[7] && benchJudgeMode(b) !== 'none') {
    const judge = wbJudgeResource(id, '');
    rows.push(['裁判模型', judge.fixed ? judge.model?.name || '指定模型不可用' : '按任务选择']);
  }
  const note = b[7] && !canDemoBench(id) ? '请编辑并重新上传题目数据后再创建评测。' : benchJudgeNote(id);
  UI.resourceDialog({
    title: b[1],
    subtitle: '评测集详情',
    bodyHtml: resourceSummary(rows) + (note ? `<p class="cb-note">${esc(note)}</p>` : ''),
  });
}
function removeCustomBench(id) {
  const b = benchById(id);
  if (!b?.[7] || !confirm(`删除评测集「${b[1]}」？删除后无法恢复，已有任务和结果将保留。`)) return;
  const index = BENCHMARKS.indexOf(b);
  BENCHMARKS.splice(index, 1);
  if (!save({ deletion: true })) {
    BENCHMARKS.splice(index, 0, b);
    state.customBenchmarks = BENCHMARKS.filter((b) => b[7]);
    return;
  }
  if (!BENCHMARKS.some((row) => row[2] === view.benchDim)) view.benchDim = '全部';
  renderApp();
  UI.snackbar('已删除', 'top');
}

function benchJudgeType(b) {
  if (!b) return '—';
  if (b[7]) return b[8]?.judgeId || b[4] === 'LLM' ? 'LLM' : '无需';
  return b[4] || '无需';
}
function benchJudgeMode(b) {
  if (!b || benchJudgeType(b) === '无需') return 'none';
  // Older model choices and built-in recommendations are overridable defaults.
  return b[7] && b[8]?.judgeMode === 'fixed' ? 'fixed' : 'selectable';
}
function benchJudgeNote(id) {
  return {
    pinchbench: '仅模型评分和混合评分任务需要裁判',
    scienceagentbench: '图表任务需要支持图像输入的裁判',
    paperbench: '默认使用 simple 评分时需要裁判',
    vision2web: '视觉评审使用 LLM，功能评审使用 Agentic，仅网页任务无需功能评审',
    xbench_deepsearch: '答案精确匹配时直接通过，其余交给裁判',
    brainarena: '裁判需支持图像输入',
    swe_marathon: '裁判需支持图像输入',
  }[id];
}
function benchCount(b) {
  return !b ? '—' : b[7] ? (b[8]?.count ? Number(b[8].count) : '—') : wbScopeIds(b[0]).length;
}
function canDemoBench(id) {
  const b = benchById(id);
  return !!b && id !== 'harbor' && (!b[7] || (!!b[8]?.samples?.length && b[8].samples.length === b[8].count));
}

const WB_CATALOG_BENCH = BENCHMARKS.filter(([id]) => canDemoBench(id));

const benchFolderZip =
  'UEsDBBQAAAAIADC+jl39V3MCEgAAABAAAAASAAAAdGFzay0wMDEvdGFzay50b21sK0stKs7Mz1OwVVAy1DNQ4gIAUEsDBBQAAAAIADC+jl1RadOPMgAAAC0AAAAXAAAAdGFzay0wMDEvaW5zdHJ1Y3Rpb24ubWQBLQDS/+ivt+WwhiAxKzEg55qE57uT5p6c5YaZ5YWlIC90bXAvYW5zd2VyLnR4dOOAglBLAwQUAAAACAAwvo5dyzzUSyAAAAAeAAAAHwAAAHRhc2stMDAxL2Vudmlyb25tZW50L0RvY2tlcmZpbGVzC/L3VUjMKcjMS7Uy1jMy4Ar3D/J28QxS0E8sKOACAFBLAwQUAAAACAAwvo5dbBpf7WoAAACAAAAAFgAAAHRhc2stMDAxL3Rlc3RzL3Rlc3Quc2hdzLEOgjAQBuC9T/GLDjLIqWsDL2IcKlztRSjkehEf3xg3xm/59jt6SKaS3PQaRHFaQOP8LPRmlSisTiJuqA7HPhjIpoVCLitrYx+rK7S44u5hiTO4TzMuHjwW/uPsEQXdpiTlNejwG9wXUEsBAhQDFAAAAAgAML6OXf1XcwISAAAAEAAAABIAAAAAAAAAAAAAAIABAAAAAHRhc2stMDAxL3Rhc2sudG9tbFBLAQIUAxQAAAAIADC+jl1RadOPMgAAAC0AAAAXAAAAAAAAAAAAAACAAUIAAAB0YXNrLTAwMS9pbnN0cnVjdGlvbi5tZFBLAQIUAxQAAAAIADC+jl3LPNRLIAAAAB4AAAAfAAAAAAAAAAAAAACAAakAAAB0YXNrLTAwMS9lbnZpcm9ubWVudC9Eb2NrZXJmaWxlUEsBAhQDFAAAAAgAML6OXWwaX+1qAAAAgAAAABYAAAAAAAAAAAAAAIABBgEAAHRhc2stMDAxL3Rlc3RzL3Rlc3Quc2hQSwUGAAAAAAQABAAWAQAApAEAAAAA';
const benchQuestionsZip =
  'UEsDBBQAAAAAAEkCmV0fqrf8OgAAADoAAAAPAAAAcXVlc3Rpb25zLmpzb25seyJpZCI6InExIiwicXVlc3Rpb24iOiIxKzEg562J5LqO5aSa5bCR77yfIiwiYW5zd2VyIjoiMiJ9ClBLAQIUAxQAAAAAAEkCmV0fqrf8OgAAADoAAAAPAAAAAAAAAAAAAACAAQAAAABxdWVzdGlvbnMuanNvbmxQSwUGAAAAAAEAAQA9AAAAZwAAAAAA';
const benchExample = '{"id":"q1","question":"1+1 等于多少？","answer":"2"}';
function judgeModels() {
  return state.models.filter((m) => demoModel(m) && (!m.template || m.judgeTemplate));
}
function benchNeedsModel() {
  return assetValue('cbJudgeType') === 'fixed';
}
function syncBenchJudge() {
  const show = benchNeedsModel(),
    control = document.getElementById('cbJudge');
  document.getElementById('cbJudgeRow').hidden = !show;
  control.required = show;
  control.disabled = !show;
  benchSaveEnabled();
}
function openRegisterBenchSheet(id) {
  const prev = benchById(id);
  if (prev && !prev[7]) return wbBenchDetails(id);
  const choices = judgeModels(),
    judgeId = prev?.[8]?.judgeId || choices.find((m) => m.judgeTemplate)?.id || choices[0]?.id || '';
  UI.resourceDialog({
    title: prev ? '编辑评测集' : '添加评测集',
    actionLabel: '保存',
    submit: 'submitRegisterBench()',
    bodyHtml: `
    ${UI.field('名称', 'cbName', `<input class="m3-input" required maxlength="100" value="${esc(prev?.[1] || '')}" oninput="benchSaveEnabled()" placeholder="请输入评测集名称">`)}
    ${UI.field('能力维度', 'cbDim', `<select class="m3-select" required onchange="benchSaveEnabled()"><option value="" disabled selected>请选择能力维度</option>${DIMS.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}</select>`)}
    <div id="cbSource" data-edit="${esc(prev?.[0] || '')}">
      <div class="cb-heading">评测数据<div class="cb-help" id="cbHelp"><button type="button" aria-label="查看模板说明" aria-describedby="cbGuide" onclick="this.focus()"><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="8"/><path d="M10 9v6M10 5v2"/></svg></button>
      <aside id="cbGuide" role="tooltip"><strong>问答 ZIP</strong><br>包含一个 UTF-8 编码的 .jsonl 文件（最大 5 MiB）。每行一条 JSON，三个字段都需要填写文本，id 不能重复。<br><code>${esc(benchExample)}</code><br><br><strong>交互任务 ZIP</strong><br>每个任务独立一个子目录，包含 task.toml、instruction.md、environment/ 和 tests/test.sh。上传时校验目录结构。</aside></div>
        <div class="cb-links" id="cbLinks"><a download="文本问答.zip" href="data:application/zip;base64,${benchQuestionsZip}" title="下载文本问答模板 (.zip)">问答模板</a><a download="交互任务.zip" href="data:application/zip;base64,${benchFolderZip}" title="下载交互任务模板 (.zip)">交互模板</a></div>
      </div>
      <input hidden id="cbFile" type="file" accept=".zip" onchange="checkBenchFile(this)">
      <div class="cb-file" id="cbCurrent" hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path id="cbGlyph" d=""/></svg>
        <span id="cbFilename"></span>
        <button type="button" id="cbReplace" onclick="chooseBenchReplacement()">更换</button>
      </div>
      <div class="cb-drop" id="cbDrop" role="group" aria-label="选择或拖入评测数据" onclick="if(!event.target.closest('button'))document.getElementById('cbFile').click()" ondragover="event.preventDefault();this.classList.add('dragging')" ondragleave="if(!this.contains(event.relatedTarget))this.classList.remove('dragging')" ondrop="event.preventDefault();this.classList.remove('dragging');checkBenchFile(null,event.dataTransfer)">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>
        <div class="cb-actions">${UI.button({ label: '选择文件', action: "document.getElementById('cbFile').click()" })}</div>
        <small>拖入 ZIP 文件（最大 20 MiB），包含问答 JSONL 或交互任务目录</small>
      </div>
      <div class="cb-result"><div id="cbHint" role="status"></div><button type="button" hidden id="cbClear" onclick="clearBenchInput()">移除</button></div>
      <div class="cb-readout" id="cbReadout" aria-live="polite" hidden></div>
    </div>
    ${UI.modality('cbVision', prev?.[5] === 'text,image', 'benchSaveEnabled()')}
    ${UI.field('裁判模型', 'cbJudgeType', `<select class="m3-select" required onchange="syncBenchJudge()"><option value="none">无需裁判</option><option value="fixed">固定模型</option><option value="selectable">按任务选择</option></select>`)}
    <div id="cbJudgeRow" hidden>${UI.field('选择模型', 'cbJudge', `<select class="m3-select" onchange="benchSaveEnabled()"><option value="" disabled>${choices.length ? '请选择裁判模型' : '暂无可用模型'}</option>${choices.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>`)}</div>`,
  });
  document.getElementById('cbVision').checked = prev?.[5] === 'text,image';
  document.getElementById('cbJudgeType').value = benchJudgeMode(prev);
  document.getElementById('cbJudge').value = choices.some((m) => m.id === judgeId) ? judgeId : '';
  syncBenchJudge();
  if (prev && DIMS.includes(prev[2])) document.getElementById('cbDim').value = prev[2];
  document.getElementById('cbSource').dataset.edit = prev?.[0] || '';
  clearBenchInput();
}
function benchSaveEnabled() {
  const area = document.getElementById('cbSource');
  const button = document.getElementById('sheetFoot').querySelector?.('button:last-child');
  if (button)
    button.disabled =
      !assetValue('cbName') ||
      !DIMS.includes(assetValue('cbDim')) ||
      !validBenchChoices() ||
      !area.checkedData?.count;
}
function validBenchChoices() {
  return (
    ['none', 'selectable'].includes(assetValue('cbJudgeType')) ||
    (benchNeedsModel() && judgeModels().some((m) => m.id === assetValue('cbJudge')))
  );
}
function renderBenchData() {
  const area = document.getElementById('cbSource'),
    prev = benchById(area.dataset.edit);
  const data = area.checkedData,
    ready = !!data?.count;
  for (const id of ['cbDrop', 'cbHelp', 'cbLinks']) document.getElementById(id).hidden = ready;
  document.getElementById('cbCurrent').hidden = !ready;
  document.getElementById('cbFilename').textContent = data?.source || '';
  document
    .getElementById('cbGlyph')
    .setAttribute(
      'd',
      data?.format === 'Harbor' ? 'M3 6h7l2 2h9v12H3Z' : 'M5 3h9l5 5v13H5ZM14 3v6h5M8 13h8M8 17h6',
    );
  const action = document.getElementById('cbReplace');
  action.textContent = prev ? '更换' : '移除';
  const clear = document.getElementById('cbClear');
  clear.hidden = (!prev && !area.pending) || (data === prev?.[8] && !!prev);
  clear.textContent = prev ? (ready ? '恢复原文件' : '取消更换') : '移除';
  const output = document.getElementById('cbReadout');
  output.hidden = !ready;
  output.innerHTML = ready ? `<small>题目数量</small><span>${esc(data.count)} 题</span>` : '';
  benchSaveEnabled();
}
function clearBenchInput(replace = false) {
  const area = document.getElementById('cbSource');
  area.pending = null;
  area.checkedData = replace ? null : benchById(area.dataset.edit)?.[8] || null;
  document.getElementById('cbFile').value = '';
  const hint = document.getElementById('cbHint');
  hint.textContent = '';
  hint.dataset.state = '';
  renderBenchData();
}
function chooseBenchReplacement() {
  clearBenchInput(true);
}
async function inspectBenchZip(selected) {
  if (selected.length !== 1 || !/[.]zip$/i.test(selected[0].name)) throw Error('请一次选择一个 ZIP 文件');
  const archive = selected[0],
    { files } = await readPlatformZip(archive);
  const entries = [...files.values()].map(({ path, data }) => ({
    name: path.split('/').pop(),
    path,
    size: data.length,
    text: () => {
      try {
        return new TextDecoder('utf-8', { fatal: true }).decode(data);
      } catch {
        throw Error(path + ' 请使用 UTF-8 编码');
      }
    },
  }));
  const qa = entries.length === 1 && /\.jsonl$/i.test(entries[0].name);
  const taskRoots = entries
    .filter((t) => t.path.endsWith('/task.toml'))
    .map((t) => t.path.slice(0, -'task.toml'.length));
  if (
    !qa &&
    entries.some((f) => /\.jsonl$/i.test(f.path) && !taskRoots.some((root) => f.path.startsWith(root)))
  )
    throw Error('问答 ZIP 中只能包含一个 .jsonl 文件，请勿混放其他数据');
  const result = await inspectBenchFiles(qa ? 'qa' : 'harbor', entries);
  return { ...result, source: archive.name };
}
async function inspectBenchFiles(format, files) {
  if (!files?.length) throw Error('ZIP 中没有题目');
  const ids = new Set(),
    file = files[0],
    samples = [];
  if (format === 'harbor') {
    const tasks = new Map();
    for (const f of files) {
      const path = f.path;
      const match = path.match(/^(.+?)\/(task\.toml|instruction\.md|tests\/test\.sh|environment\/.+)$/);
      if (!match) continue;
      const [, dir, part] = match;
      if (!tasks.has(dir)) tasks.set(dir, new Map());
      if (f.size) tasks.get(dir).set(part.startsWith('environment/') ? 'environment/' : part, f);
    }
    if (!tasks.size) throw Error('未找到交互任务，请按模板检查文件夹结构');
    let bytes = 0;
    for (const [dir, parts] of tasks) {
      const missing = ['task.toml', 'instruction.md', 'environment/', 'tests/test.sh'].filter(
        (x) => !parts.has(x),
      );
      if (missing.length) throw Error(`${dir} 缺少文件或文件为空 · ${missing.join('、')}`);
      const id = dir.split('/').pop();
      if (ids.has(id)) throw Error(`任务名称重复 · ${id}`);
      ids.add(id);
      const instruction = parts.get('instruction.md');
      bytes += instruction.size;
      if (bytes > 5 * 1024 * 1024) throw Error('题目指令合计不得超过 5 MiB');
      const question = (await instruction.text()).trim();
      if (!question) throw Error(`${dir} 的 instruction.md 不能为空`);
      samples.push({ id, question });
    }
    return { format: 'Harbor', count: ids.size, samples };
  }
  if (format !== 'qa' || files.length !== 1 || !/[.]jsonl$/i.test(file.name))
    throw Error('请按模板检查 ZIP 内容');
  if (file.size > 5 * 1024 * 1024) throw Error('文件超过 5 MiB');
  const lines = (await file.text()).split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      throw Error(`第 ${i + 1} 行 JSON 格式错误`);
    }
    for (const key of ['id', 'question', 'answer'])
      if (typeof row?.[key] !== 'string' || !row[key].trim())
        throw Error(`第 ${i + 1} 行 ${key} 应为非空文本`);
    const id = row.id.trim();
    if (ids.has(id)) throw Error(`第 ${i + 1} 行 id 重复`);
    ids.add(id);
    samples.push({ id, question: row.question, answer: row.answer });
  }
  if (!ids.size) throw Error('文件中没有题目');
  return { format: 'JSONL', source: file.name, count: ids.size, samples };
}
async function checkBenchFile(input, transfer) {
  const area = document.getElementById('cbSource'),
    hint = document.getElementById('cbHint'),
    ticket = {};
  const selected = input ? Array.from(input.files) : null;
  const prev = benchById(area.dataset.edit);
  if ((prev && !prev[7]) || (input && !selected.length)) return;
  clearBenchInput(true);
  area.pending = ticket;
  hint.dataset.state = 'pending';
  hint.textContent = '正在检查…';
  document.getElementById('cbClear').hidden = false;
  try {
    if (transfer && Array.from(transfer.items || []).some((i) => i.webkitGetAsEntry?.()?.isDirectory))
      throw Error('请将目录打包成 ZIP 文件后上传');
    const data = await inspectBenchZip(selected || Array.from(transfer.files));
    if (area.pending !== ticket || area !== document.getElementById('cbSource')) return;
    area.pending = null;
    area.checkedData = data;
    hint.dataset.state = '';
    hint.textContent = '';
    renderBenchData();
  } catch (e) {
    if (area.pending === ticket) {
      hint.dataset.state = 'error';
      hint.textContent = e.message || '读取失败，请重新选择';
    }
  }
}
function submitRegisterBench() {
  const data = document.getElementById('cbSource').checkedData,
    name = assetValue('cbName'),
    dimension = assetValue('cbDim');
  if (!name) return UI.snackbar('请输入评测集名称');
  if (!DIMS.includes(dimension)) return UI.snackbar('请选择能力维度');
  const id = document.getElementById('cbSource').dataset.edit || 'bench-' + Date.now().toString(36);
  const prev = benchById(id),
    modality = document.getElementById('cbVision').checked ? 'text,image' : 'text';
  if (BENCHMARKS.some((b) => b !== prev && b[1] === name)) return UI.snackbar('评测集名称已存在');
  if (!validBenchChoices()) return UI.snackbar('请选择裁判模型');
  const judgeMode = assetValue('cbJudgeType'),
    judgeId = benchNeedsModel() ? assetValue('cbJudge') : '';
  if (prev && !prev[7]) return;
  if (!data?.count) return UI.snackbar('请先选择数据并通过检查');
  const judgeType = judgeMode === 'none' ? '无需' : 'LLM';
  const row = [
    id,
    name,
    dimension,
    data.format === 'Harbor' ? '交互' : '静态',
    judgeType,
    modality,
    '',
    true,
    { ...data, judgeMode, judgeId },
  ];
  const index = prev ? BENCHMARKS.indexOf(prev) : BENCHMARKS.length;
  BENCHMARKS[index] = row;
  if (!save()) {
    if (prev) BENCHMARKS[index] = prev;
    else BENCHMARKS.pop();
    state.customBenchmarks = BENCHMARKS.filter((b) => b[7]);
    return;
  }
  if (prev && view.benchDim !== '全部' && view.benchDim !== dimension) view.benchDim = '全部';
  if (!prev) {
    view.benchSearch = '';
    view.benchDim = '全部';
    if (view.benchSource === '内置') view.benchSource = '';
  }
  if (
    prev &&
    view.benchSearch &&
    ![id, name].join(' ').toLowerCase().includes(view.benchSearch.toLowerCase())
  )
    view.benchSearch = '';
  UI.closeSheet();
  navTo('benchmarks', 'all');
  UI.snackbar('已保存', 'top');
}

function wbBenchmarkList() {
  const { col, actions, link } = UI;
  return {
    label: '评测集',
    rows: catalogBenches(),
    flexMin: 130,
    search: ['benchSearch', '搜索评测集名称或 ID', (b) => [b[0], b[1]]],
    filters: [
      [
        'benchSource',
        '来源',
        [
          ['', '全部来源'],
          ['内置', '内置'],
          ['自定义', '自定义'],
        ],
        (b, v) => benchSource(b) === v,
      ],
      ['benchDim', '能力维度', [['全部', '全部能力维度'], ...DIMS.map((x) => [x, x])], (b, v) => b[2] === v],
    ],
    columns: [
      UI.titleCol('评测集', (b) => b[1]),
      col('来源', (b) => UI.status(benchSource(b), b[7] ? 'primary' : 'neutral'), [78, 94]),
      col('能力维度', (b) => b[2], [106, 142]),
      col('模态', benchModality, [98, 120]),
      col('题目', benchCount, [68, 90]),
      col('裁判类型', benchJudgeType, [116, 166]),
      actions(
        (b) => [
          link('详情', `wbBenchDetails(${assetArg(b[0])})`),
          { ...link('编辑', `openRegisterBenchSheet(${assetArg(b[0])})`), disabled: !b[7] },
          { ...UI.remove(`removeCustomBench(${assetArg(b[0])})`), disabled: !b[7] },
        ],
        [154, 176],
      ),
    ],
    empty: { title: '无匹配评测集', desc: '调整筛选条件或搜索词。' },
  };
}
