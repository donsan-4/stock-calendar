// 일회성 채점 시험(12-12): 기사×종목 진입가·진입 뒤 고가·종가·대금 받기 (한투). main과 무관
import fs from "node:fs";
import { createHash, createDecipheriv } from "node:crypto";
const HOST = "https://openapi.koreainvestment.com:9443";
const KEY = process.env.KIS_APP_KEY, SECRET = process.env.KIS_APP_SECRET;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => { const n = parseFloat(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
let TOKEN = null;
try {
  const b = fs.readFileSync(".kis/token.bin"), ck = createHash("sha256").update("kis-token:" + SECRET).digest();
  const d = createDecipheriv("aes-256-gcm", ck, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  const j = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
  if (j.exp > Date.now() + 1800e3) TOKEN = j.token;
} catch (e) { console.log("캐시 토큰 없음", e.message); }
if (!TOKEN) {
  const r = await fetch(`${HOST}/oauth2/tokenP`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grant_type: "client_credentials", appkey: KEY, appsecret: SECRET }) });
  TOKEN = (await r.json()).access_token; console.log("새 토큰", !!TOKEN);
} else console.log("캐시 토큰 사용");
let nextAt = 0;
async function get(path, trId, params) {
  for (let i = 0; i < 5; i++) {
    const w = Math.max(0, nextAt - Date.now()); nextAt = Math.max(Date.now(), nextAt) + 70; await sleep(w || 1);
    try {
      const r = await fetch(`${HOST}${path}?${new URLSearchParams(params)}`, { headers: { "content-type": "application/json; charset=utf-8", authorization: `Bearer ${TOKEN}`, appkey: KEY, appsecret: SECRET, tr_id: trId, custtype: "P" } });
      const j = await r.json().catch(() => ({}));
      if (j.rt_cd === "0") return j;
      if (/EGW00201|초당/.test(j.msg1 || "") || r.status >= 500) { await sleep(1000); continue; }
      throw new Error(`${trId} ${j.msg_cd} ${j.msg1}`);
    } catch (e) { if (i === 4) throw e; await sleep(800); }
  }
}
async function pool(xs, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length) { const x = xs[i++]; try { await fn(x); } catch (e) { console.log("실패", x, e.message); } } })); }
const items = JSON.parse(fs.readFileSync("scoretest/items.json", "utf8"));
const old = JSON.parse(fs.readFileSync("scoretest/out/prices.json", "utf8"));
const out = { daily: old.daily, minute: {}, index: old.index };
const codes = [];
await pool(codes, 4, async (code) => {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-itemchartprice", "FHKST03010100", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code, FID_INPUT_DATE_1: "20261110", FID_INPUT_DATE_2: "20261211", FID_PERIOD_DIV_CODE: "D", FID_ORG_ADJ_PRC: "0" });
  out.daily[code] = (j.output2 || []).filter((r) => r.stck_bsop_date && num(r.stck_clpr) > 0).map((r) => [r.stck_bsop_date, num(r.stck_oprc), num(r.stck_hgpr), num(r.stck_lwpr), num(r.stck_clpr), Math.round(num(r.acml_tr_pbmn) / 1e8)]);
});
console.log("일봉", Object.keys(out.daily).length);
for (const [nm, iscd] of []) {
  const j = await get("/uapi/domestic-stock/v1/quotations/inquire-daily-indexchartprice", "FHKUP03500100", { FID_COND_MRKT_DIV_CODE: "U", FID_INPUT_ISCD: iscd, FID_INPUT_DATE_1: "20261110", FID_INPUT_DATE_2: "20261211", FID_PERIOD_DIV_CODE: "D" });
  out.index[nm] = (j.output2 || []).map((r) => [r.stck_bsop_date, num(r.bstp_nmix_oprc), num(r.bstp_nmix_hgpr), num(r.bstp_nmix_lwpr), num(r.bstp_nmix_prpr)]);
}
// 장중 기사: 종목·날짜별 가장 이른 진입 시각까지 1분봉
const need = {};
for (const i of items) { const hm = i.mode === "intra" ? i.hm : "09:00"; const k = i.code + "|" + i.d0; need[k] = need[k] && need[k] < hm ? need[k] : hm; }
await pool(Object.keys(need), 4, async (k) => {
  const [code, d0] = k.split("|"), d8 = d0.replace(/-/g, ""), first = need[k].replace(":", "") + "00";
  const bars = new Map(); let hour = "153000";
  for (let g = 0; g < 5; g++) {
    const j = await get("/uapi/domestic-stock/v1/quotations/inquire-time-dailychartprice", "FHKST03010230", { FID_COND_MRKT_DIV_CODE: "J", FID_INPUT_ISCD: code, FID_INPUT_HOUR_1: hour, FID_INPUT_DATE_1: d8, FID_PW_DATA_INCU_YN: "N", FID_FAKE_TICK_INCU_YN: "" });
    const rows = (j.output2 || []).filter((r) => r.stck_bsop_date === d8);
    for (const r of rows) bars.set(r.stck_cntg_hour, [r.stck_cntg_hour, num(r.stck_oprc), num(r.stck_hgpr), num(r.stck_prpr), Math.round(num(r.acml_tr_pbmn) / 1e6)]);
    if (!rows.length) break;
    const earliest = rows.map((r) => r.stck_cntg_hour).sort()[0];
    if (earliest <= first || earliest <= "090100") break;
    const t = +earliest.slice(0, 2) * 60 + +earliest.slice(2, 4) - 1;
    hour = String(Math.floor(t / 60)).padStart(2, "0") + String(t % 60).padStart(2, "0") + "00";
  }
  out.minute[k] = [...bars.values()].sort((a, b) => a[0].localeCompare(b[0]));
});
console.log("분봉", Object.keys(out.minute).length, "/", Object.keys(need).length);
fs.writeFileSync("scoretest/out/prices.json", JSON.stringify(out));
