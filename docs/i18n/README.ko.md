![Blood의 빨간 마스코트가 빛나는 패치 패널에 커다란 케이블을 꽂고 있습니다.](../assets/signal-check.jpg)

# Blood Anything

[Blood](https://github.com/anomalyco/blood)로 이식할 만한 함수를 찾고, 이식한 네이티브 코드가 원래 프로그램과 똑같이 동작하는지 확인하세요.

[![Node.js 24 이상](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc 후원하기](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## 설치하고 프로젝트 스캔하기

**Node.js 24+** 및 Git을 준비한 뒤 프로젝트 디렉터리에서 다음 명령을 실행하세요.

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm은 GitHub에서 CLI를 설치합니다. `plan`은 소스 코드를 읽기만 하며 코드를 실행하거나 파일을 변경하지 않습니다. 컴파일러나 모델, 계정도 필요 없습니다. 결과에서 `automatic`(이식 초안 제공), `needs_types`(함수 시그니처나 예시 필요), `manual`(직접 구현해야 함) 세 가지 표시를 확인하세요.

[프로젝트에 설치하기](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [에이전트 설정](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## 어떤 함수부터 이식할까요?

속도를 개선하고 싶은 작업을 실행해 성능을 분석하세요. 예를 들어 `bench.py`에 작성한 Python 벤치마크를 분석하려면 다음 명령을 실행합니다.

```sh
blood-anything worth-it . bench.py
```

`worth-it`은 스크립트를 실행한 뒤 다른 함수를 호출해 처리하는 시간까지 포함해 실행 시간이 긴 순서로 함수를 정렬합니다. 속도 향상의 상한은 이 시간이 0이 된다고 가정해 추정합니다. 전체 실행 시간의 2%를 차지하는 함수라면 아무리 완벽하게 이식해도 줄일 수 있는 시간은 최대 2%입니다. 코드를 다시 작성하기 전에 [실제 작업의 실행 시간을 측정하세요](../rollout.md#choose-and-record).

## 네이티브 코드도 원본과 똑같이 동작할까요?

Python의 `html.escape`는 `&amp;`를 `&amp;amp;`로 변환합니다. 이식한 코드에서 기존 HTML 엔티티를 그대로 유지하려고 하면 눈치채지 못한 사이에 결과가 달라집니다. [Blood로 구현한 코드](../../examples/escape/port.blood)는 유니코드 문자도 그대로 유지하고 `quote` 플래그 설정에 따라 따옴표를 처리해야 합니다.

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

기록해 둔 호출 6건, 새 입력값 200개, 기존 입력값을 변형한 200개를 사용해 컴파일한 이식 코드와 [Python 표준 라이브러리](../../examples/escape/escape.py)의 실행 결과를 비교했습니다. 총 **406**건 모두 결과가 일치했습니다. [같은 비교를 실행하려면](../gate.md#freeze-properties) Python 3.11+와 [Blood 0.0.19 및 Clang 16+](../install.md#install-a-compiler-for-the-node-cli)가 필요합니다.

검증을 통과해도 결과가 일치한다고 확인된 범위는 테스트에 사용한 입력값에 한정됩니다. 기존 코드가 호출하는 함수는 자동으로 바뀌지 않습니다. **신뢰할 수 있는 코드만 실행하세요.** 성능 분석, 호출 기록, 검증 과정에서 샌드박스 없이 코드를 실행합니다. 작업 공간은 비공개로 유지하세요.

## 다음 단계

- **직접 작성한 함수 이식:** Python, JavaScript, TypeScript, Ruby, Go, Rust에서 [지원하는 문법을 확인하세요](../conversion.md). [검증에 실패한 코드를 수정](../first-port.md)하거나 Blood로 직접 구현한 코드를 사용하세요.
- **애플리케이션 개발:** 함수 두 개로 [쇼핑몰 CLI를 만들어 보거나](../projects.md) 기록해 둔 테스트 데이터와 [CLI 및 HTTP 동작을 비교하세요](../apps.md).
- **코딩 에이전트 연동:** [프로젝트에 스킬을 설치](../install.md#add-a-skill-to-one-project)하거나 [읽기 전용 MCP 클라이언트를 연결하세요](../agents.md).
- **전환 전 점검:** [검증을 통과한 결과를 더 까다로운 조건에서 다시 확인](../verifier.md)한 다음 [실제 호출 결과를 비교하고 롤백하는 방법을 알아보세요](../rollout.md).

[전체 가이드](../README.md) · [명령어 레퍼런스](../commands.md) · [기여 방법](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

[rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything), [Mojo의 검증기 개발 회고](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md)에서 영감을 받았습니다. Blood 개발진과는 관련이 없는 독립 프로젝트입니다.

[MIT 라이선스](../../LICENSE)로 배포합니다. [변경 기록](../../CHANGELOG.md)과 [릴리스 절차](../releasing.md)를 참고하세요.
