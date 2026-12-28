import { json, siteFor, fetchPage, extractChords } from "../_shared.js";

// Lê uma página de cifra permitida e devolve só acordes/tom/capo.
export async function onRequestGet({ request }) {
  const url = (new URL(request.url).searchParams.get("url") || "").slice(0, 2048);
  const site = siteFor(url);
  if (!site) return json({ error: "site fora da lista permitida" }, 400);
  try {
    const html = await fetchPage(url);
    const data = extractChords(html);
    if (!data.chords.length) return json({ error: "nenhum acorde encontrado na página" }, 422);
    return json({ site: site.site, url, ...data });
  } catch (e) {
    return json({ error: String(e && e.message || e) }, 502);
  }
}
