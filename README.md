# ZETA SCENE

**나의 명장면이, 누군가의 첫 장면이 되도록.**

제타에서 마음에 남은 대사와 지문을 골라 카드로 만들고, Chrome에서 다시 감상하는 사이드 패널 확장입니다. 대화 중에 원문을 고르면 카드가 바로 만들어지고, 캐릭터 사진과 카드 디자인을 조절할 수 있습니다.

<img src="docs/scene-preview.webp" width="560" alt="가상 플롯 달빛 우체국을 사용한 SCENE 카드 미리보기">

[짧은 시연 영상](https://raw.githubusercontent.com/chan-nni/zeta-scene/main/docs/scene-demo.mp4) · 가상의 대화와 자체 제작 일러스트 사용

## 설치와 실행

1. 이 저장소에서 **Code → Download ZIP**을 눌러 압축을 풉니다. `git clone https://github.com/chan-nni/zeta-scene.git`으로 받아도 됩니다.
2. 데스크톱 Chrome에서 주소창에 `chrome://extensions`를 입력합니다. **개발자 모드 → 압축해제된 확장 프로그램을 로드합니다**를 누르고, `manifest.json`이 바로 들어 있는 폴더를 선택합니다. 별도 빌드나 API 키가 필요하지 않습니다.
3. [제타 웹](https://zeta-ai.io/ko)에서 로그인하고 대화방을 엽니다. 확장 메뉴에서 **SCENE — 나의 명장면**을 클릭하면 사이드 패널이 열립니다.
4. **현재 화면 대화 불러오기** 또는 **직접 클릭 / 드래그**를 누릅니다. 처음 연결할 때 패널의 **Chrome에서 허용**을 누르면 제타의 채팅 프레임에 접근할 수 있습니다. 이미 같은 폴더에서 SCENE을 설치했다면 기존 경로의 파일을 업데이트한 뒤 Chrome 확장 화면에서 새로고침합니다.

## 이용 방법

| 하고 싶은 일 | 실행 방법 |
|---|---|
| 한 장면 만들기 | 대화 목록에서 문장을 고르거나 제타 화면에서 문단을 클릭하고 원하는 글자만 드래그합니다. 겹친 범위는 한 번만 들어갑니다. 선택 모드는 Esc로 끌 수 있습니다. |
| 사진 고르기 | 빈 카드에 캐릭터 대사를 넣으면 연결된 화자의 사진을 우선 사용합니다. **이미지** 탭에서 후보를 바꾸거나, 화면의 사진을 직접 클릭할 수 있습니다. |
| 여러 인물 사진 찾기 | 작품 프로필 링크가 있는 방에서는 확인 가능한 후보를 자동으로 가져옵니다. 제타 버튼으로 프로필을 열어야 하는 방에서는 **작품 프로필에서 가져오기**를 누릅니다. 대화를 스크롤하면 새로 보이는 인물이 같은 방 후보에 추가됩니다. |
| 다시 보고 공유하기 | **보관하기**로 기기에 저장하고, **PNG**로 이미지 파일을 내려받습니다. **작품 정보**에서 공개 프로필과 출처를 확인하고 공개 작품 링크를 복사할 수 있습니다. |

## 실행 환경과 검증

- Chrome Manifest V3, JavaScript, Canvas, Chrome Storage를 사용합니다. [구조와 주요 파일](docs/ARCHITECTURE.md)에서 수집, 후보 합치기 및 보관 흐름을 확인할 수 있습니다.
- 대화 접근 권한은 제타의 채팅 프레임에 한정됩니다. 초안과 보관함은 Chrome 확장 로컬 저장소에 저장합니다. [개인정보 및 권한](docs/PRIVACY.md)
- 로그인된 실제 제타에서는 프로필 후보 유지, 스크롤 자동 추가와 방 분리, 기존 화자 사진 적용과 직접 선택을 확인했습니다. [수동 확인 절차](docs/MANUAL-TEST.md) · [확인 결과](docs/VALIDATION.md)

### 자동 테스트

Node.js 20 이상, Python 3.10 이상을 사용합니다.

```sh
node tests/engine.test.cjs
node tests/site.test.cjs
python -m pip install playwright
python -m playwright install chromium
python tests/capture.browser.py
python tests/design.browser.py
```

자동화의 대화와 계정은 가상 데이터입니다. 실행할 Chromium 바이너리 위치가 다르면 `CHROMIUM_BIN`에 절대 경로를 지정할 수 있습니다.

제타 공식 확장이 아닌 사전 과제용 프로젝트입니다.
