// E2E 공용: 저장소를 그대로 띄우는 작은 정적 서버 + 바깥 자료를 녹화본(fixtures)으로 바꿔 끼우는 길
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const FIX = join(ROOT, "tests", "e2e", "fixtures");
export const RAW = join(ROOT, "tests", "e2e", ".raw"); // 녹화 원본(저장소에 안 올림, .gitignore)
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };

export function serve() {
  const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = join(ROOT, p);
    if (!f.startsWith(ROOT) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" });
    res.end(readFileSync(f));
  }).listen(0);
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

// 실시간 자료 주소 → 녹화 키(?t= 같은 캐시 꼬리 뺌)
export const keyOf = (u) => { const x = new URL(u); x.searchParams.delete("t"); return x.host + x.pathname + (x.search || ""); };
const LIVE = /donsan-relay\.donsan\.workers\.dev|raw\.githubusercontent\.com|api\.github\.com/;
export const isLive = (u) => LIVE.test(new URL(u).host);
const fileOf = (k) => join(FIX, createHash("sha1").update(k).digest("hex").slice(0, 16) + ".json");

export function loadIndex(dir = FIX) {
  const p = join(dir, "index.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
}
export function saveFixture(index, k, status, body, dir = FIX) {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, fileOf(k).slice(FIX.length + 1));
  writeFileSync(f, body);
  index.files[k] = { status, file: f.slice(dir.length + 1) };
}

// 다시 틀기: 녹화된 주소는 녹화본, 그 밖의 바깥 요청(글꼴·이미지·방문 통계·GitHub API)은 막음(비어 있는 응답) → 매번 같은 화면
export async function replay(page, index) {
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (u.startsWith("http://127.0.0.1")) return route.continue();
    if (isLive(u)) {
      const hit = index.files[keyOf(u)];
      if (hit) return route.fulfill({ status: hit.status, contentType: "application/json", body: readFileSync(join(FIX, hit.file)) });
      return route.fulfill({ status: 404, body: "" });
    }
    if (/\.(webp|png|jpg|svg)(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>' });
    if (/\.css(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/css", body: "" });
    if (/\.js(\?|$)/.test(u)) return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
    return route.fulfill({ status: 404, body: "" });
  });
}
