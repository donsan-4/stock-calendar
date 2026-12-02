// 키움 REST API 접속 시험: GitHub 서버에서 키움에 접속이 되는지만 확인합니다.
// 시세 숫자는 출력하지 않고 성공 여부·응답 코드·받은 줄 수만 남깁니다. 주문 기능은 쓰지 않습니다.
// 필요: KIWOOM_APPKEY, KIWOOM_SECRETKEY (저장소 Secrets)
const HOST = 'https://api.kiwoom.com';
const { KIWOOM_APPKEY: appkey, KIWOOM_SECRETKEY: secretkey } = process.env;

const ip = await fetch('https://api.ipify.org').then(r => r.text()).catch(() => '확인 실패');
console.log(`이 실행 서버의 IP: ${ip} (키움에 허용 IP 등록이 필요하면 이 주소대가 바뀔 수 있음)`);

if (!appkey || !secretkey) {
  console.log('키움 키(Secrets)가 아직 없어 건너뜁니다.');
  process.exit(0);
}

async function post(path, apiId, body, token) {
  const headers = { 'content-type': 'application/json;charset=UTF-8' };
  if (apiId) headers['api-id'] = apiId;
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(HOST + path, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  let json = {};
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

// 1) 접근 토큰
const t = await post('/oauth2/token', null, { grant_type: 'client_credentials', appkey, secretkey });
console.log(`[토큰] HTTP ${t.status} · return_code=${t.json.return_code} · ${t.json.return_msg ?? ''}`);
if (!t.json.token) {
  console.log('토큰을 받지 못했습니다. 위 메시지(허용 IP·키 오류 등)를 확인하세요.');
  if (t.status !== 200) console.log(t.text.slice(0, 300).replace(appkey, '***').replace(secretkey, '***'));
  process.exit(1);
}
const token = t.json.token;

// 2) 일봉 1회 (삼성전자, 사용자 PC 스크립트가 쓰던 ka10081)
const d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replaceAll('-', '');
const c = await post('/api/dostk/chart', 'ka10081', { stk_cd: '005930', base_dt: d, upd_stkpric_tp: '1' }, token);
const rows = Object.values(c.json).find(Array.isArray)?.length ?? 0;
console.log(`[일봉 ka10081] HTTP ${c.status} · return_code=${c.json.return_code} · ${c.json.return_msg ?? ''} · ${rows}줄`);

// 3) 등락률 상위 (ka10027) — 매일 주도 종목 뽑을 때 쓸 후보
const r = await post('/api/dostk/rkinfo', 'ka10027', {
  mrkt_tp: '000', sort_tp: '1', trde_qty_cnd: '0000', stk_cnd: '0', crd_cnd: '0',
  updown_incls: '1', pric_cnd: '0', trde_prica_cnd: '0', stex_tp: '3',
}, token);
const rrows = Object.values(r.json).find(Array.isArray)?.length ?? 0;
console.log(`[등락률상위 ka10027] HTTP ${r.status} · return_code=${r.json.return_code} · ${r.json.return_msg ?? ''} · ${rrows}줄`);

// 토큰 폐기
await post('/oauth2/revoke', null, { appkey, secretkey, token }).catch(() => {});
console.log(c.json.return_code === 0 ? '결론: GitHub에서 키움 접속 가능' : '결론: 접속은 됐지만 조회가 실패 — 메시지 확인 필요');
