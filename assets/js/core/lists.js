// Build only the active page. Each feature owns its rows, filters and columns.
function wbListSpec(id) {
  switch (id) {
    case 'runs':
      return wbRunList();
    case 'results':
      return wbReportList();
    case 'directory':
      return wbDirectoryList();
    case 'reviews':
      return wbReviewList();
    case 'images':
      return wbAgentList();
    case 'models':
      return wbModelList();
    case 'benchmarks':
      return wbBenchmarkList();
    default:
      return null;
  }
}

function wbList(id) {
  return wbFilterList(wbListSpec(id));
}
function wbFilterList(spec) {
  if (!spec) return null;
  const { search, filter, rows } = spec;
  const keyword = search ? (view[search[0]] || '').trim().toLowerCase() : '';
  const filters = (spec.filters || (filter ? [filter] : [])).map(([key, label, items, match]) => ({
    key,
    label,
    items,
    match,
    selected: items.some(([v]) => v === view[key]) ? view[key] : items[0][0],
  }));
  const filtered = rows.filter(
    (row) =>
      (!keyword || search[2](row).join(' ').toLowerCase().includes(keyword)) &&
      filters.every((f) => f.selected === f.items[0][0] || f.match(row, f.selected)),
  );
  const columns = spec.columnsForRows?.(filtered) ?? spec.columns;
  return { ...spec, columns, rows: filtered, filters, filter: filters[0] };
}
function wbRenderList(list) {
  if (list.render) return list.render(list.rows);
  return UI.table(list);
}

// All three lists identify a question by its source ID, benchmark and input.
function wbQuestionColumns() {
  return [
    UI.questionId((q) => q.task.taskId ?? q.key, [142, 162]),
    UI.col('评测集', (q) => wbReportBench(q.bench), [134, 164]),
    UI.col('题目', (q) => q.title),
  ];
}
