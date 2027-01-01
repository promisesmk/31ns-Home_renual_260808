> **2026-10-18 변경:** 31ns.kr은 GitHub Pages(`promisesmk/31ns-Home_renual_260808`)에서 운영하고, 회원 로그인(Vercel · Supabase)은 제거했습니다. 다운로드 · Q&A는 [PCB3D-DOWNLOAD.md](PCB3D-DOWNLOAD.md)를 보세요. 이 문서의 Vercel · Supabase · 회원 관련 내용은 이전 기록입니다.

> **2026-12-31 변경:** 홈페이지 관리를 Windows PC로 옮깁니다. **먼저 25장(지금의 작업 순서와 지킬 규칙)을 읽으세요.** 1~14장은 이전 기록이 섞여 있어, 다르면 뒤쪽 장이 맞습니다.

# 31NS-Tech 리뉴얼 홈페이지 인계 문서

아빠 Mac의 Antigravity에서 이 저장소를 열어 관리할 때 보는 문서입니다.
비밀 키 · 비밀번호 값은 이 문서에 적지 않습니다. 이름과 넣는 위치만 적습니다.

- 최종 정리: 2026-10-17 (아빠 인계용 최종 전달본 기준. 기준 커밋은 전달 폴더의 `00_먼저읽기.md`에 적힌 값)
- 작업 브랜치: `feature/pcb-viewer` (검토용). `main`은 아직 리뉴얼을 반영하지 않음

## 1. 한눈에 보기

| 구분 | 현재 |
|---|---|
| 리뉴얼 소스 | GitHub `shimagnolram/31ns-website`, 브랜치 `feature/pcb-viewer` |
| 리뉴얼 검토 주소 | https://31ns-website-git-feature-pcb-viewer-k-spotter1.vercel.app (Vercel 로그인 필요 · 검색 차단) |
| 지금 공개 중인 31ns.kr | 기존 저장소 `promisesmk/31ns-Home_renual_260808` → GitHub Pages(수동 배포). **리뉴얼과 별개** |
| 도메인 · DNS | 31ns.kr, 가비아에서 관리 |
| 회원 · 다운로드 서버 | Vercel 서버 함수(`api/`) + Supabase(회원 인증 · DB) |
| PCB 프로그램 원본 | `promisesmk/Antigravity-Windows` (읽기 전용으로만 참고) |

구성: 빌드 도구 없는 정적 HTML · CSS · JS + `api/` 서버 함수. 페이지 파일을 고치면 그대로 반영됩니다.

## 2. 로컬에서 실행하기

필요한 것: Node.js 20 이상, Python 3 (Mac 기본)

```bash
npm install                 # 처음 한 번 (서버 함수 · 테스트용 라이브러리)
python3 -m http.server 8000 # 화면만 볼 때 → http://localhost:8000
npm test                    # 서버 권한 · 다운로드 규칙 자동 테스트 (가짜 서비스, 인터넷 불필요)
```

- 로그인 · 다운로드까지 로컬에서 돌리려면 `npx vercel dev`가 필요합니다(Vercel 로그인, 환경변수 필요). 보통은 검토 주소에서 확인합니다.
- Antigravity에 맡길 때 예: “`docs/HANDOFF.md`를 읽고, PCB 3D Builder 페이지의 버전 표기를 2.2로 바꿔줘. 검토 주소에 올리고 main은 건드리지 마.”

## 3. 배포

| 하고 싶은 일 | 방법 |
|---|---|
| 검토 주소에 올리기 | `feature/pcb-viewer`에 커밋 → `git push` → Vercel이 1~2분 안에 검토 주소에 자동 반영 |
| 배포 상태 보기 | Vercel 대시보드 → 프로젝트 `31ns-website` → Deployments (또는 `npx vercel ls`) |
| 정식 공개 | **아직 하지 않음.** 아래 6장 절차와 결정 사항을 먼저 확인 |

- `main`에 합치면 Vercel Production(`31ns-website.vercel.app`)에 반영됩니다. 31ns.kr 도메인은 아직 연결되어 있지 않습니다.
- 배포에서 빠지는 폴더: `docs/`, `tests/`, `tools/`, `workers/`, `supabase/`, `.env*` (`.vercelignore`)

## 4. 어디를 고치면 되나

| 바꿀 것 | 파일 |
|---|---|
| 메인 문구 · 기술 역량 카드 · 사례 · 상담 폼 | `index.html` (영어: `en/index.html`) |
| 3D 사옥 (`/3d/`) | **코드는 별도 비공개 저장소 `promisesmk/31ns-3d-hq`**(로컬 `projects/31ns-3d-hq`). 이 저장소에는 3D 코드가 없고, 배포 워크플로의 `Add 3D HQ (/3d/)` 단계가 그 저장소 main을 받아 `_site/3d/`에 올리며 메인 `index.html`의 `data-hq3d="off"`를 `on`으로 바꿔 입구 버튼(“3D 사옥 둘러보기”, 첫 화면 · 휴대폰 메뉴)을 켬. 받기 실패 · 배포 키(비밀값 `HQ3D_DEPLOY_KEY`) 없음 · 저장소 변수 `HQ3D_ENABLED=false`면 3D와 버튼 모두 빠진 채 2D만 배포. 버튼 수동 끄기: `assets/home.js`의 `HQ3D_ENABLED`. 3D 패널은 메인의 섹션 id · class를 읽으므로 메인을 고치면 3D 저장소에서 `npm test`로 확인 |
| 메인 영상 · 포스터 | `assets/hero-assembly-v4.mp4`(1920×934, 6.04초, 24fps, H.264, 소리 없음, faststart, 2026-10-19 교체 · 원본은 HEVC라 H.264로 다시 변환), 포스터 · 폴백 `assets/hero-poster-v4.webp`(영상 첫 프레임). 영상 영역 비율은 `assets/site.css`의 `.hero-media{aspect-ratio:1920/934}`, PC(1024px 이상) 표시 폭은 같은 파일의 `.hero .hero-figure`(이전 폭의 95%, 가운데). 한 · 영 메인 HTML의 `#media-hero` 안에 `<video>`가 처음부터 들어 있고(포스터가 스크립트 전에 표시), 재생 규칙은 `assets/home.js`(`SITE_MEDIA`의 파일 이름도 같은 값). 영상을 바꿀 때는 새 이름(예: `-v3`)으로 넣고 두 HTML과 `home.js`의 이름을 함께 바꿈(브라우저 캐시 갱신). 원본 · 이전 영상은 저장소 밖 보관(14장) |
| 공통 디자인 | `assets/site.css`, 하위 페이지 `assets/resources.css`, 기술 역량 목록 `assets/capabilities.css` |
| 2.4GHz 페이지 | `2.4ghz.html`, `en/2.4ghz.html` |
| 기술 블로그 | **2026-10-20 삭제**(목록 · 글 · 이미지 `assets/articles/` · `rss.xml` · 하단 링크). 옛 블로그 주소는 `tools/make_redirects.py`로 관련 페이지(기술 자료 섹션 · RF Q&A · 2.4GHz)로 이동. 내용은 git 기록(커밋 a261b16 이전)에 남아 있어 필요하면 되살릴 수 있음 |
| 하위 페이지의 ‘← 이전으로’ | `assets/main-return.js` (한 · 영 메인과 `a.home-return` 버튼이 있는 모든 하위 페이지에서 로드). 같은 탭에서 사이트 안의 다른 페이지를 거쳐 왔으면 바로 그 페이지의 보던 위치로(목차 이동은 건너뜀), 검색 · 메일 · 새 탭으로 바로 들어왔으면 버튼의 `href`(메인의 해당 섹션)로. 새 하위 페이지에는 버튼과 이 스크립트를 함께 넣음 |
| RF Q&A | `rf-faq/index.html`, `en/rf-faq/index.html` |
| 인증·제품화 진단 · 인증 대응 (2026-12-06 추가) | 진단 `services/product-readiness/index.html`, 인증 대응(KC · FCC · CE · MIC, 불합격 대책, RF 전도 측정) `services/certification/index.html`, 영어 `en/services/…`, 스타일 `assets/services.css`. 메인 상단 메뉴 첫 항목 ‘인증·제품화 진단’(영어 Cert Readiness)은 메인의 `#review-section`으로 이동. 상단 메뉴 ‘PCB Tools’는 드롭다운(PCB 3D Builder, 공개 후 PCB Viewer 추가 자리 주석 있음). 측정 표기 원칙: RF 전도 측정 · 튜닝은 자체, VNA는 협력 업체 장비, EMC · 방사는 공인 시험기관 협력. 가격 · 기간은 ‘견적 안내’로만 표기 |
| 개발 사례 상세 페이지 | 메인 사례 카드의 ‘상세 사례 보기’에서 연결. `cases/industrial-iot/`(산업용 예측진단 센서) · `cases/golf-grip-sensor/`(SGLAB 지그립 그립 센서), 영어는 `en/cases/…`, 스타일 `assets/case.css`, 이미지 `assets/cases/`. 산업용 사례는 고객사를 S사 · L사로만 표기하고 협력사 이름 · 로고는 싣지 않음. 부품은 모델명 대신 기능(RF IC, 24-bit ADC 등)으로 표기. 원본 자료는 `scratch/case-industrial-iot/`(깃 · 배포 제외) |
| PCB 3D Builder 소개 | `pcb-3d-builder/index.html`, 영어 `en/pcb-3d-builder/index.html` (스타일 `assets/pcb-viewer.css`). **퀵가이드(2026-10-24):** ‘02 / 퀵가이드’의 실제 화면 사진 · 문구 · 맨 위 3D 대표 그림은 소스 저장소 `promisesmk/Antigravity-Windows`의 `docs/homepage_quickguide/`(README · content.json · images)에서 가져와 `assets/pcb3d/`에 둠. 사진을 바꾸려면 그 폴더를 받아 같은 이름으로 덮어쓰고(대표 그림은 투명 PNG를 1400px WebP로 변환), 문구가 바뀌면 두 HTML의 해당 칸을 고침. 사진 확대 창은 `assets/pcb-quickguide.js`. PCB 페이지 공유 이미지는 `assets/og-pcb3d.png`(`tools/seo_head.py`의 `OG_PAGE`). 메인에는 기술 자료 아래 `#pcb-builder-section`(간단 소개 + ‘자세히 보기’)이 있고, 상단 메뉴 ‘PCB Tools’ 드롭다운의 ‘PCB 3D Builder’가 이 섹션으로 이동 |
| PCB 사용 가이드 | `pcb-viewer/guide/index.html`, 영어 `en/pcb-viewer/guide/index.html` |
| 다운로드 버튼 문구(한 · 영) | `assets/pcb-viewer.js`의 `T`, `ERRORS` |
| PCB 소개 영상 (‘한눈에 보기’ 섹션, 과정 도식 아래) | `assets/pcb3d-demo.mp4`(배포용 사본: 소리 제거 · faststart · 원본 비율 872×652), 포스터 `assets/pcb3d-demo-poster.webp`(22.5초 장면). 원본은 `~/Desktop/pcb3d-demo.mp4`(저장소에 넣지 않음). 재생 규칙은 `assets/pcb-demo-video.js`. 영상을 바꿀 때는 같은 이름으로 교체하고, 비율이 다르면 `assets/pcb-viewer.css`의 `.pv-demo-frame` `aspect-ratio`와 HTML의 `width` · `height`도 수정 |
| PCB 페이지 아이콘 | `assets/pcb-icons.svg` (선 2px, 44×44 기준, 메인 과정 아이콘과 같은 스타일). 페이지에서는 `<svg class="pv-icon" aria-hidden="true"><use href="…/assets/pcb-icons.svg#i-이름"></use></svg>` |
| PCB 과정 도식 · 스크롤 효과 | 도식은 각 페이지 HTML의 `pv-process` · `pv-guide-figure`(설명용, 실제 화면 아님). 효과는 `assets/pcb-motion.js`(PCB 4개 페이지만 로드) + `assets/pcb-viewer.css` 끝부분. 등장 대상은 `data-pv-reveal`, 도식 재생은 `data-pv-diagram` 속성 |
| 프로그램 버전 표기 | 한 · 영 소개의 ‘기준 버전 / Reference version’ 행, 한 · 영 가이드 머리말, `tools/seo_head.py`의 `softwareVersion`(2곳) |
| 다운로드할 설치 파일 정보 | 사이트 관리 화면 `/admin/` (DB에 저장, 코드 수정 불필요) |
| 페이지 제목 · 설명 · 공유 미리보기 · 사이트맵 | `tools/seo_head.py`의 `PAGES`(주소 · 제목 · 설명 · 번역 짝) · `LASTMOD`(내용 변경일)를 고친 뒤 `python3 tools/seo_head.py` 실행 → 모든 공개 페이지 `<head>`와 `sitemap.xml`을 함께 다시 만듦 |
| 공유 이미지 | `assets/og-image.png` (1200×630) |
| 검색 파일 | `robots.txt`, `sitemap.xml`, `rss.xml`, 오류 페이지 `404.html` |

`<!-- seo:start -->`부터 `<!-- seo:end -->` 사이는 스크립트가 다시 쓰므로 직접 고치지 말고 `tools/seo_head.py`를 고칩니다.

## 5. 검색(SEO) 설정 현황

- 공개 페이지 20개(한국어 10 · 영어 10): 대표 주소(canonical) `https://31ns.kr/…`, 제목 · 설명, 공유 미리보기(OG), 한국어 ↔ 영어 대응 페이지끼리 hreflang
- 새 페이지를 추가할 때: HTML을 만든 뒤 `tools/seo_head.py`의 `PAGES`에 넣고, 번역 짝이 있으면 양쪽에 서로를 적고, 화면의 한국어/EN 전환 링크도 서로를 가리키게 함
- 구조화 데이터: 메인 Organization · WebSite, 영어 메인 WebSite, PCB 소개(한 · 영) SoftwareApplication(무상), RF Q&A(한 · 영) FAQPage(화면의 50개와 같음), 인증·제품화 진단(한 · 영) Service · BreadcrumbList · FAQPage(화면의 FAQ에서 자동 생성), 인증 대응(한 · 영) Service · BreadcrumbList
- 사이트맵: 공개 대표 주소 20개(`tools/seo_head.py`가 생성). 회원 · 관리자 · API · 다운로드 티켓 주소는 넣지 않음. `lastmod`는 내용 변경일을 아는 페이지에만
- AI 검색용 회사 요약 `llms.txt`는 스크립트가 만들지 않으므로 서비스 · 페이지가 바뀌면 손으로 고침
- 이전 사이트 주소 호환: `/#capabilities`, `#portfolio`, `#contact`, `#blog`, `#rf-faq`, `#philosophy`, `#hero`가 새 섹션으로 이동
- **연결하지 않은 것(운영 계정 확인 전):** 구글 Search Console · 네이버 서치어드바이저 소유 확인, GA4(기존 사이트는 `G-M6ZKCVME6D` 사용). 기존 사이트의 소유 확인 태그는 실제 값이 아닌 예시 문구였습니다

## 6. 정식 공개 때 검색 차단(noindex) 해제 — 절차 (지금은 하지 않음)

지금 검토 환경은 `vercel.json`이 **모든 주소**에 `X-Robots-Tag: noindex, nofollow`를 붙이고, Vercel 로그인 보호도 켜져 있습니다. 둘 다 유지합니다.

정식 공개 결정 후 순서:

1. 호스팅 결정: 31ns.kr을 Vercel로 옮길지(가비아 DNS 변경 필요) 결정
2. `vercel.json`의 차단 범위를 공개 페이지에서 빼고, 아래 주소에만 남김
   - `/account/(.*)`, `/admin/(.*)`, `/api/(.*)` → `X-Robots-Tag: noindex, nofollow`
   - (회원 · 관리자 페이지는 HTML에도 `<meta name="robots" content="noindex, nofollow">`가 있음)
3. Production 배포에서만 적용되도록 확인(Preview는 계속 차단)
4. 정식 주소에서 확인: 공개 페이지 응답 헤더에 noindex가 없는지, `/account/` · `/admin/`에는 있는지, `/robots.txt` · `/sitemap.xml`이 열리는지, 없는 주소가 404를 주는지
5. 운영 계정 확인 후 소유 확인(구글 · 네이버) → 사이트맵 · RSS 제출
6. 기존 사이트와 주소 차이: 지금 리뉴얼은 기존 주소(`/`, `/2.4ghz.html`, `/en/`, `/blog/`, `/rf-faq/`)를 그대로 씀. GitHub Pages는 `/2.4ghz`도 열렸으므로, 호스팅을 옮기면 `/2.4ghz` → `/2.4ghz.html` 리디렉션을 추가

## 7. 계정과 권한

| 서비스 | 소유 / 위치 | 아빠가 관리하려면 |
|---|---|---|
| GitHub 리뉴얼 저장소 | `shimagnolram/31ns-website` | 협업자로 초대하거나 저장소 이전 |
| Vercel | `shimagnolram` 계정의 팀 `k-spotter1`, 프로젝트 `31ns-website` (Hobby) | Hobby 요금제는 팀원 추가 불가 → 계정 공유 대신 프로젝트 이전 또는 요금제 검토. Hobby는 비상업용 조건도 확인 필요 |
| Supabase | 프로젝트 `31ns-website` (Free, Seoul) | 조직(Organization) 구성원으로 초대 |
| 기존 사이트 GitHub | `promisesmk/31ns-Home_renual_260808` | 아빠 계정 |
| 도메인 DNS | 가비아 | 아빠 계정 (확인 필요) |
| GA4 · Search Console · 서치어드바이저 | 확인 필요 | 기존 운영 계정 확인 후 연결 |
| 설치 파일 배포 저장소 | `shimagnolram/PCB3D-Releases` (**비공개**, 2026-10-16 생성). 릴리스 `v2.1`에 `PCB3D_Builder_Setup_2.1.exe` 1개 | 아빠 계정으로 옮기려면 저장소 이전(Settings → Transfer) 또는 아빠 계정에 새로 만들고 같은 릴리스 업로드. 옮기면 `GITHUB_RELEASE_REPO` 값도 바꿈 |
| Cloudflare (다운로드 전달 Worker) | **계정 연결 · 배포 안 됨** | 아빠 계정으로 새로 진행 (12장) |

계정 · 서버 설정(Vercel 환경변수, Supabase, GitHub, Cloudflare)은 소스 ZIP으로 옮겨지지 않습니다. 각 서비스에서 계정 초대 · 이전 또는 새로 설정해야 합니다.

## 8. 환경변수 (이름과 위치만)

Vercel → 프로젝트 `31ns-website` → Settings → Environment Variables. **현재 모두 Preview + 브랜치 `feature/pcb-viewer` 전용**

| 이름 | 용도 | 상태 |
|---|---|---|
| `SUPABASE_URL` | Supabase 주소 | 설정됨 |
| `SUPABASE_PUBLISHABLE_KEY` | 브라우저용 공개 키 | 설정됨 |
| `SUPABASE_SECRET_KEY` | 서버 전용 비밀 키 (Sensitive) | 설정됨 |
| `MEMBER_ALLOWLIST` | 테스트 기간 허용 이메일 | 설정됨 · 정식 공개 때 삭제 |
| `GITHUB_RELEASES_TOKEN` | 비공개 배포 파일 읽기 토큰 (Sensitive) | **없음** — 인계 후 설정 (12장) |
| `GITHUB_RELEASE_REPO` | 배포 파일 저장소 이름 | 설정됨(2026-10-16): `shimagnolram/PCB3D-Releases` |
| `DOWNLOAD_WORKER_URL` | 다운로드 전달 서버(Cloudflare Worker) 주소 | **없음** — Worker 배포 후 설정 |
| `DOWNLOAD_WORKER_SECRET` | Worker ↔ 사이트 공유 비밀값 (Sensitive) | 설정됨(2026-10-16, 무작위 값). 다시 볼 수 없으므로 Worker를 만들 때 새 값을 만들어 Vercel과 Worker(`REDEEM_SECRET`) 양쪽을 같은 값으로 교체 |

토큰과 Worker 주소가 없는 동안 서버는 GitHub 원본을 ‘미설정’으로 판단합니다. GitHub 릴리스는 공개되지 않고(누락 항목 안내), 티켓 교환 API는 닫혀 있습니다(503).

Sensitive로 저장한 값은 다시 볼 수 없습니다. 로컬 검증이 필요하면 Git · 배포에서 빠지는 `.env.test.local`에 직접 넣고, 끝나면 지웁니다.

## 9. 되돌리기(롤백)

| 상황 | 방법 |
|---|---|
| 검토 주소를 이전 상태로 | Vercel → Deployments → 이전 배포 → Promote / Instant Rollback |
| 코드를 이전 상태로 | 기준 태그: `before-seo-pass1`(이번 SEO 작업 전), `before-pcb3d-builder`, `before-capabilities-update`, `before-seo-design-fix`(SEO 결함 · 흑백 배경 수정 전 `39ffb39`, 이 Mac의 로컬 태그). 예: `git revert` 또는 해당 태그 기준으로 새 브랜치 |
| 31ns.kr | 리뉴얼과 무관. 기존 저장소의 Actions에서 다시 배포하면 됨 |
| Supabase DB | `supabase/schema.sql` → `supabase/002_one_time_download.sql` 순서로 다시 만들 수 있음(데이터는 별도) |

## 10. 보류 · 미검증 항목

- 설치 파일 전달(GitHub Releases → Worker): 코드 · 자동 테스트 완료, GitHub 저장소 · 릴리스 업로드 완료, **토큰 · Worker · 실제 180MB 전송은 미실행** → 12장
- 설명서 PDF: 이 Mac에서 찾지 못함(사용설명서.md v2.1만 있음). 사이트는 HTML 가이드를 유지
- 실기기: 아이폰만 확인(2026-10-09). 안드로이드 · 태블릿 · Safari(Mac) · Firefox는 미확인. 자동 점검은 모두 Chrome 에뮬레이션
- 실제 비밀번호 재설정 메일 · 새 가입 인증 메일 수신 (기본 메일 발송 한도)
- 개인정보 수집 · 이용 안내 문구, 처리방침 (`docs/pcb-viewer/LAUNCH-CHECKLIST.md`)
- 회원가입 · 로그인 · 회원정보 화면(`/account/`)은 한국어만 있음. 영어 PCB 페이지에서 다운로드하면 한국어 로그인 화면으로 갔다가 영어 페이지로 돌아옴
- 관리 화면에서 입력한 설치 안내 · 변경 사항 · 사용 조건은 영어 페이지에도 그대로(입력한 언어로) 표시됨
- PCB 3D 모델 예시 영상은 소개 페이지 ‘한눈에 보기’의 과정 도식 아래에 반영(2026-10-14). 실제 프로그램 실행 화면 캡처는 아직 없음 → 가이드 각 단계에 추가 가능

## 11. PCB 3D Builder 버전 대조 (설치 EXE · PDF 확보 후)

> **2026-10-23 갱신:** 4.0 사용설명서(`PCB3D_Builder_4.0_Manual_KO.pdf`) 기준으로 소개 · 가이드(한 · 영) · 메인 PCB 섹션 · 검색 정보(softwareVersion 4.0)를 다시 맞춤. 4.0 핵심: 거버 + 좌표 파일 입력(모든 CAD), 거버 그대로의 보드 표면, 진행 카드, 3D 없는 부품 지우기, 높이 제한 기본 20mm. 3.0 설명서에만 있던 화면 세부(Alt+1~4 패널, ? 배지 등)는 뺐음.
>
> **2026-10-20 갱신:** 소개 · 가이드(한 · 영) · 메인 PCB 섹션 · 검색 정보(softwareVersion)를 **3.0 사용설명서**(`PCB3D_Builder_3.0_Manual_KO.pdf`, 릴리스 v3.0 첨부, 다운로드 서버 `/manual`로 받음) 기준으로 다시 맞춤. 3.0에서 ‘PDF로 3D 만들기’ 삭제, 패키지 자동 생성 · 위치번호별 설정 · 3D 자유 배치 · 추정 외곽 추가. 다운로드 상자의 버전 · 크기 · 설명서는 릴리스에서 자동으로 읽으므로 고칠 필요 없음. 아래는 2.1 당시 기록.

현재 사이트 내용의 근거: 소스 `APP, VER = 'PCB 3D Builder', '2.1'`, 사용설명서(v2.1), `installer.iss`(`AppVer "2.1"`).

- [x] 설치 EXE 확인(2026-10-16): `PCB3D_Builder_Setup_2.1.exe`, 188,209,990바이트, 파일 속성 ProductVersion 2.1 · FileVersion 2.1.0.0, SHA-256 `4001ff6643d8bfbe19167181dfa5ff6f15d3614711981f6befbe0ade5870f019`, **코드 서명 없음**. 위치: 전달 자료 `03_프로그램배포자료/`(같은 파일이 이 Mac의 다운로드 폴더에도 있음). 사이트의 v2.1 표기와 일치. 설치 화면 · 실행은 Windows가 없어 미확인
- [ ] 설명서 PDF: 찾지 못함(`사용설명서.md` v2.1만 있음)
- [ ] 실행 확인: 보드 미리보기(위 · 아래 전환, 앞 · 옆 보기, 확대), 확인 · 보정 창의 고정 각도 3D, PDF로 3D 만들기
- [ ] 버전이 다르면 한 · 영 소개 · 가이드 · 구조화 데이터의 버전 표기 수정
- [x] 가이드 · 소개의 버튼 이름 40개를 소스(`pcb3d/gui.py`) 표기와 대조 완료(2026-10-14). 영어 페이지는 한국어 원래 표기 + 영어 설명 형식
- [ ] 실제 실행으로 확인: 자동 정렬 · PDF 치수 읽기 · 보고서 시트 구성 (현재는 ‘소스 · 설명서 확인’ 단계)
- [ ] 실제 실행 화면 캡처를 ‘한눈에 보기’에 추가 (가짜 화면 금지)

## 12. 현재 상태 요약 (2026-10-17, 최종 전달본 기준)

### 완료된 홈페이지 작업 (검토 주소 반영)
- 한 · 영 메인, 2.4GHz(벤더 비교 · 도식), RF Q&A 50문항, PCB 3D Builder 소개 · 가이드, 기술 블로그 2편, 회원 로그인 · 회사 정보 화면
- SEO 1차 · 결함 수정(파비콘, RF Q&A 레이아웃 이동, 블로그 이미지 크기, 상담 폼 전송 방식), 하위 페이지 흑백 배경 · 색 대비, 상단 · 모바일 메뉴의 기술 블로그 탭 삭제(블로그 페이지 · 하단 링크는 유지), 하위 페이지 → 메인 복귀
- 측정(2026-10-16, Chrome 에뮬레이션 · 검토 주소): 접근성 · 권장사항 14쪽 모두 100, SEO 69는 검토 환경의 의도적 검색 차단 1항목 때문
- 모바일 메뉴 패널: 배경 98% 불투명(`assets/site.css`의 `.mobile-menu`). 뒤 글자가 아주 희미하게 보이는 것은 이 설정 때문이며 메뉴 글자 가독성에는 영향 없음 → 유지
- 메인 영상 교체 · 구도 조정(2026-10-17, 14장) 완료. 최종 영상은 `assets/hero-assembly-v3.mp4`
- 검토용 표시 정리(2026-10-17): PCB 소개 한 · 영 상단의 ‘검토용 · 정식 공개 전 검토 화면’ 배너와 전용 CSS 삭제. Vercel이 미리보기 배포에 띄우는 도구 모음(Vercel Toolbar)은 소스에 없는 것이라 Vercel 프로젝트 설정에서 Preview 표시를 끔(Settings → General → Vercel Toolbar). 접근 보호 · 검색 차단은 그대로
- 남은 표시(내용이 확정되지 않아 유지): PCB 소개 FAQ의 개인정보 보유 기간 ‘확인 예정’ 배지, 회원정보 화면의 ‘개인정보 수집 · 이용 안내 (확정 전)’ 문구, 테스트 파일일 때만 나오는 ‘실제 프로그램 아님’ 배지 — 운영자가 정책을 확정하면 고침 (`docs/pcb-viewer/LAUNCH-CHECKLIST.md` B)
- 홈페이지 쪽 남은 필수 작업: 없음. 이후 작업은 13장(다운로드 연결)과 계정 · 정식 공개 결정

### 기존 실제 검증 (이력)
- 2026-10-09 실제 Supabase DB · 검토 주소 API로 확인(`docs/pcb-viewer/TEST-REPORT.md` F, 커밋 `6e7924f`): 같은 로그인 동시 3건 중 1건만 수락, 한 티켓 동시 교환 5회 중 1회만 성공, 요청 수락 후 서버 로그아웃, 새 로그인 재발급, 파일 준비 실패 시 미차감 · 재시도 성공
- 당시 전달 경로는 **Supabase 저장소의 작은 테스트 파일**(60초 서명 URL). 그 뒤 `api/` · `supabase/` 서버 로직은 바뀌지 않았고, 화면 쪽은 주소 표기(`/index.html` 제거)와 영어 문구만 바뀜 → 이 결과는 해당 로직의 이력으로 유효. 현재 전체 기능을 보증하는 결과는 아님
- 2026-10-16 검토 주소 부하(정적 페이지 초당 10건, `/api/config` 초당 5건까지 오류 0)는 Vercel 정적 · 단순 함수 응답 기준. 회원 · DB 부하나 최대 동시 접속 인원을 뜻하지 않음

### 실제로 확인하지 않은 것
- GitHub Releases → Worker 경로의 실제 전달(토큰, Worker 스트리밍, 약 180MB 전송, 받은 파일 해시 대조)
- 설치 · 실행(Windows), 코드 서명 없는 파일의 Windows 경고 화면
- 비밀번호 재설정 메일 · 새 가입 인증 메일 수신, 안드로이드 · 태블릿 · Safari · Firefox

## 13. 다운로드 연결 이어서 하기 (아빠 인계 후, 설계 변경 없음)

흐름과 보장 범위는 `docs/pcb-viewer/DOWNLOAD-DESIGN.md`. 코드는 이미 있음: `api/download.js`, `api/download-redeem.js`, `workers/pcb3d-download/worker.js` · `wrangler.toml`.

1. **배포 저장소 정하기** — 지금 `shimagnolram/PCB3D-Releases`(비공개, `v2.1` 업로드 완료). 아빠 계정으로 옮길지 결정. 저장소 이름이 바뀌면 Vercel `GITHUB_RELEASE_REPO`도 변경
2. **GitHub 토큰** — 배포 저장소 소유 계정에서 Settings → Developer settings → Fine-grained tokens. 저장소는 그 하나만, Contents: Read-only, 만료일 지정
3. **Vercel 환경변수** (Settings → Environment Variables, Preview · 브랜치 `feature/pcb-viewer`): `GITHUB_RELEASES_TOKEN`(Sensitive) 추가, `DOWNLOAD_WORKER_SECRET`을 새 무작위 값으로 교체(Sensitive)
4. **Cloudflare Worker** — `workers/pcb3d-download`에서 `npx wrangler login` → `npx wrangler deploy` (처음이면 `workers.dev` 하위 도메인 이름 지정). 비밀값은 `npx wrangler secret put REDEEM_SECRET`(3의 값과 같게), 검토 주소가 보호 상태인 동안 `npx wrangler secret put SITE_BYPASS`(Vercel → Settings → Deployment Protection → Protection Bypass for Automation 값)
5. **Vercel `DOWNLOAD_WORKER_URL`** = 4에서 나온 `https://pcb3d-download.<이름>.workers.dev` → 검토 배포 다시 실행(Redeploy)
6. **릴리스 공개** — 관리자 계정으로 `/admin/` → 새 버전 → 파일 원본 ‘GitHub Releases’, 태그 `v2.1`, 파일 이름 `PCB3D_Builder_Setup_2.1.exe`, 설치 안내 · 사용 조건(`사용권계약.txt`) 입력 → 공개(서버가 GitHub에서 파일을 확인하고 이름 · 크기를 채움)
7. **최소 확인** — 허용 목록 회원으로 로그인 → 다운로드 1회 → 받은 파일 크기 · SHA-256을 위 11장 값과 비교, 같은 로그인 재요청 거절, 새 로그인 재발급, 같은 티켓 재사용 410

정식 공개 때는 Worker의 `SITE_ORIGIN`을 정식 주소로 바꾸고 `SITE_BYPASS`를 지우며, Production 환경변수는 따로 설정합니다.

## 14. 메인 영상 교체 기록 (2026-10-17)

- 원본: `hero-new.mp4`(1920×1080, 6.04초, 24fps, H.264, AAC 소리 포함, 5,404,579바이트)
- 우측 하단 워터마크(별 모양): 145프레임 모두 같은 위치, 가로 1750~1816 · 세로 909~976px. 기판 오른쪽 끝(약 1745px)과 4px 떨어져 있음
- 고정 크롭: 좌상단 (20, 0)에서 1728×972 (정확한 16:9, 짝수 크기). 위 · 왼쪽 부품과 커버는 그대로, 오른쪽 끝은 1747px까지라 기판 가장자리는 남고 워터마크는 빠짐. 블러 · 덧칠 없음
- 인코딩 1회: 크롭과 함께 H.264 High, CRF 18, BT.709, 소리 제거, faststart → 2,310,317바이트(원본 구간 대비 SSIM 0.994). 길이 · 속도 · 프레임 수(145) 그대로
- 보관(저장소 · 배포 밖): `~/Desktop/31NS_메인영상_보관_20261017/`
  - `새영상_원본/hero-new.mp4` — 받은 원본 그대로(SHA-256 앞자리 `072cbfef3c5ce851`)
  - `이전영상_백업/hero-assembly.mp4`, `hero-poster.webp` — 교체 전 영상 · 포스터
  - `비교화면/` — 시작 · 중간 · 끝 원본(크롭 영역 표시)과 적용본
- 되돌리기: 이전 영상 두 파일을 `assets/`에 다시 넣고 `index.html` · `en/index.html`의 `#media-hero`와 `assets/home.js`의 파일 이름을 이전 이름으로 바꿈. 또는 Git에서 이 교체 커밋을 `git revert`(이전 파일은 Git 기록에도 있음)
- 배포 범위: 이 사이트는 Git에 커밋된 파일만 Vercel에 배포됨. 원본 · 백업은 저장소 밖에 있어 커밋 · 배포 대상이 아님

### 구도 조정 (2026-10-17, v3)

- 기판이 오른쪽으로 치우쳐 보여 왼쪽 여백을 줄임. 원본에서 다시 한 번에 인코딩(v2를 다시 압축하지 않음)
- 고정 크롭: 좌상단 (136, 0)에서 1612×972 → 원본 가로 136~1747, 세로 전체. 오른쪽 경계(1747)는 v2와 같아 워터마크(1750~)는 계속 빠짐. 위아래는 자르지 않아 비율이 16:9에서 1612:972(약 1.66)로 바뀜
- 기판 왼쪽 아래 모서리(원본 약 x 178) 앞에 약 42px 여백. 기판의 시각적 중심(원본 약 x 961)은 화면 중앙보다 약 19px(1.2%) 오른쪽 — 오른쪽 경계를 유지한 상태에서 기판을 자르지 않는 범위
- 인코딩: H.264 High, CRF 18, BT.709, 소리 없음, faststart → 2,257,557바이트(SSIM 0.994), 145프레임
- 표시: PC는 이전 폭의 95%(1280px 화면에서 1100 → 1045px, 높이 619 → 630px), 가운데 정렬. 태블릿 · 모바일은 폭 그대로(모바일 높이 219 → 235px). 영상 영역은 처음부터 1612:972로 확보, 늘이거나 추가로 자르지 않음
- 보관: `~/Desktop/31NS_메인영상_보관_20261017/v2_백업(워터마크만_크롭)/`에 v2 영상 · 포스터
- v2로 되돌리기: 그 두 파일을 `assets/`에 넣고, 한 · 영 메인 HTML과 `assets/home.js`의 파일 이름을 `-v2`로, HTML의 `width="1612"`를 `1728`로, `assets/site.css`의 `aspect-ratio:1612/972`를 `16/9`로 되돌리고 `.hero .hero-figure` 두 줄을 삭제. 또는 이 조정 커밋을 `git revert`

## 15. 첫 화면 · 목록 · 진단 페이지 개편 (2026-12-13)

검색으로 들어온 방문자가 첫 화면에서 자기 상황을 바로 고르게 하고, 길게 펼쳐져 있던 목록은 접었다.

- **첫 화면(한 · 영 `index.html`)**: 제목 아래 한 줄 설명 + "지금 어디에서 막혀 있나요?" 선택 카드 6개(`.hero-picks`). 카드마다 `data-pick` 값이 있고, 누르면 GA4 이벤트 `hero_pick`(item)이 기록된다(`assets/home.js`). 고르지 않는 사람을 위해 카드 아래에 "해당하는 게 없다면, 전체 둘러보기 ↓"(#review-section)와 상담 버튼을 둔다. 영상은 그 아래로 내려갔다.
  - 카드 → 연결: 시제품 `#review-section` · 인증 `services/certification/#failed-tests` · 무선 `2.4ghz.html#rf-tuning-report` · 양산 `services/product-readiness/#common-issues` · 새 개발 `#capabilities-section` · 무료 도구 `pcb-viewer/`
  - 카드 줄바꿈은 `<br>` 앞에 공백을 둔다(모바일에서 `<br>`을 숨기므로 공백이 없으면 단어가 붙는다)
- **기술 역량 · 개발 사례**: 펼친 카드 대신 접는 목록(`<details class="cap-item">`, `<details class="case-item">`). 닫힌 상태에서는 번호 · 분야 · 이름 · 한 줄 요약만 보이고, 누르면 도식과 상세가 열린다. 열 때 GA4 `list_open`(list, item). 스타일은 `assets/capabilities.css` 끝 블록.
- **진단 페이지(한 · 영)**: 01을 "자주 보는 문제 7가지"(`#common-issues`, 카드 7개 + 문의 카드)로 바꾸고, 05를 "시제품 다음 단계 · 누가 무엇을 맡는지"(`#next-steps`, 31NS-Tech 직접 / 함께하는 곳 / 범위 밖)로 넓혔다. FAQ 6 · 7 추가(JLCPCB 시제품의 국내 양산, 인증 모듈 사용 시 완제품 인증). FAQPage 구조화 데이터는 `tools/seo_head.py`가 화면 FAQ에서 자동으로 만든다.
- **인증 페이지(한 · 영)**: 섹션에 id 추가 — `#coverage` `#one-stop` `#conducted-rf` `#failed-tests` (영문은 `#kc-overseas`도)
- 문구 원칙: 금액 · 처리 기간 · 실적 수치는 쓰지 않음. 인증 모듈은 "시험이 남을 수 있습니다"처럼 단정하지 않음. VNA는 협력 업체 장비, 인증 시험 · 판정은 공인 시험기관.
- **진단 + 인증 대응을 한 페이지로 (같은 날 추가 수정)**: `services/product-readiness/`에 인증 대응 내용을 이어 붙였다. 순서는 01–06 시제품 진단 → 검은 구분 블록 "Part 2 / Certification"(`#certification`) → 07 Coverage · 08 One-Stop · 09 Conducted RF · 10 Failed Tests(영문은 11 KC for Overseas Companies) → 마지막 FAQ. 위쪽 메뉴는 "시제품 진단(`#readiness`) / 인증 대응(`#certification`)"으로 이름을 바꿨고(메인 메뉴의 "인증·제품화 진단"과 겹치지 않게), 스크롤 위치에 따라 `assets/services.js`가 해당 메뉴를 강조한다.
  - 예전 주소 `services/certification/`(한 · 영)은 지우지 않고 이동 페이지로 바꿨다: noindex, canonical → 합친 페이지, `#failed-tests` 같은 위치 표시는 그대로 넘긴다. `tools/seo_head.py` · sitemap에서는 뺐다.
- **첫 화면 질문 문구**: "지금 어디에서 막혀 있나요?"를 제목 크기(최대 34px, 굵게, 위에 청록 짧은 선)로 키웠다.

## 16. 홈 · 진단 페이지 디자인 개편 (2026-12-26)

- **첫 화면 영상**: AI 콘셉트 영상(`hero-assembly-v4.mp4`, 파일은 남겨 둠) 대신 실물 보드 영상 `assets/hero-board.mp4`(12초 반복, 포스터 `hero-board-poster.jpg`). 원본 사진에서 초록 매트를 지우고(ffmpeg geq, 초록 정도로 투명도), 보드 이름 · 날짜 실크와 위 레일의 프로젝트 코드는 지웠다 — **보드 식별 표시는 공개하지 않는다**. LED 5개가 동작하도록 합성: D11 초록 상시, D10 파랑 두 번 깜빡, D4 빨강 상시, D9 주황 · D8 초록 불규칙 깜빡. 작업 파일은 세션 임시 폴더라 남지 않으니, 다시 만들려면 원본 사진부터 같은 순서로.
- **홈 섹션 순서와 배경(어두움 · 밝음 교차)**: 첫 화면(어두움) → 실제 작업 `#proof-section`(밝음, 같은 크기 카드 3개: RF 결과서 · 실제 제품 · PCB 3D Builder) → 인증·제품화 진단(어두움) → 기술 역량(밝음) → 개발 사례(어두움) → 진행 방식(밝음, 단계별 범위 문구 복원) → 기술 자료 · 무료 도구(어두움, 위아래 전체 너비: 자료 2개 → PCB 3D Builder 카드(3단계 설명 복원) → PCB Viewer "곧 공개") → 상담 문의(밝음) → 푸터(어두움). 배경 교차 스타일은 `assets/site.css` 끝 "섹션 배경 교차" 블록.
- **회사 소개 섹션은 넣었다가 사용자 요청으로 삭제**(메뉴 · 푸터 링크 포함). 3D 사옥 버튼은 첫 화면 버튼 줄로 원위치.
- **이름 변경**: 기술 역량 06 "DEV VIBE · AI 기반 소프트웨어 개발" → "하드웨어 연동 소프트웨어"(문의 폼 option 값 `software`는 그대로). 섹션 라벨 번호(01 / …)와 영문 라벨을 한국어로, 두 줄 제목은 첫 화면 · 진단 · 상담만 남김.
- **전체 페이지 공통**: 웹폰트 Pretendard(jsDelivr dynamic subset, 각 HTML의 site.css 앞 `<link>`), 메뉴형 푸터(서비스 · 자료 · 도구 · 회사, 주소). 푸터 링크는 페이지 깊이에 맞춘 상대 경로, 404는 절대 경로.
- **진단 페이지(한 · 영)**: 섹션 11 → 8개로 묶음(`#how` 진행 방법, `#coverage` 인증 범위 · 진행), 따라 내려오는 목차 바 `.svc-toc-bar`(현재 위치는 청록 밑줄, `assets/services.js`가 페이지 순서대로 판단).

## 17. 기술 노트 목록 · 자동 초안 · 진단 바로가기 (2026-12-27)

- **홈 기술 노트 박스**: `tools/build_notes.py`의 `home_block()`이 최신 글 30편(`HOME_MAX`)을 넣는다. 박스 안에서 스크롤, 제목 = 해당 글, 그 밖의 곳 = `/notes/`(덮개 링크 `.home-notes-all`).
- **목록 페이지** `/notes/`는 한 줄에 한 편(`.note-rows`), **글 페이지**에는 떠 있는 말풍선 "나가기"(`.note-exit`)가 있다.
- **자동 초안**: Claude 클라우드 예약 작업 "31ns 기술 노트 격주 초안"이 매주 토요일 09:00(KST)에 `docs/notes-agent.md`를 따라 실행된다. 최근 글이 13일 이내이거나 열린 `notes/` PR이 있으면 건너뛴다.
- **승인**: 글만 담긴 PR은 메일의 승인하기 → 공개하기로 Merge된다(`workers/pcb3d-api`의 `/admin/notes-approve`).
- **홈 진단 섹션**: 바로가기는 청록 버튼 4개(`.review-actions`), 카드 설명은 한 문장. 결과물 · 진행 · 비용 안내는 진단 페이지에만 둔다.

## 18. 첫 화면 보드 8종 영상 (2026-12-27)

- `assets/hero-board.mp4`(PC, 1920) · `hero-board-m.mp4`(767px 이하, 960) · `hero-board-poster.jpg`. 27초 반복(화면 9개가 똑같이 3초마다 전환: 머무름 1.8초 + 이동 1.2초), 소리 없음. 바꿀 때는 한 · 영 홈의 `?v=` 번호를 올린다.
- Blender로 추정 실제 크기(mm) 비율대로 배치하고 카메라가 이동한다. LED · 전류 빛은 연출이며 캡션에 밝혔다.
- 작업 파일은 저장소 밖 `projects/31ns-hero-board-src`. 보드 이름 · 날짜 · 시리얼은 지운 뒤 사용한다(원본 사진은 올리지 않는다).
- 첫 화면 문구 "ISM Band 무선통신", 버튼 이름 "3D 둘러보기"(사옥 표현 삭제).

## 19. 상단 펼침 메뉴 · 진단 버튼 · 라벨 점멸 (2026-12-27)

- **상단 메뉴**: "인증·제품화 진단"과 "PCB Tools"는 이름(`.nav-menu-link`)을 누르면 홈의 해당 섹션으로 가고, 마우스를 올리거나 화살표(`.nav-menu-toggle`)를 누르면 하위 메뉴가 열린다(`assets/home.js`).
- **홈 진단 섹션 버튼**(`.review-links`): 진단 페이지 목차와 같은 구성(시제품 진단 / 인증 대응). 진단 페이지의 섹션 id를 바꾸면 여기도 함께 고친다. 채움색 없이 청록 테두리만.
- **섹션 라벨**(왼쪽 위 작은 글씨): 청록색 + 1.8초 점멸(`label-blink`). 카드 안 라벨은 제외, 동작 줄이기 설정이면 색만. 어두운 섹션을 새로 만들면 `--label:#6fd3d3` 목록에 추가한다.
- **도착 위치**: `html`의 `scroll-padding-top`이 헤더 높이를 이미 더하므로 `scroll-margin-top`에 헤더 높이를 또 더하지 않는다.
- **보드 영상 재생**(2026-12-28): 윈도우 '애니메이션 효과'를 끈 PC(`prefers-reduced-motion: reduce`)에서 영상이 숨겨지던 규칙을 없앴다. 항상 재생하고 캡션 옆 "영상 멈춤" 버튼(`.hero-board-toggle`, `assets/home.js`)으로 멈춘다. 라벨 점멸은 이 설정을 그대로 따른다.

## 20. PCB Viewer-Lite 공개 · PCB 3D Builder 주소 이동 (2026-12-28)

- **주소**: PCB 3D Builder는 `/pcb-3d-builder/`(한 · 영, 가이드 · Q&A 포함)로 옮겼고, `/pcb-viewer/`는 PCB Viewer 페이지다. 사용자 결정으로 옛 주소 넘겨주기는 없다. 이 문서 앞쪽의 `pcb-viewer` 경로는 옛 기록이다.
- **공용 파일**: `assets/pcb-viewer.js` · `assets/pcb-viewer.css`는 두 제품이 함께 쓴다(이름만 옛것). 다운로드 구역의 `data-product="viewer"`가 제품을 정한다.
- **PCB Viewer 원고 · 그림**: 소스 저장소 `promisesmk/Antigravity-Windows`의 `docs/PCB_Viewer_홈페이지_공개.md`, `docs/pcb_viewer_images/` → `assets/pcb-viewer/*.webp`. 원고에 없는 기능은 쓰지 않는다. 그림이 있는 페이지에는 예제 보드 출처를 남긴다.
- **홈**: `#pcb-builder-section` 아래 `#pcb-viewer-section`. 두 카드는 같은 배치(소개 | 그림, 아래 3단계)다.
- **서버**: 제품 구분은 `docs/PCB3D-DOWNLOAD.md` 0장.
- **홈 "실제 작업"**: 카드 4개(RF 결과서 · 실제 제품 · PCB 3D Builder · PCB Viewer). 1200px 이상 한 줄, 700~1199px 2 × 2, 그 아래 한 장씩.
- **홈 구조를 바꾸면** `projects/31ns-3d-hq`에서 `npm test`를 실행해 3D 패널이 비지 않는지 확인한다(2026-12-28에 비어 있던 것을 복구).

### 두 프로그램 검색 노출 보완 (2026-12-28)

- PCB Viewer · PCB 3D Builder 소개와 가이드의 H1 · 첫 문단에 검색어(무료 PCB · 거버 뷰어, 3D STEP 변환)를 넣음. 3D Builder FAQ 14, 진단 페이지 "보낼 파일", 기술 노트에서 PCB Viewer로 링크.
- 화면의 로고는 `assets/brand-logo.webp`(15KB). `brand-logo.png`는 구조화 데이터용으로 유지. 두 소개 페이지 첫 그림은 `-800.webp`를 `srcset`으로 함께 제공하므로 그림을 바꾸면 둘 다 교체.

### 상단 "무료 다운로드" 선택 창 (2026-12-28)

- 모든 페이지의 헤더 `.download-menu`(`<details>`)에서 PCB 3D Builder / PCB Viewer를 고른 뒤 각 `#download`로 이동. 닫기 동작은 `assets/home.js` · `assets/resources.js` 끝. 휴대폰 메뉴는 두 링크를 바로 표시. 기술 노트 헤더는 `tools/build_notes.py`에 같은 코드가 있으므로 함께 수정.

## 21. PCB Viewer 그림 교체 · 무료 도구 카드 두 장 (2026-12-29)

- **그림 11개**(드릴 구멍 노랑): 원본은 `promisesmk/Antigravity-Windows`의 `docs/pcb_viewer_images/web/`, 지시는 같은 저장소의 `docs/PCB_Viewer_홈페이지_그림교체.md`. 이름과 크기가 같아 HTML은 그대로.
- **첫 화면 '지금 어디에서 막혀 있나요?'**: 무료 도구 칸을 `li.hero-pick-pair` 안에 `a.hero-pick.hero-pick-half` 두 장(PCB 3D Builder · PCB Viewer)으로. 3D 페이지는 `a.hero-pick`을 읽으므로 자동으로 7줄이 되고, 3D 쪽 `hq.css`에서 줄 간격을 줄임.

## 22. 상단 메뉴 순서 · 도착 위치 (2026-12-29)

- 홈 메뉴 순서: 인증·제품화 진단 · 기술 역량 · 개발 사례 · **PCB Tools** · **기술 자료** (한 · 영, PC · 휴대폰).
- **PCB Tools** → `#technical-resources-section`(라벨 · 제목부터 첫 카드까지 보이게 `scroll-margin-top:-70px`). 펼침 메뉴의 두 항목은 각 카드로.
- **기술 자료** → `#resource-list-section`(자료 목록과 기술 노트). 2.4GHz · RF Q&A · 기술 노트 페이지의 "기술 자료" 링크도 같은 곳.
- 두 메뉴의 대상이 한 구역 안에 있어 밑줄은 `assets/home.js`의 `markNav()`가 스크롤 위치로 정함.
- 라벨: 구역 라벨은 "무료 도구"만, "기술 자료" · "기술 노트" 라벨도 점멸(`label-blink`). 3D 4층 안내판은 `#resource-list-section`의 라벨을 읽음.
- 주의: `tools/build_notes.py` 실행 뒤에는 반드시 `tools/seo_head.py`를 실행(기술 노트 페이지의 검색 정보가 다시 들어감).

## 23. PCB 3D Builder 4.1.0 반영 (2026-12-30)

- 근거: `promisesmk/Antigravity-Windows`(비공개)의 `docs/PCB3D_홈페이지_4.1.0.md`. 홈 카드, 소개, 가이드와 영문판, 검색 정보를 4.1 기준으로 바꿨다.
- **그림 · 영상 버전**: 이름이 같은 파일을 덮어썼으므로 HTML의 `assets/pcb3d/*`, `pcb3d-demo*` 주소에 `?v=410`을 붙였다. 다음에 그림을 바꾸면 이 숫자를 올린다. 링크 미리보기 그림은 `tools/seo_head.py`의 `PCB_OG`에 있다.
- **03 주요 기능의 넓은 카드**: `.pv-use-wide`(두 칸, 글 + 그림). 카드가 3열에 꽉 차게 맞춰져 있으니 카드를 더하거나 뺄 때 줄이 비지 않는지 본다.
- **가이드 그림 확대**: 3D Builder 가이드에도 `pcb-quickguide.js`와 `data-qg-lightbox` 창을 넣었다. 번호가 필요한 목록은 `<ol class="pv-guide-order">`를 쓴다(기본 `ol`은 번호가 숨겨진다).
- **표기**: 예시 보드 이름은 31NS-Tech만 쓴다. Claude는 본문의 기능 설명에만 쓰고 제목 · 검색 정보 · 제품 이름에는 넣지 않으며, "Anthropic과 제휴 관계가 아닙니다"를 함께 적는다.
- `pcb3d-demo.mp4`는 3D 페이지의 옥상 화면에도 쓰인다.
- **보드 그림의 전원 커넥터는 2핀이 맞다** (2026-12-30 수정). 대표 그림, 링크 미리보기, 윗면 · 아랫면, 예시 영상과 포스터는 2핀 STEP으로 다시 그렸고, 보드 글자는 "31NS-Tech"만 남기고 날짜를 뺐다. 지시서 자료(`docs/pcb3d_homepage_410`)의 같은 이름 그림은 4핀이므로 다시 덮어쓰지 않는다.
- 프로그램 화면 3장(`step4-board-top`, `step4-parts-3d`, `step6-step-save`)은 커넥터 모양과 날짜만 STEP 치수에 맞춰 고친 것이다. 윈도우에서 2핀으로 다시 캡처하면 그것으로 바꾼다.
- 렌더링 도구는 저장소 밖 `projects/31ns-pcb3d-render-src`(Blender만 있으면 됨).

## 24. 두 줄 제목의 문장 부호 (2026-12-30)

- 두 줄로 나뉜 제목은 앞줄을 쉼표, 뒷줄을 마침표로 끝낸다(예: "동작한다고, / 출시할 수 있는 건 아니니까."). 한 · 영 모두 같다. 영어는 두 문장이 되면 but · and 같은 연결어를 넣는다.
- 완전한 문장으로 된 본문 설명은 그대로 마침표를 쓴다.

## 25. 지금의 작업 순서와 지킬 규칙 (2026-12-31, Windows PC로 이전)

**저장소**: 홈페이지 `promisesmk/31ns-Home_renual_260808`(공개), 3D 페이지 `promisesmk/31ns-3d-hq`(비공개). 두 폴더를 나란히 둔다. 3D는 홈페이지를 배포할 때 `/3d/`로 합쳐지므로, 3D만 고쳤을 때도 홈페이지 저장소에서 배포한다.

**작업 순서**
1. `git fetch` 후 최신 `main`에서 새 브랜치를 만든다. `main`은 매일 03:00(한국 시간)에 자동 배포되므로 확인 전에는 합치지 않는다.
2. 한 · 영 페이지를 함께 고치고 `python3 tools/seo_head.py`를 실행한다(검색 정보와 사이트맵을 다시 만듦).
3. 로컬 화면을 PC와 휴대폰 폭으로 확인하고, 사용자에게 보여 준 뒤 배포 확인을 받는다.
4. 2D 홈의 구역이나 무료 도구를 바꿨으면 3D 저장소에서 `node --test tools/check-exhibits.test.mjs`를 실행한다.
5. 커밋 · 푸시하고 `main`에 합친 뒤 `gh workflow run deploy.yml --repo promisesmk/31ns-Home_renual_260808 --ref main`. 푸시만으로는 배포되지 않는다.
6. 실제 사이트를 열어 확인한다. 브라우저 저장 시간 때문에 10분쯤 옛 화면이 보일 수 있다.

**내용 규칙**
- 수정 설계는 OrCAD(회로도)와 PADS(PCB)로만 한다. KiCad 보드는 회로도부터 다시 그려 PADS로 재설계하고, KiCad 유지를 원하면 별도 CAD 업체가 필요하다고 안내한다.
- 측정 능력: RF 전도 측정과 튜닝은 자체, VNA 측정은 협력 업체 장비, EMC · 방사 측정과 판정은 공인 시험기관. "장비 보유", "자체 장비"라고 쓰지 않는다.
- 메뉴와 서비스 이름에 "AI"를 넣지 않는다.
- 카카오톡과 전화번호는 공개하지 않는다.
- 실물 보드의 이름 · 날짜 · 프로젝트 코드 · 시리얼은 지우고 공개한다. 원본 사진과 설계 파일(STEP · ASC)은 저장소에 올리지 않는다.
- PCB Viewer 소개에 다른 회사 CAD 뷰어 이름과 Lite에 없는 기능을 쓰지 않는다. 예제 보드의 출처 표기는 지우지 않는다.
- 확인하지 않은 가격 · 고객사 · 실적 · 기능을 지어내지 않는다.
- 지울 범위가 모호한 요청은 무엇을 지울지 먼저 보여 주고 확인받는다. 이미 공개한 페이지 주소는 없애지 않는다.
- 상담 폼과 다운로드 서버(`workers/pcb3d-api`)는 요청이 있을 때만 고친다. 비밀값은 저장소에 넣지 않는다.

**알아 둘 것**
- 로컬(`localhost` · `127.0.0.1`) 화면은 시험용 서버 `127.0.0.1:8787`을 찾는다(`assets/pcb3d-config.js`). 서버가 꺼져 있으면 다운로드 구역에 "준비 중"이 나오고 [PDF 보기]가 숨겨진다. 실제 사이트는 정상이다.
- 설치 파일과 설명서는 릴리스 저장소(`PCB3D-Releases`, `PCB-Viewer-Releases`)에서 가져온다. 릴리스 파일을 바꾸면 서버가 이전 정보를 최대 10분 기억해 설명서가 가끔 열리지 않을 수 있다.
- PCB Viewer 0.2.0의 설치 파일 크기는 다운로드 구역 표시(87.4 MB)에 맞춰 "약 87MB"로 적었다. 지시서의 92MB와 계산 방식만 다르다.
- 영상과 렌더링 원본(`31ns-hero-board-src`, `31ns-pcb3d-render-src`)은 GitHub에 없고, 맥에서 `31ns_윈도우이전_2026-12-31.zip`으로 전달했다. 도구는 맥 기준이라 Windows에서는 시험하지 않았다.

## 26. 새 버전 안내 메일 대상 수정 (2027-01-02, Windows PC)

- **증상**: 새 릴리스를 처음 점검한 날 알림 동의자가 0명이면 관리자 예고 없이 일정만 남고, 그 뒤 첫 동의자가 생기면 이미 받은 버전의 "업데이트 안내"가 예고 없이 나갔다.
- **수정**: 안내 대상은 릴리스가 공개되기 전에 동의한 사람만(`workers/pcb3d-api/src/index.js`의 `noticeAudience`, 수동 발송도 같음). 대상이 없으면 일정을 만들지 않고, 예고 메일이 실패하면 다음 점검에서 예고부터 다시 한다. 관리 화면에 동의자 수와 안내 대상 수를 따로 보여 준다.
- **시험**: `tests/notice-auto.test.mjs`가 날짜를 넘기며 누구에게 메일이 나가는지 본다.
- 같은 릴리스의 파일만 바꿔 올리면 공개 시각이 그대로라 안내가 다시 나가지 않는다.
