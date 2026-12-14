// The fixed rules of guide/lessons/parts/situation.json, applied to one set of answers.
// The logic follows the file's own `reading` field and tools/check-situation.mjs:
//   - a rule fires when one of its `when` alternatives matches and none of its `unless` ones do
//   - every fired rule's variant is applied to the base picture, in rule order
//   - a hidden node is drawn only when a variant shows it; an edge is drawn when both ends are
//   - a rule's verdict replaces the threat map's verdict for one risk
// Nothing here knows a question, a node or a layer by name, except KEY_LAYER below.

// The lesson part that an edge marked `key: true` draws on: the layer that holds the real keys.
export const KEY_LAYER = 'keys';

const alternatives = (c) => (c === undefined ? [] : Array.isArray(c) ? c : [c]);
const matches = (clause, a) =>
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

  return { answers: structuredClone(answers), on, variantIds, touched, nodes, edges: live, checklist: uniq('checklist'), policy: uniq('policy'), verdict };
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

// What changed in the picture between two sets of answers.
export function diff(prev, next, layerIds) {
  const out = { layers: new Set(), appeared: [], gone: [], changed: [], edges: new Set(), rulesNew: [], any: false, before: prev ? prev.nodes : new Map() };
  if (!prev) return out;
  for (const [id, n] of next.nodes) {
    const p = prev.nodes.get(id);
    if (n.visible && !p.visible) out.appeared.push(id);
    else if (!n.visible && p.visible) out.gone.push(id);
    else if (n.visible && (n.name !== p.name || n.sub !== p.sub || String(n.at) !== String(p.at))) out.changed.push(id);
  }
  for (const id of layerIds) if (layerState(prev, id).sig !== layerState(next, id).sig) out.layers.add(id);
  const before = new Map(prev.edges.map((e) => [e.id, e]));
  for (const e of next.edges) {
    const p = before.get(e.id);
    if (!p || p.label !== e.label) out.edges.add(e.id);
  }
  const was = new Set(prev.on.map((r) => r.id));
  out.rulesNew = next.on.filter((r) => !was.has(r.id));
  out.any = out.layers.size + out.appeared.length + out.gone.length + out.changed.length > 0;
  return out;
}
