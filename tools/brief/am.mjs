// 오전장 시황글(스레드 SNS용) 앱 화면 찍기 — run.mjs 가 incoming/<날짜>-am.json 을 받으면 부름 (12-16 사용자 "그걸 우리 앱화면 붙여서 글쓰게")
//  donsan.kr 을 폰 크기로 열어 ① 1분시황 탭 '1초 종목압축'(오전 거래대금 상위) ② 주도테마 탭 '실시간 주도테마'를 찍어 jpg 로 저장.
//  방문 통계(GoatCounter)는 막고 찍음. 못 찍은 칸은 건너뜀(글은 그대로 보냄).
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const SHOTS = [
  { tab: "brief", sel: "#flow", name: "1-종목압축" },
  { tab: "leaders", sel: "#rdLive", name: "2-실시간주도테마" },
];

export async function shootAm(dir, url = process.env.AM_URL || "https://donsan.kr/?note=kr") {
  const { chromium } = require("playwright");
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const out = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "ko-KR", timezoneId: "Asia/Seoul", colorScheme: "light" });
    await ctx.route(/goatcounter|gc\.zgo\.at/, (r) => r.abort());
    await ctx.addInitScript(() => { try { localStorage.setItem("sc:theme", "\"light\""); } catch {} });
    const pg = await ctx.newPage();
    await pg.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(() => {});
    await pg.waitForTimeout(2500); // 시작 화면(1.1초) 지나가게
    for (const s of SHOTS) {
      try {
        await pg.click(`#tabbar [data-tab="${s.tab}"]`, { timeout: 10000 });
        const el = pg.locator(s.sel).first();
        await el.waitFor({ state: "visible", timeout: 25000 });
        await pg.waitForTimeout(3000); // 실시간 자료 그려질 시간
        await el.scrollIntoViewIfNeeded();
        const box = await el.boundingBox();
        if (!box || box.height < 40) throw new Error("칸이 비어 있음");
        const f = path.join(dir, `${s.name}.jpg`);
        await el.screenshot({ path: f, type: "jpeg", quality: 85 });
        // 너무 길면 위쪽 1,500px(폰 화면 1.6장, 2배율이라 3,000픽셀)만
        if (box.height > 1500) { const t = f.replace(/\.jpg$/, "-full.jpg"); fs.renameSync(f, t); execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", t, "-vf", "crop=iw:3000:0:0", "-q:v", "3", f]); fs.rmSync(t); }
        out.push(f);
      } catch (e) { console.log("화면 찍기 실패", s.name, e.message); }
    }
  } finally { await b.close(); }
  return out;
}
