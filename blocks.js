'use strict';
// Model output is always data. Only this module emits markup for interactive blocks.
(() => {
  const fence = /^ {0,3}(`{3,}|~{3,})[ \t]*(.*)$/;
  const check = /^(\s*(?:[-*+]|\d+[.)])?\s*\[)([ xX])\]\s+(.+)$/;
  const inline = (str) => h(str).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

  function cells(line) {
    const parts = line.trim().split(/(?<!\\)\|/);
    if (parts.length < 2) return [];
    if (!parts[0]) parts.shift();
    if (!parts.at(-1)) parts.pop();
    return parts.map((s) => s.trim().replace(/\\\|/g, '|'));
  }

  function parse(text) {
    const lines = String(text ?? '')
      .replace(/\r\n?/g, '\n')
      .split('\n');
    const blocks = [];
    let cursor = 0,
      plain = [];
    function flush() {
      if (!plain.length) return;
      const body = plain.join('\n').replace(/^\n+|\n+$/g, '');
      if (body.trim()) blocks.push({ type: 'text', body });
      plain = [];
    }
    while (cursor < lines.length) {
      const line = lines[cursor],
        start = line.match(fence);
      if (start) {
        flush();
        const from = ++cursor;
        while (cursor < lines.length) {
          const marker = lines[cursor].match(fence);
          if (marker && marker[1].startsWith(start[1]) && !marker[2].trim()) break;
          cursor++;
        }
        blocks.push({
          type: 'code',
          lang: start[2].trim().slice(0, 32),
          body: lines.slice(from, cursor).join('\n'),
        });
        cursor++;
        continue;
      }
      if (check.test(line)) {
        flush();
        const rows = [];
        while (cursor < lines.length) {
          const match = lines[cursor].match(check);
          if (!match) break;
          rows.push({ index: cursor, done: match[2] !== ' ', title: match[3] });
          cursor++;
          if (!lines[cursor]?.trim() && check.test(lines[cursor + 1] || '')) cursor++;
        }
        blocks.push({ type: 'check', rows });
        continue;
      }
      if (line.includes('|') && lines[cursor + 1]?.includes('|')) {
        const headers = cells(line),
          rules = cells(lines[cursor + 1]);
        if (headers.length && headers.length === rules.length && rules.every((s) => /^:?-+:?$/.test(s))) {
          flush();
          const rows = [];
          cursor += 2;
          while (cursor < lines.length && !fence.test(lines[cursor]) && !check.test(lines[cursor])) {
            const row = cells(lines[cursor]);
            if (row.length !== headers.length) break;
            rows.push(row);
            cursor++;
          }
          blocks.push({ type: 'table', headers, rows, rules });
          continue;
        }
      }
      plain.push(line);
      cursor++;
    }
    flush();
    return blocks;
  }

  const copyButton = (op, label) =>
    `<button type="button" data-block-copy="${op}">${ic('copy', 14)}${label}</button>`;
  function tableHTML({ headers, rows, rules }) {
    const align = rules.map((s) => (s.endsWith(':') ? (s.startsWith(':') ? 'center' : 'right') : 'left'));
    const head = headers
      .map(
        (s, i) =>
          `<th scope="col" class="blk-${align[i]}"><button type="button" data-block-col="${i}" aria-label="${h(L((s || String(i + 1) + '열') + ' 정렬', 'Sort by ' + (s || 'column ' + (i + 1))))}"><span>${inline(s)}</span><svg aria-hidden="true" viewBox="0 0 12 16" width="12" height="16"><path d="M2 6l4-4 4 4Z"/><path d="M2 10l4 4 4-4Z"/></svg></button></th>`
      )
      .join('');
    const body = rows
      .map((row) => `<tr>${row.map((s, i) => `<td class="blk-${align[i]}">${inline(s)}</td>`).join('')}</tr>`)
      .join('');
    return `<div class="blk blk-table"><div class="blk-bar"><span>${rows.length}${L('행', ' rows')} · ${headers.length}${L('열', ' columns')}</span>${copyButton('table', L('표 복사 (TSV)', 'Copy table (TSV)'))}</div>
      <div class="blk-scroller" tabindex="0" role="region" aria-label="${L('표 데이터', 'Table data')}"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div></div>`;
  }
  function render(text) {
    return parse(text)
      .map((block) => {
        if (block.type === 'table') return tableHTML(block);
        if (block.type === 'code')
          return `<div class="blk blk-code"><div class="blk-bar"><span>${h(block.lang || L('코드', 'Code'))}</span>${copyButton('code', L('코드 복사', 'Copy code'))}</div><pre tabindex="0"><code>${h(block.body)}</code></pre></div>`;
        if (block.type === 'check') {
          const { rows } = block,
            total = rows.length,
            done = rows.filter((x) => x.done).length;
          return `<div class="blk blk-check"><div class="blk-bar"><span>${done} / ${total} ${L('완료', 'complete')}</span><progress value="${done}" max="${total}" aria-label="${L('완료한 항목', 'Completed items')}"></progress></div>${rows.map((x) => `<label><input type="checkbox" data-block-line="${x.index}" ${x.done ? 'checked' : ''}><span>${inline(x.title)}</span></label>`).join('')}</div>`;
        }
        return formatted(block.body);
      })
      .join('');
  }

  function number(value) {
    const clean = value.replace(/^[₩$€£]\s*|\s*(?:원|%|명|개|회|건|시간|분|일)$/g, '');
    return /^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(clean)
      ? Number(clean.replaceAll(',', ''))
      : NaN;
  }
  function sort(button, direction) {
    const table = button.closest('table'),
      col = Number(button.dataset.blockCol);
    const prior = table.querySelector('th[aria-sort]'),
      th = button.closest('th');
    const desc = direction ? direction === 'descending' : th.getAttribute('aria-sort') === 'ascending';
    prior?.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', desc ? 'descending' : 'ascending');
    const rows = Array.from(table.tBodies[0].rows, (el) => {
      const text = el.cells[col].textContent.trim();
      return { el, text, numeric: number(text) };
    });
    rows.sort((a, b) => {
      if (!a.text || !b.text) return Number(!a.text) - Number(!b.text);
      const cmp =
        Number.isFinite(a.numeric) && Number.isFinite(b.numeric)
          ? a.numeric - b.numeric
          : collator.compare(a.text, b.text);
      return desc ? -cmp : cmp;
    });
    const fragment = document.createDocumentFragment();
    rows.forEach((r) => fragment.appendChild(r.el));
    table.tBodies[0].appendChild(fragment);
  }

  function tsv(table) {
    // Keep a copied cell on one line and neutralize spreadsheet formula prefixes.
    const cell = (el) => {
      const s = el.textContent.replace(/[\t\r\n]/g, ' ').trim();
      return /^[=@+-]/.test(s) && !Number.isFinite(number(s)) ? "'" + s : s;
    };
    return Array.from(table.rows, (row) => Array.from(row.cells, cell).join('\t')).join('\n');
  }

  const listeners = new WeakMap();
  function bind(root, { read, change, copy }) {
    listeners.get(root)?.abort();
    const aborter = new AbortController();
    listeners.set(root, aborter);
    root.addEventListener(
      'click',
      (e) => {
        const button = e.target.closest('[data-block-col],[data-block-copy]');
        if (!button) return;
        if (button.hasAttribute('data-block-col')) {
          sort(button);
          return;
        }
        const block = button.closest('.blk');
        copy(
          button.dataset.blockCopy === 'code'
            ? block.querySelector('code').textContent
            : tsv(block.querySelector('table'))
        );
      },
      { signal: aborter.signal }
    );
    root.addEventListener(
      'change',
      (e) => {
        const box = e.target;
        if (!box.matches('input[data-block-line]')) return;
        const lines = String(read()).split(/(\r\n|\n|\r)/),
          idx = Number(box.dataset.blockLine) * 2;
        const match = lines[idx]?.match(check);
        if (!match) return;
        const offset = match[1].length;
        lines[idx] = lines[idx].slice(0, offset) + (box.checked ? 'x' : ' ') + lines[idx].slice(offset + 1);
        // The caller can replace its entire result pane when committing the change.
        const top = box.closest('.paper')?.scrollTop;
        const sorts = Array.from(root.querySelectorAll('.blk-scroller'), (sc) => {
          const sorted = sc.querySelector('th[aria-sort]');
          return {
            col: sorted?.cellIndex,
            dir: sorted?.getAttribute('aria-sort'),
            left: sc.scrollLeft,
            y: sc.scrollTop,
          };
        });
        change(lines.join(''));
        root.querySelectorAll('.blk-scroller').forEach((sc, i) => {
          const state = sorts[i];
          if (!state) return;
          const header = sc.querySelector(`[data-block-col="${state.col}"]`);
          if (header) sort(header, state.dir);
          sc.scrollLeft = state.left;
          sc.scrollTop = state.y;
        });
        const replacement = root.querySelector(`input[data-block-line="${idx / 2}"]`);
        replacement?.focus({ preventScroll: true });
        const paper = replacement?.closest('.paper');
        if (paper && top != null) paper.scrollTop = top;
      },
      { signal: aborter.signal }
    );
    return () => aborter.abort();
  }
  window.Blocks = Object.freeze({
    render,
    bind,
    kind: (text) => parse(text).find((b) => b.type !== 'text')?.type || 'text',
  });
})();
