/* 돈산 푸시 알림 보내기 (아이폰 앱 + 웹·안드로이드 앱 공용, 중계 서버 /v1/push/send)
 *  GitHub Actions 안에서만 됨: 워크플로에 `permissions: id-token: write` 가 있어야 함(그 토큰으로 서버가 '돈산 main 브랜치'인지 확인)
 *  node tools/push.mjs --topic brief --title "장전 1분시황" --body "오늘 돈은 로봇으로" --url "https://donsan.kr/?ref=push"  [--dry]
 *  topic: brief(1분시황) · alert(시장 급변) · event(주요 일정)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const arg = (k, d = "") => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] ?? d : d; };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function relayUrl() {
  try {
    const m = fs.readFileSync(path.join(ROOT, "data/relay-config.js"), "utf8").match(/DS_RELAY\s*=\s*"([^"]+)"/);
    if (m && m[1]) return m[1];
  } catch {}
  return "https://donsan-relay.donsan.workers.dev";
}

async function oidc() {
  const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, t = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!u || !t) throw new Error("GitHub Actions OIDC 토큰을 못 받음(워크플로에 permissions: id-token: write 필요)");
  const r = await fetch(`${u}&audience=donsan-relay`, { headers: { Authorization: `Bearer ${t}` } });
  if (!r.ok) throw new Error("OIDC " + r.status);
  return (await r.json()).value;
}

export async function sendPush({ topic, title, body = "", url = "https://donsan.kr/?ref=push", dry = false }) {
  const r = await fetch(relayUrl() + "/v1/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await oidc()}` },
    body: JSON.stringify({ topic, title, body, url, dry }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`push ${r.status} ${JSON.stringify(j)}`);
  return j;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const j = await sendPush({ topic: arg("topic"), title: arg("title"), body: arg("body"), url: arg("url") || undefined, dry: process.argv.includes("--dry") });
  console.log(JSON.stringify(j));
}
