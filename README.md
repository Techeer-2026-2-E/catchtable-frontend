# catchtable-frontend

Techeer 2026-2 E팀 — 실시간 예약/웨이팅 플랫폼 (캐치테이블 클론) 프론트엔드

## 문서와 AI 협업

| 처음 확인할 내용 | 위치 |
| --- | --- |
| Codex·Claude 공통 작업 규칙 | [AGENTS.md](AGENTS.md), Claude 진입점 [CLAUDE.md](CLAUDE.md) |
| 구성·실행·검증·Notion 정본 | [프로젝트 기준](docs/PROJECT.md) |
| 팀원별 도구 연결과 작업 순서 | [협업 안내](docs/ai-workflow.md) |
| 이슈·PR·AI 작업 지시 | [이슈](.github/ISSUE_TEMPLATE/task.md), [PR](.github/pull_request_template.md), [작업 지시](docs/templates/task-brief.md) |
| 변경 이유와 검증 기록 | [work-log](work-log/README.md) |
| 미결정·계약 차이 | [확인할 사항](docs/OPEN_ITEMS.md) |

2026-10-29부터 `main`에도 `dev`의 앱 코드가 함께 있습니다 (dev → main 통합). `dev`에는 위 문서가 아직 없으므로 `dev`에서 작업할 때는 [main의 AGENTS.md](https://github.com/Techeer-2026-2-E/catchtable-frontend/blob/main/AGENTS.md)를 함께 전달합니다.

## 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 빌드 | Vite, TypeScript |
| UI | React 19 |
| 라우팅 | React Router |
| 서버 상태 | TanStack Query |
| 클라이언트 상태 | Zustand |
| HTTP | axios |
| 날짜 | dayjs |
| 린트 | oxlint |

## 시작하기

```bash
npm install
cp .env.example .env
npm run dev          # http://localhost:5173
```

- 로컬에서는 Vite 프록시가 `/api` 요청을 백엔드(`VITE_API_PROXY_TARGET`, 기본 `http://localhost:8080`)로 넘깁니다.
- 백엔드: [catchtable-backend](https://github.com/Techeer-2026-2-E/catchtable-backend) (Spring Boot)

## 폴더 구조 (FSD 기반)

```
src/
├── app/                        # 앱 진입점 + 전역 설정
│   ├── providers/              # QueryProvider 등
│   ├── router/                 # 라우트 정의
│   │   └── layouts/            # RootLayout(고객), OwnerLayout(점주 전용)
│   ├── styles/
│   └── App.tsx
│
├── pages/                      # 라우트 단위 화면
│   ├── home/                   # 메인 (카테고리·매장 목록)
│   ├── search/                 # 매장 검색 / 조건별 목록
│   ├── store-detail/           # 매장 상세
│   ├── reservation/            # 예약하기 (날짜·인원·시간)
│   ├── reservation-detail/     # 예약 상세
│   ├── payment-checkout/       # 예약금 결제 (선점 남은 시간·결제창)
│   ├── payment-result/         # 결제창 복귀 (승인·실패)
│   ├── payments/ · payment-detail/  # 결제 내역·상세
│   ├── waiting/                # 내 웨이팅 (실시간 순번)
│   ├── mypage/                 # 예약·웨이팅 내역, 회원정보
│   ├── notifications/
│   ├── login/(시작 화면) · not-found/
│   └── owner/                  # 점주
│       ├── dashboard/          # 내 매장 목록
│       ├── store/              # 매장 정보·영업시간·예약 정책
│       ├── tables/             # 좌석(테이블) 설정
│       ├── reservations/       # 예약 운영
│       └── waitings/           # 웨이팅 운영
│
├── features/                   # 도메인별 핵심 로직 (api / hooks / store / components)
│   ├── auth/                   # 시작 회원 선택(X-Member-Id)·RequireAuth
│   ├── member/                 # /api/user/members/me
│   ├── store-search/           # /api/user/stores, /categories
│   ├── store-detail/           # /api/user/stores/{storeId}
│   ├── reservation/            # /api/user/reservations — 예약 폼 스토어, 가능 시간 조회
│   ├── waiting/                # /api/user/waitings
│   ├── notification/           # /api/user/notifications/subscribe (SSE)
│   ├── owner-store/            # /api/owner/stores — 매장·테이블 관리
│   ├── owner-reservation/      # /api/owner/reservations
│   └── owner-waiting/          # /api/owner/waitings
│
├── entities/                   # 공통 도메인 타입 (백엔드 DTO·enum 기준)
│
├── shared/
│   ├── ui/                     # Button, Input, Modal …
│   ├── lib/                    # axios(토큰 재발급), queryClient, dayjs, 포맷터, 에러 헬퍼
│   ├── hooks/                  # useDebounce …
│   └── config/                 # env, 라우트 경로 상수(ROUTES, paths)
│
└── main.tsx
```

### 레이어 의존 규칙

```
app → pages → features → entities → shared
```

- 위 레이어는 아래 레이어만 import 합니다. (역방향 ❌)
- 같은 레이어끼리 import 하지 않습니다. (`features/reservation` → `features/waiting` ❌) 여러 feature 조합은 `pages`에서 합니다.
- 다른 슬라이스는 `index.ts`(public API)로만 import 합니다.

```ts
import { useReservationForm } from '@/features/reservation'            // ✅
import { useReservationForm } from '@/features/reservation/hooks/...'  // ❌
```

### 디자인 시스템

Figma「Design System」을 코드로 옮긴 것. 새 화면은 아래를 조합해서 만듭니다.

- **토큰** `shared/styles/tokens.css` — 색·간격·반경·그림자 CSS 변수. 화면에서는 의미 색(`--color-*`)만 사용
- **텍스트 스타일** `shared/styles/typography.css` — `t-title-20`, `t-headline-16`, `t-body-14`, `t-caption-13` …
- **폰트** IBM Plex Sans KR (Google Fonts)
- **공통 컴포넌트** `shared/ui` — Button, Chip, Badge, TopBar, Page/Section, BottomSheet, Dialog, Calendar, ListItem, Banner, Toast …
- **스타일링** CSS Modules (`*.module.css`)
- **아이콘** lucide-react

색 사용 원칙

- 노랑(primary) = 지금 할 행동. **한 화면에 노랑 CTA 1개**, 보조 액션은 soft/outline
- 갈색(secondary) = 선택 상태 (칩, 토글 on)
- 상태 배지는 대부분 neutral/brand. 노랑은 "입장 호출"처럼 즉시 행동이 필요할 때, 빨강은 노쇼 등 예외에만

### 목 API (MSW)

[MSW](https://mswjs.io) 목 서버가 `/api/*` 요청에 응답합니다. **백엔드 dev 에 있는 API·필드만** 같은 형식으로 흉내 내므로,
백엔드를 켜지 않고도 화면을 확인할 수 있고 `VITE_API_MOCKING=false` 로 바꾸면 그대로 실제 백엔드에 붙습니다.

- **켜고 끄기**: 개발 서버(`npm run dev`)에서는 기본으로 켜져 있음. `.env` 에 `VITE_API_MOCKING=false` 면 실제 백엔드(Vite 프록시)로 요청
  (빌드본에서 목을 쓰려면 `VITE_API_MOCKING=true`)
- **시작 계정**: 백엔드에 로그인·회원가입 API 가 없어 시작 화면의「고객으로 시작 / 점주로 시작」이 회원 1·2 의 id 를
  `X-Member-Id` 헤더로 보냄 (백엔드 `scripts/local-seed.sql` 과 같은 id, 운영 인증 아님)
- **점주 매장**: 내 매장 목록 API 가 없어 `VITE_OWNER_STORE_IDS` 의 매장을 보여줌 (기본: 실제 백엔드 `1`, 목 API `2,4`)
- **데이터**: `src/mocks/db.ts` 시드가 브라우저 localStorage 에 저장되어 새로고침해도 유지되고, 날짜가 바뀌면 다시 생성됨.
  초기화는 콘솔에서 `__mockDb.reset()`
- **실시간**: 웨이팅 순번이 15초마다 앞당겨지고, 차례가 되면 호출 알림(SSE)이 옴. 호출 후 제한시간이 지나면 순번 만료
- **계약 기준**: 백엔드 dev 구현 DTO. 백엔드에 없는 기능·필드는 화면과 목에서 뺐음
  ([작업 기록](work-log/2026-10-29-backend-api-integration.md))

| 폴더 | 내용 |
| --- | --- |
| `src/mocks/db.ts` | 시드 데이터 · 저장 |
| `src/mocks/logic.ts` | 예약 가능 시간 계산, 순번, 알림, 자동 이용 완료·만료 같은 서버 로직 |
| `src/mocks/handlers/*` | 도메인별 핸들러 (members, stores, reservations, waitings, notifications, reviews, owner) |

### 검색·예약 연동 기준 (2026-10-31)

목록은 `stores/page/size/hasNext` 객체를 사용하며, 10개씩 `더 보기`로 추가합니다. 식당 이름은 입력 후 300ms가 지나면 서버의 `keyword`로 검색합니다. 검색에서 누른 날짜·시간·인원은 매장 상세 예약 시트로 이어집니다.

다음 페이지를 불러오지 못하면 기존 목록을 유지하고 하단에서 재시도합니다. 검색에서 전달한 날짜는 해당 달력의 달과 선택 표시에 반영합니다. 예약 인원 옵션은 검색과 같은 1~20명이며 실제 수용 가능 여부는 서버가 판단합니다.

상세 응답의 `reservationEnabled=false`는 예약을 지원하지 않는 공공 매장입니다. 예약 버튼과 직접 예약 진입을 막고 사유를 표시합니다. `true`여도 날짜별 가용성과 생성 성공을 보장하지 않으므로 서버의 예약 가능 시간을 다시 확인합니다. 잔여 수량은 테이블 단위입니다.

브레이크타임은 요일별로 편집합니다. 자정을 넘긴 새벽 예약은 해당 요일의 달력 표시만으로 차단하지 않고 서버 응답을 따릅니다. 재고 충돌 시 날짜·인원을 유지하고 시간을 다시 선택합니다. [변경·검증·남은 계약 차이](work-log/2026-10-31-api-integration-fixes.md)를 참조하세요.

웨이팅 호출 수락은 `CALLED`를 유지합니다. 고객 상세와 점주 목록의 `respondedAt`·`arrivalIntent`로 방문 예정 여부를 표시하며, 수락만으로 착석 처리하거나 제한시간을 연장하지 않습니다. 새로고침 뒤에는 조회 응답으로 표시를 복구합니다.

### 유료 예약 로컬 검증

`npm test`는 선점 만료·승인 보호·결과 불명·환불 기준·미확정 승인 환불 화면의 자동 검사를 실행합니다. 최종 로컬31개 통과이며 `npm run lint`, `npm run build`와 구분합니다.

자동 검사의 실행 환경은 Node22.22.2 이상(22.x),24.15 이상(24.x),26 이상입니다. 이번 검증은 Node26.12.0/npm11.20.0에서 수행했습니다.

실제 API 모드(`VITE_API_MOCKING=false`)에서는 `VITE_TOSS_CLIENT_KEY`가 없으면 결제를 시작하지 않습니다. 키가 없다는 이유로 합성 거래 키를 실제 백엔드에 보내지 않습니다. 개발 서버의 MSW는 결제창 없이 목 승인으로 이동합니다. 일회용 DB·fake PG로 실행한 로컬 백엔드에 연결할 때만 `VITE_TOSS_SIMULATION=true`를 명시할 수 있으며 배포 빌드에서는 항상 꺼집니다. 실제 Toss에 연결한 서버에서는 사용하지 않습니다.

이번 [선점·결제 검증 기록](work-log/2026-11-04-paid-reservation-flow.md#2026-11-05-선점결제-후속)은 실제 기능33 설정을 읽는 로컬 백엔드·PostgreSQL16·fake PG 결과입니다. 실제 Toss 인증·승인·환불과 배포 완료를 뜻하지 않습니다.

결제 전 정책 고지와 미확정 승인 전액 환불에는 백엔드 V33 및 prepare의 정책4필드·`POST/GET /payments/{id}/unconfirmed-refund`가 필요합니다. 백엔드를 먼저 적용합니다. 환불202는 접수이며 REQUESTED/UNKNOWN에서는 같은 키로 결과를 확인합니다. [추가 구현과 재시작 검증](work-log/2026-11-04-paid-reservation-flow.md#2026-11-05-추가--정책-고지와-미확정-승인-환불)을 참조하세요.

### 상태 관리

- 서버 데이터 → **TanStack Query** (query key는 각 feature의 `api/queryKeys.ts`)
- 여러 화면에 걸친 클라이언트 상태 → **Zustand** (`features/*/store`)
- 컴포넌트 내부 상태 → `useState`

## 코드 컨벤션

- 기능이 드러나는 파일명을 사용하고, 컴포넌트는 PascalCase (`StoreDetailPage.tsx`)
- 훅은 `useCamelCase.ts`, 폴더는 `kebab-case`
- `let`, `const`만 사용 (`var` ❌)
- 스타일 단위는 `rem`, `%` 우선
- 경로 별칭 `@/` → `src/`, 같은 슬라이스 내부는 상대경로
- 라우트 경로는 `shared/config/routes.ts`의 `ROUTES` / `paths` 사용
- 린트 무시 주석보다 실제 오류 해결 우선

## Git 규칙

### 브랜치

| 브랜치 | 용도 |
| --- | --- |
| `main` | 발표·배포 기준 (dev → main PR만) |
| `dev` | 개발 통합, 기본 브랜치 |
| `feat/*`, `fix/*` … | 작업용, 머지 후 삭제 |

브랜치 이름: `<type>/<짧은-설명>` (예: `feat/store-detail`, `fix/waiting-order`)

> 기존 `main` 안내는 `feature/<이슈번호>-<설명>` 표기를 사용했습니다. 두 표기의 정리는 [확인할 사항](docs/OPEN_ITEMS.md#브랜치-안내와-적용-범위--2026-10-27-확인)에서 팀이 결정합니다.

### 커밋 메시지

```
<type>: <제목>

<본문 (선택) — 무엇을, 왜, 어떻게>
```

| type | 용도 |
| --- | --- |
| `feat` | 새 기능 |
| `fix` | 버그 수정 |
| `refactor` | 동작 변화 없는 구조 개선 |
| `test` | 테스트 추가·수정 |
| `docs` | 문서 |
| `chore` | 빌드·설정·의존성 |
| `ci` | CI 설정 |
| `style` | 포맷팅 (로직 변화 없음) |

### PR

- 대상은 `dev` (main 직접 PR·push 금지), push 전 pull로 충돌 해결
- 제목은 커밋 형식과 동일 (예: `feat: 매장 상세 페이지`)
- 리뷰어 최소 1명 승인 + CI 통과 후 머지

### 머지 방식

- `feat/*`·`fix/*` → `dev` : **Squash and merge** (PR 제목이 곧 커밋 메시지)
- `dev` → `main` : **Merge commit**
- Rebase merge는 사용하지 않습니다.
