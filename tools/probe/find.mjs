import { parseRss } from "../tgnews.mjs";
const tg = await (await fetch("https://raw.githubusercontent.com/donsan-4/stock-calendar/disclosure-data/tgnews.json")).json();
const c = new Map(); for (const x of [...(tg.items||[]), ...(tg.prev||[]), ...(tg.hist||[])]) { if (x.rss) continue; const h = new URL(x.url).host; const e = c.get(h) || c.set(h, { n: 0, src: x.src }).get(h); e.n++; }
const hosts = [...c].sort((a, b) => b[1].n - a[1].n).slice(0, 170); const tot = [...c.values()].reduce((a, b) => a + b.n, 0);
console.log("전체 기사", tot, "호스트", c.size, "상위170 합", hosts.reduce((a, b) => a + b[1].n, 0));
const P = ["/rss/allArticle.xml", "/rss/S1N1.xml", "/rss", "/feed", "/rss.xml"];
const one = async ([h, e]) => { for (const p of P) { try { const r = await fetch(`https://${h}${p}`, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) }); if (!r.ok) continue; const it = parseRss(await r.text()); if (it.length > 5) { const m = Math.round((Date.now() - Math.max(...it.map((i) => i.t))) / 60e3), o = Math.round((Date.now() - Math.min(...it.map((i) => i.t))) / 60e3); return `OK ${e.n} ${e.src} https://${h}${p} ${it.length}건 최신${m}분 옛${o}분`; } } catch {} } return `-- ${e.n} ${e.src} ${h}`; };
const out = []; for (let i = 0; i < hosts.length; i += 40) out.push(...await Promise.all(hosts.slice(i, i + 40).map(one)));
console.log(out.join("\n"));
