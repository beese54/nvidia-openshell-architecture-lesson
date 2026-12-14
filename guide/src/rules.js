// The fixed rules of a situation file (guide/lessons/parts/situation.json), applied to one set of
// answers. The logic follows the file's own `reading` field and tools/check-situation.mjs:
//   - a rule fires when one of its `when` alternatives matches and none of its `unless` ones do;
//     a clause matches when every question it names has one of the listed answers (for a multi
//     question, one selected choice in the list is enough); an empty clause always matches
//   - every fired rule's variant is applied to the base picture, in rule order
//   - a hidden node is drawn only when a variant shows it; an edge is drawn when it is not hidden
//     and both of its ends are drawn
//   - checklist items and policy blocks are the fired rules' lists, in rule order, once each; the
//     policy blocks written under one top-level key are then grouped after the block that opens
//     it (arrangePolicy), so the policy names each top-level key once
//   - a rule's verdict replaces the threat map's verdict for one risk; a rule's `risk` notes say
//     how this setup bears on a risk
// tools/check-rules-agree.mjs proves this file and the checker agree, combination by combination.
// Pure functions: no DOM, so Node can load it too.

// The lesson part that an edge marked `key: true` draws on: the layer that holds the real keys.
export const KEY_LAYER = 'keys';

export const alternatives = (c) => (c === undefined ? [] : Array.isArray(c) ? c : [c]);
export const matches = (clause, a) =>
  Object.entries(clause).every(([q, want]) => {
    const got = [].concat(a[q]);
    return [].concat(want).some((w) => got.includes(w));
  });
export const fires = (rule, a) =>
  alternatives(rule.when).some((c) => matches(c, a)) && !alternatives(rule.unless).some((c) => matches(c, a));

// The questions a rule reads, in the order the page asks them.
export function questionsOf(rule, questions) {
  const ids = new Set();
  for (const c of [...alternatives(rule.when), ...alternatives(rule.unless)]) for (const q of Object.keys(c)) ids.add(q);
  return questions.filter((q) => ids.has(q.id)).map((q) => q.id);
}

// The answers that made a rule fire: the choices of the first matching `when` clause that the
// reader holds. A rule with an empty clause fires whatever the answers are.
export function becauseOf(rule, questions, answers) {
  const clause = alternatives(rule.when).find((c) => matches(c, answers)) || {};
  const out = [];
  for (const [qid, want] of Object.entries(clause)) {
    const q = questions.find((x) => x.id === qid);
    const got = [].concat(answers[qid]);
    for (const w of [].concat(want)) {
      const c = got.includes(w) && q && q.choices.find((x) => x.id === w);
      if (c) out.push({ q: qid, id: w, label: c.label });
    }
  }
  return out;
}

// A rule's notes on risks: set.risk = { ASI03: { level: higher|lower|same, say, rows, gap?,
// ours?, detail?, checklist? } }. A note says how this setup bears on one risk.
export const LEVELS = ['higher', 'same', 'lower'];
export function riskNotes(rule) {
  const raw = rule.set && rule.set.risk;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return [];
  return Object.entries(raw)
    .filter(([, o]) => o && typeof o === 'object')
    .map(([id, o]) => ({ risk: id, level: o.level, say: o.say || '', rows: o.rows || [], gap: o.gap || null, ours: !!o.ours, detail: o.detail || '', checklist: o.checklist || [], rule }));
}

// The policy blocks in the order the plan shows them, so that the parts, read one after another,
// are one policy in which every top-level key appears once (OpenShell refuses a repeated key, PL2).
// A block written under a top-level key (`under`) is not a document of its own: all the blocks
// under one key are shown together, at the place of the first of them, right after the one block
// that opens that key (`opens`). An opening block is placed only by the blocks under it.
export function arrangePolicy(ids, blocks) {
  const of = (id) => blocks[id] || {};
  const out = [];
  for (const id of ids) {
    if (of(id).opens || out.includes(id)) continue;
    const key = of(id).under;
    if (!key) {
      out.push(id);
      continue;
    }
    const opener = Object.keys(blocks).find((x) => of(x).opens === key);
    if (opener) out.push(opener);
    out.push(...ids.filter((x) => of(x).under === key));
  }
  return out;
}

export function resolve(file, answers) {
  const topo = file.topology;
  const sit = file.situation;
  const on = sit.rules.filter((r) => fires(r, answers));
  const variantIds = [...new Set(on.map((r) => r.set && r.set.variant).filter(Boolean))];

  const nodes = new Map(topo.nodes.map((n) => [n.id, { ...n, visible: !n.hidden, base: n, gap: null }]));
  const edges = new Map(topo.edges.map((e) => [e.id, { ...e, off: !!e.hidden, base: e }]));
  const touched = new Map(); // variant id -> ids of the nodes and edges it changes
  for (const vid of variantIds) {
    const v = topo.variants[vid];
    if (!v) continue;
    const ids = new Set();
    for (const [op, flag] of [['show', true], ['hide', false]]) {
      for (const id of v[op] || []) {
        ids.add(id);
        if (nodes.has(id)) {
          nodes.get(id).visible = flag;
          if (v.gap) nodes.get(id).gap = v.gap;
        } else if (edges.has(id)) edges.get(id).off = !flag;
      }
    }
    for (const [id, r] of Object.entries(v.rename || {})) {
      ids.add(id);
      const n = nodes.get(id);
      if (!n) continue;
      Object.assign(n, r);
      if (v.gap) n.gap = v.gap;
    }
    for (const [id, p] of Object.entries(v.move || {})) {
      ids.add(id);
      if (nodes.has(id)) nodes.get(id).at = p;
    }
    for (const [id, r] of Object.entries(v.edge || {})) {
      ids.add(id);
      if (edges.has(id)) Object.assign(edges.get(id), r);
    }
    touched.set(vid, ids);
  }
  const live = [...edges.values()].filter((e) => !e.off && nodes.get(e.from)?.visible && nodes.get(e.to)?.visible);

  const uniq = (key) => [...new Set(on.flatMap((r) => (r.set && r.set[key]) || []))];
  const verdict = new Map();
  for (const r of on) for (const [risk, word] of Object.entries((r.set && r.set.verdict) || {})) verdict.set(risk, { word, rule: r });
  // Risk notes, in rule order. A risk's level for this setup is the level of its first note, as
  // the checker reads it (the checker fails a file whose notes for one risk disagree).
  const notes = new Map(); // risk id -> [notes]
  const level = new Map(); // risk id -> higher | same | lower
  for (const r of on) {
    for (const n of riskNotes(r)) {
      notes.set(n.risk, [...(notes.get(n.risk) || []), n]);
      if (!level.has(n.risk)) level.set(n.risk, n.level);
    }
  }

  return { answers: structuredClone(answers), on, variantIds, touched, nodes, edges: live, checklist: uniq('checklist'), policy: arrangePolicy(uniq('policy'), sit.policyBlocks || {}), verdict, notes, level };
}

// The checklist in the order the plan shows it, most important for these answers first. The plan
// shows the first FIRST_CHECKS and folds the rest under "Show all N checks"; the starter kit keeps
// the same order. The rule, applied in turn:
//   1. an item named by more of the risks these answers rate "higher" comes first (a higher risk's
//      notes name the items that act on it);
//   2. then an item that an answer brought (a fired rule that reads at least one question gives
//      it) comes before one that every setup gets;
//   3. then the order the rules give (res.checklist).
// A stable sort on whole numbers: the same answers always give the same order.
// tools/check-situation.mjs ranks the same way on its own, and tools/check-rules-agree.mjs
// compares the two for every combination.
export const FIRST_CHECKS = 5;
export const readsAnswer = (rule) => [...alternatives(rule.when), ...alternatives(rule.unless)].some((c) => c && Object.keys(c).length > 0);
export function rankChecklist(res) {
  const weight = new Map(res.checklist.map((id) => [id, 0]));
  for (const [risk, lv] of res.level) {
    if (lv !== 'higher') continue;
    const named = new Set((res.notes.get(risk) || []).flatMap((n) => n.checklist || []));
    for (const id of named) if (weight.has(id)) weight.set(id, weight.get(id) + 1);
  }
  const specific = new Set(res.on.filter(readsAnswer).flatMap((r) => (r.set && r.set.checklist) || []));
  return res.checklist
    .map((id, i) => ({ id, i, w: weight.get(id), s: specific.has(id) ? 0 : 1 }))
    .sort((a, b) => b.w - a.w || a.s - b.s || a.i - b.i)
    .map((x) => x.id);
}

// What one rule's variant does to the base picture, in the reader's words: places that are new,
// places moved, places and paths that now read differently.
export function variantChanges(rule, file, res) {
  const v = rule.set && rule.set.variant && file.topology.variants[rule.set.variant];
  if (!v) return [];
  const out = [];
  for (const id of v.show || []) if (res.nodes.has(id) && res.nodes.get(id).visible) out.push({ type: 'new', id });
  for (const id of v.hide || []) if (res.nodes.has(id)) out.push({ type: 'gone', id });
  // (a place that is not drawn is not said to move: a variant may make room for a place another answer adds)
  for (const id of Object.keys(v.move || {})) if (res.nodes.has(id) && res.nodes.get(id).visible) out.push({ type: 'moved', id });
  for (const [id, r] of Object.entries(v.rename || {})) {
    const n = res.nodes.get(id);
    if (!n) continue;
    if (r.name && r.name !== n.base.name) out.push({ type: 'renamed', id });
    else if (r.sub && r.sub !== n.base.sub) out.push({ type: 'rebuilt', id });
  }
  for (const id of Object.keys(v.edge || {})) if (res.edges.some((e) => e.id === id)) out.push({ type: 'relabel', id });
  return out;
}

// The layers a fired rule concerns: the layers of the nodes its variant changes, the layers at
// the ends of the edges it changes, and the key layer when a node it shows is reached with a key.
export function layersOf(rule, res) {
  const out = new Set();
  const ids = res.touched.get(rule.set && rule.set.variant);
  if (!ids) return out;
  const add = (nodeId) => {
    const n = res.nodes.get(nodeId);
    if (n && n.layer) out.add(n.layer);
  };
  for (const id of ids) {
    const n = res.nodes.get(id);
    if (n) {
      add(id);
      if (!n.layer) {
        for (const e of res.edges) {
          if (e.from !== id && e.to !== id) continue;
          add(e.from === id ? e.to : e.from);
          if (e.key) out.add(KEY_LAYER);
        }
      }
    } else {
      const e = res.edges.find((x) => x.id === id);
      if (e) {
        add(e.from);
        add(e.to);
      }
    }
  }
  return out;
}

// What one layer looks like for these answers: the nodes that belong to it, whether any of them
// is built differently from the base picture, and whether the layer has anything in it.
export function layerState(res, layerId) {
  const mine = [...res.nodes.values()].filter((n) => n.visible && n.layer === layerId);
  const keyed = res.edges.filter((e) => e.key).length;
  return {
    nodes: mine,
    differs: mine.some((n) => n.name !== n.base.name),
    extra: mine.some((n) => n.base.hidden),
    empty: layerId === KEY_LAYER && keyed === 0,
    gap: mine.some((n) => n.gap),
    sig: JSON.stringify([mine.map((n) => [n.id, n.name, n.sub, n.at]), layerId === KEY_LAYER ? keyed > 0 : 0]),
  };
}

// The request leaves the agent and travels along these edges: the agent's own asking, then what
// the node it asks sends on to the places a variant has put in the picture.
export function requestPath(res, agentId = 'agent') {
  const first = res.edges.filter((e) => e.from === agentId && !e.ours);
  const hubs = new Set(first.filter((e) => e.status !== 'blocked').map((e) => e.to));
  const onward = res.edges.filter((e) => hubs.has(e.from) && res.nodes.get(e.to)?.kind === 'chip' && res.nodes.get(e.to)?.base.hidden);
  return new Set([...first, ...onward].map((e) => e.id));
}

// The layer at which a request with nowhere to go is refused, if these answers leave no way out.
export function stopLayer(res) {
  const path = requestPath(res);
  const onward = res.edges.filter((e) => path.has(e.id) && res.nodes.get(e.to)?.kind === 'chip');
  if (!onward.length || onward.some((e) => e.status !== 'blocked')) return null;
  return res.nodes.get(onward[0].from)?.layer || null;
}

// What changed in the picture between two sets of answers, in the words of concept B's list:
// new, gone, moved, now reads (a new name), rebuilt (a new technical name), path now reads.
export function diff(prev, next, layerIds) {
  const out = { layers: new Set(), items: [], appeared: [], gone: [], changed: [], edges: new Set(), rulesNew: [], rulesGone: [], any: false, before: prev ? prev.nodes : new Map() };
  if (!prev) return out;
  for (const [id, n] of next.nodes) {
    const p = prev.nodes.get(id);
    if (n.visible && !p.visible) {
      out.appeared.push(id);
      out.items.push({ type: 'new', id });
    } else if (!n.visible && p.visible) {
      out.gone.push(id);
      out.items.push({ type: 'gone', id });
    } else if (n.visible) {
      const moved = String(n.at) !== String(p.at);
      if (moved) out.items.push({ type: 'moved', id });
      if (n.name !== p.name) out.items.push({ type: 'renamed', id });
      else if (n.sub !== p.sub) out.items.push({ type: 'rebuilt', id });
      if (moved || n.name !== p.name || n.sub !== p.sub) out.changed.push(id);
    }
  }
  for (const id of layerIds) if (layerState(prev, id).sig !== layerState(next, id).sig) out.layers.add(id);
  const before = new Map(prev.edges.map((e) => [e.id, e]));
  for (const e of next.edges) {
    const p = before.get(e.id);
    if (!p || p.label !== e.label) out.edges.add(e.id);
    if (p && p.label !== e.label) out.items.push({ type: 'relabel', id: e.id });
  }
  const was = new Set(prev.on.map((r) => r.id));
  const now = new Set(next.on.map((r) => r.id));
  out.rulesNew = next.on.filter((r) => !was.has(r.id));
  out.rulesGone = prev.on.filter((r) => !now.has(r.id));
  out.any = out.layers.size + out.items.length > 0;
  return out;
}
