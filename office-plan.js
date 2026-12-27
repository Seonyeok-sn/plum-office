'use strict';
// Top-down plan in a single coordinate system. The pin is the readable label,
// the seat marks the agent and the approach is the last point on the shared aisle.
const OfficePlan = (() => {
  const places = {
    design: { pin: [133, 200], seat: [175, 154], approach: [212, 211] },
    product: { pin: [319, 227], seat: [271, 174], approach: [318, 252] },
    ceo: { pin: [563, 148], seat: [563, 57], approach: [483, 186] },
    research: { pin: [816, 187], seat: [839, 145], approach: [836, 225] },
    expert: { pin: [1010, 268], seat: [976, 170], approach: [932, 261] },
    social: { pin: [116, 385], seat: [139, 311], approach: [194, 339] },
    marketing: { pin: [313, 408], seat: [361, 312], approach: [380, 412] },
    auto: { pin: [1092, 412], seat: [1072, 371], approach: [1018, 352] },
    seo: { pin: [923, 445], seat: [954, 385], approach: [857, 432] },
    ads: { pin: [218, 552], seat: [244, 517], approach: [261, 550] },
    office: { pin: [427, 554], seat: [387, 471], approach: [338, 551] },
    growth: { pin: [792, 564], seat: [738, 498], approach: [700, 532] },
  };
  const ids = Object.keys(places),
    W = 1200,
    H = 620;
  const shell =
    'M20 171A110 110 0 0 1 130 61H390L436 15H690Q713 15 733 34L747 48H1004L1178 222V419L1016 478L970 555Q941 604 884 604H722Q699 604 686 593L653 560H514V591H212Q98 591 98 477V425H54Q20 425 20 391Z';
  // Three line weights distinguish external walls, glazed dividers and loose furniture.
  // Everything shares the route coordinate system, including rotated narrow screens.
  const floor = '#1d2127',
    structure = '#9aa9bc',
    partition = '#8191a6',
    fittings = '#657387',
    detail = '#475263';
  const path = (d, c, w = 1.6, f = 'none') =>
    `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="${f}"/>`;
  const box = (x, y, w, h, r = 0, fill = floor, line = fittings, weight = 1.5) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" stroke="${line}" stroke-width="${weight}" fill="${fill}"/>`;
  const circle = (x, y, r, c = fittings, w = 1.6, f = 'none') =>
    `<circle cx="${x}" cy="${y}" r="${r}" stroke="${c}" stroke-width="${w}" fill="${f}"/>`;
  const group = (x, y, a, body) => `<g transform="translate(${x} ${y}) rotate(${a})">${body}</g>`;
  const rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const wall = (d, c = partition, w = 7) => path(d, c, w) + path(d, floor, w - 3.2);
  const pier = (x, y) => box(x - 5, y - 5, 10, 10, 0, '#8291a5', structure, 1.2);
  function glazing(x, y, a, n, span = 36) {
    return group(
      x,
      y,
      a,
      box(0, -4.7, n * span, 9.4, 0, floor, structure, 1.25) +
        path('M0 0h' + n * span, partition, 1.4) +
        rep(n + 1, (i) => path('M' + span * i + ' -5v10', structure, i === 0 || i === n ? 3 : 1.65))
    );
  }
  // Opening extends right from the hinge. The dotted arc describes the door swing.
  function door(x, y, a, len, flip = 1) {
    return group(
      x,
      y,
      a,
      `<g transform="scale(1 ${flip})">${path('M0 0V-' + len, structure, 2.4)}
   <path d="M0 -${len}A${len} ${len} 0 0 1 ${len} 0" stroke="#8d9bb0" stroke-width="1.3" fill="none" stroke-dasharray="4 3"/></g>`
    );
  }
  function chair(x, y, angle = 0) {
    return group(
      x,
      y,
      angle,
      path('M-10-9H10V2Q10 9 3 9H-3Q-10 9-10 2Z', fittings, 1.4, floor) +
        path('M-12 2Q-11 13-3 13H3Q11 13 12 2', fittings, 1.8)
    );
  }
  function desk(x, y, angle, count = 2) {
    const w = count * 67;
    return group(
      x,
      y,
      angle,
      box(-w / 2, -17, w, 34, 2) +
        rep(count, (i) =>
          group(
            (i - (count - 1) / 2) * 67,
            0,
            0,
            (i ? path('M-33.5-17V17', fittings, 1.3) : '') +
              path('M-14-8H14M0-8V-4M-5-4H5', detail, 2) +
              chair(0, 30)
          )
        )
    );
  }
  function round(x, y, r, angles) {
    return group(
      x,
      y,
      0,
      circle(0, 0, r, fittings, 1.7, floor) + angles.map((a) => group(0, 0, a, chair(0, r + 14))).join('')
    );
  }
  function architecture() {
    // Each continuous wall stops at a door. Openings remain unfilled at crossings.
    const outline = shell.slice(0, -1) + 'V171';
    const façade = outline.replace('H514', 'H620M546 560H514');
    return (
      path(shell, 'none', 0, floor) +
      '<defs><pattern id="@grid" patternUnits="userSpaceOnUse" width="32" height="32"><path d="M0 32V0H32" stroke="#899bb5" stroke-width="1" opacity=".095" fill="none"/></pattern></defs>' +
      path(shell, 'none', 0, 'url(#@grid)') +
      wall(façade, structure, 10) +
      glazing(138, 61, 0, 7) +
      glazing(456, 15, 0, 6) +
      glazing(754, 48, 0, 4) +
      glazing(1018, 62, 45, 6, 34) +
      glazing(1161, 425, 160, 4, 32) +
      glazing(875, 604, 180, 4) +
      glazing(487, 591, 180, 7) +
      glazing(20, 226, -90, 2, 30) +
      wall('M436 16V181H466M514 181H645Q704 181 704 122V19') +
      door(514, 181, 180, 48, -1) +
      wall('M919 48V192Q919 218 932 241M966 277Q990 289 1016 289H1178') +
      door(932, 241, 46.6, 49.5) +
      wall('M20 248H155Q204 248 204 297V314M204 363V425H98') +
      door(204, 314, 90, 49, -1) +
      wall('M701 253H789Q825 253 825 289V381M1016 478V370M1016 326Q1027 289 1071 289') +
      door(1016, 326, 90, 44, -1) +
      wall('M514 559V501M237 61V169M331 471V533M892 470L840 580', partition, 5.6) +
      door(546, 560, 0, 37) +
      door(620, 560, 180, 37, -1) +
      path('M580 594V574m-7 8 7-8 7 8', partition, 1.8) +
      [
        [237, 61],
        [436, 16],
        [704, 19],
        [919, 48],
        [20, 248],
        [1178, 289],
        [204, 425],
        [514, 559],
        [1016, 478],
        [331, 591],
        [825, 381],
        [701, 253],
      ]
        .map((p) => pier(...p))
        .join('')
    );
  }
  function furniture() {
    const studio =
      desk(136, 132, -13) +
      desk(337, 140, -90) +
      desk(301, 140, 90) +
      desk(806, 115, 0) +
      box(1127, 308, 30, 83) +
      path('M1127 336h30m0 27h-30', detail, 1.4) +
      desk(1072, 341, 0, 1);
    const management =
      box(490, 72, 146, 38, 3) +
      chair(563, 57, 180) +
      box(448, 39, 21, 88) +
      group(
        1038,
        171,
        45,
        box(-75, -29, 150, 58, 27) +
          rep(3, (i) => chair(-45 + i * 45, 43) + chair(-45 + i * 45, -43, 180)) +
          chair(-89, 0, 90) +
          chair(89, 0, -90)
      );
    const work =
      desk(109, 311, -90, 1) +
      box(40, 271, 28, 82, 3) +
      round(316, 335, 39, [-115, -32, 52, 135]) +
      desk(219, 480, 14) +
      desk(420, 501, 180) +
      round(786, 496, 35, [35, 150, -88]) +
      desk(912, 369, -21);
    // The central lounge, pantry and curved reception are landmarks for the handoff routes.
    const lounge = group(
      550,
      313,
      0,
      path('M-67 59A89 89 0 1 1 84-29L61-21A65 65 0 1 0-49 43Z', fittings, 1.8, floor) +
        rep(6, (i) => group(0, 0, -115 + i * 29, path('M0-65V-89', detail, 1.55))) +
        circle(0, 0, 31, fittings, 1.8, floor) +
        chair(41, 37, -46)
    );
    const pantry =
      path('M705 259H791Q819 259 819 287V377H792V293Q792 285 784 285H705Z', fittings, 1.6, floor) +
      box(758, 263, 22, 17, 3, floor, detail) +
      path('M769 261v7', fittings, 1.8) +
      box(706, 313, 28, 66, 3) +
      circle(692, 329, 8) +
      circle(692, 362, 8);
    const reception =
      path('M524 447H605Q649 447 649 485H623Q623 473 605 473H524Z', fittings, 1.8, floor) + chair(573, 488);
    return studio + management + work + lounge + pantry + reception;
  }
  const map = '<g stroke-linecap="square" stroke-linejoin="round">' + architecture() + furniture() + '</g>';
  // Graph vertices follow the aisles. Edges terminate at a door or desk.
  const aisles = {
    a: [493, 197],
    b: [411, 256],
    c: [411, 296],
    d: [410, 388],
    e: [470, 422],
    f: [599, 429],
    g: [665, 366],
    h: [675, 265],
    i: [653, 200],
    j: [853, 217],
    k: [850, 327],
    l: [978, 342],
    m: [231, 244],
    n: [228, 333],
    o: [229, 433],
    p: [333, 451],
    q: [667, 458],
    r: [900, 250],
    s: [423, 427],
    t: [318, 277],
    u: [848, 426],
    v: [275, 550],
    w: [331, 551],
    x: [332, 462],
    y: [407, 405],
    z: [333, 427],
  };
  const entries = {
    ceo: 'a',
    product: 't',
    design: 'm',
    social: 'n',
    marketing: 'y',
    office: 'w',
    ads: 'v',
    growth: 'q',
    seo: 'u',
    auto: 'l',
    research: 'j',
    expert: 'r',
  };
  const roads =
    'ab bc cd de ef fg gh hi ia ij jr rk kl bt tm mn no op ds se fq ku uq vw wx xp dy ys pz zy'.split(' ');
  const standard = {
    key: '',
    ids,
    places,
    entries,
    aisles,
    roads,
    map,
    height: H,
    paths: new Map(),
    base: new Map(),
  };
  let expanded;
  function layout(teams, participants = []) {
    // A historical handoff may need a desk no longer in the current roster.
    // Give participating teams first refusal, then keep the chosen desks in
    // stable numeric order as work moves from one team to another.
    const priority = new Set(participants);
    const hidden = new Set();
    const custom = new Set();
    for (const t of teams) {
      const id = t.id;
      if (!priority.has(id) && (t.archived || t.removed || t.powered === false)) {
        if (id !== 'ceo' && ids.includes(id)) hidden.add(id);
      } else if (typeof id === 'string' && /^custom[1-9]\d{0,8}$/.test(id)) {
        custom.add(id);
      }
    }
    const numeric = (a, b) => Number(a.slice(6)) - Number(b.slice(6));
    const added = [...priority].filter((id) => custom.has(id));
    for (const id of [...custom].sort(numeric)) if (!priority.has(id)) added.push(id);
    const plan = studioLayout(added.slice(0, 6).sort(numeric));
    // The architecture is shared with the public site. Filter interactive
    // labels only, without mutating its drawing or the cached plan.
    return hidden.size ? { ...plan, ids: plan.ids.filter((id) => !hidden.has(id)) } : plan;
  }
  function studioLayout(added) {
    if (!added.length) return standard;
    const key = added.join('-');
    if (expanded?.key === key) return expanded;
    const studio = {
      key,
      ids: [...ids, ...added],
      places: { ...places },
      aisles: { ...aisles, A: [667, 524], B: [583, 524], C: [583, 605], D: [583, 652] },
      roads: [...roads, 'qA', 'AB', 'BC', 'CD'],
      entries: { ...entries },
      height: 836,
      paths: new Map(),
      base: new Map(),
    };
    // A shared workbench follows the central double doors. The cross-aisle
    // connects the new desks directly without sending traffic via reception.
    const span = Math.min(240, Math.floor(1128 / added.length));
    const left = (W - added.length * span) / 2,
      right = W - left;
    const outline = `M546 560V628H${left + 32}q-32 0-32 32V762q0 52 52 52H${right - 62}q62 0 62-62V666q0-38-38-38H620V560`;
    const corridor = ['D'];
    const benches = added.map((id, i) => {
      const x = left + (i + 0.5) * span;
      const node = 'EFGHIJ'[i];
      const lane = x + (x < W / 2 ? -1 : 1) * (span / 2 - 17);
      studio.places[id] = {
        pin: [x, 749],
        seat: [x + 33.5, 716],
        approach: [lane, 747],
      };
      studio.entries[id] = node;
      studio.aisles[node] = [lane, 652];
      corridor.push(node);
      const end = x + span / 2;
      return (
        desk(x, 686, 0) +
        glazing(x - 40, 814, 0, 2, 40) +
        (i < added.length - 1 ? wall('M' + end + ' 814V711', partition, 5) + pier(end, 814) : '')
      );
    });
    corridor.sort((a, b) => studio.aisles[a][0] - studio.aisles[b][0]);
    for (let i = 1; i < corridor.length; i++) studio.roads.push(corridor[i - 1] + corridor[i]);
    studio.map =
      map +
      group(
        0,
        0,
        0,
        path(outline, 'none', 0, floor) +
          path(outline, 'none', 0, 'url(#@grid)') +
          wall(outline, structure, 10) +
          pier(546, 628) +
          pier(620, 628) +
          benches.join('')
      );
    expanded = studio;
    return studio;
  }
  function directions(from, to, plan) {
    const { entries, places, roads, paths, aisles } = plan;
    if (
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      !Object.hasOwn(entries, from) ||
      !Object.hasOwn(entries, to) ||
      from === to
    )
      return '';
    const key = from + '-' + to;
    if (paths.has(key)) return paths.get(key);
    const dest = entries[to],
      cost = { [entries[from]]: 0 },
      prev = {},
      open = new Set(Object.keys(aisles));
    while (open.size) {
      const x = [...open].sort((a, b) => (cost[a] ?? Infinity) - (cost[b] ?? Infinity))[0];
      if (x === dest) break;
      open.delete(x);
      for (const road of roads) {
        if (!road.includes(x)) continue;
        const y = road.replace(x, '');
        const next = cost[x] + Math.hypot(aisles[x][0] - aisles[y][0], aisles[x][1] - aisles[y][1]);
        if (next < (cost[y] ?? Infinity)) {
          cost[y] = next;
          prev[y] = x;
        }
      }
    }
    const points = [places[to].approach, places[to].pin];
    for (let v = dest; v; v = prev[v]) points.unshift(aisles[v]);
    points.unshift(places[from].pin, places[from].approach);
    let d = 'M' + points[0];
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i],
        [u, v] = points[i + 1];
      d += 'Q' + x + ' ' + y + ' ' + (x + u) / 2 + ' ' + (y + v) / 2;
    }
    d += 'L' + points.at(-1);
    paths.set(key, d);
    return d;
  }
  // A saved route starts with team 0. A live CEO plan reserves index 0 for
  // the planner. Never infer a handoff between two independent workflow roots.
  const isGraph = (r) => r.mode === 'ceo' || r.mode === 'workflow';
  function parents(r, i) {
    if (r.mode === 'workflow') {
      const needs = r.steps[i].needs;
      return Array.isArray(needs) ? needs.filter((n) => Number.isInteger(n) && n >= 0 && n < i) : [];
    }
    if (r.mode === 'ceo') {
      if (!i) return [];
      const needs = r.steps[i].needs;
      return Array.isArray(needs) && needs.length ? needs : [0];
    }
    const join = r.steps[0].join;
    return !i || isCompare(r) || (join && i === 1) ? [] : join && i === 2 ? [0, 1] : [i - 1];
  }
  function trails(jobs, plan) {
    const routes = new Map();
    jobs.forEach(({ r, pick }, j) => {
      const live = r.answers.some((a) => a.status === 'running');
      const chosen = pick ?? r.answers.findLastIndex((a) => a.status === 'done');
      r.steps.forEach((s, i) => {
        const status = r.answers[i]?.status,
          running = status === 'running';
        if (
          !running &&
          (!isGraph(r) ||
            i !== chosen ||
            (live && pick == null) ||
            status === 'skipped' ||
            status === 'canceled')
        )
          return;
        const before = parents(r, i);
        const senders = before.map((n) => r.steps[n]?.team);
        if (!senders.length && r.mode !== 'workflow') senders.push('ceo');
        for (const from of senders) {
          const d = directions(from, s.team, plan);
          if (!d || routes.get(d)?.running) continue;
          routes.set(d, {
            j,
            i,
            from,
            to: s.team,
            running,
            waiting: status === 'waiting',
            failed: status === 'error',
            graph: isGraph(r),
          });
        }
      });
    });
    return [...routes]
      .sort((a, b) => Number(a[1].running) - Number(b[1].running))
      .map(([d, v]) => {
        const line = v.failed ? '#f58f91' : v.running ? '#84bcff' : v.waiting ? '#8dadd7' : '#6ca499';
        const hit = v.graph
          ? `<path class="plan-hit" data-hop="${v.j}" data-step="${v.i}" stroke="transparent" stroke-width="17" fill="none" d="${d}"/>`
          : '';
        const motion = v.running
          ? `<path class="plan-link" d="${d}" stroke-linecap="round" stroke-width="4.3" stroke="#e5f4ff" fill="none"/>`
          : '';
        return (
          `<g class="plan-path" data-from="${v.from}" data-to="${v.to}">` +
          hit +
          path(d, '#14191ebd', 6) +
          `<path class="plan-stroke" d="${d}" fill="none" stroke="${line}" stroke-width="${v.running ? 2.8 : 2.2}"${v.waiting ? ' stroke-dasharray="5 6"' : ''}/>` +
          motion +
          '</g>'
        );
      })
      .join('');
  }
  function style(id, plan = standard) {
    const [x, y] = plan.places[id].pin;
    const H = plan.height;
    return `--x:${(x / W) * 100}%;--y:${(y / H) * 100}%;--rot-x:${(1 - y / H) * 100}%;--rot-y:${(x / W) * 100}%`;
  }
  function overlay(rooms, jobs, plan = standard) {
    const indicators = plan.ids
      .map((id) => {
        if (rooms[id].active !== 'running') return '';
        const [x, y] = plan.places[id].seat,
          col = id === 'ceo' ? '#f5c46f' : '#71d9b0';
        return group(
          x,
          y,
          0,
          circle(0, 0, 10, col, 2, '#1d292d') +
            circle(0, 0, 4, col, 1, col) +
            `<circle class="plan-signal" r="12" stroke="${col}" stroke-width="1.6" fill="none"/>`
        );
      })
      .join('');
    return trails(jobs, plan) + indicators;
  }
  function draw(mode, layer, plan = standard) {
    const { base, map, height: H } = plan;
    if (!base.has(mode)) base.set(mode, map.replaceAll('@', 'plan-' + mode + '-'));
    return `<svg viewBox="0 0 ${W} ${H}" class="plan-art" aria-hidden="true">${base.get(mode)}<g class="plan-live">${layer}</g></svg>`;
  }
  return { ids, style, isGraph, parents, draw, overlay, layout };
})();
if (typeof module !== 'undefined') module.exports = OfficePlan;
