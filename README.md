# 교대온 공개 자료 저장소

이 `catalog/` 폴더 내용을 **GitHub 공개 저장소 하나**에 그대로 올리면, 앱이 여기서 자료를 받아 갑니다.
(앱 코드 저장소와는 따로 만드세요. 이 저장소에는 공개해도 되는 자료만 있습니다.)

| 파일 | 내용 | 앱 설정 (`app/src/main/java/kr/shiftcal/app/`) |
|---|---|---|
| `holidays.json` | 공휴일 (하루 네 번 자동 확인) | `Holidays.kt`의 `OWN_URL` |
| `catalog.json` | 회사별 근무표 모음 | `Catalog.kt`의 `URL_SRC` |
| `update-holidays.js` | 공휴일 받는 스크립트 | |
| `.github/workflows/holidays.yml` | 하루 네 번 자동 실행 설정 | |
| `holidays-checked.txt` | 공휴일을 마지막으로 제대로 받은 날 (자동으로 적힘, 일주일에 한 번쯤) | |
| `add.js`, `GOOGLE_FORM.md` | 근무표 제보 넣는 도구와 설문지 안내 | |

## 1. 저장소 만들기 (처음 한 번)
1. github.com → **New repository** → 이름 예: `gyodaeon-data` → **Public** → Create
2. **Add file → Upload files**로 이 폴더의 파일을 모두 올리기
   - `.github` 폴더가 안 보이면(숨김 폴더) 탐색기에서 "숨긴 항목" 보기를 켜고 올리기
3. **Settings → Pages** → Source: `Deploy from a branch`, Branch: `main` / `(root)` → Save
   - 1~2분 뒤 `https://아이디.github.io/gyodaeon-data/holidays.json` 이 열리면 성공
4. 앱 설정 두 줄에 주소 넣기 → 앱 다시 빌드
   - `Holidays.kt`: `OWN_URL = "https://아이디.github.io/gyodaeon-data/holidays.json"`
   - `Catalog.kt`: `URL_SRC = "https://아이디.github.io/gyodaeon-data/catalog.json"`

## 2. 공휴일 자동 갱신 켜기
1. **data.go.kr** 가입 → "한국천문연구원_특일 정보" 검색 → **활용신청** (보통 바로~하루 안에 승인)
2. 마이페이지 → 활용신청 현황 → 인증키 중 **일반 인증키(Decoding)** 복사
3. GitHub 저장소 → **Settings → Secrets and variables → Actions → New repository secret**
   - Name: `DATA_GO_KR_KEY` / Secret: 복사한 인증키
4. **Actions** 탭 → "공휴일 자료 갱신" → **Run workflow** 로 한 번 실행해 보기 → 초록 체크면 성공
   - 이후 하루 네 번 자동 실행. 임시공휴일이 갑자기 지정되면 같은 버튼으로 바로 갱신
   - GitHub 서버에 따라 공공데이터포털에 연결이 안 될 때가 많음 → 경고만 남고 다음 차례에 새 서버에서 다시 받음
   - 인증키 오류이거나 3주 넘게 못 받으면 GitHub가 메일로 알려 주고, `holidays.json`은 그대로 유지됨

인증키는 GitHub 비밀 설정에만 있고 앱에는 들어가지 않습니다. 앱은 `holidays.json` 파일만 받습니다.

## 3. 앱이 공휴일을 받는 순서
1. 내 저장소의 `holidays.json` (`OWN_URL`)
2. 안 되면 외부 정리본 (holidays.hyunbin.page)
3. 그것도 안 되면 앱에 넣어 둔 자료 (`app/src/main/assets/holidays.json` — 배포할 때 이 폴더의 `holidays.json`으로 바꿔 넣기)

## 4. 근무표 모음
`GOOGLE_FORM.md`와 `add.js` 사용법을 보세요. `catalog.json`을 고친 뒤 이 저장소에 다시 올리면 됩니다.
출시 전에 `catalog.json`의 "(예시)" 근무표 3개는 지우세요.
