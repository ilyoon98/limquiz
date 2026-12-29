# 림퀴즈

림버스 컴퍼니 콘텐츠(인격, 스킬, 덱, EGO, EGO 기프트)를 맞히는 웹 기반 퀴즈 모음입니다.

## 인격 데이터 수정 방법

`CharacterTable.xlsx` 파일만 편집하고 git에 push하면 됩니다.  
Vercel이 빌드 시 자동으로 `data.json`을 다시 생성해서 반영합니다.  
`index.html`을 직접 수정할 필요는 없습니다.

### 엑셀 파일 구조

- 파일명: `CharacterTable.xlsx`
- 시트: `CharacterData` (변환 대상)
- 컬럼: `수감자`, `인격명`, `성급`, `소속1`, `소속2`, `소속3`, `키워드1`, `키워드2`, `키워드3`
- 시트 `출처_메모`는 변환에서 제외됩니다.

### 인격 두들 판정 규칙

- 수감자, 인격명, 성급은 같은 열의 값이 같으면 `일치`, 다르면 `불일치`입니다.
- 소속과 키워드는 같은 열에 있으면 `일치`, 정답의 다른 소속·키워드 열에 있으면 `순서 다름`, 정답에 없으면 `불일치`입니다.
- 빈 칸은 정답의 같은 열도 비어 있을 때만 `일치`입니다.
- `npm run check:identity-judge`로 소속·키워드의 초록/노랑/빨강 판정을 검사합니다.

## 로컬 개발

```bash
npm install
npm run build   # JSON 데이터와 로컬 파일용 local-data.js 생성
npx serve .     # 로컬 서버 실행 후 http://localhost:3000 접속
```

빌드 후에는 `index.html`을 직접 열어도 됩니다. 파일로 열면 같은 폴더의
`local-data.js`를 사용하므로, 엑셀 데이터를 수정한 뒤에는 빌드를 다시 실행하세요.

## 도상구축 도감

`archive.html`의 도상구축 탭은 인격명, 이미지, 스킬, 소속을 기존 도감과 공유합니다.
인격을 추가할 때는 `archive-schema-data.js`의 `identities`에도 같은 ID로
`[코스트, ...팩 키워드와 팩 소속]`을 등록하세요. 팩의 분류가 일반 도감과 다를 수 있습니다.
코스트가 미확인인 인격은 등록 전까지 도상구축에서 제외합니다.

팩의 인격 코스트 분포는 `costRates`, E.G.O 위험 등급 분포는 `egoRates`에서 관리합니다.
미확인 분포는 `null`로 둡니다. 인격별 등장 확률은 `archive-schema-core.js`에서 계산한 추정치입니다.
팩 출현 기록은 도상, 전투 종류, 팩 이름별로 브라우저에 저장합니다.

`npm run build` 후 `npm run check:schemacraft`로 인격 ID, 확률 분포, 팩 비교와 랜덤 편성을 검사합니다.

## 이미지 퀴즈

홈의 **관리자 식별 교육**에서 인물, 보스 아이콘, 패닉 유형 퀴즈로 이동합니다.
세 모드 모두 전체 자료에서 바로 출제하며, 힌트 없이 문제당 한 번만 제출합니다.
빈 입력은 제출하지 않으며, 등록되지 않은 이름도 제출하면 오답으로 처리합니다.
자동완성 목록 없이 이름 또는 등록된 별명을 직접 입력하고, ‘제출하기’ 또는 Enter로 제출합니다.
정답·오답 모두 정답을 보여주며, Enter 또는 다음 문제 버튼으로 진행하면 입력란에 포커스가 돌아옵니다.
패닉 유형은 정답을 보여줄 때 그 유형의 사기저하·패닉 효과도 함께 보여줍니다. 문제를 푸는 동안에는 보이지 않습니다.
이번 세션 기록에는 완료한 문제의 정답 이미지·이름과 정답/오답 여부만 보여줍니다.
세션 목록은 `sessionStorage`에 저장하여 같은 탭의 새로고침과 모드 이동 후에도 유지합니다.
완료 기록은 모드별·탭별 세션 하나로 묶어 `limbus_results_v2`에 저장하며, 매 문제마다 같은 기록의 문제 수·정답 수를 갱신합니다. 홈에는 정답 수/문제 수와 정답률을 표시합니다. 같은 세션에서 이미 저장한 개별 문제 기록은 요약으로 합치고, 이전 세션 기록은 유지합니다.
정답·문제 전환 연출은 자동으로 재생됩니다.

- `visualQuizData.json`: 배포용 정답·등장 기록·힌트·출처 데이터. 수정 후 `npm run build`로 반영합니다.
- `visualQuizCharacterReview.json`: 인물 이름과 제외 목록. 이름은 인물 엑셀의 초안에서 시작해 v0.17.16에 게임 대사의 표시 이름으로 바로잡았습니다(아래 "인물 퀴즈 이름을 게임과 맞추기"). `x`·빈칸·`확인 필요`는 출제하지 않습니다. 과거·변형 표기가 붙은 이름은 기본 이름도 정답으로 인정합니다.
- `visualQuizBossReview.json`: 사용자 검수 보스 이름과 제외 목록. 제외로 표시한 11개 파일을 빼고 44개 보스를 출제합니다. 원본 재수집 시에도 이 검수 결과를 우선합니다.
- `images/visual-quiz/`: 로컬 WebP 이미지. 드라이브 인증이나 외부 이미지 서버 없이 동작합니다.
- `visualQuizData.js`: `scripts/build-visual-quiz.js`의 생성 파일. `file://` 실행도 지원합니다.
- `visualQuizImageManifest.json`, `visualQuizSources.json`: 수집에 사용한 공개 이미지 메타데이터와 원문 파일 목록.
- `scripts/import-visual-quiz.js`: 명시적으로 실행하는 수집 도구. Drive 커넥터에서 받은
  `{id, url}` 다운로드 참조 목록을 `.codex-tmp/visual-downloads.json`에 준비해야 합니다.
  만료된 참조는 다시 발급받습니다. 이 도구는 배포 빌드에 포함되지 않습니다.

첫 수록분은 인물 24개, 보스 27개, 패닉 아이콘 86개입니다. 패닉에는 이름이 같은
서로 다른 아이콘이 있어 이름 기준으로는 85개입니다. 정확한 이름을 확인하지 못한
보스 이미지와 숫자 ID가 없는 공용 패닉 이미지는 제외했습니다.
등장 기록의 기본 인물은 0, 장별 항목은 1~10, 별도 콘텐츠는 11 이상으로 분류합니다.
구체적인 등장 위치는 선택적인 `location` 필드로 지정할 수 있습니다.
한 번 제출 규칙은 별도의 v2 진행 상태를 사용하며 기존 누적 기록은 유지합니다.

2026-12-29 추가분(패닉 11개, 인물 20개)은 드라이브 폴더가 열리지 않아
[Limbus Company Wiki](https://limbuscompany.wiki.gg/)의 `Panic Effects`, `Storylog Portraits` 분류 이미지를 사용했습니다.
이 항목들은 매니페스트 ID가 `wiki-`로 시작하고, 패닉은 `title`을 `<패닉 ID>.png`로 두어 기존 이름 조회 규칙을 그대로 씁니다.
같은 그림이 이미 있는 항목(취수야객, 자식 잃은 것, 포레그, 바느질의 왕 등)은 추가하지 않았습니다.
보스 아이콘은 위키에 같은 형식의 이미지가 없어, 설치한 게임의 `LimbusCompany_Data/sharedassets5.assets`에 든
스토리 던전 보스 노드 아이콘(`DN-<노드 ID>`)을 꺼내 썼습니다. 기존에 없던 것은 8장 보스 노드 5개이며,
그림이 같은 사씨 가문 3개(사화?, 사사정, 사이화)는 한 문제로 묶어 3개(사이화, 설반, 왕청산)를 추가했습니다.
이 항목들은 매니페스트 ID가 `game-`으로 시작하고 `name`·`aliases`·`sourceFile`을 매니페스트에 직접 적습니다.
보스 이름은 게임 정적 데이터(`dungeonMap`, `battle-ab`)의 노드→전투→적 번호를 `Enemies-a1c8p2.json`과 대조해 정했습니다.
6·9·10장은 스토리 던전이 없어 보스 노드 아이콘이 없고, 거울 던전 미니보스 아이콘은 새로 추가된 것이 없습니다.

같은 날 게임 파일과 다시 대조해(v0.17.15) 패닉 2개와 보스 2개를 더 넣었습니다.
패닉 유형 그림은 게임의 `Sprite/PanicType/<패닉 ID>.png`에 104장(번호 103장, 공용 1장)이 있습니다.
퀴즈에 없던 앙갚음(1014, 원본 128x128을 350x350으로 확대)과 가시(9996)를 추가했고, 이 항목들은 매니페스트 ID가 `game-`으로 시작합니다.
굴절된 애증(1091)은 애증(1070)과 그림이 같아 별칭으로만 받습니다. 모조된 아비(1097), 취수야객(1127), 자식 잃은 것(1128)은 이름과 그림이 같은 문제가 이미 있습니다.
패닉 유형은 게임 데이터와 현지화 파일을 합쳐 127개지만, 전용 그림이 없는 기본 유형(패닉, 자해, 비난, 압도, 위축, 분함 등)은 공용 그림을 쓰므로 출제하지 않습니다.
내장 파일 `resources.assets`의 `<이름>_Panic`, `<이름>_LowMorale` 스프라이트(128x128)는 전투 중 상태 아이콘이고, 기본 유형은 대부분 같은 그림입니다.
거울 던전 미니보스 아이콘은 번호가 예전과 같아도 그림이 바뀐 것이 있었습니다. 예전 원본에서 임시 그림(DUMMY)이라 제외했던
단수어(8031)와 골목파수견(8032)에 실제 아이콘이 들어가 있어, 그림을 교체하고 출제 목록에 넣었습니다.
남은 제외 11개 중 9개는 스토리 던전 아이콘으로 이미 출제 중인 보스의 다른 그림이고, 2개는 보스 번호가 없는 파일(`Icon_CreaturePart*.png`)입니다.

`npm run check:visual-quiz`로 정답 판정, 위치 힌트, 중복 출제 방지, 이전 세션 복원과 이미지 경로를 검사합니다.

## 로컬 게임 파일 추출

이 컴퓨터에 설치한 Limbus Company에서 이미지와 데이터를 꺼내는 도구입니다(`scripts/game-extract/limbus_extract.py`, UnityPy 사용).
게임 폴더와 내려받은 데이터는 읽기만 하고, 결과물은 저장소 루트의 `.game-extract/`에 씁니다.
이 폴더는 `.gitignore`와 `.vercelignore`에 넣어 커밋·배포에서 제외했습니다. 꺼낸 원본은 커밋하지 말고 퀴즈에 쓸 것만 골라 WebP로 옮깁니다.

처음 한 번(또는 `.game-extract/`를 지운 뒤) 도구 환경을 만듭니다.

```powershell
py -m venv .game-extract\venv
.game-extract\venv\Scripts\python -m pip install -r scripts\game-extract\requirements.txt
```

게임이 업데이트되면 게임을 한 번 실행해 새 데이터를 받은 뒤 목록을 다시 만듭니다(약 1분).

```powershell
.game-extract\venv\Scripts\python scripts\game-extract\limbus_extract.py index
```

| 명령 | 하는 일 |
| --- | --- |
| `index` | 내려받은 묶음 전체의 자산 경로, 스프라이트·텍스처 이름 목록을 `.game-extract/index.jsonl`로 만듭니다. |
| `find <정규식>` | 목록에서 자산 경로를 찾아 폴더별로 요약합니다. `--list`는 경로를 하나씩, `--names`는 스프라이트·텍스처 이름으로 찾습니다. |
| `export <정규식>` | 경로가 맞는 자산을 `.game-extract/export/`로 꺼냅니다. 스프라이트는 `.png`, 텍스처는 `.tex.png`, JSON은 원래 이름입니다. `--kind`로 종류를 고릅니다. |
| `export-file <파일> [정규식]` | 설치 폴더의 내장 파일(예: `sharedassets5.assets`)에서 이름이 맞는 스프라이트·텍스처를 `.game-extract/builtin/`으로 꺼냅니다. `--list`는 이름과 크기만 보여 줍니다. |
| `match <폴더>` | 후보 그림이 저장소에 이미 있는 그림인지 비교합니다. 거리 9 미만이면 같은 그림으로 봅니다. `--ref`로 비교 대상을 정합니다. |
| `locate --ref <글롭>` | 저장소에 있는 그림이 게임의 어느 파일에 들어 있는지 찾습니다. 새 그림이 있을 만한 곳을 찾을 때 씁니다. |
| `boss-nodes` | 스토리 던전 보스 노드마다 전투·적 번호와 `DN-<노드 ID>` 아이콘 유무를 보여 줍니다. |

지금까지 확인한 위치:

- 스토리 던전 보스 노드 아이콘: 내장 파일 `sharedassets5.assets`. 7장부터는 이름이 `DN-<노드 ID>`이고 그 전 것은 한글 별칭입니다.
  스프라이트는 여백이 잘려 나오므로 256x256 원본이 필요하면 `.tex.png`를 씁니다.
- 거울 던전 미니보스 아이콘: `Sprite/UI/MiniBossIcons/<번호>.png`. 번호는 `abnormality-unit`의 `id`이고, 그 항목의 `nameID`가 `Enemies-*.json`의 이름 번호입니다.
- 패닉 유형 그림: `Sprite/PanicType/<패닉 ID>.png`(350x350, 오래된 것은 128x128). 이름과 효과는 현지화 저장소의 `PanicInfo*.json`, 유닛별 유형은 `enemy`·`abnormality-unit`의 `panicType`입니다.
- 정적 데이터(JSON): `StaticData/static-data/`. 던전 지도는 `dungeonMap`, 전투는 `battle-ab`·`battle-dungeon`입니다.
- 한글 이름은 게임 파일에서 찾지 못했습니다. [Limbus-Localization-Files](https://github.com/x1bViolet/Limbus-Localization-Files)를 내려받아 `boss-nodes --loc-ko <폴더>`로 넘깁니다(받는 방법은 아래 "인격·E.G.O·기프트를 게임과 맞추기").
- 인격 일러스트: `Sprite/Unit/CG/<인격 ID>_normal.png`, `_gacksung.png`(1920x1080). 저장소의 `images/identities/<ID>_normal.webp`, `_awaken.webp`와 같은 그림입니다.
- 스킬 아이콘: `Sprite/SkillIcon/<스킬 ID>.png`(256x256). 인격의 스킬 1·2·3은 `personality`의 `attributeList` 순서입니다.
- E.G.O 이미지: `Sprite/Unit/EgoCG/<E.G.O ID>_cg.png`(1024x1024). E.G.O 기프트 아이콘: `Sprite/EgoGiftIcon/<기프트 ID>.png`(256x256 원본은 `.tex.png`).
- 인격·스킬·E.G.O·기프트 수치: `StaticData/static-data/`의 `personality`, `skill`, `ego`, `ego-gift`, `ego-gift-mirrordungeon`. 도상구축 코스트와 팩은 `schema-craft-catalog`.
  이름과 효과 문구는 현지화 저장소의 `Personalities`, `Skills*`, `Egos`, `EGOgift_*`에 있고, 문구 속 `[태그]`의 한글 표기는 `BattleKeywords*`와 `SkillTag`에 있습니다.
- 그 밖의 그림은 `find`로 찾습니다. 예를 들어 `find StoryPortrait`는 폴더가 있는 것까지만 확인했습니다.

보스 아이콘을 갱신할 때의 순서:

```powershell
$py = ".game-extract\venv\Scripts\python"; $tool = "scripts\game-extract\limbus_extract.py"
& $py $tool export "StaticData/static-data/(dungeonMap|battle-ab|battle-dungeon)/" --kind text
& $py $tool boss-nodes --loc-ko <한글 현지화 폴더>
& $py $tool export-file sharedassets5.assets "^DN-" --kind texture
& $py $tool match .game-extract\builtin --ref "images/visual-quiz/boss-*.webp"
```

`match`에서 `NEW`로 나오는 것이 퀴즈에 없는 그림입니다. 미니보스 아이콘은 검수에서 일부러 뺀 것도 `NEW`로 나오므로 `visualQuizBossReview.json`의 제외 목록과 함께 봅니다.

## 인물 퀴즈 이름을 게임과 맞추기

인물 퀴즈 이름은 처음에 초상화 파일 이름을 보고 붙인 초안이라 게임 표기와 다른 것이 많았습니다(경업 → 임경업, 검지 아버지 → 뤼엔 등).
`scripts/game-extract/character-names.js`는 초상화마다 게임 대사창에 실제로 표시되는 이름을 모아 퀴즈 이름과 비교합니다. 저장소 파일은 건드리지 않습니다.

```powershell
node scripts\game-extract\character-names.js
```

- 연결 순서: 초상화 파일 이름 → 스토리 모델 표(`StaticData/static-data/scenario-asset`의 `portraitSpritePath`·`fileName`) → 모델 코드 → 그 모델을 쓰는 대사 줄의 이름표(현지화 저장소 `StoryData/*.json`의 `teller`, 없으면 `ScenarioModelCodes-AutoCreated.json`의 기본 이름).
- 모델 표의 `krname`은 `뒤틀린닭1`, `T사사무직` 같은 내부 코드명이 섞여 있어 그대로 쓰지 않습니다. 대사에 한 번도 나오지 않는 인물에 한해 참고합니다.
- 출력의 "정답으로 받지 않는 행"이 고칠 후보입니다. `--all`은 대사에 이름표가 없거나(`???`만 나옴) 모델 표와 연결되지 않아 확인할 수 없는 행도 보여 줍니다.
- 이름을 고칠 때는 `visualQuizCharacterReview.json`, `visualQuizData.json`, `visualQuizImageManifest.json`의 `name`과 `aliases`를 함께 고치고 `npm run build`를 돌립니다.

v0.17.16에서 200명의 표시 이름을 게임 이름으로 바꾸고 31명에는 게임 이름을 정답으로 추가했습니다. 정한 규칙은 다음과 같습니다.

- 예전 이름은 계속 정답으로 받습니다. 다른 인물을 가리키는 이름 10개만 뺐습니다(홍루의 부모 그림에 `홍루`, 돌시네아의 부하 그림에 `둘시네아` 등).
- 같은 이름으로 여러 그림이 있으면 기존처럼 괄호 표기를 붙이고 괄호 없는 이름도 정답으로 받습니다(`임경업 (과거)`).
- 게임 이름표가 `조수`, `어르신`, `정리 요원`처럼 소속 없이는 알아보기 어려운 일반 인물은 `T사 조수`, `H사 원로`, `W사 정리 요원`처럼 소속을 붙인 이름을 두고 게임 이름표를 정답으로 추가했습니다.
- 대사에 이름표가 없는 인물과 10장 백화점 가구·소품 그림처럼 게임 자료로 확인할 수 없는 89명은 예전 이름 그대로입니다.

## 인격·E.G.O·기프트를 게임과 맞추기

`scripts/game-extract/content-diff.js`는 `CharacterTable.xlsx`와 도감 보조 파일을 게임 값과 비교하고,
`content-apply.js`는 그 결과를 반영합니다. 게임이 업데이트되면 게임을 한 번 실행한 뒤 아래 순서로 돌립니다.

```powershell
$py = ".game-extract\venv\Scripts\python"; $tool = "scripts\game-extract\limbus_extract.py"
& $py $tool index
& $py $tool export "StaticData/static-data/(personality|skill|ego|ego-gift|ego-gift-mirrordungeon|schema-craft-catalog)/" --kind text
node scripts\game-extract\content-diff.js
```

이름과 효과 문구는 게임 파일에 없어서 한글 현지화 파일을 `.game-extract\loc\Korean`에서 읽습니다(`--loc-ko <폴더>`로 바꿀 수 있습니다).
게임이 업데이트되면 이것도 다시 받습니다. 영어판(`refs/heads/English` → `.game-extract\loc\English`)이 있으면 새 인격의 도감 주소를 추정합니다.

```powershell
New-Item -ItemType Directory -Force .game-extract\loc\Korean | Out-Null
curl.exe -L -o .game-extract\loc\ko.tar.gz https://codeload.github.com/x1bViolet/Limbus-Localization-Files/tar.gz/refs/heads/Korean
tar -xzf .game-extract\loc\ko.tar.gz -C .game-extract\loc\Korean --strip-components=1
```

`content-diff.js`는 저장소 파일을 건드리지 않습니다. 다른 점을 화면에 보여 주고 반영할 내용을 `.game-extract/content-plan.json`에 씁니다.

- 비교하는 것: 인격의 수감자·성급·출시일·속도, 스킬명·죄악 속성·공격 유형, E.G.O의 등급·속성·자원·효과, 기프트의 등급·속성·키워드·효과·강화 가능 여부,
  시트에 없는 인격·E.G.O·거울 던전 기프트, 도감 보조 파일(`archive-skill-keywords.js`, `archive-skill-coins.js`, `archive-schema-data.js`, `archive-gift-effects.js`)의 누락, 셀에 섞인 보이지 않는 문자.
- 효과 문구는 글자 단위로 비교합니다(줄 끝 공백만 무시). 시트의 문구는 마지막 동기화·강화 단계의 설명에 `코인 N: …` 줄을 붙인 형식입니다.
- 자동으로 바꾸지 않는 것: 인격명, E.G.O·기프트 이름, 띄어쓰기나 한자 병기만 다른 스킬명(퀴즈 정답과 도감 주소에 쓰이는 문자열), 기존 인격의 소속·키워드,
  E.G.O 키워드, 기프트 전용 팩. `--full`을 붙이면 이 목록까지 모두 보여 줍니다.
- 새 인격·E.G.O·기프트는 채울 수 있는 칸을 모두 채운 행으로 계획에 들어갑니다. 게임 데이터로 정할 수 없는 값(인격 키워드 순서, 도감 주소, E.G.O 키워드 등)은
  `todo`에 적히므로, 계획 파일의 해당 값을 고친 뒤 그 줄을 `todo`에서 지웁니다. 새 이미지를 꺼내는 `export` 명령도 `todo`에 나옵니다.
- `--selftest`는 유도 규칙(인격명 조합, 소속, 스킬 위력·코인, 도상구축 코스트 등)이 기존 데이터를 얼마나 재현하는지 보여 줍니다.

```powershell
node scripts\game-extract\content-apply.js --dry
node scripts\game-extract\content-apply.js
```

`content-apply.js`는 먼저 전체를 점검하고, 문제가 없을 때만 씁니다. `todo`가 남아 있으면 적용하지 않습니다.
새 이미지를 WebP(q85)로 저장하고, 보조 파일과 `egoGiftEnhanceable.json`, `egoGiftLimitedPacks.json`, `scripts/slug-map.json`을 갱신하고,
시트는 `apply_sheet_changes.py`로 워크북 안의 XML만 고칩니다(엑셀 라이브러리로 다시 쓰면 출시일의 날짜 서식이 사라집니다).
적용한 뒤에는 `npm run build`와 검사를 돌리고 `UpdateLog.xlsx` 행과 `APP_VERSION`을 직접 갱신합니다. 같은 계획을 두 번 적용하면 거부하므로 그때는 `content-diff.js`를 다시 실행합니다.

## 배포 실행

```bash
vercel --prod
```
