// 제보받은 근무표를 근무표 모음(catalog.json)에 추가하기
//
// 먼저 미리 보기로 검토하고, 맞으면 같은 명령에 --yes 를 붙여 다시 실행해야 목록에 들어감.
//
// 1) 메일로 받은 제보 하나:
//   node catalog/add.js "<메일 속 공유 코드 또는 본문 전체>" --region "강원 춘천" --category "도로" [--name "바꿀 이름"] [--note "메모"]
//
// 2) 구글 설문지 응답 여러 개 한꺼번에 (응답 시트 → 파일 → 다운로드 → CSV):
//   node catalog/add.js --csv "다운로드한파일.csv" [--from 5] [--only 7]
//   열 제목에 '코드', '회사', '지역', '업종', '기준'이 들어 있으면 알아서 찾음.
//   --from 5 는 5번째 응답부터(이미 넣은 건 건너뛰기), --only 7 은 7번째 응답 하나만.
//
// 3) 이미 목록에 있는 근무표 보기:  node catalog/add.js --show "회사 이름"
//
// 미리 보기 옵션: --date 2027-01-05 (그 날부터 표시, 기본은 제보의 기준 날짜 또는 오늘) --days 21 (며칠 보일지, 기본 14)
// 같은 이름이 이미 있으면 무엇이 바뀌는지 보여 주고, --yes 면 새 내용으로 바꿈.
// 끝나면 catalog/catalog.json 을 웹에 올리면(예: GitHub Pages) 앱에 반영됨.
// 앱에 넣어 둘 목록도 같이 바꾸려면: copy catalog\catalog.json app\src\main\assets\catalog.json
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const FILE = path.join(__dirname, "catalog.json");
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf("--" + k); return i >= 0 ? args[i + 1] : undefined; };
const flag = (k) => args.includes("--" + k);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = ymd(new Date()); // 이 컴퓨터 날짜 (한국 시간)
const YES = flag("yes");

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

// ---------- 미리 보기 ----------

/** "2027-01-05", "2027. 1. 5.", "2027/1/5" → "2027-01-05" (못 읽으면 null) */
function parseDate(s) {
  const m = String(s || "").match(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d) ? null : ymd(d);
}
const dayNum = (s) => { const [y, m, d] = s.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const fromNum = (n) => { const d = new Date(n * 86400000); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
const WEEK = "일월화수목금토";

/** 앱과 같은 규칙: 조의 start 날짜에 cycle[0], 하루마다 다음 칸 (앞쪽 날짜도 거꾸로 반복) */
function teamOn(team, n) {
  if (!team.cycle || !team.cycle.length) return null;
  const k = n - dayNum(team.start), len = team.cycle.length;
  return team.cycle[((k % len) + len) % len];
}

/** 터미널에서 한글은 두 칸 */
const width = (s) => [...s].reduce((w, ch) => w + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 2 : 1), 0);
const pad = (s, w) => s + " ".repeat(Math.max(0, w - width(s)));
const cut = (s, w) => { let o = ""; for (const ch of s) { if (width(o + ch) > w) break; o += ch; } return o; };

function typeLabel(co, id) {
  const t = co.types.find((x) => x.id === id);
  if (!t) return "?";
  return cut((t.label || t.name || "?").trim(), 4);
}

/** 검토할 때 볼 만한 점 (틀렸다는 뜻은 아님) */
function warnings(co, name) {
  const w = [];
  const ids = new Set(co.types.map((t) => t.id));
  co.teams.forEach((t) => {
    if (!t.cycle || !t.cycle.length) w.push(`'${t.name}' 조에 근무 패턴이 없어요`);
    else if (t.cycle.some((id) => !ids.has(id))) w.push(`'${t.name}' 조 패턴에 없는 근무 종류가 있어요 (표에 ? 로 보임)`);
    if (!parseDate(t.start)) w.push(`'${t.name}' 조의 시작 날짜를 읽을 수 없어요: ${t.start}`);
  });
  const lens = [...new Set(co.teams.map((t) => (t.cycle || []).length))];
  if (lens.length > 1) w.push(`조마다 주기 길이가 달라요 (${lens.join(", ")}일) — 보통은 같아요`);
  // 같은 날 같은 근무를 하는 조가 늘 겹치는지 (한 조를 두 번 넣었거나 시작일이 같은 경우)
  const n0 = dayNum(today), L = Math.max(...co.teams.map((t) => (t.cycle || []).length), 1);
  for (let i = 0; i < co.teams.length; i++) for (let j = i + 1; j < co.teams.length; j++) {
    const a = co.teams[i], b = co.teams[j];
    let same = true;
    for (let k = 0; k < L * 2 && same; k++) same = teamOn(a, n0 + k) === teamOn(b, n0 + k);
    if (same) w.push(`'${a.name}' 조와 '${b.name}' 조의 근무가 매일 똑같아요 — 시작 날짜가 잘못됐을 수 있어요`);
  }
  // 이름이나 메모에 개인정보처럼 보이는 것
  const text = [name, ...co.teams.map((t) => t.name), ...co.types.map((t) => t.name)].join(" ");
  if (/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/.test(text)) w.push("전화번호처럼 보이는 글자가 있어요 — 빼고 넣으세요");
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) w.push("이메일 주소가 들어 있어요 — 빼고 넣으세요");
  if (/[가-힣]{2,4}\s?(님|씨|주임|대리|과장|팀장|반장|조장)/.test(text)) w.push("사람 이름·직함처럼 보이는 글자가 있어요 — 확인하세요");
  return w;
}

function preview(entry, startDate) {
  const days = Math.min(Math.max(parseInt(opt("days") || "14", 10) || 14, 1), 42);
  const n0 = dayNum(startDate);
  const out = [];
  out.push("─".repeat(60));
  out.push(`회사·부서: ${entry.name || "(이름 없음)"}`);
  out.push(`지역: ${entry.region || "-"}   업종: ${entry.category || "-"}${entry.note ? `   메모: ${entry.note}` : ""}`);
  out.push("근무 종류: " + entry.types.map((t) => `${t.name}${t.label && t.label !== t.name ? `(${t.label})` : ""}` +
    (t.start || t.end ? ` ${t.start || "?"}~${t.end || "?"}` : "")).join(" · "));
  entry.teams.forEach((t) => out.push(`  ${pad(t.name, 8)} 시작 ${t.start}  ${(t.cycle || []).length}일 주기: ` +
    (t.cycle || []).map((id) => typeLabel(entry, id)).join(" ")));
  // 날짜 × 조 표
  const nameW = Math.min(Math.max(...entry.teams.map((t) => width(t.name)), 4), 10);
  const cellW = Math.max(5, ...entry.types.map((t) => width(typeLabel(entry, t.id)))); // 날짜 "12/31"이 5칸
  out.push("");
  out.push(`${startDate}부터 ${days}일 (이 회사 실제 근무표와 비교해 보세요)`);
  for (let s = 0; s < days; s += 14) {
    const nums = Array.from({ length: Math.min(14, days - s) }, (_, i) => n0 + s + i);
    out.push(pad("", nameW) + " " + nums.map((n) => pad(`${fromNum(n).getMonth() + 1}/${fromNum(n).getDate()}`, cellW)).join(" "));
    out.push(pad("", nameW) + " " + nums.map((n) => pad(WEEK[fromNum(n).getDay()], cellW)).join(" "));
    entry.teams.forEach((t) => out.push(pad(cut(t.name, nameW), nameW) + " " +
      nums.map((n) => { const id = teamOn(t, n); return pad(id == null ? "-" : typeLabel(entry, id), cellW); }).join(" ")));
    if (s + 14 < days) out.push("");
  }
  const w = warnings(entry, entry.name);
  if (w.length) { out.push(""); w.forEach((x) => out.push("⚠ " + x)); }
  console.log(out.join("\n"));
}

/** 이미 있는 근무표와 비교해 바뀌는 점 */
function diff(old, neu) {
  const d = [];
  const key = (t) => `${t.start} ${(t.cycle || []).join(",")}`;
  [["region", "지역"], ["category", "업종"], ["note", "메모"]].forEach(([k, label]) => {
    if ((old[k] || "") !== (neu[k] || "")) d.push(`${label}: "${old[k] || ""}" → "${neu[k] || ""}"`);
  });
  const typeStr = (co) => co.types.map((t) => `${t.id}=${t.name}/${t.label || ""}/${t.start || ""}~${t.end || ""}`).join(" ");
  if (typeStr(old) !== typeStr(neu)) d.push(`근무 종류: ${old.types.map((t) => t.name).join("·")} → ${neu.types.map((t) => t.name).join("·")} (이름·시간 등이 바뀜)`);
  const on = new Map(old.teams.map((t) => [t.name, t])), nn = new Map(neu.teams.map((t) => [t.name, t]));
  nn.forEach((t, n) => { if (!on.has(n)) d.push(`조 추가: ${n}`); else if (key(on.get(n)) !== key(t)) d.push(`조 바뀜: ${n} (시작일 또는 패턴)`); });
  on.forEach((_, n) => { if (!nn.has(n)) d.push(`조 빠짐: ${n}`); });
  return d;
}

// ---------- 실행 ----------

const cat = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : { updated: today, companies: [] };
let changed = 0;

function put(entry, baseDate) {
  const i = cat.companies.findIndex((c) => c.name === entry.name);
  preview(entry, opt("date") ? (parseDate(opt("date")) || today) : (baseDate || today));
  if (i >= 0) {
    const d = diff(cat.companies[i], entry);
    console.log(d.length ? "\n이미 같은 이름이 있어요. 바뀌는 점:\n" + d.map((x) => "  · " + x).join("\n")
      : "\n이미 같은 이름으로 똑같은 근무표가 있어요 (바뀌는 점 없음).");
  }
  if (!YES) return;
  if (i >= 0) cat.companies[i] = entry; else cat.companies.push(entry);
  changed++;
  console.log(`→ ${i >= 0 ? "바꿈" : "추가"}: ${entry.name}`);
}
const entryOf = (co, o) => ({
  name: o.name || co.name, region: o.region || "", category: o.category || "", note: o.note || "",
  updated: today, types: co.types, teams: co.teams,
});

if (opt("show")) {
  const q = opt("show").replace(/\s/g, "");
  const hits = cat.companies.filter((c) => c.name.replace(/\s/g, "").includes(q));
  if (!hits.length) { console.error(`'${opt("show")}'이 들어간 근무표가 목록에 없어요. 목록에 모두 ${cat.companies.length}개`); process.exit(1); }
  hits.forEach((c) => preview(c, opt("date") ? (parseDate(opt("date")) || today) : today));
  process.exit(0);
} else if (opt("csv")) {
  const rows = parseCsv(fs.readFileSync(opt("csv"), "utf8"));
  const head = rows.shift().map((h) => h.trim());
  const col = (...keys) => head.findIndex((h) => keys.some((k) => h.includes(k)));
  const cCode = col("코드"), cName = col("회사", "부서"), cRegion = col("지역"), cCat = col("업종"), cDate = col("기준");
  if (cCode < 0) { console.error("'코드'가 들어간 열을 찾지 못했어요. 열 제목: " + head.join(", ")); process.exit(1); }
  const from = Math.max(1, parseInt(opt("only") || opt("from") || "1", 10));
  const list = opt("only") ? rows.slice(from - 1, from) : rows.slice(from - 1);
  let ok = 0, bad = 0;
  list.forEach((r, k) => {
    const co = decode(r[cCode]);
    console.log(`\n[${from + k}번째 응답]`);
    if (!co) { bad++; console.log("건너뜀: 공유 코드를 읽을 수 없음"); return; }
    const base = cDate >= 0 ? r[cDate].trim() : "";
    put(entryOf(co, {
      name: cName >= 0 ? r[cName].trim() : "", region: cRegion >= 0 ? r[cRegion].trim() : "",
      category: cCat >= 0 ? r[cCat].trim() : "", note: base ? `${base} 기준 제보` : "",
    }), parseDate(base));
    ok++;
  });
  console.log(`\n응답 ${list.length}개 중 ${ok}개 읽음, ${bad}개 건너뜀`);
} else {
  const text = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
  if (!text) { console.error("공유 코드나 --csv 파일을 넣어 주세요. 사용법은 파일 맨 위를 보세요."); process.exit(1); }
  const co = decode(text);
  if (!co) { console.error("교대온 공유 코드를 찾지 못했거나 근무표가 비어 있어요."); process.exit(1); }
  put(entryOf(co, { name: opt("name"), region: opt("region"), category: opt("category"), note: opt("note") }), parseDate(opt("note")));
}

if (!YES) {
  console.log("\n미리 보기만 했어요 (목록은 그대로). 위 표가 실제 근무표와 맞으면 같은 명령 끝에 --yes 를 붙여 다시 실행하세요.");
} else if (changed) {
  cat.updated = today;
  fs.writeFileSync(FILE, JSON.stringify(cat, null, 1) + "\n");
  console.log(`\n저장했어요. 목록에 모두 ${cat.companies.length}개`);
}
