const AGENT_EXAMPLE_ZIP =
  'UEsDBBQAAAAIAHe5l13GgHxKXAAAAFcAAAAKAAAAYWdlbnQueWFtbAFXAKj/bW9kZWxfcGFyYW1zOgogIHRlbXBlcmF0dXJlOiAwLjIKcHJvbXB0OiDkvb/nlKjmj5DkvpvnmoTotYTmlpnvvIzmoIfms6jor4Hmja7lh7rlpITjgIIKUEsDBBQAAAAIAHe5l12EItwlcAAAAG8AAAAYAAAAc2tpbGxzL3Jlc2VhcmNoL1NLSUxMLm1k09XV5cpLzE21UihKLU5NLErO4EpJLU4uyiwoyczPs1J4tmDH0/U7ny+Y8nzltue7J79Yt+vpzm3Ppm55PqHtafuup0tauHSBJnA93dAGlZ3U87Rv/rNp7U/2zX3Wu+5lw4RncxcCTXi6a8rjhiYuAFBLAwQUAAAACAB3uZddUeYtRDoAAAA+AAAADwAAAHRvb2xzL2Zvcm1hdC5weUtJTVNIyy/KTSyJL84vLUpO1SjJLMlJ1VEoLcrRtOJSAIKi1JLSojyFNKXoarBcbaxGNVC2VlOJCwBQSwMEFAAAAAgAd7mXXX2YV5AzAAAAMQAAABAAAAByZXF1aXJlbWVudHMudHh0U1YIycgsVkitSMwtyElVKC1OLVYoyUhVCKgsycjPUyguScxLSSxKUcjJTCpKLKrU4wIAUEsBAhQDFAAAAAgAd7mXXcaAfEpcAAAAVwAAAAoAAAAAAAAAAAAAAIABAAAAAGFnZW50LnlhbWxQSwECFAMUAAAACAB3uZddhCLcJXAAAABvAAAAGAAAAAAAAAAAAAAAgAGEAAAAc2tpbGxzL3Jlc2VhcmNoL1NLSUxMLm1kUEsBAhQDFAAAAAgAd7mXXVHmLUQ6AAAAPgAAAA8AAAAAAAAAAAAAAIABKgEAAHRvb2xzL2Zvcm1hdC5weVBLAQIUAxQAAAAIAHe5l119mFeQMwAAADEAAAAQAAAAAAAAAAAAAACAAZEBAAByZXF1aXJlbWVudHMudHh0UEsFBgAAAAAEAAQA+QAAAPIBAAAAAA==';
const AGENT_FORMATS = { prompt: 'Prompt', yaml: 'YAML', json: 'JSON' };
function agentConfigExample(format) {
  const prompt = '先核对关键事实，再说明结论并列出来源。';
  if (format === 'prompt') return prompt;
  if (format === 'yaml') return `model_params:\n  temperature: 0.2\nprompt: ${prompt}`;
  return JSON.stringify({ model_params: { temperature: 0.2 }, prompt }, null, 2);
}
function parseAgentConfig(text, format) {
  imageAssert(
    typeof text === 'string' && text.trim() && text.length <= 65536 && !text.includes('\0'),
    '请输入配置内容，最多 65536 个字符',
  );
  imageAssert(Object.hasOwn(AGENT_FORMATS, format), '不支持该配置格式');
  let data;
  try {
    if (format === 'prompt') data = { prompt: text.trim() };
    else if (format === 'json') data = JSON.parse(text);
    else data = jsyaml.load(text, { schema: jsyaml.JSON_SCHEMA });
  } catch (e) {
    throw Error(
      `${AGENT_FORMATS[format]} 格式错误${e.mark ? '，请检查第 ' + (e.mark.line + 1) + ' 行' : ''}`,
    );
  }
  const record = (x) => x && typeof x === 'object' && !Array.isArray(x);
  imageAssert(record(data), '配置应为键值对象，纯文本请选择 Prompt');
  const result = { modelParams: {}, harnessParams: {} };
  const allowed = {
    model_params: { temperature: [0, 2], top_p: [0, 1], max_tokens: [1, 1048576] },
    harness_params: {
      max_turns: [1, 10000],
      max_output_tokens: [1, 1048576],
      max_attempts: [1, 100],
      request_timeout_seconds: [1, 86400],
      tool_timeout_seconds: [1, 86400],
    },
  };
  for (const [key, value] of Object.entries(data)) {
    if (key === 'model' || key === 'harness') {
      imageAssert(
        typeof value === 'string' && value.trim() && value.length <= 200,
        key + ' 需要填写资源 ID 或名称',
      );
      result[key] = value.trim();
      continue;
    }
    if (key === 'prompt') {
      imageAssert(typeof value === 'string' && value.trim(), 'prompt 需要非空文本');
      result.prompt = value.trim();
      continue;
    }
    imageAssert(
      Object.hasOwn(allowed, key),
      `不支持字段 ${key.slice(0, 60)}，请使用 model、harness、model_params、harness_params 或 prompt`,
    );
    imageAssert(record(value), key + ' 需要键值对象');
    for (const [k, v] of Object.entries(value)) {
      imageAssert(Object.hasOwn(allowed[key], k), `不支持参数 ${key}.${k.slice(0, 60)}`);
      const [min, max] = allowed[key][k],
        integer = min === 1;
      imageAssert(
        Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v)),
        `${k} 需为 ${min}–${max} 的${integer ? '整数' : '数值'}`,
      );
      result[key === 'model_params' ? 'modelParams' : 'harnessParams'][k] = v;
    }
  }
  imageAssert(
    result.model ||
      result.harness ||
      result.prompt ||
      Object.keys(result.modelParams).length ||
      Object.keys(result.harnessParams).length,
    '请至少指定一个资源、参数或 Prompt',
  );
  return result;
}
function checkAgentParams(plan, id) {
  const common = ['max_output_tokens', 'max_attempts', 'request_timeout_seconds'];
  const allowed = demoHarness(id) ? [...common, 'max_turns', 'tool_timeout_seconds'] : [];
  for (const key of Object.keys(plan?.harnessParams || {}))
    imageAssert(allowed.includes(key), agentHarnessLabel(id) + ' 不支持 ' + key);
}

const AGENT_EXTENSIONS = {
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  txt: 'prompt',
  md: 'prompt',
  prompt: 'prompt',
};
function readAgentSettings(filename, data, format) {
  const ext = filename.split('.').pop().toLowerCase();
  format ||= Object.hasOwn(AGENT_EXTENSIONS, ext) ? AGENT_EXTENSIONS[ext] : '';
  imageAssert(format, '请上传配置、提示词、知识文件或 ZIP 资源包');
  let sourceText;
  try {
    sourceText = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw Error('请使用 UTF-8 编码的配置文件');
  }
  return {
    format,
    sourceText,
    config: parseAgentConfig(sourceText, format),
    files: new Map([[filename, { path: filename, data, kind: '0' }]]),
    metadata: { filename, size: data.byteLength, count: 1, workdir: '/' },
  };
}
async function inspectAgentAttachment(file) {
  if (/\.zip$/i.test(file.name)) return inspectAgentZip(file);
  if (/\.(pdf|csv|jsonl|docx|xlsx)$/i.test(file.name)) {
    imageAssert(file.size > 0 && file.size <= 10 * AGENT_MIB, '知识文件不能为空，最大 10 MiB');
    const data = new Uint8Array(await file.arrayBuffer()),
      path = 'knowledge/' + file.name;
    if (/\.pdf$/i.test(file.name))
      imageAssert(new TextDecoder().decode(data.slice(0, 5)) === '%PDF-', 'PDF 文件格式错误');
    if (/\.(docx|xlsx)$/i.test(file.name))
      imageAssert(data[0] === 80 && data[1] === 75, 'Office 文件格式错误');
    if (/\.(csv|jsonl)$/i.test(file.name)) {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(data).trim();
      imageAssert(text, '知识文件不能为空');
      if (/\.jsonl$/i.test(file.name))
        for (const line of text.split(/\r?\n/)) if (line.trim()) JSON.parse(line);
    }
    return {
      file,
      files: new Map([[path, { path, data, kind: '0' }]]),
      metadata: {
        filename: file.name,
        configId: await agentDigest(data),
        count: 1,
        counts: { 知识文件: 1 },
        workdir: '/',
        command: '',
      },
    };
  }
  imageAssert(/\.(json|ya?ml|txt|md|prompt)$/i.test(file.name), '请上传配置、提示词、知识文件或 ZIP 资源包');
  imageAssert(file.size <= 65536, '配置文件最大 64 KiB');
  return readAgentSettings(file.name, new Uint8Array(await file.arrayBuffer()));
}
// Only identifiers and names are needed for matching. File contents stay in the browser.
async function matchAgentAttachment(archive) {
  const plan = archive.config;
  const oldLabel = platformAgentModels.find((m) => plan?.model === m.name + '（模拟）');
  const input = {
    format: archive.format || (/\.zip$/i.test(archive.metadata.filename) ? 'zip' : 'knowledge'),
    model: oldLabel?.name || plan?.model || '',
    harness: plan?.harness || '',
    models: plan?.model ? agentModels().map((m) => [m.id, m.name, serviceId(m)]) : [],
    harnesses: plan?.harness ? agentHarnesses().map(([id]) => [id, agentHarnessLabel(id)]) : [],
  };
  if (WB_SERVICE === 'admin') return wbDispatchRequest('agent-match', input);
  const resolve = (key, options, title) => {
    if (!key) return '';
    if (options.some(([id]) => id === key)) return key;
    const found = options.filter((row) => row.slice(1).includes(key));
    imageAssert(found.length === 1, title + '无法唯一匹配，请检查文件中的资源 ID 或名称');
    return found[0][0];
  };
  return {
    kind: ['zip', 'knowledge'].includes(input.format) ? 'resource' : 'config',
    model: resolve(input.model, input.models, '模型'),
    harness: resolve(input.harness, input.harnesses, '运行框架'),
  };
}
function agentSettingsFilename(agent) {
  return agent.filename || (agent.format === 'prompt' ? 'prompt.txt' : 'agent.' + agent.format);
}
