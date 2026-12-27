'use strict';

// Store only preferences and user-written briefs. Rebuild the effective guides
// from the bundled, localized catalogs every time. No network, DOM or storage.
(() => {
  // Six current desks, not six reusable identities. Old requests reference a
  // custom team by its ID, which doubles as the key for its single skill.
  const capacity = 6;
  const customId = (id) => typeof id === 'string' && /^custom[1-9]\d{0,8}$/.test(id);
  const customNumber = (t) => Number(t.id.slice(6));
  const byNumber = (a, b) => customNumber(a) - customNumber(b);
  const limits = { name: 20, role: 120, guide: 800 };
  const invalid = (reason = 'invalid') => {
    throw Error(reason);
  };
  const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const own = (o, k) => (record(o) && Object.hasOwn(o, k) ? o[k] : undefined);
  const list = (v) => (Array.isArray(v) ? v : []);
  const pair = (team, skill) => JSON.stringify([team, skill]);
  const nameKey = (s) => s.normalize('NFKC').toLowerCase().replace(/ +/g, '');

  function clean(field, value) {
    if (typeof value !== 'string') return '';
    let text = value.normalize('NFC');
    if (field === 'guide') text = text.replace(/\r\n?/g, '\n');
    // A role is a single line. Only a brief can contain line breaks. Reject
    // malformed Unicode, invisible direction changes and embedded controls.
    const check = field === 'guide' ? text.replace(/\n/g, '') : text;
    if (/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(check)) return '';
    text = text.trim();
    if (field === 'name') {
      text = text.replace(/ +/g, ' ');
      if (
        !/^[\p{L}\p{N} &·-]+$/u.test(text) ||
        !/[\p{L}\p{N}]/u.test(text) ||
        /\p{Default_Ignorable_Code_Point}/u.test(text)
      )
        return '';
    }
    return text.length <= limits[field] ? text : '';
  }

  function required(field, value) {
    return clean(field, value) || invalid(field);
  }

  // Reserve built-in aliases even after a rename. Old usage entries and
  // saved plans can use the Korean or English name instead of a stable ID.
  function reservedNames(base) {
    const names = new Map();
    for (const label of [
      'CEO',
      'Routing review',
      '총괄 검토',
      '총괄 · 주제 분류',
      'Quick answer',
      '빠른 답변',
    ]) {
      names.set(nameKey(label), 'system');
    }
    for (const t of base) {
      for (const label of [t.id, t.name, t.nameKo, t.nameEn, t.nameKo + '팀', t.nameEn + ' team']) {
        names.set(nameKey(label), t.id);
      }
    }
    return names;
  }

  function conflicts(names, name, id) {
    const key = nameKey(name);
    const owner = customId(key) ? key : names.get(key);
    return owner !== undefined && owner !== id;
  }

  function override(t, name, role, prior) {
    const result = {};
    if (name !== t.name || prior?.name === name) result.name = name;
    if (role !== t.role || prior?.role === role) result.role = role;
    return result;
  }

  // A corrupt preference should not erase other valid settings or substitute
  // text for a built-in guide. Copy only allowlisted IDs and validated fields.
  function load(base, catalog, raw) {
    const saved = own(raw, 'v') === 1 ? raw : {};
    const state = { v: 1, teams: {}, off: [], community: {}, custom: [] };
    const names = reservedNames(base);
    const removed = new Set(list(own(saved, 'removed')));
    const absent = base.filter((t) => removed.has(t.id)).map((t) => t.id);
    if (absent.length) state.removed = absent;
    for (const t of base) {
      if (removed.has(t.id)) continue;
      const savedTeam = own(own(saved, 'teams'), t.id);
      const name = clean('name', own(savedTeam, 'name'));
      const role = clean('role', own(savedTeam, 'role'));
      // An explicit edit can coincide with the other locale's default. Do
      // not drop it just because the user opened that language's interface.
      const edit = {};
      if (name && !conflicts(names, name, t.id)) edit.name = name;
      if (role) edit.role = role;
      if (edit.name) names.set(nameKey(edit.name), t.id);
      if (edit.name || edit.role) state.teams[t.id] = edit;
    }
    // History records only retain the old display name. Never restore a
    // deleted brief, even if a stale profile repeats its ID in both arrays.
    const retired = new Map();
    for (const row of list(own(saved, 'retired'))) {
      const id = own(row, 'id');
      const name = clean('name', own(row, 'name'));
      if (customId(id) && name && !retired.has(id)) retired.set(id, { id, name });
    }
    if (retired.size) state.retired = [...retired.values()].sort(byNumber);
    for (const t of list(own(saved, 'custom'))) {
      if (state.custom.length === capacity) break;
      const id = own(t, 'id');
      if (!customId(id) || retired.has(id) || state.custom.some((x) => x.id === id)) continue;
      const name = clean('name', own(t, 'name'));
      const role = clean('role', own(t, 'role'));
      const guide = clean('guide', own(t, 'guide'));
      const archived = own(t, 'archived');
      if (archived !== undefined && typeof archived !== 'boolean') continue;
      if (!name || !role || !guide || conflicts(names, name, id)) continue;
      names.set(nameKey(name), id);
      state.custom.push({ id, name, role, guide, archived: archived === true });
    }
    state.custom.sort(byNumber);
    const available = base.filter((t) => !removed.has(t.id));
    const paused = new Set(list(own(saved, 'paused')));
    const inactive = [...available, ...state.custom].filter((t) => paused.has(t.id)).map((t) => t.id);
    if (inactive.length) state.paused = inactive;
    const keys = available.flatMap((t) => t.skills.map((s) => [t.id, s.name]));
    const known = new Set(keys.map(([id, name]) => pair(id, name)));
    const personal = new Map();
    for (const item of list(own(saved, 'personal'))) {
      const team = own(item, 'team'),
        skill = own(item, 'skill'),
        enabled = own(item, 'enabled');
      if (typeof team !== 'string' || typeof skill !== 'string' || typeof enabled !== 'boolean') continue;
      const key = pair(team, skill);
      if (!known.has(key)) continue;
      const guide = clean('guide', own(item, 'guide'));
      if (guide) personal.set(key, { team, skill, guide, enabled });
    }
    // Order by the catalog and never attach an imported brief to a custom team.
    const valid = keys.map(([id, name]) => personal.get(pair(id, name))).filter(Boolean);
    if (valid.length) state.personal = valid;
    for (const { id } of state.custom) {
      keys.push([id, id]);
      known.add(pair(id, id));
    }
    const disabled = new Set();
    for (const item of list(own(saved, 'off'))) {
      if (Array.isArray(item) && item.length === 2 && item.every((s) => typeof s === 'string')) {
        const key = pair(...item);
        if (known.has(key)) disabled.add(key);
      }
    }
    state.off = keys.filter(([id, key]) => disabled.has(pair(id, key)));
    for (const g of catalog) {
      if (removed.has(g.team)) continue;
      const enabled = own(own(saved, 'community'), g.id);
      if (typeof enabled === 'boolean' && enabled !== g.recommended) state.community[g.id] = enabled;
    }
    return state;
  }

  function create(baseTeams, community, raw, locale = 'ko') {
    if (!Array.isArray(baseTeams) || !Array.isArray(community) || !['ko', 'en'].includes(locale)) invalid();
    const state = load(baseTeams, community, raw);
    const removed = new Set([...list(state.removed), ...list(state.retired).map((t) => t.id)]);
    const paused = new Set(state.paused);
    const powered = (id) => !removed.has(id) && !paused.has(id);
    const disabled = new Set(state.off.map(([id, key]) => pair(id, key)));
    const personal = new Map(
      list(state.personal).map(({ team, skill, guide, enabled }) => [pair(team, skill), { guide, enabled }])
    );
    const additions = new Map();
    const guides = community.map((g) => {
      const enabled = !removed.has(g.team) && (own(state.community, g.id) ?? g.recommended === true);
      if (enabled) {
        const key = pair(g.team, g.skill);
        if (!additions.has(key)) additions.set(key, []);
        additions.get(key).push(g[locale]);
      }
      return { ...g, enabled };
    });

    function skill(id, source, archived = false) {
      const key = pair(id, source.name);
      const selected = !removed.has(id) && !disabled.has(key);
      const enabled = powered(id) && !archived && selected;
      const baseGuide = source.baseGuide ?? source.guide;
      const note = personal.get(key);
      const parts = [baseGuide, ...(additions.get(key) || [])];
      if (note?.enabled) parts.push(note.guide);
      const guide = enabled ? parts.join('\n') : '';
      return { ...source, baseGuide, selected, enabled, guide, personal: note };
    }

    const teams = baseTeams.map((t) => ({
      ...t,
      ...own(state.teams, t.id),
      custom: false,
      archived: false,
      removed: removed.has(t.id),
      powered: powered(t.id),
      skills: t.skills.map((s) => skill(t.id, s)),
    }));
    for (const { id, name, role = '', guide = '', archived = false } of [
      ...state.custom,
      ...list(state.retired),
    ]) {
      teams.push({
        id,
        name,
        nameKo: name,
        nameEn: name,
        role,
        owner: locale === 'en' ? 'Custom' : '사용자 정의',
        custom: true,
        archived,
        removed: removed.has(id),
        powered: powered(id),
        skills: [skill(id, { name: id, guide }, archived)],
      });
    }

    function change(action) {
      if (!record(action)) invalid();
      const { type, id, enabled } = action;
      const target = teams.find((t) => t.id === (type === 'skill' || type === 'personal' ? action.team : id));
      if (target?.removed && !['restore', 'add', 'community'].includes(type)) invalid();
      const next = {
        ...state,
        teams: { ...state.teams },
        community: { ...state.community },
        custom: state.custom.map((t) => ({ ...t })),
      };
      const custom = next.custom.find((t) => t.id === id);
      switch (type) {
        case 'power':
          if (!target || typeof enabled !== 'boolean') invalid();
          next.paused = list(state.paused).filter((key) => key !== id);
          if (!enabled) next.paused.push(id);
          break;
        case 'remove':
          if (!target) invalid();
          if (custom) {
            next.retired = [...list(state.retired), { id, name: custom.name }];
            next.custom = next.custom.filter((t) => t.id !== id);
          } else {
            next.removed = [...list(state.removed), id];
          }
          // load() omits edits, notes and switches for every removed ID.
          break;
        case 'restore':
          if (!target?.removed || target.custom) invalid();
          next.removed = state.removed.filter((key) => key !== id);
          break;
        case 'skill': {
          if (typeof enabled !== 'boolean' || !target?.skills.some((s) => s.name === action.skill)) invalid();
          next.off = state.off.filter(([team, key]) => team !== target.id || key !== action.skill);
          if (!enabled) next.off.push([target.id, action.skill]);
          break;
        }
        case 'community': {
          if (typeof enabled !== 'boolean' || !community.some((g) => g.id === id && !removed.has(g.team)))
            invalid();
          next.community[id] = enabled;
          break;
        }
        case 'personal': {
          const { team, skill, guide } = action;
          if (target?.custom !== false || !target.skills.some((s) => s.name === skill)) invalid();
          if (typeof enabled !== 'boolean' && !(guide === '' && enabled === undefined)) invalid();
          next.personal = list(state.personal).filter((p) => p.team !== team || p.skill !== skill);
          if (guide !== '') {
            next.personal.push({ team, skill, guide: required('guide', guide), enabled });
          }
          break;
        }
        case 'team':
        case 'add': {
          const adding = type === 'add';
          if (!adding && !target) invalid();
          let slot = target?.id;
          if (adding) {
            if (next.custom.length >= capacity) invalid('limit');
            const highest = teams.reduce((n, t) => (t.custom ? Math.max(n, customNumber(t)) : n), 0);
            slot = 'custom' + (highest + 1);
            if (!customId(slot)) invalid('limit');
          }
          const name = required('name', action.name);
          const names = reservedNames(baseTeams);
          for (const t of teams) if (!t.removed) names.set(nameKey(t.name), t.id);
          if (conflicts(names, name, slot)) invalid('duplicate');
          // Keep existing profiles readable. Only a newly chosen name has
          // to be distinct after the Korean UI appends its team suffix.
          const displayKey = (label) => nameKey(label).replace(/팀$/, '');
          if (
            (adding || name !== target.name) &&
            teams.some((t) => !t.removed && t.id !== slot && displayKey(t.name) === displayKey(name))
          )
            invalid('duplicate');
          const role = required('role', action.role);
          if (adding) {
            next.custom.push({
              id: slot,
              name,
              role,
              guide: required('guide', action.guide),
              archived: false,
            });
          } else if (custom) {
            custom.name = name;
            custom.role = role;
            if (action.guide !== undefined) custom.guide = required('guide', action.guide);
          } else {
            next.teams[slot] = override(
              baseTeams.find((t) => t.id === slot),
              name,
              role,
              own(state.teams, slot)
            );
          }
          break;
        }
        case 'archive':
          if (!custom || typeof action.archived !== 'boolean') invalid();
          custom.archived = action.archived;
          break;
        case 'reset':
          if (!target) invalid();
          // A custom team has no bundled text to restore. Keep its brief,
          // archive status and identity, and restore the skill preference.
          delete next.teams[id];
          next.off = state.off.filter(([team]) => team !== id);
          if (state.personal) next.personal = state.personal.filter((p) => p.team !== id);
          for (const g of community) if (g.team === id) delete next.community[g.id];
          break;
        default:
          invalid();
      }
      return create(baseTeams, community, next, locale);
    }
    return { teams, community: guides, state, change };
  }

  const api = Object.freeze({ create });
  globalThis.PlumSkillStore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
