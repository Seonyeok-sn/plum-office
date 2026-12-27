'use strict';
// Explicit schema shared by backup and restore. This is never a dump of the
// WebView profile, provider config, application DB, or an executable plan.
(() => {
  const L = globalThis.L || ((ko) => ko);
  const planner = typeof module === 'undefined' ? window.Planner : require('./planner.js');
  const pipeline = typeof module === 'undefined' ? window.Pipeline : require('./pipeline.js');
  const workflows = typeof module === 'undefined' ? window.WorkflowCore : require('./workflow-core.js');
  const format = 'plum-office-archive',
    version = 1,
    limit = 12 * 1024 * 1024;
  const byteLength = (s) => new TextEncoder().encode(s).length;

  function check(ok) {
    if (!ok)
      throw Error(
        L(
          '이 버전에서 읽을 수 없는 자료예요. 원본 파일을 확인하세요.',
          'Unsupported or invalid archive. Check the original file.'
        )
      );
  }
  function string(value, max = limit) {
    check(typeof value === 'string' && value.length <= max && !value.includes('\0'));
    return value;
  }
  // Local slots can refer to unrelated teams on another device. A transcript
  // may carry a read-only label. A reusable workflow must never bind by slot.
  const localSlot = (id) => /^custom[1-9]\d{0,8}$/.test(id);
  const portable = (w) =>
    Array.isArray(w?.steps) && !w.steps.some((s) => localSlot(s?.team) || s?.team === 'local');
  function stage(s) {
    check(
      s && (s.team === 'ceo' || s.team === 'local' || planner.teams.some((t) => !t.custom && t.id === s.team))
    );
    check(typeof s.model === 'string' && (Object.hasOwn(pipeline.models, s.model) || s.model === 'neon'));
    check(['low', 'medium', 'high', ''].includes(s.effort));
    check(['done', 'stopped', 'error', 'skipped'].includes(s.status));
    return {
      team: s.team,
      skill: string(s.skill, 100),
      model: s.model,
      effort: s.effort,
      status: s.status,
      text: string(s.text),
    };
  }
  function turn(r) {
    check(
      r &&
        typeof r.web === 'boolean' &&
        Array.isArray(r.stages) &&
        r.stages.length >= 1 &&
        r.stages.length <= 15
    );
    return {
      ask: string(r.ask),
      source: string(r.source),
      result: string(r.result),
      web: r.web,
      stages: r.stages.map(stage),
    };
  }
  function room(t) {
    check(t && Array.isArray(t.turns) && t.turns.length > 0 && t.turns.length <= 10000);
    return { title: string(t.title, 500), turns: t.turns.map(turn) };
  }
  function workflow(w) {
    if (Array.isArray(w?.steps) && !portable(w))
      throw Error(
        L(
          '직접 만든 부서의 배정은 이 기기에서만 사용할 수 있어요.',
          'Workflows with custom teams stay on this device.'
        )
      );
    check(w && string(w.name, 60).trim().length > 0);
    return { name: w.name, steps: workflows.normalize(w.steps) };
  }
  function decode(raw) {
    check(typeof raw === 'string' && byteLength(raw) <= limit);
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      check(false);
    }
    check(data?.format === format && data?.version === version);
    check(Array.isArray(data.rooms) && data.rooms.length <= 3000);
    check(Array.isArray(data.workflows) && data.workflows.length <= 50);
    check(data.rooms.length + data.workflows.length > 0);
    return { format, version, rooms: data.rooms.map(room), workflows: data.workflows.map(workflow) };
  }

  function project(items, saved, withReferences) {
    const rooms = items
      .filter((t) => t.turns.length)
      .map((t) => ({
        title: t.title,
        turns: t.turns.map((r) => ({
          ask: r.ask,
          source: withReferences ? r.source || '' : '',
          result: r.doc || '',
          web: !!r.steps[r.finalIndex ?? r.steps.length - 1].web,
          stages: r.steps.map((s, i) => {
            const a = r.answers[i];
            return {
              team: localSlot(s.team) ? 'local' : s.team,
              skill: localSlot(s.team) ? planner.skillLabel(s.skill || s.team) : s.skill || '',
              model: s.model,
              effort: s.effort || '',
              status: ['done', 'error', 'skipped'].includes(a.status) ? a.status : 'stopped',
              text: a.text || a.error || '',
            };
          }),
        })),
      }));
    return { format, version, rooms, workflows: saved.map(workflow) };
  }
  function encode(items, saved = [], withReferences = false) {
    const raw = JSON.stringify(project(items, saved, withReferences));
    if (byteLength(raw) > limit)
      throw Error(
        L(
          '파일이 12 MiB를 넘어요. 방별로 저장하거나 첨부 자료를 빼 주세요.',
          'Archive exceeds 12 MiB. Export one room or omit references.'
        )
      );
    // Verify our own output using the exact same limits as an import.
    decode(raw);
    return raw;
  }
  function restoreRoom(room, makeTask) {
    const item = makeTask();
    item.title = room.title;
    item.named = true;
    item.archive = true;
    item.kind = 'book';
    item.turns = room.turns.map((r) => ({
      ask: r.ask,
      source: r.source,
      doc: r.result,
      mode: 'archive',
      steps: r.stages.map(({ team, model, effort, skill }, i) => ({
        team,
        model,
        effort,
        skill,
        web: r.web && i === r.stages.length - 1,
      })),
      answers: r.stages.map((s) => ({
        status: s.status === 'stopped' ? 'canceled' : s.status,
        text: s.text,
      })),
    }));
    item.version = item.turns.length - 1;
    return item;
  }
  function additions(archive, items, saved, makeTask, idFactory) {
    const existing = project(items, saved.filter(portable), true);
    const rooms = [],
      routes = [];
    const roomKeys = new Set();
    function remember(t) {
      roomKeys.add(JSON.stringify(t));
      if (t.turns.some((r) => r.source))
        roomKeys.add(
          JSON.stringify({
            ...t,
            turns: t.turns.map((r) => ({ ...r, source: '' })),
          })
        );
    }
    existing.rooms.forEach(remember);
    const routeKeys = new Set(existing.workflows.map((w) => JSON.stringify(w)));
    const names = new Set(saved.map((w) => w.name.toLowerCase()));
    for (const t of archive.rooms) {
      const key = JSON.stringify(t);
      if (roomKeys.has(key)) continue;
      remember(t);
      rooms.push(restoreRoom(t, makeTask));
    }
    for (const w of archive.workflows) {
      const key = JSON.stringify(w);
      if (routeKeys.has(key)) continue;
      routeKeys.add(key);
      if (names.has(w.name.toLowerCase()))
        throw Error(
          L(
            '같은 이름의 다른 배정이 있어요. 기존 배정 이름을 먼저 바꿔 주세요.',
            'A different workflow has the same name. Rename the existing workflow first.'
          )
        );
      names.add(w.name.toLowerCase());
      routes.push({ ...w, id: idFactory() });
    }
    check(routes.length + saved.length <= 50);
    return { rooms, routes };
  }
  const api = { portable, encode, decode, additions, limit, byteLength };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof window !== 'undefined') window.ArchiveCore = api;
})();
