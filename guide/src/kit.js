// Where the starter kit keeps the policy file for one set of answers (guide/kit/, made by
// tools/build-kit.mjs). The page's download link and the build both name files with this, so the
// link always points at the file that holds the text the page shows.
//
// A policy file is named by its parts beyond the ones every answer gets (the parts of a rule that
// always fires), without their "pb-" prefix, joined with "+": policies/provider-rules+registry.yaml.
// A part that only opens a top-level key (network_policies) is left out of the name.
// Pure functions: no DOM, so Node can load it too.

export const KIT_DIR = 'kit';

const always = (rule) => {
  const when = rule.when === undefined ? [] : [].concat(rule.when);
  return when.some((c) => c && !Object.keys(c).length) && !rule.unless;
};

// The policy parts every set of answers gets.
export const baseBlocks = (sit) => [...new Set(sit.rules.filter(always).flatMap((r) => (r.set && r.set.policy) || []))];

export function policyName(sit, ids) {
  const base = new Set(baseBlocks(sit));
  // a part that only opens a top-level key comes with the parts under it, so it does not name a file
  const opens = (id) => sit.policyBlocks && sit.policyBlocks[id] && sit.policyBlocks[id].opens;
  const rest = ids.filter((id) => !base.has(id) && !opens(id)).map((id) => id.replace(/^pb-/, ''));
  return `${rest.join('+') || 'base'}.yaml`;
}

// Relative to the page (guide/index.html).
export const policyPath = (sit, ids) => `${KIT_DIR}/policies/${policyName(sit, ids)}`;
