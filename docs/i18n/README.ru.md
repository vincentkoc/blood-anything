# Blood Anything

**Переносите свой код на [Blood](https://blood-lang.org/) — по одной функции за раз.**

Blood Anything переводит поддерживаемые функции на **Python, JavaScript, TypeScript, Ruby, Go и Rust** в редактируемые файлы `.blood`. Он компилирует перенесённый код и запускает обе версии с одинаковыми входными данными. При расхождении вы увидите вход и оба результата до изменения вызывающего кода.

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) — системный язык на стадии pre-alpha с синтаксисом, похожим на Rust. Он проверяет владение данными при компиляции и создаёт нативные программы без сборщика мусора.

![Красный талисман Blood вставляет огромный штекер в светящееся гнездо коммутационной панели.](../assets/signal-check.jpg)

[![Node.js версии 24 и выше](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Поддержать vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Русский**

## Зачем переносить код на Blood?

Допустим, вы хотите передать команду на TypeScript человеку, у которого нет Node. [Пример магазина](../projects.md) объединяет перенесённые функции JavaScript и TypeScript с точкой входа на Blood. Самостоятельная программа совпадает с оригиналом во всех восьми тестовых случаях.

Blood также поддерживает WebAssembly как целевую платформу. Этот CLI проверяет только нативные сборки. Если важна скорость, [измерьте реальную нагрузку](../rollout.md#choose-and-record), прежде чем выбирать функцию для переноса.

## Установка Blood Anything и анализ проекта

С **Node.js 24+** и Git выполните эти команды в своём проекте.

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.1
blood-anything plan .
```

npm устанавливает CLI из GitHub. `plan` читает исходники, не выполняя код и не изменяя файлы. Для анализа не нужны компилятор, модель или учётная запись. Обратите внимание на `automatic` (можно создать черновик), `needs_types` (нужна сигнатура или примеры) и `manual` (реализацию нужно написать вручную).

[Локальная установка](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Настройка агента](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## Из JavaScript в Blood

Для участников программы и заказов на сумму от 50 долларов доставка бесплатна. Суммы задаются целым числом центов. Вот [исходный код на JavaScript](../../examples/pricing.mjs).

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

Опубликованная версия CLI создаёт эту функцию Blood. `a0` — сумма заказа, а `a1` — признак участия в программе.

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

Установите [Blood 0.0.19 и Clang 16+](../install.md#install-a-compiler-for-the-node-cli) и запустите установленный пример в новом каталоге.

```sh
blood-anything demo shipping
node shipping/check.mjs
```

Сначала пример проверяет [ошибочную реализацию](../../examples/wrong.blood), где вместо `>=` стоит `>`. Все три исходных примера проходят. Но для `[5000, false]` оригинал возвращает `0`, а ошибочная версия — `795`. Покупателю без участия в программе с заказом ровно на 50 долларов ошибочно начислят 7,95 доллара за доставку.

Созданная реализация совпала с оригиналом во **всех 103 вызовах** и прошла **один нативный тест и две проверки свойств на выборке**. Изучите `shipping/work/port.blood` и результаты проверки. Экспортированный клиент выводит `Shipping boundary verified.`

**Выполняйте только доверенный код.** Профилирование, запись и проверка выполняют код без песочницы. Храните рабочие каталоги приватно. Успешная проверка охватывает лишь выбранные входные данные. Она не доказывает общую корректность и не переключает вызывающий код.

Чтобы начать второй перенос, используйте исходник и случаи из примера в новом рабочем каталоге.

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

Замените исходный файл, имя функции и случаи своими. Сначала проверьте [поддерживаемые границы](../conversion.md). [Возьмите собственную функцию](../first-port.md#bring-your-own-function) или создайте мост вручную, если CLI не может сформировать черновик.

Подходит и реализация, написанная вручную. Наша [версия Python `html.escape` на Blood](../../examples/escape/port.blood) совпала со стандартной библиотекой в **406 вызовах**. Проверены Unicode, кавычки и повторное экранирование `&amp;`. [Запустите сравнение](../gate.md#freeze-properties) с Python 3.11+ и нативным компилятором.

## Что переносить первым?

Профилируйте важный для вас запуск. Подготовьте Python-бенчмарк в `bench.py`.

```sh
blood-anything worth-it . bench.py
```

`worth-it` выполняет скрипт и ранжирует функции по времени в них самих и в вызываемых ими функциях. Оценка ускорения предполагает, что это время станет нулевым. Если функция занимает 2% общего времени, даже идеальный перенос сэкономит не больше 2%. [Измерьте нагрузку](../rollout.md#choose-and-record), прежде чем переписывать код.

## Следующие шаги

- **Своя функция** — [Проверьте поддерживаемый синтаксис](../conversion.md), [исправьте неудачный перенос](../first-port.md) или предложите собственную реализацию на Blood.
- **Приложение** — [Соберите команду магазина](../projects.md) или [сравните CLI и HTTP](../apps.md) на записанных фикстурах.
- **Агент для программирования** — [Установите навык проекта](../install.md#add-a-skill-to-one-project) или [подключите MCP-клиент только для чтения](../agents.md).
- **Перед переключением** — [Испытайте прошедший проверку результат](../verifier.md), затем [сравните реальные вызовы и подготовьте откат](../rollout.md).

[Все руководства](../README.md) · [Справочник команд](../commands.md) · [Как внести вклад](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Источники вдохновения — [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) и [разбор опыта разработки верификатора для Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Blood Anything — независимый проект, не связанный с авторами Blood.

Лицензия [MIT](../../LICENSE). См. [список изменений](../../CHANGELOG.md) и [процедуру выпуска](../releasing.md).
