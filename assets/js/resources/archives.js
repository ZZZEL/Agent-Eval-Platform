function validImageRef(ref) {
  if (!ref || ref.length > 512 || /\s/.test(ref)) return false;
  const match = ref.match(/^([^@]+?)(?::[\w][\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/);
  if (!match) return false;
  const parts = match[1].split('/');
  if (parts.length > 1 && parts[0].includes(':')) {
    const host = parts.shift().match(/^([a-z0-9-]+(?:\.[a-z0-9-]+)*):(\d{1,5})$/);
    if (!host || Number(host[2]) < 1 || Number(host[2]) > 65535) return false;
  }
  return parts.every((part) => /^[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*$/.test(part));
}
// Browser-only inspection of one docker image save archive. No filesystem extraction.
const AGENT_MIB = 1024 * 1024;
function imageAssert(condition, message) {
  if (!condition) throw Error(message);
}
function archivePath(path) {
  imageAssert(
    !path.startsWith('/') &&
      !path.includes('\\') &&
      !path.split('/').includes('..') &&
      !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(path) &&
      path.length < 2048,
    '镜像文件中有不支持的路径',
  );
  const parts = path.split('/').filter((x) => x && x !== '.');
  imageAssert(parts.length <= 64, '目录层级超过 64 层');
  return parts.join('/');
}
function readImageTar(bytes, limit) {
  const rows = [],
    decoder = new TextDecoder('utf-8', { fatal: true });
  let offset = 0,
    longName = '',
    pax = {};
  while (offset + 512 <= bytes.length) {
    const h = bytes.subarray(offset, offset + 512);
    if (!h.some(Boolean)) break;
    const field = (start, n) => decoder.decode(h.subarray(start, start + n)).split('\0')[0];
    const check = h.reduce((sum, b, i) => sum + (i >= 148 && i < 156 ? 32 : b), 0);
    imageAssert(check === parseInt(field(148, 8), 8), 'TAR 文件头校验失败，请重新导出镜像');
    const size = parseInt(field(124, 12), 8),
      kind = field(156, 1) || '0';
    offset += 512;
    imageAssert(
      Number.isSafeInteger(size) && size >= 0 && offset + size <= bytes.length,
      '镜像文件数据不完整',
    );
    const data = bytes.subarray(offset, offset + size);
    offset += Math.ceil(size / 512) * 512;
    if (kind === 'x' || kind === 'g' || kind === 'L' || kind === 'K') {
      imageAssert(size < AGENT_MIB, '文件描述过长');
      const text = decoder.decode(data);
      if (kind === 'L') longName = text.split('\0')[0];
      if (kind === 'K') pax.linkpath = text.split('\0')[0];
      if (kind === 'x')
        for (const line of text.split('\n')) {
          const kv = line.match(/^\d+ (path|linkpath|size)=(.*)$/);
          if (kv) pax[kv[1]] = kv[2];
        }
      continue;
    }
    const prefix = field(257, 6) === 'ustar' ? field(345, 155) : '',
      path = archivePath(pax.path || longName || (prefix ? prefix + '/' : '') + field(0, 100));
    imageAssert(!pax.size || Number(pax.size) === size, '不支持扩展文件大小');
    if (path) rows.push({ path, kind, data, link: pax.linkpath || field(157, 100) });
    imageAssert(rows.length <= limit, '文件过多，请精简镜像');
    longName = '';
    pax = {};
  }
  imageAssert(
    bytes.length % 512 === 0 && offset <= bytes.length && bytes.subarray(offset).every((x) => !x),
    'TAR 文件尾不完整或含有额外数据',
  );
  return rows;
}
async function agentLayerBytes(bytes, limit) {
  if (bytes[0] !== 31 || bytes[1] !== 139) {
    imageAssert(bytes.length <= limit, '镜像解压后超出限制');
    return bytes;
  }
  return agentInflate(bytes, 'gzip', limit);
}
async function agentInflate(bytes, format, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader();
  let size = 0;
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw Error('镜像解压后超出限制');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
async function agentDigest(bytes) {
  imageAssert(globalThis.crypto?.subtle, '请在本机或 HTTPS 页面打开文件预览');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}
function mergeImageLayer(files, rows) {
  const removed = new Set(),
    opaque = new Set();
  for (const { path } of rows) {
    const start = path.lastIndexOf('/') + 1,
      name = path.slice(start),
      parent = path.slice(0, start);
    if (name === '.wh..wh..opq') opaque.add(parent);
    else if (name.startsWith('.wh.')) removed.add(parent + name.slice(4));
  }
  if (removed.size || opaque.size)
    for (const path of files.keys()) {
      let prefix = '';
      for (const part of path.split('/')) {
        if (opaque.has(prefix) || removed.has(prefix + part)) {
          files.delete(path);
          break;
        }
        prefix += part + '/';
      }
    }
  for (const row of rows) {
    if (row.path.split('/').pop().startsWith('.wh.')) continue;
    if (row.kind === '5') {
      files.delete(row.path);
      continue;
    }
    files.set(row.path, row);
  }
}
async function inspectAgentArchive(file) {
  imageAssert(
    file && /\.tar$/i.test(file.name) && file.size && file.size <= 256 * AGENT_MIB,
    '请选择 docker image save 导出的 .tar 文件，最大 256 MiB',
  );
  const archive = readImageTar(new Uint8Array(await file.arrayBuffer()), 5000),
    entries = new Map();
  for (const row of archive) {
    if (row.kind === '0') {
      imageAssert(!entries.has(row.path), '包内文件名重复');
      entries.set(row.path, row.data);
    }
  }
  const json = (bytes) => {
    imageAssert(bytes?.length && bytes.length <= 4 * AGENT_MIB, '缺少镜像配置文件');
    return JSON.parse(new TextDecoder().decode(bytes));
  };
  imageAssert(entries.has('manifest.json'), '未找到 manifest.json，请使用 docker image save 导出镜像');
  const list = json(entries.get('manifest.json'));
  imageAssert(Array.isArray(list) && list.length === 1, '请仅导出一个镜像和一个平台');
  const { Config, Layers, RepoTags } = list[0],
    raw = entries.get(Config),
    cfg = json(raw),
    configId = await agentDigest(raw);
  if (Config.startsWith('blobs/sha256/') || /^[a-f0-9]{64}\.json$/.test(Config))
    imageAssert(Config === 'blobs/sha256/' + configId || Config === configId + '.json', '镜像配置摘要不匹配');
  imageAssert(cfg.os === 'linux' && cfg.architecture && cfg.config, '请选择 Linux 容器镜像');
  const { Entrypoint, Cmd, WorkingDir, Volumes } = cfg.config;
  imageAssert(
    [Entrypoint, Cmd].every((x) => x == null || Array.isArray(x)) &&
      (!WorkingDir || typeof WorkingDir === 'string'),
    '启动配置无效',
  );
  const argv = [...(Entrypoint || []), ...(Cmd || [])];
  imageAssert(
    argv.every((x) => typeof x === 'string') && argv[0]?.trim(),
    '镜像缺少有效的默认启动命令，请配置 ENTRYPOINT 或 CMD 后重新导出',
  );
  imageAssert(
    Array.isArray(Layers) &&
      Layers.length &&
      Layers.length <= 128 &&
      Layers.length === cfg.rootfs?.diff_ids?.length,
    '镜像层信息不完整',
  );
  const files = new Map();
  let remaining = 512 * AGENT_MIB;
  for (const [i, key] of Layers.entries()) {
    const packed = entries.get(key);
    imageAssert(packed, '缺少镜像层文件');
    const layer = await agentLayerBytes(packed, Math.min(remaining, 256 * AGENT_MIB));
    remaining -= layer.length;
    imageAssert(
      'sha256:' + (await agentDigest(layer)) === cfg.rootfs.diff_ids[i],
      `第 ${i + 1} 层内容校验失败`,
    );
    mergeImageLayer(files, readImageTar(layer, 40000));
    imageAssert(files.size <= 40000, '镜像文件数超过 40000');
  }
  const ref = RepoTags?.find?.((x) => typeof x === 'string' && validImageRef(x)) || 'sha256:' + configId;
  const metadata = {
    filename: file.name,
    ref,
    configId,
    platform: cfg.os + '/' + cfg.architecture,
    argv,
    command: argv.join(' '),
    workdir: WorkingDir || '/',
    layers: Layers.length,
    count: files.size,
  };
  return { file, metadata, files, extraVolumes: !!Volumes && Object.keys(Volumes).length > 0 };
}

const agentCrcTable = Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
function agentCrc(data) {
  let crc = -1;
  for (const b of data) crc = agentCrcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}
// Only inspect regular UTF-8-named files in memory. Never extract to a host directory.
async function readPlatformZip(file) {
  imageAssert(
    file && /\.zip$/i.test(file.name) && file.size >= 22 && file.size <= 20 * AGENT_MIB,
    '请选择不超过 20 MiB 的 ZIP 资源包',
  );
  const bytes = new Uint8Array(await file.arrayBuffer()),
    view = new DataView(bytes.buffer);
  const u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true);
  const decode = (data) => {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(data);
    } catch {
      throw Error('请使用 UTF-8 文件名和配置');
    }
  };
  let end = bytes.length - 22;
  while (
    end >= Math.max(0, bytes.length - 65557) &&
    (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)
  )
    end--;
  imageAssert(
    end >= 0 && u32(end) === 0x06054b50 && !u32(end + 4) && u16(end + 8) === u16(end + 10),
    '无法读取 ZIP 目录，请使用完整的单卷 ZIP 文件',
  );
  const n = u16(end + 10),
    start = u32(end + 16),
    seen = new Set(),
    entries = [];
  imageAssert(n > 0 && n <= 512 && start + u32(end + 12) === end, 'ZIP 目录无效或超过 512 项');
  let pos = start,
    total = 0;
  for (let i = 0; i < n; i++) {
    imageAssert(pos + 46 <= end && u32(pos) === 0x02014b50, 'ZIP 目录损坏');
    const flags = u16(pos + 8),
      method = u16(pos + 10),
      crc = u32(pos + 16),
      size = u32(pos + 24),
      packed = u32(pos + 20),
      len = u16(pos + 28),
      offset = u32(pos + 42),
      type = u32(pos + 38) >>> 28;
    const name = decode(bytes.subarray(pos + 46, pos + 46 + len));
    pos += 46 + len + u16(pos + 30) + u16(pos + 32);
    imageAssert(
      pos <= end && !(flags & 1) && [0, 8].includes(method) && [0, 4, 8].includes(type),
      '仅支持未加密的普通文件和目录（Store / Deflate）',
    );
    imageAssert(
      offset + 30 <= start &&
        u32(offset) === 0x04034b50 &&
        u16(offset + 8) === method &&
        !(u16(offset + 6) & 1) &&
        u16(offset + 26) === len &&
        decode(bytes.subarray(offset + 30, offset + 30 + len)) === name,
      'ZIP 文件头与目录不匹配',
    );
    const from = offset + 30 + len + u16(offset + 28);
    total += size;
    imageAssert(
      from + packed <= start && size <= 10 * AGENT_MIB && total <= 50 * AGENT_MIB,
      '文件损坏或超限，单文件最大 10 MiB，解压后合计最大 50 MiB',
    );
    imageAssert(
      name &&
        !/^[a-z]:|^\/|\\|[\x00-\x1f\u202a-\u202e\u2066-\u2069]/i.test(name) &&
        name.length <= 512 &&
        !name.split('/').includes('..'),
      '资源包包含无效路径',
    );
    const path = name
      .split('/')
      .filter((k) => k && k !== '.')
      .join('/')
      .normalize('NFC');
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store)(\/|$)/.test(path)) continue;
    imageAssert(
      path && path.split('/').length <= 32 && !seen.has(path.toLowerCase()),
      '资源包路径重复或层级过深',
    );
    imageAssert(
      !/(^|\/)(\.env(?:\..*)?|\.git|id_rsa|[^/]+\.(pem|key|p12))(\/|$)/i.test(path),
      '请移除环境变量文件、密钥或 .git 目录',
    );
    seen.add(path.toLowerCase());
    entries.push({ path, from, packed, method, size, crc });
  }
  imageAssert(pos === end && entries.length, '资源包中没有有效文件或目录不完整');
  const files = new Map();
  for (const { from, packed, method, size, crc, path } of entries) {
    const raw = bytes.subarray(from, from + packed);
    let data = raw;
    if (method === 8) {
      try {
        data = await agentInflate(raw, 'deflate-raw', size);
      } catch {
        throw Error('无法解压资源文件，请检查 ZIP 包');
      }
    }
    imageAssert(data.length === size && agentCrc(data) === crc, '资源文件校验失败，请重新打包');
    files.set(path, { path, data, kind: '0' });
  }
  return { files, bytes };
}
async function inspectAgentZip(file) {
  const { files: entries, bytes } = await readPlatformZip(file);
  const root = entries.keys().next().value.split('/')[0];
  const trim =
    !/^(skills|hooks|tools|knowledge|src|lib|code)$/i.test(root) &&
    [...entries.keys()].every((path) => path.startsWith(root + '/'));
  const files = new Map(),
    counts = {},
    configNames = ['agent.yaml', 'agent.yml', 'agent.json', 'prompt.txt', 'prompt.md'];
  let config, settings;
  for (const entry of entries.values()) {
    const path = trim ? entry.path.slice(root.length + 1) : entry.path,
      data = entry.data,
      size = data.length;
    files.set(path, { ...entry, path });
    const lower = path.toLowerCase();
    if (configNames.includes(lower)) {
      imageAssert(!config, '根目录仅可提供一份 agent 配置或 Prompt 文件');
      imageAssert(size <= 65536, '配置文件最大 64 KiB');
      settings = readAgentSettings(path, data);
      config = settings.config;
      continue;
    }
    const type = lower.startsWith('knowledge/')
      ? '知识文件'
      : lower.startsWith('skills/')
        ? 'Skills'
        : lower.startsWith('hooks/')
          ? 'Hooks'
          : lower.startsWith('tools/')
            ? '工具'
            : /(^|\/)(requirements[^/]*\.txt|package\.json|pyproject\.toml|.*\.lock)$/.test(lower)
              ? '依赖'
              : /\.(py|m?js|ts|sh|go|rs|java|rb|c|cpp)$/.test(lower)
                ? '代码'
                : '其他';
    counts[type] = (counts[type] || 0) + 1;
  }
  if (!Object.keys(counts).length && settings) return settings;
  return {
    files,
    file,
    config,
    metadata: {
      filename: file.name,
      configId: await agentDigest(bytes),
      count: files.size,
      counts,
      workdir: '/',
      command: '',
    },
  };
}
