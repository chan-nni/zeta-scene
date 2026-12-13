'use strict';

const SceneSelection = (() => {
  function compare(a, b) {
    const left = a.order || [a.index];
    const right = b.order || [b.index];
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
      if (left[i] !== right[i]) return left[i] - right[i];
    }
    return left.length - right.length;
  }

  function compact(row) {
    const { id, group, start, end, index, order, text } = row;
    return { id, group, start, end, index, order, text };
  }

  function canCombine(a, b) {
    return Boolean(
      a.group && a.group === b.group && a.start <= b.end && b.start <= a.end,
    );
  }

  function combine(rows) {
    const [first, ...rest] = rows.sort(
      (a, b) => a.start - b.start || b.end - a.end,
    );
    let end = first.end;
    let text = first.text;
    for (const next of rest) {
      if (next.end <= end) continue;
      text += next.text.slice(end - next.start);
      end = next.end;
    }
    const { group, start } = first;
    return { ...first, end, text, id: JSON.stringify([group, start, end]) };
  }

  function merge(existing, incoming, manualOrder) {
    let rows = existing.slice();
    for (const item of incoming.map(compact)) {
      if (!item.text?.trim() || rows.some((row) => row.id === item.id))
        continue;
      const overlaps = rows.filter((row) => canCombine(row, item));
      if (!overlaps.length) {
        rows.push(item);
        continue;
      }
      const merged = combine([item, ...overlaps]);
      rows = rows.flatMap((row) =>
        row === overlaps[0] ? [merged] : overlaps.includes(row) ? [] : [row],
      );
    }
    return manualOrder ? rows : rows.sort(compare);
  }

  return { compare, merge };
})();

if (typeof module !== 'undefined') module.exports = SceneSelection;
