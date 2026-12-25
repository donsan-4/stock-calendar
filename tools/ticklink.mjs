// 순간 돈쏠림(tick.html) 여는 링크를 사장님 개인 텔레그램으로 다시 보내기. 열쇠 식은 relay/src/tick.js linkKey 와 같음
// 로그가 공개라 열쇠, 링크, 봇 주소는 절대 찍지 않음(오류 글에도 주소가 섞일 수 있어 종류만 찍음)
import { createHmac } from "node:crypto";
import { pathToFileURL } from "node:url";

export const linkKey = (token, what) => createHmac("sha256", token).update(`donsan-tick-${what}-v1`).digest("hex");
// 같은 봇이 공개 텔방에도 글을 씀 → 개인 채팅(양수 숫자)만
export const isPersonal = (chat) => /^[1-9]\d{4,14}$/.test(chat);

async function main() {
  const env = (k) => (process.env[k] || "").replace(/[\r\n\t "]/g, "");
  const token = env("DATA_TOKEN"), bot = env("TELEGRAM_BOT_TOKEN"), chat = env("ALERT_CHAT");
  if (!token || !bot || !isPersonal(chat)) throw new Error("설정이 없거나 개인 채팅이 아님");
  const key = linkKey(token, "view");
  const r = await fetch("https://donsan-relay.donsan.workers.dev/v1/tick/days", { headers: { Authorization: `Bearer ${key}`, Origin: "https://donsan.kr" } });
  if (!r.ok) throw new Error(`열쇠가 안 맞음 HTTP ${r.status}`);
  console.log("열쇠로 화면 자료가 열림");
  const tg = async (m, body) => (await fetch(`https://api.telegram.org/bot${bot}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
  const c = await tg("getChat", { chat_id: chat });
  if (!c.ok || c.result.type !== "private") throw new Error("개인 채팅 확인 실패");
  const s = await tg("sendMessage", {
    chat_id: chat, disable_web_page_preview: true,
    text: `순간 돈쏠림 화면 링크예요. 한 번 열면 그 브라우저에서는 계속 열려요.\n혼자만 보는 화면이라 다른 사람에게 주지 마세요.\n\nhttps://donsan.kr/tick.html#k=${key}`,
  });
  if (!s.ok) throw new Error(`텔레그램 보내기 실패 ${s.error_code}`);
  console.log("개인 텔레그램으로 보냄");
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main().catch((e) => { console.log("실패:", e.cause ? "연결 오류" : e.message); process.exit(1); });
