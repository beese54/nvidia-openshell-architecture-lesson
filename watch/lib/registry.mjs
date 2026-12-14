// The digest a registry serves for an image reference "registry/repository:tag", looked up
// read-only and anonymously with the standard registry HTTP API: an anonymous pull token from the
// registry's token endpoint, then a HEAD of the manifest with the manifest media types in Accept
// (a GET, hashed here, only if the HEAD names no digest). Only registries listed in
// watch/commands.json (requests.registries) are asked, through watch/lib/feeds.mjs, which logs every
// request. Anything that does not end in a digest answers "unknown", never a digest.

import { createHash } from 'node:crypto';

const COMPONENT = '[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*';
export const IMAGE_REF = new RegExp(`^([a-z0-9-]+(?:\\.[a-z0-9-]+)+)/(${COMPONENT}(?:/${COMPONENT}){0,4}):([A-Za-z0-9_][A-Za-z0-9_.-]{0,127})$`);
export const DIGEST = /^sha256:[0-9a-f]{64}$/;
export const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
];

export function parseImageRef(ref) {
  const m = IMAGE_REF.exec(String(ref ?? ''));
  return m && m[0].length <= 300 ? { registry: m[1], repo: m[2], tag: m[3] } : null;
}

// -> { ok: true, answer: 'found', ref, registry, repo, tag, digest, how, asked }
//  | { ok: false, answer: 'refused' | 'unknown', why, asked }
export async function lookupDigest(ref, feeds) {
  const asked = [];
  const no = (answer, why) => ({ ok: false, answer, why, ref: String(ref ?? '').slice(0, 300), asked });
  const p = parseImageRef(ref);
  if (!p) return no('unknown', 'not an image reference of the form registry/repository:tag');
  const reg = feeds.registries?.[p.registry];
  if (!reg) return no('refused', `${p.registry} is not on the registry allow-list in watch/commands.json`);

  const tokenUrl = `${reg.token}?${reg.service ? `service=${reg.service}&` : ''}scope=repository:${p.repo}:pull`;
  const t = await feeds.registry('GET', tokenUrl);
  asked.push({ name: `${p.registry} anonymous pull token`, method: 'GET', url: tokenUrl, answered: t.ok });
  if (!t.ok) return no('unknown', `the token endpoint did not give a token (${t.why})`);
  const token = t.json?.token || t.json?.access_token;
  if (typeof token !== 'string' || !token || token.length > 16384 || /\s/.test(token)) return no('unknown', 'the token endpoint answered without a token');

  const url = `https://${p.registry}/v2/${p.repo}/manifests/${p.tag}`;
  const opts = { bearer: token, accept: MANIFEST_TYPES.join(', ') };
  const h = await feeds.registry('HEAD', url, opts);
  asked.push({ name: `${p.registry} manifest (HEAD)`, method: 'HEAD', url, answered: h.ok });
  if (!h.ok) return no('unknown', h.status === 404 ? 'the registry does not serve that tag (HTTP 404)' : `the manifest request did not answer (${h.why})`);
  if (DIGEST.test(String(h.digest || ''))) return { ok: true, answer: 'found', ref: `${p.registry}/${p.repo}:${p.tag}`, ...p, digest: h.digest, how: 'Docker-Content-Digest of a HEAD of the manifest', asked };

  // No digest header: fetch the manifest and hash the bytes as served.
  const g = await feeds.registry('GET', url, opts);
  asked.push({ name: `${p.registry} manifest (GET)`, method: 'GET', url, answered: g.ok });
  if (!g.ok) return no('unknown', g.status === 404 ? 'the registry does not serve that tag (HTTP 404)' : `the manifest request did not answer (${g.why})`);
  if (!g.text) return no('unknown', 'the registry sent an empty manifest');
  const computed = `sha256:${createHash('sha256').update(Buffer.from(g.text, 'utf8')).digest('hex')}`;
  if (g.digest && g.digest !== computed) return no('unknown', 'the digest the registry names and the hash of the manifest it sent differ');
  return { ok: true, answer: 'found', ref: `${p.registry}/${p.repo}:${p.tag}`, ...p, digest: computed, how: 'SHA-256 of the manifest as served (GET)', asked };
}
