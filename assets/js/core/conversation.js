// Shared by report details and expert review. Source parsing and tool rendering stay local.
const {
  wbAnswerText,
  wbEvidenceLink,
  WB_REVIEW_TOOLS,
  wbToolKind,
  wbAnswerContent,
  wbConversation,
  wbEvaluationReference,
} = (() => {
  // Render safe text and explicit web citations in answers.
  function wbAnswerText(text) {
    const inline = (s) =>
      s
        .split(/(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|https?:\/\/[^\s<>"']+)/gi)
        .map((part, i) => {
          if (i % 2) {
            const link = part.match(/^\[(.+)\]\((.+)\)$/);
            return link ? wbEvidenceLink(link[2], link[1]) : wbEvidenceText(part);
          }
          return esc(part).replace(/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`/g, (_, bold, italic, code) =>
            bold ? `<strong>${bold}</strong>` : italic ? `<em>${italic}</em>` : `<code>${code}</code>`,
          );
        })
        .join('');
    const lines = text.trim().split(/\r?\n/),
      html = [];
    const cells = (line, tag) =>
      '<tr>' +
      line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((s) => `<${tag}>${inline(s.trim())}</${tag}>`)
        .join('') +
      '</tr>';
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i],
        heading = line.match(/^(#{1,6})\s+(.+)/);
      if (!line.trim()) continue;
      if (line.startsWith('```')) {
        const code = [];
        while (i + 1 < lines.length && !lines[++i].startsWith('```')) code.push(lines[i]);
        html.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      } else if (heading) {
        const tag = 'h' + Math.min(5, heading[1].length + 2);
        html.push(`<${tag}>${inline(heading[2])}</${tag}>`);
      } else if (/^---+\s*$/.test(line)) html.push('<hr>');
      else if (/^\|.*\|\s*$/.test(line) && /^\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[i + 1])) {
        html.push('<table class="wb-chat-table"><thead>' + cells(line, 'th') + '</thead><tbody>');
        i++;
        while (/^\|.*\|\s*$/.test(lines[i + 1])) html.push(cells(lines[++i], 'td'));
        html.push('</tbody></table>');
      } else if (/^[-*] /.test(line)) {
        html.push('<ul>');
        html.push('<li>' + inline(line.slice(2)) + '</li>');
        while (/^[-*] /.test(lines[i + 1])) html.push('<li>' + inline(lines[++i].slice(2)) + '</li>');
        html.push('</ul>');
      } else html.push('<p>' + inline(line) + '</p>');
    }
    return html.join('');
  }
  // Only link explicit HTTP(S) sources. Never interpret model HTML or fetch remote media.
  function wbEvidenceLink(url, title = url) {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return esc(title);
    try {
      new URL(url);
    } catch {
      return esc(title);
    }
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">${esc(title)}</a>`;
  }
  function wbEvidenceText(value) {
    return String(value)
      .split(/(https?:\/\/[^\s<>"'，。；、）\]]+)/gi)
      .map((part, i) => {
        if (i % 2 === 0) return esc(part);
        const url = part.replace(/[.,;:)]+$/, '');
        return wbEvidenceLink(url) + esc(part.slice(url.length));
      })
      .join('');
  }
  function wbSourceURL(value) {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null;
    try {
      return new URL(value);
    } catch {
      return null;
    }
  }
  function wbSourceKey(value) {
    const url = wbSourceURL(value);
    if (!url) return '';
    url.hash = '';
    return url.href;
  }
  function wbVisitParts(value) {
    if (typeof value !== 'string') return null;
    const match = value.match(/^\s*Evidence in page:\s*([\s\S]*?)^\s*Summary:\s*([\s\S]*)$/im);
    if (!match) return null;
    const evidence = match[1].trim(),
      summary = match[2].trim();
    const failed =
      /^The provided webpage content could not be accessed\b/i.test(evidence) ||
      /^The webpage content could not be processed\b/i.test(summary);
    return { evidence, summary, failed };
  }
  // Match within one sample, across all reasoning groups. Only explicit answer URLs count.
  function wbWebSources(steps, answer) {
    const titles = new Map(),
      visits = new Set(),
      cited = new Set();
    for (const url of String(answer || '')
      .replace(/```[\s\S]*?```/g, '')
      .match(/https?:\/\/[^\s<>"'，。；、）\])]+/gi) || []) {
      const key = wbSourceKey(url.replace(/[.,;:]+$/, ''));
      if (key) cited.add(key);
    }
    for (const step of steps) {
      const { calls, observations } = wbStepData(step);
      for (const call of calls) {
        if (call?.name?.toLowerCase() !== 'visit') continue;
        const args = wbToolOutput({ content: call.arguments });
        const key = wbSourceKey(args?.url);
        if (key) visits.add(key);
      }
      if (!calls.some((call) => /^(?:web_?)?search$/i.test(call?.name))) continue;
      for (const obs of observations) {
        const data = wbToolOutput(obs);
        if (!Array.isArray(data?.organic)) continue;
        for (const hit of data.organic) {
          const key = wbSourceKey(hit?.link);
          if (key && hit.title && !titles.has(key)) titles.set(key, hit.title);
        }
      }
    }
    return { titles, visits, cited };
  }
  function wbSourceTags(key, sources, showVisit) {
    const visit =
      showVisit && sources.visits.has(key)
        ? `<span class="wb-source-tag" title="本题有该网址的访问调用，结果以访问记录为准">${wbIcon('visit')}有访问记录</span>`
        : '';
    const cited = sources.cited.has(key)
      ? `<span class="wb-source-tag wb-source-cited" title="最终回答中出现了该网址">${wbIcon('citation')}回答已引用</span>`
      : '';
    return visit + cited;
  }
  function wbRawTool(data, label = '原始返回') {
    return `<details class="wb-tool-raw"><summary>${esc(label)}</summary><pre>${esc(wbText(data))}</pre></details>`;
  }
  function wbSearchOutput(data, hits, sources) {
    const results = hits
      .map((item) => {
        const url = wbSourceURL(item.link);
        return `<li><div class="wb-hit-source">${esc(url?.hostname || '')}${wbSourceTags(wbSourceKey(item.link), sources, true)}</div>
      <div class="wb-hit-title">${wbEvidenceLink(item.link, item.title || item.link || '无标题')}${url ? wbIcon('external') : ''}</div>
      ${item.snippet ? `<div class="wb-hit-snippet">${esc(item.snippet)}</div>` : ''}</li>`;
      })
      .join('');
    return `<h4>检索结果</h4>${hits.length ? `<ol class="wb-search-hits">${results}</ol>` : '<div class="muted">本次检索没有返回搜索结果。</div>'}${wbRawTool(data, '完整检索结果')}`;
  }
  function wbVisitOutput(data, parts) {
    if (parts.failed)
      return `<div class="wb-visit-error">${wbIcon('alert')}网页内容无法访问或解析，未获取有效证据。</div>${wbRawTool(data)}`;
    return `<h4>${wbIcon('answer')}工具摘要</h4><div class="wb-business-text">${wbEvidenceText(parts.summary || '未返回摘要')}</div>
    <h4>${wbIcon('citation')}网页证据</h4><div class="wb-business-text wb-visit-evidence">${wbEvidenceText(parts.evidence || '未返回网页证据')}</div>${wbRawTool(data)}`;
  }
  const WB_REVIEW_TOOLS = {
    search: ['网页检索'],
    visit: ['访问网页', 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z'],
    read: ['读取文件', 'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14'],
    write: ['写入文件', 'M14 3H5v18h14V8l-5-5v5h5M9 14h6m-3-3v6'],
    edit: ['编辑文件', 'M15 5l4 4M4 16 17 3a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5ZM13 21h8'],
    exec: ['执行命令', 'M2 5h20v14H2zM6 9l3 3-3 3m6 0h5'],
    other: ['工具调用', 'M8 6l-6 6 6 6m8-12 6 6-6 6'],
  };
  function wbToolKind(name) {
    const type = String(name)
      .toLowerCase()
      .replace(/^web_?search$/, 'search');
    return Object.hasOwn(WB_REVIEW_TOOLS, type) ? type : 'other';
  }
  function wbToolMark(kind) {
    return `<span class="wb-tool-mark" data-tool="${kind}" aria-hidden="true">${wbIcon(kind)}</span>`;
  }
  function wbToolInput(kind, args) {
    const field = (title, value) =>
      `<h4>${title}</h4><div class="wb-business-text">${wbEvidenceText(wbText(value))}</div>`;
    if (kind === 'search' && args?.query) return field('检索词', args.query);
    if (kind === 'visit' && args?.url)
      return field('网页地址', args.url) + (args.goal ? field('访问目的', args.goal) : '');
    if (kind === 'exec' && args?.command) return field('命令', args.command);
    if (args?.path) {
      const path = field('文件路径', args.path);
      if (kind === 'read') return path;
      if (kind === 'write' && args.content != null) return path + field('写入内容', args.content);
      if (kind === 'edit' && Array.isArray(args.edits) && args.edits.length)
        return (
          path + args.edits.map((e) => field('修改前', e.oldText) + field('拟替换为', e.newText)).join('')
        );
    }
    return field('调用内容', args);
  }
  function wbReviewProcess(task) {
    const parts = [],
      group = [],
      sources = wbWebSources(task.steps || [], task.finalAnswer);
    // Keep consecutive calls together, with the recorded reasoning before the action or answer of that step.
    function flush() {
      if (!group.length) return;
      parts.push(wbChatTools(group, task.finalAnswer, false, sources));
      group.length = 0;
    }
    for (const step of task.steps || []) {
      const reasoning = step.assistant?.reasoning_content ?? step.assistant_content?.reasoning_content;
      if (typeof reasoning === 'string' && reasoning.trim()) {
        flush();
        parts.push(`<details class="wb-chat-tools wb-chat-reasoning"><summary><span class="wb-tool-stat">
        <span class="wb-tool-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9H9ZM10 21h4M12 17v-6m-2-2 2 2 2-2"/></svg></span>
        <strong>模型思考</strong></span>${wbIcon('chevronDown')}</summary><div class="wb-business-text">${esc(reasoning)}</div></details>`);
      }
      group.push(step);
    }
    flush();
    return parts.join('');
  }
  function wbChatTools(steps, finalAnswer, listOnly = false, sources = wbWebSources(steps, finalAnswer)) {
    let failures = 0;
    const counts = new Map(),
      items = [];
    for (const step of steps) {
      const { calls, observations, text } = wbStepData(step);
      // Plain observation steps can contain judge output. Only surface actual calls.
      if (!calls.length) continue;
      if (typeof text === 'string' && text.trim() && text.trim() !== finalAnswer?.trim?.())
        items.push(`<p>${wbEvidenceText(text)}</p>`);
      const returns = observations.slice();
      calls.forEach((call, i) => {
        const name = call?.name || '工具调用';
        const kind = wbToolKind(name);
        const label = kind === 'other' ? name : WB_REVIEW_TOOLS[kind][0];
        counts.set(kind, (counts.get(kind) || 0) + 1);
        const args = wbToolOutput({ content: call?.arguments ?? call });
        const id =
          call?.id ?? step.action?.[i]?.id ?? (step.assistant ?? step.assistant_content)?.tool_calls?.[i]?.id;
        const match = id ? returns.findIndex((o) => (o?.tool_call_id ?? o?.toolCallId) === id) : -1;
        const index =
          match >= 0 ? match : returns.findIndex((o) => !id || !(o?.tool_call_id ?? o?.toolCallId));
        const observation = index < 0 ? undefined : returns.splice(index, 1)[0];
        const result = wbToolOutput(observation),
          exit = observation?.details?.exitCode;
        const visit = kind === 'visit' ? wbVisitParts(result) : null;
        const hits =
          kind === 'search' && Array.isArray(result?.organic) ? result.organic.filter(Boolean) : null;
        const missing = result == null || (typeof result === 'string' && !result.trim());
        const failed =
          visit?.failed ||
          observation?.isError === true ||
          observation?.details?.status === 'error' ||
          result?.status === 'error' ||
          (Number.isInteger(exit) && exit !== 0);
        if (failed) failures++;
        const target = String(args?.query || args?.url || args?.command || args?.path || name);
        let hint = target;
        const key = kind === 'visit' ? wbSourceKey(target) : '';
        if (key) {
          const domain = wbSourceURL(target).hostname,
            title = sources.titles.get(key);
          hint = title ? `${domain} · ${title}` : domain;
        }
        if (['read', 'write', 'edit'].includes(kind)) hint = target.split('/').pop() || target;
        const note = failed
          ? '失败'
          : missing
            ? '无返回'
            : hits
              ? hits.length
                ? `${hits.length} 条结果`
                : '无搜索结果'
              : '';
        const status = note
          ? `<span class="wb-call-meta${failed ? ' wb-call-error' : missing || !hits?.length ? ' wb-call-empty' : ''}">${failed ? wbIcon('alert') : ''}${note}</span>`
          : '';
        const output = kind === 'read' ? '文件内容' : '返回内容';
        const body = visit
          ? wbVisitOutput(result, visit)
          : hits && !failed
            ? wbSearchOutput(result, hits, sources)
            : `<h4>${output}${Number.isInteger(exit) ? ` · 退出码 ${exit}` : ''}</h4>${missing ? '<span class="muted">未记录返回内容</span>' : `<div class="wb-business-text">${wbEvidenceText(wbText(result))}</div>`}`;
        items.push(`<details class="wb-call"><summary>${wbToolMark(kind)}<strong>${esc(label)}</strong><span class="wb-call-hint" title="${esc(target)}">${esc(hint)}</span>${key ? wbSourceTags(key, sources, false) : ''}${status}${wbIcon('chevronDown')}</summary>
        <div class="wb-call-body">${wbToolInput(kind, args)}${body}</div></details>`);
      });
    }
    if (!counts.size) return '';
    const list = `<div class="wb-tool-list">${items.join('')}</div>`;
    if (listOnly) return list;
    const summary = Array.from(
      counts,
      ([kind, count]) =>
        `<span class="wb-tool-stat">${wbToolMark(kind)}<strong>${WB_REVIEW_TOOLS[kind][0]}</strong>${count} 次</span>`,
    ).join('');
    return `<details class="wb-chat-tools"><summary><span class="wb-tool-totals">${summary}${failures ? `<span class="wb-tool-stat wb-call-error">${failures} 次失败</span>` : ''}</span>${wbIcon('chevronDown')}</summary>${list}</details>`;
  }
  function wbAnswerContent(t, rubric) {
    const answer = wbBusinessHas(t.finalAnswer)
      ? typeof t.finalAnswer === 'string'
        ? wbAnswerText(t.finalAnswer.replace(/<\/?answer>/gi, ''))
        : wbBusinessReadable(t.finalAnswer)
      : '<span class="muted">未提供回答</span>';
    return answer + wbResultEvidence(t, rubric);
  }
  function wbConversation(t, rubric, report = null) {
    const prompt = [t.prompt, t.businessTask, t.question, t.instruction, t.input].find(wbBusinessHas);
    const context = report
      ? [
          ['任务背景', t.businessContext],
          ['任务目标', t.businessGoal],
          ['任务约束', t.constraints],
        ]
          .filter(([, value]) => wbBusinessHas(value))
          .map(([label, value]) => `<strong>${label}</strong>${wbBusinessReadable(value)}`)
          .join('')
      : '';
    const response = `${wbReviewProcess(t)}<article class="wb-chat-answer" aria-label="助手回答">${wbAnswerContent(t, rubric)}</article>`;
    return `<section class="wb-business-materials" aria-label="评测对话">
    ${report?.controls || ''}
    <article class="wb-chat-question" aria-label="用户提问">${report && !wbBusinessHas(prompt) ? '该题目未记录原始输入。' : wbBusinessReadable(prompt)}${context}</article>
    ${report ? `<div class="wb-actual">${response}</div>${report.alternative}` : response}
  </section>`;
  }
  function wbEvaluationReference(t) {
    // Only task context belongs here. Older records may duplicate the answer in businessCriteria.
    const fields = [
      ['任务背景', t.businessContext],
      ['任务目标', t.businessGoal],
      ['任务约束', t.constraints],
      ['评测标准', t.businessCriteria],
    ];
    const content = fields
      .filter(([, v]) => wbBusinessHas(v) && v !== t.groundTruth)
      .map(([label, v]) => `<h4>${label}</h4>${wbBusinessReadable(v)}`)
      .join('');
    return content
      ? `<details class="wb-business-reference"><summary>评测参考</summary>${content}</details>`
      : '';
  }

  return {
    wbAnswerText,
    wbEvidenceLink,
    WB_REVIEW_TOOLS,
    wbToolKind,
    wbAnswerContent,
    wbConversation,
    wbEvaluationReference,
  };
})();
