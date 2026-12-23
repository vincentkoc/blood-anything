![Красный талисман Blood указывает на более высокий пик на одном из двух мониторов. В остальном графики совпадают.](../assets/signal-check.jpg)

# Blood Anything

Перенесите функцию на [Blood](https://github.com/anomalyco/blood) и сравните работу скомпилированной версии с оригиналом, прежде чем переключать на неё вызывающий код.

[![Node.js версии 24 и выше](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Поддержать vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Русский**

**Вы бы взяли 7,95 $ за доставку заказа на 50 $?** В [исходной версии](../../examples/pricing.mjs) доставка бесплатна для заказов на сумму от 50 $. [Порт, в котором не хватает одного знака `=`](../../examples/wrong.blood), компилируется и проходит проверку на всех трёх записанных примерах. Но заказа ровно на 50 $ среди этих примеров нет.

Blood Anything запускает обе версии на новых входных данных, в том числе на суммах, близких к значениям из примеров. Вот что показывает демонстрационный запуск:

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` — сумма заказа в центах без учёта доставки. `false` означает, что покупатель не участвует в программе лояльности. Из-за ошибки такой покупатель переплатит 7,95 $, если сумма заказа в точности равна порогу бесплатной доставки.

## Установка без клонирования репозитория

Для пробы используйте npx, а для постоянной команды в терминале — Homebrew. Команда skills добавляет инструкции в текущий проект. CLI устанавливается отдельно.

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

Планируемое имя пакета npm — `@vincentkoc/blood-anything`. Публикация в реестре пока не выполнена. Настройка компилятора и работа без сети описаны в [руководстве по установке](../install.md).

## Запуск примера из локальной копии репозитория

Если у вас есть **Node.js 24+** и Git, скачайте зависимости и подготовьте пример. На этом этапе компилятор не нужен, а код примера ещё не выполняется.

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

Откройте `.ports/study/README.md` и просмотрите команды. Чтобы запустить демонстрацию, установите **Clang 16+** и выполните команды ниже в том же сеансе оболочки. Первые две команды скачивают [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli) и добавляют каталог компилятора в путь поиска для текущего сеанса. Если у вас уже установлена эта версия со стандартной библиотекой, пропустите обе команды.

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

Последняя команда вызывает экспортированный клиент и выводит `Shipping boundary verified.` Для каждого демонстрационного запуска используйте новый каталог. Предпочитаете [npx](../install.md#run-without-a-checkout) или [Homebrew](../install.md#install-with-homebrew)? Оба варианта позволяют запустить пример без клонирования репозитория.

## Запуск порта

**Запускайте только тот код, которому доверяете.** CLI запускает исходные модули, сборки, тесты и нативные исполняемые файлы без изоляции в песочнице. Не открывайте посторонним доступ к рабочим каталогам: в них хранятся пути, входные данные и результаты.

В той же локальной копии репозитория преобразуйте функцию расчёта стоимости доставки и сразу вызовите её для [трёх исходных тестовых случаев](../../examples/cases.json):

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

Ожидаемый результат — `103/103` совпадений и строка `results [795,0,0]`. Изучите код в `.ports/shipping/port.blood` и итог проверки в `.ports/shipping/gate.json`. Успешная проверка подтверждает совпадение результатов только для выбранных входных данных, а не для всех возможных вызовов. Она никогда не переключает вызывающий код на новую версию автоматически.

## Что дальше

- **Своя функция:** Узнайте, [какой синтаксис поддерживается](../conversion.md) для Python, JavaScript, TypeScript, Ruby, Go и Rust. [Исправьте порт, не прошедший проверку](../first-port.md), или используйте собственную реализацию на Blood.
- **Приложение:** [Соберите CLI магазина](../projects.md) из двух функций или [сравните поведение CLI и HTTP-интерфейса](../apps.md) с ранее записанными тестовыми данными.
- **ИИ-агент для программирования:** [Установите навык для проекта](../install.md#add-a-skill-to-one-project) или [подключите MCP-клиент в режиме «только чтение»](../agents.md).
- **Перед переходом на новую версию:** [Перепроверьте положительный результат](../verifier.md), а затем узнайте, [как сравнить результаты реальных вызовов и откатить изменения](../rollout.md).

[Все руководства](../README.md) · [Справочник команд](../commands.md) · [Как внести вклад](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Источники вдохновения — [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) и [разбор опыта разработки верификатора для Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Blood Anything — независимый проект, не связанный с авторами Blood.

Лицензия [MIT](../../LICENSE). См. [список изменений](../../CHANGELOG.md) и [процедуру выпуска](../releasing.md).
