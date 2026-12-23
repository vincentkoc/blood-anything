![두 모니터에 표시된 맥박 파형에서 한쪽의 봉우리 하나만 더 높습니다. Blood의 빨간 마스코트가 그 봉우리를 가리킵니다.](../assets/signal-check.jpg)

# Blood Anything

함수를 [Blood](https://github.com/anomalyco/blood)로 이식하고, 호출 코드를 바꾸기 전에 컴파일한 함수가 원본과 같은 결과를 내는지 확인하세요.

[![Node.js 24 이상](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc 후원하기](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

**50달러짜리 주문에 배송비 7.95달러를 부과하시겠어요?** [원본 함수](../../examples/pricing.mjs)에서는 주문 금액이 50달러 이상이면 배송비가 무료입니다. 그런데 [`=` 하나가 빠진 이식 버전](../../examples/wrong.blood)도 컴파일에 성공하고 기록해 둔 예제 세 개를 모두 통과합니다. 주문 금액이 정확히 50달러인 예제는 하나도 없기 때문입니다.

Blood Anything은 예제에 나온 금액과 비슷한 금액을 포함해 다양한 새 입력값으로 두 버전을 실행합니다. 데모에서 찾아낸 차이를 살펴보세요.

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000`은 센트 단위로 표시한 주문 소계이고, `false`는 주문자가 비회원이라는 뜻입니다. 이 오류 때문에 주문 금액이 무료 배송 기준에 딱 맞는 비회원은 배송비로 7.95달러를 더 내게 됩니다.

## 저장소를 복제하지 않고 설치하기

간단히 시험하려면 npx를, 계속 사용할 명령이 필요하면 Homebrew를 사용하세요. skills 명령은 현재 프로젝트에 지침을 추가합니다. CLI는 별도로 설치하세요.

```sh
npx --yes --package=git+https://github.com/vincentkoc/blood-anything.git#v0.1.0 blood-anything demo study --prepare-only
```

```sh
brew tap vincentkoc/blood-anything https://github.com/vincentkoc/blood-anything.git
brew install --formula vincentkoc/blood-anything/blood-anything
```

```sh
npx skills add vincentkoc/blood-anything --skill blood-anything
```

예정된 npm 패키지 이름은 `@vincentkoc/blood-anything`입니다. 레지스트리 게시는 아직 진행되지 않았습니다. 컴파일러 설정과 오프라인 사용은 [설치 안내](../install.md)를 참고하세요.

## 저장소를 복제해 직접 실행해 보기

**Node.js 24 이상**과 Git이 설치되어 있다면 다음 명령으로 의존성을 내려받고 예제를 준비하세요. 이 단계에서는 컴파일러가 필요 없으며 예제 코드도 실행하지 않습니다.

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

`.ports/study/README.md`를 열어 명령어를 확인하세요. 데모를 실행하려면 **Clang 16 이상**을 설치하고 같은 셸에서 다음 명령을 실행하세요. 처음 두 줄은 [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli)를 내려받아 현재 셸의 실행 경로에 추가합니다. 해당 버전과 표준 라이브러리가 이미 설치되어 있다면 두 줄 모두 건너뛰세요.

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

마지막 명령은 내보낸 클라이언트를 호출하고 `Shipping boundary verified.`를 출력합니다. 데모를 실행할 때마다 새 디렉터리를 사용하세요. [npx](../install.md#run-without-a-checkout)나 [Homebrew](../install.md#install-with-homebrew)가 더 편하신가요? 둘 다 저장소를 복제하지 않고 예제를 실행할 수 있습니다.

## 함수 이식 및 실행

**신뢰할 수 있는 코드만 실행하세요.** CLI는 샌드박스 없이 소스 모듈을 실행하고 빌드와 테스트를 수행하며 네이티브 바이너리도 실행합니다. 작업 디렉터리에는 경로, 입력값, 결과값이 들어 있으므로 비공개로 유지하세요.

앞에서 복제한 저장소에서 배송비 계산 함수를 직접 변환하고 [원래 예제 세 개](../../examples/cases.json)의 입력값으로 호출해 보세요.

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

정상적으로 실행되면 `103/103`건의 결과가 일치하고 `results [795,0,0]`이 출력됩니다. `.ports/shipping/port.blood`의 코드와 `.ports/shipping/gate.json`의 판정 결과를 검토하세요. 검증을 통과했다는 것은 테스트에 사용한 입력값에서 결과가 일치했다는 뜻이지, 가능한 모든 호출에서 일치한다는 보장은 아닙니다. 검증을 통과해도 기존 코드가 호출하는 함수는 자동으로 바뀌지 않습니다.

## 다음 단계

- **직접 작성한 함수 이식:** Python, JavaScript, TypeScript, Ruby, Go, Rust에서 [지원하는 문법을 확인하세요](../conversion.md). [검증에 실패한 코드를 수정](../first-port.md)하거나 Blood로 직접 구현한 코드를 사용하세요.
- **애플리케이션 개발:** 함수 두 개로 [쇼핑몰 CLI를 만들어 보거나](../projects.md) 기록해 둔 테스트 데이터와 [CLI 및 HTTP 동작을 비교하세요](../apps.md).
- **코딩 에이전트 연동:** [프로젝트에 스킬을 설치](../install.md#add-a-skill-to-one-project)하거나 [읽기 전용 MCP 클라이언트를 연결하세요](../agents.md).
- **전환 전 점검:** [검증을 통과한 결과를 더 까다로운 조건에서 다시 확인](../verifier.md)한 다음 [실제 호출 결과를 비교하고 롤백하는 방법을 알아보세요](../rollout.md).

[전체 가이드](../README.md) · [명령어 레퍼런스](../commands.md) · [기여 방법](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

[rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything), [Mojo의 검증기 개발 회고](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)에서 영감을 받았습니다. Blood 개발진과는 관련이 없는 독립 프로젝트입니다.

[MIT 라이선스](../../LICENSE)로 배포합니다. [변경 기록](../../CHANGELOG.md)과 [릴리스 절차](../releasing.md)를 참고하세요.
