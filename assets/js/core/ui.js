/* Global Reusable Material Design 3 Component Library (UI.*) */
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function wbIcon(id) {
  const paths = {
    account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
    logout: 'M10 4H4v16h6m0-8h11m-5-5 5 5-5 5',
    close: 'M6 6l12 12M18 6 6 18',
    readerInfo: 'M9.5 10H12v8m-2.5 0h5M12 5.5V6',
    forward: 'M4 12h16m-7-7 7 7-7 7',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
    trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    images: 'M12 2 2 7l10 5 10-5-10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
    directory:
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-4',
    citation: 'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
    external: 'M14 4h6v6M20 4 10 14M10 5H4v15h15v-6',
    question: 'M4 4h16v13H9l-5 4zM8 9h8m-8 4h5',
    answer: 'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h6',
    home: 'M3 10l9-7 9 7v10h-6v-7H9v7H3z',
    plus: 'M5 12h14M12 5v14',
    back: 'M15 5l-7 7 7 7',
    chevronDown: 'M6 9l6 6 6-6',
    search: 'M17 17l4 4M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
    alert: 'M12 3 2 20h20L12 3Zm0 6v5m0 3v.1',
    overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    results: 'M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7',
    runs: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    reviews: 'M9 12l2 2 4-4M5 3h14v18H5z',
    benchmarks: 'M4 3h16v18H4zM8 7h8M8 11h8M8 15h5',
    models: 'M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8',
    harnesses: 'M4 5h16v14H4zM8 9l-3 3 3 3M16 9l3 3-3 3',
  };
  return `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[id] || WB_REVIEW_TOOLS[id]?.[1] || paths.runs}"/></svg>`;
}
let wbSheetFocus = null;
function wbDate(value, withSeconds = false) {
  if (!value) return '未记录';
  const raw = String(value);
  const normalized = /^\d{8}_\d{6}/.test(raw)
    ? raw.replace(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2}).*/, '$1-$2-$3T$4:$5:$6')
    : raw;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime())
    ? raw
    : new Intl.DateTimeFormat('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: withSeconds ? '2-digit' : undefined,
        hour12: false,
      }).format(d);
}
function wbDismissSheet() {
  if (imageDraft) {
    if (imageDraft.inspecting) return showImageFiles(false);
    return leaveImagePage();
  }
  UI.closeSheet();
}
document.addEventListener('keydown', (e) => {
  const overlay = document.getElementById('sheetScrim');
  if (e.key === 'Escape' && overlay.classList.contains('open')) wbDismissSheet();
  if (e.key === 'Tab' && overlay.classList.contains('open')) {
    const nodes = [
      ...overlay.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex="0"]'),
    ].filter((n) => !n.disabled && n.getClientRects().length);
    if (!nodes.length) return;
    const first = nodes[0],
      last = nodes[nodes.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement.id === 'sheetPanel')) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
const UI = {
  chip(text, tone = 'neutral') {
    return `<span class="m3-chip chip-${tone}">${esc(text)}</span>`;
  },
  facts(items) {
    return `<dl class="m3-facts">${items.map(([label, value, truncate]) => `<div><dt>${esc(label)}</dt><dd${truncate ? ' class="wb-truncate"' : ''} title="${esc(value)}">${esc(value || '—')}</dd></div>`).join('')}</dl>`;
  },
  bar(ratio) {
    const percent = Number.isFinite(ratio) ? Math.min(100, Math.max(0, ratio * 100)) : 0;
    return `<span class="m3-bar" aria-hidden="true"><span style="width:${percent}%"></span></span>`;
  },
  bars(items) {
    return `<div class="m3-bars">${items.map(([label, ratio, value]) => `<div><span>${esc(label)}</span>${UI.bar(ratio)}<span>${esc(value)}</span></div>`).join('')}</div>`;
  },
  statCard({ label, value, sub, chipHtml = '', color = '', onClickJs = '' }) {
    return `
          <div class="m3-stat ${onClickJs ? 'interactive' : ''}" ${onClickJs ? `role="button" tabindex="0" onclick="${onClickJs}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"` : ''}>
            <div class="m3-stat-top"><span>${esc(label)}</span>${chipHtml}</div>
            <div class="m3-stat-val" style="${color ? `color:${color};` : ''}">${esc(value)}</div>
            <div class="m3-stat-sub">${sub || ''}</div>
          </div>
        `;
  },
  card({ title = '', subtitle = '', actionsHtml = '', bodyHtml = '', noPad = false }) {
    const hd =
      title || actionsHtml
        ? `
          <div class="m3-card-hd">
            <div>
              ${title ? `<h3 class="m3-card-title">${title}</h3>` : ''}
              ${subtitle ? `<div class="m3-card-sub">${subtitle}</div>` : ''}
            </div>
            ${actionsHtml ? `<div class="row">${actionsHtml}</div>` : ''}
          </div>
        `
        : '';
    return `<div class="m3-card ${noPad ? 'no-pad' : ''}">${hd}${bodyHtml}</div>`;
  },
  button({
    label,
    action,
    id = '',
    variant = 'text',
    icon = '',
    title = '',
    disabled = false,
    busy = false,
    danger = false,
  }) {
    const hint = title || (icon && !label ? '返回' : '');
    return `<button type="button"${id ? ` id="${esc(id)}"` : ''} class="m3-btn m3-btn-${variant}" ${danger ? 'data-danger' : ''} ${hint ? `title="${esc(hint)}" aria-label="${esc(hint)}"` : ''} ${busy ? 'disabled aria-busy="true" aria-label="正在测试"' : disabled ? 'disabled' : ''} onclick="${esc(action)}">${icon ? wbIcon(icon) : ''}${esc(label)}</button>`;
  },
  modality(id, imageEnabled, onChange = '') {
    return `<div role="group" aria-labelledby="${id}Label"><div class="m3-label" id="${id}Label">模态</div>
          <div class="model-tags"><label><input type="checkbox" checked disabled>文本</label>
            <label><input type="checkbox" id="${id}" ${imageEnabled ? 'checked' : ''} ${onChange ? `onchange="${esc(onChange)}"` : ''}>图像</label></div></div>`;
  },
  field(label, id, control) {
    const input = control.replace(/^<(input|select|textarea)\b/, `<$1 id="${esc(id)}"`);
    return `<div class="m3-field"><label class="m3-label" for="${esc(id)}">${esc(label)}</label>${input}</div>`;
  },
  breadcrumb(items) {
    const path = items.map(({ label, action }, i) => {
      if (i === items.length - 1) return `<strong aria-current="page">${esc(label)}</strong>`;
      return action
        ? `<button class="wb-breadcrumb-link" onclick="${esc(action)}">${esc(label)}</button>`
        : `<span>${esc(label)}</span>`;
    });
    return path.join('<span aria-hidden="true">/</span>');
  },
  pageHeader({ title, back = '', backLabel = '返回', titleActions = '', toolbar = '', actions = '' }) {
    const backButton = back ? UI.button({ label: '', icon: 'back', action: back, title: backLabel }) : '';
    const heading = `<h1 class="m3-ph-title" title="${esc(title)}">${esc(title)}</h1>`;
    return `<div class="m3-ph-top"><div class="wb-header-title">${backButton}${heading}${titleActions}</div>${toolbar}<div class="wb-header-actions">${actions}</div></div>`;
  },
  listToolbar({ search, filter, filters = filter ? [filter] : [], actions = '' }) {
    const controls = [];
    if (search) {
      const { label, value, onInput } = search;
      controls.push(
        `<label class="m3-search">${wbIcon('search')}<input type="search" class="m3-input" aria-label="${esc(label)}" placeholder="${esc(label)}" value="${esc(value)}" oninput="${esc(onInput)}"></label>`,
      );
    }
    for (const { label, items, selected, onChange } of filters) {
      const options = items
        .map(
          ([value, text]) =>
            `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(text)}</option>`,
        )
        .join('');
      const current = items.find(([value]) => value === selected)?.[1] || items[0]?.[1] || '';
      controls.push(
        `<span class="m3-filter-select"><select class="m3-select" aria-label="${esc(label)}" title="${esc(current)}" onchange="this.title=this.selectedOptions[0].text;${esc(onChange)}">${options}</select>${wbIcon('chevronDown')}</span>`,
      );
    }
    return `<div class="m3-list-toolbar" role="group" aria-label="列表工具栏">${controls.join('')}${actions}</div>`;
  },
  tabs({ label, items, active, panel, onSelect }) {
    return `<div class="m3-tabs" role="tablist" aria-label="${esc(label)}">${items.map(([id, name]) => `<button type="button" class="m3-tab ${active === id ? 'active' : ''}" role="tab" aria-selected="${active === id}" aria-controls="${panel}" onclick="${esc(onSelect(id))}">${esc(name)}</button>`).join('')}</div>`;
  },
  // Columns return text or a typed cell. Only this renderer owns row markup and actions.
  // A width can be fixed or [minimum, preferred] for columns that share space.
  col(label, value, size = 0, kind = 'text') {
    const [minWidth, width] = Array.isArray(size) ? size : [size, size];
    return { label, value, width, minWidth, kind };
  },
  questionId(value, size) {
    return UI.col('题目 ID', (row) => ({ type: 'sampleId', id: String(value(row) ?? '—') }), size, 'id');
  },
  titleCol(label, value) {
    return { ...UI.col(label, value), maxWidth: 336 };
  },
  actions(value, width = 104) {
    return UI.col('操作', value, width, 'actions');
  },
  remove(action, label = '删除') {
    return { ...UI.link(label, action), danger: true };
  },
  link(label, action) {
    return { type: 'link', label, action };
  },
  status(label, tone = 'neutral') {
    return { type: 'status', label, tone };
  },
  selectRow(label, checked, onChange) {
    return { type: 'checkbox', label, checked, onChange };
  },
  cell(value, kind) {
    if (kind === 'actions')
      return `<span class="m3-actions">${value
        .filter(Boolean)
        .map((item) => UI.button({ ...item, variant: 'link' }))
        .join('')}</span>`;
    if (value?.type === 'loginCode')
      return `<button type="button" class="wb-task-id wb-login-code" aria-label="复制${esc(value.id)} 的登录码" title="复制登录码" onclick="wbCopyId(this,'登录码')"><span>${esc(value.code)}</span>${wbCopyIcon()}</button>`;
    if (value?.type === 'dispatchPicker') return wbPickerButton(value.index);
    if (value?.type === 'sampleId')
      return `<span class="m3-cell" title="${esc(value.id)}">${esc(value.id.length > 15 ? value.id.slice(0, 7) + '…' + value.id.slice(-(/-sample-\d+$/.test(value.id) ? 3 : 6)) : value.id)}</span>`;
    if (value?.type === 'sampleText')
      return `<button type="button" class="m3-cell" title="${esc(value.text)}" onclick="${esc(value.action)}">${esc(value.text)}</button>`;
    if (value?.type === 'scorePair') {
      const line = (label, v) =>
        `<span title="${esc(label + ' · ' + v)}" aria-label="${esc(label + ' · ' + v)}"><small>${label}</small>${esc(v)}</span>`;
      return `<span class="wb-pair">${line('裁判', value.machine)}${line('专家', value.human)}</span>`;
    }
    if (value?.type === 'benchLines') {
      const { items, more } = value;
      const lines = items.map((item) => `<span class="wb-bench-line">${UI.cell(item, kind)}</span>`);
      if (more) lines.push(`<span class="wb-bench-line">${more === true ? '' : UI.cell(more)}</span>`);
      return `<span class="wb-bench-lines">${lines.join('')}</span>`;
    }
    if (value?.type === 'progress') {
      const { done, total, label = '执行进度' } = value;
      const percent = wbProgressPercent(done, total);
      const hint = value.hint || `题目进度 ${done} / ${total}`;
      return `<span class="wb-run-progress" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${percent}" aria-valuetext="${esc(hint)}" title="${esc(hint)}">${UI.bar(percent / 100)}<span class="wb-percent">${percent}%</span></span>`;
    }
    if (value?.type === 'checkbox')
      return `<input type="checkbox" ${value.disabled ? 'disabled ' : ''}aria-label="${esc(value.label)}" ${value.checked ? 'checked' : ''} onchange="${esc(value.onChange)}">`;
    if (value?.type === 'status') return UI.chip(value.label, value.tone);
    if (value?.type === 'link') return UI.button({ ...value, variant: 'link', title: value.label });
    const text = value == null || value === '' ? '—' : String(value);
    const display =
      kind === 'number' && typeof value === 'number' && text.length > 9 ? Number(value.toPrecision(6)) : text;
    return `<span class="m3-cell" title="${esc(text)}">${esc(display)}</span>`;
  },
  table({ label, columns, rows, empty, flexMin = 180, selected, groupHeader, skipRow, afterRow }) {
    if (!rows.length) return UI.empty(empty || { title: '暂无数据', desc: '调整筛选条件后再试。' });
    const minimum = columns.reduce((sum, c) => sum + (c.minWidth || c.width || flexMin), 0);
    const preferred = columns.reduce((sum, c) => sum + (c.width || flexMin), 0);
    // Reserve each minimum first, then let the title grow with the other columns.
    // After the title reaches its cap, distribute extra space among data columns.
    const capped = columns.find((c) => !c.width && c.maxWidth);
    const titleReserve = capped ? Math.max(0, Math.min(210, capped.maxWidth) - flexMin) : 0;
    const growable = columns.filter((c) => c.width && !['actions', 'check'].includes(c.kind));
    const surplus =
      capped && growable.length
        ? `max(0px, (100cqi - ${preferred - flexMin + capped.maxWidth}px) / ${growable.length})`
        : null;
    const sizes = columns
      .map((c) => {
        if (!c.width) return '<col>';
        let width = `${c.width}px`;
        if (c.minWidth && c.minWidth < c.width) {
          const share = `(100cqi - ${minimum}px) * ${c.width - c.minWidth} / ${preferred + titleReserve - minimum}`;
          width = `clamp(${c.minWidth}px, ${c.minWidth}px + ${share}, ${c.width}px)`;
        }
        if (surplus && growable.includes(c)) width = `calc(${width} + ${surplus})`;
        return `<col style="width:${width}">`;
      })
      .join('');
    const head = columns
      .map((c) => {
        if (c.selectAll) return `<th scope="col" class="col-check">${UI.cell(c.selectAll)}</th>`;
        const label = esc(c.label);
        if (c.kind === 'rating')
          return `<th scope="col" class="col-rating"><span class="m3-cell" title="${label}">${label}</span></th>`;
        return `<th scope="col" class="col-${c.kind}">${label}</th>`;
      })
      .join('');
    const body = rows
      .map((row, i) => {
        const heading = groupHeader?.(row, rows[i - 1], columns.length) || '';
        if (skipRow?.(row)) return heading;
        return (
          heading +
          `<tr${selected ? ` aria-selected="${!!selected(row)}"` : ''}>${columns.map((c) => `<td class="col-${c.kind}">${UI.cell(c.value(row), c.kind)}</td>`).join('')}</tr>` +
          (afterRow?.(row, columns.length) || '')
        );
      })
      .join('');
    return `<div class="m3-table-wrap" style="scroll-padding-right:${columns.find((c) => c.kind === 'actions')?.width || 0}px" tabindex="0" role="region" aria-label="${esc(label)}"><table class="m3-table" aria-label="${esc(label)}" style="min-width:${minimum}px"><colgroup>${sizes}</colgroup><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  },

  empty({ icon = '◈', title, desc, primaryBtn = '', secondaryBtn = '' }) {
    return `
          <div class="m3-empty">
            <div class="m3-empty-icon">${icon}</div>
            <h3 class="m3-empty-title">${esc(title)}</h3>
            ${desc ? `<p class="m3-empty-desc">${desc}</p>` : ''}
            <div class="row" style="justify-content:center;">${primaryBtn}${secondaryBtn}</div>
          </div>
        `;
  },
  progress(pct, color = '') {
    return `<div class="m3-progress"><div class="m3-progress-bar" style="width:${Math.max(0, Math.min(100, pct))}%;${color ? `background:${color};` : ''}"></div></div>`;
  },
  resourceDialog({ title, subtitle, bodyHtml, submit, actionLabel, action, footerStart = '' }) {
    const footer = submit
      ? wbBtn('取消', 'UI.closeSheet()') + wbBtn(actionLabel || '保存配置', submit, true)
      : action
        ? wbBtn(actionLabel, action, true)
        : '';
    UI.openSheet({
      title,
      subtitle,
      bodyHtml: `<div class="wb-resource-dialog">${bodyHtml}</div>`,
      footerHtml: footerStart + footer,
    });
  },
  openSheet({ title, subtitle = '', bodyHtml, footerHtml = '', wide = false, showClose = true }) {
    const scrim = document.getElementById('sheetScrim');
    if (!scrim.classList.contains('open')) wbSheetFocus = document.activeElement;
    document.getElementById('sheetBack').innerHTML = '';
    document.getElementById('sheetTitle').textContent = title;
    document.getElementById('sheetSub').textContent = subtitle;
    document.getElementById('sheetClose').hidden = !showClose;
    document.getElementById('sheetBody').innerHTML = bodyHtml;
    document.getElementById('sheetBody').scrollTop = 0;
    const ft = document.getElementById('sheetFoot');
    ft.innerHTML = footerHtml;
    ft.style.display = footerHtml ? 'flex' : 'none';
    const panel = document.getElementById('sheetPanel');
    if (wide) panel.classList.add('wide');
    else panel.classList.remove('wide');
    scrim.classList.add('open');
    if (document.querySelector) {
      document.querySelector('.m3-app')?.setAttribute('inert', '');
    }
    setTimeout(() => document.getElementById('sheetPanel').focus?.(), 0);
  },
  closeSheet() {
    if (document.getElementById('cbSource')) clearBenchInput();
    const draft = document.getElementById('resourceDraft');
    if (draft) {
      draft.controller?.abort();
      draft.controller = null;
      draft.verified = null;
    }
    const password = document.getElementById('rgKey');
    if (password) password.value = '';
    document.getElementById('sheetScrim').classList.remove('open');
    if (document.querySelector) document.querySelector('.m3-app')?.removeAttribute('inert');
    if (wbSheetFocus?.isConnected) wbSheetFocus.focus?.();
    else if (document.querySelector) {
      const target = [...document.querySelectorAll('button')].find(
        (n) => n.textContent.includes('证据') && n.getClientRects().length,
      );
      target?.focus?.();
    }
  },
  snackbar(msg, position) {
    const host = document.getElementById(position === 'top' ? 'topSnackbarHost' : 'snackbarHost');
    const el = document.createElement('div');
    el.className = 'm3-snackbar';
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  },
};

function wbBtn(label, action, filled = false) {
  const icon = label.startsWith('+ ') ? 'plus' : '';
  return UI.button({
    label: icon ? label.slice(1).trim() : label,
    action,
    icon,
    variant: filled ? 'filled' : 'text',
  });
}

function wbTablePager(page, pages, label, go, total) {
  if (pages <= 1) return '';
  const count = total == null ? '' : `<span>共 ${total} 条</span>`;
  return `<div class="wb-table-pager">${count}${wbArrowPager(page, pages, label + '分页', '上一页', '下一页', (delta) => go(page + delta))}</div>`;
}

function wbPagerArrow(delta, label, action, disabled, id = '') {
  const path = delta < 0 ? 'M10 3 5 8l5 5' : 'm6 3 5 5-5 5';
  return `<button type="button"${id ? ` id="${esc(id)}"` : ''} aria-label="${esc(label)}" title="${esc(label)}" onclick="${esc(action)}" ${disabled ? 'disabled' : ''}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="${path}" stroke="currentColor" stroke-width="1.6" fill="none"/></svg></button>`;
}
function wbArrowPager(position, total, label, prev, next, move) {
  return `<nav class="wb-business-pager" aria-label="${esc(label)}">
    ${wbPagerArrow(-1, prev, move(-1), position <= 1)}
    <span aria-live="polite">${position} / ${total}</span>
    ${wbPagerArrow(1, next, move(1), position >= total)}
  </nav>`;
}

function wbCopyIcon() {
  return `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2"/></svg>`;
}
function wbCopyableId(value, label) {
  return `<span title="${esc(value)}"><bdi dir="ltr">${esc(value)}</bdi></span><button type="button" aria-label="复制${label}" title="复制${label}" onclick="wbCopyId(this,'${label}')">
    ${wbCopyIcon()}</button>`;
}
async function wbWriteClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = document.createElement('textarea');
    input.value = text;
    input.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(input);
    input.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
    } finally {
      input.remove();
    }
    return ok;
  }
}
async function wbCopyId(button, label) {
  const text = button.querySelector('span') || button.previousElementSibling;
  if (await wbWriteClipboard(text.textContent)) {
    UI.snackbar(`${label} 已复制`);
  } else {
    const range = document.createRange();
    range.selectNodeContents(text);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    UI.snackbar(`已选中${label}，请手动复制`);
  }
}
