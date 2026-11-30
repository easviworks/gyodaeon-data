// 제보받은 근무표를 근무표 모음(catalog.json)에 추가하기
//
// 1) 메일로 받은 제보 하나:
//   node catalog/add.js "<메일 속 공유 코드 또는 본문 전체>" --region "강원 춘천" --category "도로" [--name "바꿀 이름"] [--note "메모"]
//
// 2) 구글 설문지 응답 여러 개 한꺼번에 (응답 시트 → 파일 → 다운로드 → CSV):
//   node catalog/add.js --csv "다운로드한파일.csv" [--from 5]
//   열 제목에 '코드', '회사', '지역', '업종', '기준'이 들어 있으면 알아서 찾음. --from 5 는 5번째 응답부터(이미 넣은 건 건너뛰기).
//
// 같은 이름이 이미 있으면 새 내용으로 바꿈. 끝나면 catalog/catalog.json 을 웹에 올리면(예: GitHub Pages) 앱에 반영됨.
// 앱에 넣어 둘 목록도 같이 바꾸려면: copy catalog\catalog.json app\src\main\assets\catalog.json
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const FILE = path.join(__dirname, "catalog.json");
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : undefined; };
const today = new Date().toISOString().slice(0, 10);

/** 공유 코드(앞뒤 다른 글자가 있어도 됨) → 근무표 JSON. 없거나 잘못되면 null */
function decode(text) {
  const m = String(text).match(/(?:교대온:|kyodae:\/\/import\?c=)([A-Za-z0-9_\-=]+)/);
  if (!m) return null;
  try {
    const co = JSON.parse(zlib.gunzipSync(Buffer.from(m[1].replace(/-/g, "+").replace(/_/g, "/"), "base64")).toString("utf8"));
    return Array.isArray(co.types) && Array.isArray(co.teams) && co.teams.length > 0 ? co : null;
  } catch { return null; }
}

/** 따옴표·줄바꿈이 들어간 칸도 읽는 CSV 읽기 */
function parseCsv(s) {
  const rows = []; let row = [], cell = "", q = false;
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1); // 구글 시트 CSV 맨 앞의 BOM 표시 지우기
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const cat = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { updated: today, companies: [] };
function put(entry) {
  const i = cat.companies.findIndex((c) => c.name === entry.name);
  if (i >= 0) cat.companies[i] = entry; else cat.companies.push(entry);
  console.log(`${i >= 0 ? "바꿈" : "추가"}: ${entry.name} (${entry.region || "지역 없음"} · ${entry.category || "업종 없음"} · 조 ${entry.teams.length}개)`);
}
const entryOf = (co, o) => ({
  name: o.name || co.name, region: o.region || "", category: o.category || "", note: o.note || "",
  updated: today, types: co.types, teams: co.teams,
});

if (opt("csv")) {
  const rows = parseCsv(fs.readFileSync(opt("csv"), "utf8"));
  const head = rows.shift().map((h) => h.trim());
  const col = (...keys) => head.findIndex((h) => keys.some((k) => h.includes(k)));
  const cCode = col("코드"), cName = col("회사", "부서"), cRegion = col("지역"), cCat = col("업종"), cDate = col("기준");
  if (cCode < 0) { console.error("'코드'가 들어간 열을 찾지 못했어요. 열 제목: " + head.join(", ")); process.exit(1); }
  const from = Math.max(1, parseInt(opt("from") || "1", 10));
  let ok = 0, bad = 0;
  rows.slice(from - 1).forEach((r, k) => {
    const co = decode(r[cCode]);
    if (!co) { bad++; console.log(`건너뜀: ${from + k}번째 응답 (공유 코드를 읽을 수 없음)`); return; }
    put(entryOf(co, {
      name: cName >= 0 ? r[cName].trim() : "", region: cRegion >= 0 ? r[cRegion].trim() : "",
      category: cCat >= 0 ? r[cCat].trim() : "", note: cDate >= 0 && r[cDate].trim() ? `${r[cDate].trim()} 기준 제보` : "",
    }));
    ok++;
  });
  console.log(`응답 ${rows.length - from + 1}개 중 ${ok}개 반영, ${bad}개 건너뜀`);
} else {
  const text = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
  if (!text) { console.error("공유 코드나 --csv 파일을 넣어 주세요. 사용법은 파일 맨 위를 보세요."); process.exit(1); }
  const co = decode(text);
  if (!co) { console.error("교대온 공유 코드를 찾지 못했거나 근무표가 비어 있어요."); process.exit(1); }
  put(entryOf(co, { name: opt("name"), region: opt("region"), category: opt("category"), note: opt("note") }));
}

cat.updated = today;
fs.writeFileSync(FILE, JSON.stringify(cat, null, 1));
console.log(`목록에 모두 ${cat.companies.length}개`);
