// 공휴일 자료(holidays.json) 새로 만들기 — 공공데이터포털 '한국천문연구원_특일 정보' API
//
// 사용법:  DATA_GO_KR_KEY="인증키(Decoding)" node update-holidays.js [시작연도] [끝연도]
//   연도를 안 주면 올해와 내년. 이미 있는 holidays.json 에 그 연도만 덮어씀 (다른 연도는 그대로).
//   GitHub Actions(.github/workflows/holidays.yml)가 매달 1일 자동으로 실행함.
//
// 결과 형식은 앱(Holidays.kt)이 읽는 모양과 같음:  { "2026": { "2026-01-01": ["1월1일"], ... }, ... }
// 안전장치: 한 해 공휴일이 10개 미만이거나 받기에 실패하면 파일을 바꾸지 않고 끝냄 (빈 자료로 덮어쓰지 않게)
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "holidays.json");
const API = "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo";

/** API 응답(JSON) → [{date: "2026-01-01", name: "1월1일"}] (쉬는 날만) */
function parseItems(json) {
  const items = json?.response?.body?.items;
  if (items === undefined) throw new Error("응답 형식이 다름: " + JSON.stringify(json).slice(0, 200));
  let list = items === "" || items == null ? [] : items.item;
  if (!list) list = [];
  if (!Array.isArray(list)) list = [list]; // 하나뿐이면 배열이 아니라 객체로 옴
  return list.filter((it) => String(it.isHoliday).toUpperCase() === "Y").map((it) => {
    const s = String(it.locdate);
    return { date: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`, name: String(it.dateName).trim() };
  });
}

// 다시 시도하기 전 기다리는 시간(초). 연결이 안 되거나 서버 오류(5xx)면 몇 분에 걸쳐 여러 번, 그 밖(인증키 오류 등)은 두 번만 더
const WAIT_NET = [5, 15, 30, 60, 120, 120], WAIT_ETC = [2, 4];

async function fetchMonth(key, year, month, sleep = (sec) => new Promise((r) => setTimeout(r, sec * 1000))) {
  const url = `${API}?ServiceKey=${encodeURIComponent(key)}&solYear=${year}&solMonth=${String(month).padStart(2, "0")}&numOfRows=50&_type=json`;
  for (let tried = 0; ; tried++) {
    let net = true; // 응답을 제대로 받기 전에 난 오류 = 연결 문제
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      net = res.status >= 500;
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      return parseItems(JSON.parse(text));
    } catch (e) {
      const why = e.message + (e.cause?.code ? ` (${e.cause.code})` : "");
      const wait = (net ? WAIT_NET : WAIT_ETC)[tried];
      if (wait === undefined) throw new Error(`${year}년 ${month}월, ${tried + 1}번 시도: ${why}`);
      console.log(`${year}년 ${month}월 받기 실패, ${wait}초 뒤 다시: ${why}`);
      await sleep(wait);
    }
  }
}

async function main() {
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) { console.error("DATA_GO_KR_KEY 환경변수에 공공데이터포털 인증키(Decoding)를 넣어 주세요."); process.exit(1); }
  const now = new Date().getFullYear();
  const from = parseInt(process.argv[2] || now, 10), to = parseInt(process.argv[3] || now + 1, 10);
  const all = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : {};
  for (let y = from; y <= to; y++) {
    const days = {};
    for (let m = 1; m <= 12; m++) {
      for (const { date, name } of await fetchMonth(key, y, m)) (days[date] ||= []).includes(name) || days[date].push(name);
    }
    const n = Object.keys(days).length;
    // 다음 해 자료는 아직 덜 나왔을 수 있음(음력 공휴일은 보통 전년도에 발표) → 너무 적으면 그 해는 건너뜀
    if (n < 10) { console.log(`${y}년: 공휴일 ${n}일뿐이라 건너뜀 (아직 발표 전일 수 있음)`); continue; }
    all[String(y)] = Object.fromEntries(Object.entries(days).sort());
    console.log(`${y}년: 공휴일 ${n}일`);
  }
  const sorted = Object.fromEntries(Object.entries(all).sort());
  const out = JSON.stringify(sorted);
  if (fs.existsSync(FILE) && fs.readFileSync(FILE, "utf8") === out) { console.log("바뀐 내용 없음"); return; }
  fs.writeFileSync(FILE, out);
  console.log("holidays.json 저장");
}

if (require.main === module) main().catch((e) => { console.error("실패:", e.message); process.exit(1); });
module.exports = { parseItems, fetchMonth };
