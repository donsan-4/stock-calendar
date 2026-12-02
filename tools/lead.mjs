// 기사 원문 서두 가져오기: 기사 페이지의 og:description(대부분 언론사가 기사 첫 문장~두 문장을 넣음)
// → 없으면 meta description → 없으면 본문 첫 문단. 앞쪽 LEAD_CHARS 글자만 씀. 저장은 하지 않고 "검색어가 있나"만 판단.
export const LEAD_CHARS = 200;
const UA = "Mozilla/5.0 (compatible; donsan-trend/1.0)";
const ent = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
function decode(buf, ctype) {
  let cs = (/charset=([\w-]+)/i.exec(ctype || "") || [])[1];
  if (!cs) { const head = new TextDecoder("latin1").decode(buf.slice(0, 4096)); cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [])[1]; }
  cs = (cs || "utf-8").toLowerCase();
  if (/^(ks_c_5601|ksc5601|cp949|x-windows-949)/.test(cs)) cs = "euc-kr";
  try { return new TextDecoder(cs).decode(buf); } catch { return new TextDecoder("utf-8").decode(buf); }
}
function meta(html, name) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, "i");
  const tag = re.exec(html)?.[0]; if (!tag) return "";
  return ent((/content=(["'])([\s\S]*?)\1/i.exec(tag) || [])[2] || "");
}
export async function fetchLead(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const buf = new Uint8Array(await res.arrayBuffer()).slice(0, 600_000);
  const html = decode(buf, res.headers.get("content-type"));
  let lead = meta(html, "og:description") || meta(html, "description") || meta(html, "twitter:description");
  if (lead.replace(/\s/g, "").length < 20) {
    const p = /<p[^>]*>([\s\S]{40,}?)<\/p>/i.exec(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ""));
    if (p) lead = ent(p[1].replace(/<[^>]+>/g, " "));
  }
  return lead.replace(/\s+/g, " ").trim().slice(0, LEAD_CHARS);
}
// 여러 기사를 동시에(최대 conc개) 확인. cache: key → [1(서두에 있음)/0(없음)/-1(못 가져옴), 확인 시각]
export async function checkLeads(items, has, cache, { conc = 12, budget = Infinity, now = Date.now() } = {}) {
  const todo = items.filter((x) => !(x.key in cache)).slice(0, budget);
  let i = 0, fail = 0;
  await Promise.all(Array.from({ length: conc }, async () => {
    while (i < todo.length) {
      const x = todo[i++];
      try { cache[x.key] = [has(await fetchLead(x.link)) ? 1 : 0, now]; } catch { cache[x.key] = [-1, now]; fail++; }
    }
  }));
  return { fetched: todo.length, fail };
}
