# 반딧불 길잡이 (Firefly Path) — 안드로이드 빌드 저장소

- 패키지 이름(앱 ID): `com.uprising.fireflypath` (바꿀 수 없음)
- 게임 파일: `www/index.html` (현재 FIREFLY_PATH_v158 — 실제 광고, 정식 출시용)
- 빌드: GitHub Actions가 `.aab`(구글 플레이 업로드용)와 `.apk`(휴대폰 설치용)를 만듭니다.

## 폴더 구성
| 파일 | 하는 일 |
|---|---|
| `www/index.html` | 게임 본체. 새 버전을 낼 때 이 파일만 바꾸면 됩니다 |
| `package.json`, `package-lock.json` | Capacitor 8과 광고(AdMob)·결제 플러그인 버전 |
| `capacitor.config.json` | 앱 ID, 앱 이름, 상태바 설정 |
| `assets/` | 앱 아이콘·시작 화면 원본 (빌드 때 자동으로 크기별 생성) |
| `scripts/patch-android.mjs` | 광고 앱 ID, 광고 ID 권한, 세로 화면, 버전, 서명, 한국어 앱 이름 설정 |
| `.github/workflows/android.yml` | 키 만들기 / 빌드 자동화 |
| `firestore.rules` | Firebase 순위 서버 보안 규칙 (Firebase 콘솔에 붙여 넣는 용도) |

---

## 1. 처음 한 번: 저장소 만들기
1. github.com 오른쪽 위 **+ → New repository**
2. 이름 `fireflypath-app`, **Private(비공개)** 선택 → Create repository
   - 서명 키와 게임 원본이 들어가니 반드시 비공개로 만드세요.
3. **uploading an existing file** 클릭 → 압축을 푼 폴더 **안의 모든 파일과 폴더**를 끌어다 놓기 → Commit changes
4. 저장소 첫 화면에 `.github`, `assets`, `scripts`, `www` 폴더와 파일들이 보이는지 확인
   - `.github` 폴더가 안 보이면: **Add file → Create new file** → 파일 이름 칸에 `.github/workflows/android.yml` 입력 → `android.yml` 내용을 붙여 넣고 Commit

## 2. 처음 한 번: 업로드 키 만들기
1. 저장소 위쪽 **Actions** 탭 → 왼쪽 **Android build** → 오른쪽 **Run workflow**
2. 할 일: `make-upload-key` 선택 → 초록 **Run workflow**
3. 1분쯤 뒤 실행 기록을 열고 아래 **Artifacts**의 `upload-key-BACKUP-THIS`를 다운로드 (하루 뒤 자동 삭제)
4. 압축 파일을 **USB·클라우드 두 곳 이상에 백업**하세요. 잃어버리면 업데이트를 올리기 어렵습니다.
5. 저장소 **Settings → Secrets and variables → Actions → New repository secret** 로 두 개 등록
   - 이름 `KEYSTORE_BASE64` ← `KEYSTORE_BASE64.txt` 내용 전체
   - 이름 `KEYSTORE_PASSWORD` ← `KEYSTORE_PASSWORD.txt` 내용

## 3. 빌드하기 (버전마다)
1. **Actions → Android build → Run workflow**
2. 할 일 `build-aab`, 버전 이름 `1.0.0` (다음부터 1.0.1, 1.0.2 …) → Run workflow
3. 10~20분 뒤 초록 체크가 되면 **Artifacts**의 `fireflypath-…` 다운로드 → 압축 안에
   - `….aab` : 구글 플레이 업로드용
   - `….apk` : 내 휴대폰에 직접 설치해 미리 확인용
4. 빨간 X가 나오면 실패한 단계를 열어 마지막 부분 로그를 Claude에게 보여 주세요.
- versionCode(내부 번호)는 실행 번호로 자동 증가합니다. 저장소를 새로 만들면 번호가 1부터 다시 시작해 업로드가 거부될 수 있으니 같은 저장소를 계속 쓰세요.

## 4. 구글 플레이 내부 테스트에 올리기
1. Play Console → 반딧불 길잡이 → **테스트 및 출시 → 테스트 → 내부 테스트**
2. **테스터** 탭 → 이메일 목록 만들기 → 내 Gmail(그리고 테스트할 사람) 추가 → 저장
3. **새 버전 만들기** → (처음이면) Play 앱 서명 사용에 동의 → `.aab` 업로드
4. 출시 노트 입력(예: "첫 내부 테스트") → 다음 → 저장 및 출시
5. 테스터 탭의 **웹에서 참여** 링크를 휴대폰에서 열어 참여 → Play 스토어에서 설치
- 앱 콘텐츠(데이터 보안 등)에 미완료 항목이 있으면 출시 버튼이 막힐 수 있습니다. 화면의 안내대로 채우세요.

## 5. 지금 빌드의 상태 (내부 테스트용)
| 항목 | 상태 | 출시 전에 할 일 |
|---|---|---|
| 광고 | **테스트 광고** (구글 공식 테스트 앱 ID) | AdMob 앱 등록 → 저장소 Settings → Secrets and variables → Actions → **Variables** 탭에 `ADMOB_APP_ID` 추가, 게임 HTML의 `ADS_CFG.release` ID 입력 후 `useRelease: true` |
| 결제 | 구글 플레이 결제 연결됨 | Play Console에 인앱 상품 `fp_remove_ads`, `fp_premium_skins`, `fp_hint_pack_5`, `fp_undo_pack_5` 등록 (첫 업로드 후 가능) |
| 전체 랭킹 서버 | 코드 있음, **설정값 비어 있음** → 샘플 순위 | 아래 6번 Firebase 설정 후 HTML의 `FB_CFG`에 값 입력 |
| 주간 리그 | 샘플 순위(서버 미사용) | 추후 |
| 레벨 열림 | 앞 레벨을 깨야 다음 레벨이 열림 (`RELEASE = true`) | HTML 맨 위 `RELEASE`를 false로 바꾸면 개발용(모든 레벨 열림·개발자 패널) |
| 개인정보처리방침 | 설정 화면에 링크 | 서버를 켜기 전에 방침 v5를 GitHub Pages에 올리기 |

## 6. Firebase 순위 서버 켜기 (나중에)
1. console.firebase.google.com → 프로젝트 만들기 (Google 애널리틱스는 **사용 안 함**)
2. **빌드 → Authentication → 시작하기 → 로그인 방법 → 익명** 사용 설정
3. **빌드 → Firestore Database → 데이터베이스 만들기** → 위치 `asia-northeast3 (서울)` → **프로덕션 모드**
4. Firestore **규칙** 탭 → `firestore.rules` 내용 전체 붙여 넣기 → 게시
5. **프로젝트 설정(톱니바퀴) → 일반**에서 `웹 API 키`와 `프로젝트 ID` 확인
6. 게임 HTML에서 `const FB_CFG = { apiKey: '', projectId: '' };` 에 두 값을 넣고 `www/index.html` 교체 → 다시 빌드
7. (권장) Google Cloud 콘솔 → API 및 서비스 → 사용자 인증 정보 → 해당 API 키 → **API 제한**: Identity Toolkit API, Token Service API, Cloud Firestore API 만 허용. *Android 앱 제한은 걸지 마세요(웹뷰 요청이 막힘).*
8. (권장) 결제 계정에 예산 알림 설정. 무료(Spark) 요금제로 시작해도 됩니다.

## 7. 새 버전 내기
`www/index.html`만 새 파일로 교체(같은 이름) → Commit → 3번 빌드(버전 이름 올리기) → 4번 업로드.
