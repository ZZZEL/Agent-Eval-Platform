let imageDraft = null;
const aiEl = (id) => document.getElementById(id);
function imageCache(op, key, file) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('wb-agent-packages', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('packages');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result,
        tx = db.transaction('packages', op === 'get' ? 'readonly' : 'readwrite'),
        store = tx.objectStore('packages');
      const action = op === 'put' ? store.put(file, key) : store[op](key);
      tx.oncomplete = () => {
        db.close();
        resolve(action.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
function imageDrop(event) {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.currentTarget.classList.toggle('dragging', event.type === 'dragover');
  if (event.type === 'drop') {
    if (event.dataTransfer.files.length !== 1)
      return imageFileMessage('请一次上传一个文件，多份资料可合并为 ZIP', true);
    chooseImageFile(event.dataTransfer.files[0]);
  }
}
function imageFileMessage(message, error = false) {
  const el = aiEl('aiFileMessage');
  el.textContent = message;
  el.dataset.error = String(error);
}
async function chooseImageFile(file, restore = false) {
  const d = imageDraft;
  if (!d || d.running || d.saving || d.loading || (!file && !restore)) return;
  const image = d.kind === 'image';
  const ticket = {};
  d.ticket = ticket;
  d.loading = true;
  aiEl('aiFile').value = '';
  checkAgentImage();
  imageFileMessage(image ? '正在读取镜像并校验各层内容…' : '正在识别文件…');
  try {
    let archive;
    if (restore && d.previous.kind === 'config') {
      const a = d.previous;
      archive = readAgentSettings(agentSettingsFilename(a), new TextEncoder().encode(a.sourceText), a.format);
    } else {
      if (restore) file = await imageCache('get', d.previous.package.key);
      imageAssert(file, '本机未找到已保存的文件，请在编辑中重新上传');
      archive = await (image ? inspectAgentArchive(file) : inspectAgentAttachment(file));
      imageAssert(
        !restore || archive.metadata.configId === d.previous.package.configId,
        '本地文件已变化，请重新选择',
      );
    }
    if (!image) {
      if (archive.format)
        archive.metadata.configId = await agentDigest(new TextEncoder().encode(archive.sourceText));
      archive.match = restore ? { kind: d.previous.kind } : await matchAgentAttachment(archive);
    }
    if (imageDraft !== d || ticket !== d.ticket) return;
    if (!restore) {
      d.dirty = true;
      resetImageTrial();
      if (image) aiEl('aiRef').value = '';
      else {
        const { model, harness } = archive.match;
        if (model) aiEl('aiModel').value = model;
        if (harness) aiEl('aiHarness').value = harness;
      }
    }
    d.archive = archive;
    d.restored = restore;
    d.fileError = '';
    imageFileMessage('');
  } catch (error) {
    if (imageDraft !== d || ticket !== d.ticket) return;
    const message = error instanceof SyntaxError ? '文件格式无效' : error.message;
    if (!image && !d.archive) d.fileError = message;
    imageFileMessage((d.archive ? '更换失败，已保留原文件。' : '') + message, true);
  } finally {
    if (imageDraft === d && ticket === d.ticket) {
      d.loading = false;
      renderImageReview();
    }
  }
}
function removeImageFile() {
  const d = imageDraft;
  if (!d || (!d.archive && !d.fileError) || d.loading || d.running || d.saving) return;
  releaseImagePicture();
  d.fileError = '';
  d.archive = d.displayed = null;
  d.rows = [];
  d.active = -1;
  d.restored = false;
  d.dirty = true;
  resetImageTrial();
  imageFileMessage('');
  aiEl('aiFile').value = '';
  aiEl('aiFileLabel').textContent = aiEl('aiFileLabel').title = aiEl('aiFileInfo').textContent = '';
  aiEl('aiInspector').outerHTML = imageFileViewer();
  renderImageReview();
  aiEl('aiUpload').focus({ preventScroll: true });
}
function imageReviewTree() {
  const d = imageDraft,
    tree = aiEl('aiTree'),
    root = new Map();
  tree.innerHTML = '';
  d.rows.forEach(({ path }, index) => {
    const names = path.split('/');
    let parent = root;
    names.forEach((name, i) => {
      if (!parent.has(name)) parent.set(name, { name, children: new Map(), index: null });
      const node = parent.get(name);
      if (i === names.length - 1) node.index = index;
      parent = node.children;
    });
  });
  const draw = (parent, map, prefix) => {
    const sorted = [...map.values()].sort(
      (a, b) => Number(!a.children.size) - Number(!b.children.size) || a.name.localeCompare(b.name),
    );
    for (const { name, children, index } of sorted) {
      if (children.size) {
        const dir = document.createElement('details'),
          title = document.createElement('summary');
        title.textContent = name;
        dir.append(title);
        parent.append(dir);
        const path = prefix + name + '/';
        let loaded = false;
        const expand = () => {
          if (!loaded) {
            loaded = true;
            draw(dir, children, path);
          }
        };
        dir.ontoggle = () => {
          if (dir.open) expand();
        };
        if (d.rows[d.active]?.path.startsWith(path)) {
          dir.open = true;
          expand();
        }
      } else {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = name;
        button.title = prefix + name;
        button.dataset.index = index;
        button.setAttribute('aria-pressed', String(index === d.active));
        button.onclick = () => imageReviewFile(index);
        parent.append(button);
      }
    }
  };
  draw(tree, root, '');
  tree.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}
function imageReviewFile(index) {
  const d = imageDraft,
    row = d.rows[index];
  if (!row) return;
  releaseImagePicture();
  d.active = index;
  const tree = aiEl('aiTree');
  tree.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
  tree.querySelector(`[data-index="${index}"]`)?.setAttribute('aria-pressed', 'true');
  aiEl('aiPath').textContent = '/' + row.path;
  aiEl('aiPath').title = '/' + row.path;
  const viewer = aiEl('aiCode'),
    picture = aiEl('aiPicture'),
    text = aiEl('aiText'),
    size = aiEl('aiSize');
  viewer.scrollTop = viewer.scrollLeft = 0;
  picture.hidden = true;
  picture.removeAttribute('src');
  text.textContent = '';
  size.textContent = `${row.data.length.toLocaleString()} B`;
  const raster = /\.(png|jpe?g|webp|gif)$/i.exec(row.path);
  if (['1', '2'].includes(row.kind)) text.textContent = '链接指向 ' + row.link + '，预览不会跟随链接。';
  else if (row.kind !== '0') text.textContent = '暂不支持该文件类型';
  else if (!row.data.length) text.textContent = '空文件';
  else if (raster) {
    if (row.data.length > 5 * AGENT_MIB) {
      text.textContent = '仅预览 5 MiB 以内的图片';
      return;
    }
    const type = 'image/' + raster[1].toLowerCase().replace('jpg', 'jpeg');
    const url = (d.picture = URL.createObjectURL(new Blob([row.data], { type })));
    picture.onload = () => {
      if (d.picture === url) {
        picture.hidden = false;
        size.textContent += ` · ${picture.naturalWidth} × ${picture.naturalHeight}`;
      }
    };
    picture.onerror = () => {
      if (d.picture === url) text.textContent = '无法读取图片';
    };
    picture.alt = row.path;
    picture.src = url;
  } else if (row.data.length > 256 * 1024) text.textContent = '仅预览 256 KiB 以内的文本文件';
  else {
    let content;
    try {
      if (row.data.includes(0)) throw Error();
      content = new TextDecoder('utf-8', { fatal: true }).decode(row.data);
    } catch {
      text.textContent = '二进制文件或非 UTF-8 文本，无法预览';
      return;
    }
    const lines = content.split(/\r?\n/),
      frag = document.createDocumentFragment();
    for (const [i, line] of lines.slice(0, 4000).entries()) {
      const span = document.createElement('span');
      span.dataset.line = i + 1;
      span.textContent = line;
      frag.append(span);
    }
    text.append(frag);
    size.textContent += ` · ${lines.length > 4000 ? '仅显示前 4000 行' : lines.length + ' 行'} · UTF-8`;
  }
}
function renderImageReview() {
  const d = imageDraft,
    archive = d.archive;
  if (d.fileError) {
    imageFileMessage(d.fileError, true);
    aiEl('aiFileMessage').insertAdjacentHTML(
      'beforeend',
      '<button type="button" onclick="removeImageFile()">清除</button>',
    );
  }
  if (d.kind === 'image') aiEl('aiAddress').hidden = !!archive;
  aiEl('aiExamples').hidden = aiEl('aiDrop').hidden = !!archive;
  aiEl('aiSummary').hidden = !archive;
  if (archive && d.displayed !== archive) {
    releaseImagePicture();
    d.displayed = archive;
    const m = archive.metadata;
    aiEl('aiFileCount').textContent = `${m.count} 个文件`;
    aiEl('aiViewerTitle').textContent = m.filename;
    const format = m.filename.split('.').pop().toUpperCase();
    const summary = `${format} · ${agentFileSize(archive.file?.size ?? m.size)}`;
    const fields = archive.format
      ? [
          AGENT_FORMATS[archive.format],
          ...Object.keys(archive.config?.modelParams || {}),
          ...Object.keys(archive.config?.harnessParams || {}),
          archive.config?.prompt && archive.format !== 'prompt' && 'Prompt',
        ]
      : [];
    aiEl('aiFileDetails').textContent = m.counts
      ? agentFileSummary(m)
      : fields.filter(Boolean).join(' · ') || summary;
    aiEl('aiFileLabel').textContent = aiEl('aiFileLabel').title = m.filename;
    aiEl('aiFileInfo').textContent = summary;
    d.rows = [...archive.files.values()];
    const workdir = m.workdir.replace(/^\/+|\/+$/g, '');
    const preferred =
      d.kind !== 'image'
        ? ['agent.yaml', 'agent.yml', 'agent.json', 'prompt.md', 'prompt.txt']
        : [
            ...m.argv
              .slice()
              .reverse()
              .filter((p) => p.includes('/') && !p.startsWith('/bin/')),
            workdir + '/AGENTS.md',
            'app/AGENTS.md',
          ];
    d.active =
      preferred.map((p) => d.rows.findIndex((r) => r.path === p.replace(/^\//, ''))).find((i) => i >= 0) ??
      d.rows.findIndex((r) => r.kind === '0' && /\.(sh|py|md|js)$/.test(r.path));
    if (d.active < 0) d.active = 0;
    imageReviewTree();
    if (d.rows.length) imageReviewFile(d.active);
    else {
      for (const id of ['aiPath', 'aiText', 'aiSize']) aiEl(id).textContent = '';
      aiEl('aiTree').textContent = '镜像内没有文件';
    }
  }
  checkAgentImage();
}

function imageFileViewer() {
  return `<section id="aiInspector" hidden aria-label="${imageDraft?.kind === 'image' ? '镜像' : '接入'}文件预览">
    <div class="ai-editor"><div class="ai-rail"><div class="ai-file-info"><strong id="aiViewerTitle"></strong><span id="aiFileCount"></span><span id="aiFileDetails"></span></div><div id="aiTree"></div></div>
    <div class="ai-pane"><div class="ai-pathbar"><div id="aiPath"></div></div>
      <div id="aiCode" tabindex="0"><pre id="aiText"></pre><img id="aiPicture" hidden alt=""></div><div id="aiSize"></div></div></div>
  </section>`;
}
function showImageFiles(open) {
  const d = imageDraft;
  if (!d || !d.archive || d.loading || d.saving) return;
  if (open) d.formScroll = aiEl('sheetBody').scrollTop;
  d.inspecting = open;
  aiEl('aiLayout').classList.toggle('ai-review', open);
  aiEl('aiSetup').hidden = aiEl('sheetClose').hidden = open;
  aiEl('sheetFoot').style.display = open ? 'none' : 'flex';
  aiEl('sheetBack').innerHTML = open
    ? UI.button({ label: '', icon: 'back', title: '返回编辑', action: 'showImageFiles(false)' })
    : '';
  aiEl('aiInspector').hidden = !open;
  aiEl('sheetTitle').textContent = open
    ? d.kind === 'image'
      ? '镜像文件'
      : d.archive.format
        ? '配置文件'
        : '资源文件'
    : d.previous
      ? '编辑智能体'
      : '添加智能体';
  aiEl('sheetBody').scrollTop = open ? 0 : d.formScroll;
  if (open) aiEl('aiTree').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
  aiEl(open ? 'aiCode' : 'aiView').focus({ preventScroll: true });
}
function releaseImagePicture() {
  if (imageDraft?.picture) {
    URL.revokeObjectURL(imageDraft.picture);
    imageDraft.picture = null;
  }
}
