# Blood Anything

**내 코드를 [Blood](https://blood-lang.org/)로 옮기세요. 한 번에 함수 하나씩.**

Blood Anything은 지원 범위에 해당하는 **Python, JavaScript, TypeScript, Ruby, Go, Rust** 함수를 수정 가능한 `.blood` 파일로 변환합니다. 이식한 코드를 컴파일하고 같은 입력으로 두 버전을 실행합니다. 결과가 다르면 호출부를 바꾸기 전에 입력과 양쪽 결과를 확인할 수 있습니다.

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19)는 Rust와 비슷한 문법을 가진 프리알파 단계의 시스템 프로그래밍 언어입니다. 컴파일 시점에 소유권을 검사하며 가비지 컬렉터 없이 동작하는 네이티브 바이너리를 만듭니다.

![Blood의 빨간 마스코트가 빛나는 패치 패널에 커다란 케이블을 꽂고 있습니다.](../assets/signal-check.jpg)

[![Node.js 24 이상](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc 후원하기](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## 왜 Blood로 이식하나요?

Node가 없는 사람에게 TypeScript 명령을 배포하고 싶다고 가정해 보세요. [상점 예제](../projects.md)는 이식한 JavaScript와 TypeScript 함수에 Blood 진입점을 결합합니다. 독립 실행 명령은 여덟 개 테스트 케이스 모두에서 원본과 같은 결과를 냅니다.

Blood는 WebAssembly도 대상으로 삼습니다. 이 CLI는 네이티브 빌드만 검사합니다. 속도가 중요하다면 이식할 함수를 고르기 전에 [실제 워크로드를 측정하세요](../rollout.md#choose-and-record).

## 설치하고 프로젝트 스캔하기

**Node.js 24+**와 Git을 준비하고 프로젝트에서 다음 명령을 실행하세요.

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.1
blood-anything plan .
```

npm은 GitHub에서 CLI를 설치합니다. `plan`은 소스를 읽을 뿐, 코드를 실행하거나 파일을 바꾸지 않습니다. 계획 단계에는 컴파일러, 모델, 계정이 필요하지 않습니다. `automatic`(초안 생성 가능), `needs_types`(시그니처나 예제 필요), `manual`(직접 구현)을 확인하세요.

[프로젝트에 설치하기](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [에이전트 설정](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## JavaScript에서 Blood로

회원이거나 주문 금액이 50달러 이상이면 배송비가 무료입니다. 금액은 정수 센트 단위입니다. 아래는 [JavaScript 소스](../../examples/pricing.mjs)입니다.

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

출시된 CLI는 다음 Blood 함수를 생성합니다. `a0`는 주문 소계이고 `a1`은 회원 여부입니다.

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

[Blood 0.0.19와 Clang 16+](../install.md#install-a-compiler-for-the-node-cli)를 준비한 뒤 새 디렉터리에서 설치된 데모를 실행하세요.

```sh
blood-anything demo shipping
node shipping/check.mjs
```

데모는 먼저 `>=` 대신 `>`를 쓴 [잘못된 구현](../../examples/wrong.blood)을 검사합니다. 처음 세 예제는 모두 통과합니다. 하지만 `[5000, false]`에서 원본은 `0`, 잘못된 구현은 `795`를 반환합니다. 정확히 50달러를 주문한 비회원에게 배송비 7.95달러를 잘못 청구하는 셈입니다.

생성된 구현은 **103번의 호출 모두**에서 일치했고 **네이티브 테스트 한 개와 샘플 기반 속성 검사 두 개**를 통과했습니다. `shipping/work/port.blood`와 검사 결과를 확인하세요. 내보낸 클라이언트는 `Shipping boundary verified.`를 출력합니다.

**신뢰할 수 있는 코드만 실행하세요.** 프로파일링, 기록, 검증은 샌드박스 없이 코드를 실행합니다. 작업 공간은 비공개로 유지하세요. 검사 통과는 샘플 입력에만 적용됩니다. 완전한 정확성을 증명하거나 호출부를 전환하지 않습니다.

두 번째 이식을 시작하려면 새 작업 공간에서 데모 소스와 케이스를 재사용하세요.

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

소스 파일, 함수 이름, 케이스를 자신의 것으로 바꾸세요. 먼저 [지원 범위](../conversion.md)를 확인하세요. [자신의 함수를 사용](../first-port.md#bring-your-own-function)할 수 있으며, CLI가 초안을 만들 수 없으면 수동 브리지를 사용하세요.

직접 작성한 이식 코드도 사용할 수 있습니다. [Python `html.escape`의 Blood 구현](../../examples/escape/port.blood)은 표준 라이브러리와 **406번의 호출**에서 일치했습니다. Unicode, 따옴표 처리, `&amp;`를 다시 이스케이프하는 경우를 포함합니다. Python 3.11+와 네이티브 도구를 준비해 [비교를 실행하세요](../gate.md#freeze-properties).

## 무엇을 먼저 이식해야 하나요?

중요한 실행 경로를 프로파일링하세요. Python 벤치마크를 `bench.py`에 준비하세요.

```sh
blood-anything worth-it . bench.py
```

`worth-it`은 스크립트를 실행하고 각 함수와 그 함수가 호출하는 함수에 걸린 시간으로 순위를 매깁니다. 속도 개선 추정치는 해당 시간이 0이 된다고 가정합니다. 전체 실행 시간의 2%를 차지하는 함수라면 완벽하게 이식해도 최대 2%만 줄일 수 있습니다. 코드를 다시 쓰기 전에 [워크로드를 측정하세요](../rollout.md#choose-and-record).

## 다음 단계

- **자신의 함수** — [지원 문법을 확인](../conversion.md)하고, [실패한 이식을 수정](../first-port.md)하거나 Blood 구현을 직접 제공하세요.
- **애플리케이션** — [상점 CLI를 빌드](../projects.md)하거나 기록한 픽스처로 [CLI와 HTTP 동작을 비교하세요](../apps.md).
- **코딩 에이전트** — [프로젝트 스킬을 설치](../install.md#add-a-skill-to-one-project)하거나 [읽기 전용 MCP 클라이언트를 연결하세요](../agents.md).
- **전환하기 전에** — [통과한 결과를 추가 검증](../verifier.md)한 뒤 [실제 호출 비교와 롤백](../rollout.md)을 확인하세요.

[전체 가이드](../README.md) · [명령어 레퍼런스](../commands.md) · [기여 방법](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

[rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything), [Mojo의 검증기 개발 회고](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)에서 영감을 받았습니다. Blood 개발진과는 관련이 없는 독립 프로젝트입니다.

[MIT 라이선스](../../LICENSE)로 배포합니다. [변경 기록](../../CHANGELOG.md)과 [릴리스 절차](../releasing.md)를 참고하세요.
