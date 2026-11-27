# 생태계 복원단: 숲속 호수를 다시 맑게! (교실용 협동 게임)

초등학생 한 반(20~24명)이 한 호수에 모여 뜰채로 쓰레기를 건지고, 분리배출을 하며 호수를 되살리는 웹 2D 협동 게임입니다.
크롬북 브라우저에서 마우스·키보드로 하고, 화면은 태블릿 크기까지 맞춰져 있습니다.

- **혼자 하기**: 서버 없이도 열립니다. 기록은 그 브라우저에만 남습니다.
- **함께 하기**: 선생님 서버를 켜 두면 반 전체가 같은 호수에서 함께 합니다. 처음 들어올 때 **참가 코드**가 필요합니다.

이 저장소에는 특정 서버 주소가 들어 있지 않습니다. 게임 화면은 **자기를 열어 준 서버**에 붙습니다.
그래서 선생님 서버에서 켜고, 학생들에게 그 서버 주소만 알려 주면 됩니다.

---

## 1. 준비물

- 학생들이 접속할 수 있는 서버 한 대 (클라우드 서버, 학교 서버, 교실 PC 등)
  - 메모리 256MB 정도면 한 반이 충분히 합니다.
  - 학생 기기와 **같은 망에서 보이는 주소**여야 합니다. 학교는 교사망과 학생망이 나뉜 경우가 많아서, 교실 PC로 하면 학생 크롬북이 못 들어올 수 있습니다. 그럴 때는 바깥 클라우드 서버를 쓰세요.
- 아래 둘 중 하나
  - **Docker** (권장)
  - **Node.js 24** 이상

## 2. 받아 오기

```bash
git clone https://github.com/kimmokdong/eco-clean.git lake
cd lake
cp .env.example .env
```

`.env` 를 열어 `LAKE_CODE=` 뒤에 우리 반 **참가 코드**를 적습니다. 짐작하기 어려운 것으로 정하세요.
`.env` 는 `.gitignore` 에 들어 있어서 깃허브에 올라가지 않습니다.

## 3-A. Docker로 켜기 (권장)

```bash
docker compose up -d --build
```

- 주소: `http://<서버 주소>:5190`
- 상태 확인: `http://<서버 주소>:5190/api/status` → `{"online":0,"purity":0}` 처럼 나오면 정상입니다.
- 끄기: `docker compose down` (기록은 남습니다)
- 업데이트: `git pull` 뒤 `docker compose up -d --build`

## 3-B. Node.js로 바로 켜기

```bash
npm ci
npm run build
LAKE_CODE=우리반코드 npm run server
```

Windows PowerShell에서는 `$env:LAKE_CODE="우리반코드"; npm run server` 로 실행합니다.
기록은 `data/` 폴더에 쌓입니다. 서버를 계속 켜 두려면 `pm2`, `systemd` 같은 도구를 쓰세요.

## 4. (선택) 도메인과 HTTPS

IP와 포트로도 됩니다. 도메인이 있으면 HTTPS로 여는 편이 학교 망에서 잘 열립니다.
`deploy/Caddyfile.example` 를 참고해 [Caddy](https://caddyserver.com/)를 앞에 두면 인증서를 자동으로 받아 옵니다.
다른 프록시(nginx 등)를 쓴다면 `/ws` 경로의 **WebSocket 업그레이드**를 꼭 넘겨 주세요.

## 5. 수업에서 쓰기

1. 학생들에게 서버 주소와 참가 코드를 알려 줍니다.
2. 학생은 **함께 하기** → 참가 코드 → 이름(한글·영어·숫자 2~6글자)과 모자를 골라 캐릭터를 만듭니다.
3. 같은 기기로 다시 들어오면 코드를 다시 넣지 않아도 자기 캐릭터로 이어집니다.

설정값(환경 변수):

| 이름 | 기본값 | 뜻 |
|---|---|---|
| `LAKE_CODE` | (꼭 정해야 함) | 참가 코드 |
| `PORT` | `5190` | 서버 포트 |
| `LAKE_DATA` | `data` (Docker는 `/data`) | 기록 저장 폴더 |

한 서버에 캐릭터는 60명, 동시에 들어와 있는 사람은 40명까지입니다(`server/main.ts` 위쪽의 `MAX_ACCOUNTS`, `MAX_ONLINE`).

### 기록과 새 반 시작

- 호수 상태와 캐릭터는 `world.json` 에 몇 초마다 저장되고, 하루에 한 번 `backup/` 에 사본이 남습니다.
- 새 반(또는 새 학기)으로 처음부터 하려면 서버를 끄고 기록을 치운 뒤 다시 켭니다.
  - Docker: `docker compose down -v` (`-v` 가 기록 볼륨까지 지웁니다. 되돌릴 수 없으니 필요하면 먼저 백업하세요.)
  - Node.js: `data/` 폴더를 다른 곳으로 옮깁니다.
- 반을 여러 개 동시에 돌리려면 폴더를 따로 받아 **포트와 참가 코드를 다르게** 해서 하나씩 켜세요.

### 학생 정보에 대해

서버에는 학생이 정한 **캐릭터 이름**, 접속 시각(`timelapse/joins.log`), 정화율이 1% 오를 때마다의 호수 모습과 기록(`timelapse/NNN.json`, 나중에 기념 영상 재료)이 저장됩니다.
실명 대신 별명을 쓰게 하고, 학년이 끝나면 기록을 지우는 것을 권합니다.

## 6. 고쳐서 쓰기 (개발)

```bash
npm ci
LAKE_CODE=test npm run server   # 함께 하기 서버 (5190)
npm run dev                     # 다른 창에서. 화면 개발 서버, /ws 와 /api 는 5190 으로 넘김
npm run check                   # 판정 점검
```

- `src/` 게임 화면(PixiJS), `server/` 함께 하기 서버, `public/` 그림·질감
- 능력·가격·쓰레기 등급 같은 숫자는 `src/growth.ts` 에 모여 있습니다.

## 쓰인 것

- [PixiJS](https://pixijs.com/) (MIT), [ws](https://github.com/websockets/ws) (MIT), [Vite](https://vite.dev/) (MIT)
- 글씨체 [Jua](https://fonts.google.com/specimen/Jua) (SIL Open Font License 1.1, `@fontsource/jua`)
