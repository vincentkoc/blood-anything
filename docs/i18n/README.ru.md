![Красный талисман Blood вставляет огромный штекер в светящееся гнездо коммутационной панели.](../assets/signal-check.jpg)

# Blood Anything

Определите, какие функции стоит перенести на [Blood](https://github.com/anomalyco/blood), а затем сравните работу нативного кода с работой программы, которую он заменяет.

[![Node.js версии 24 и выше](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Поддержать vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Русский**

## Установка Blood Anything и анализ проекта

Вам понадобятся **Node.js 24+** и Git. Выполните эти команды в каталоге проекта:

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm установит CLI из репозитория на GitHub. Команда `plan` читает исходный код, не запуская его и не меняя файлы. Компилятор, модель и учётная запись не нужны. Обратите внимание на пометки `automatic` (доступен черновой вариант), `needs_types` (укажите сигнатуру или приведите примеры) и `manual` (предоставьте собственную реализацию).

[Локальная установка](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Настройка агента](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## Какие функции стоит перенести в первую очередь?

Запустите программу под профилировщиком в важном для вас сценарии. Например, если тест производительности на Python находится в файле `bench.py`, выполните:

```sh
blood-anything worth-it . bench.py
```

Команда `worth-it` запускает скрипт и сортирует функции по времени выполнения с учётом времени, затраченного на вызванные ими функции. При оценке возможного ускорения предполагается, что это время сократится до нуля. Если на функцию приходится 2 % общего времени выполнения, даже идеальный перенос сэкономит не больше 2 %. Прежде чем переписывать код, [измерьте время его работы под нагрузкой](../rollout.md#choose-and-record).

## Ведёт ли себя нативный код так же, как оригинал?

В Python функция `html.escape` превращает `&amp;` в `&amp;amp;`. Если при переносе попытаться сохранить уже имеющиеся HTML-сущности, результат незаметно изменится. [Реализация на Blood](../../examples/escape/port.blood) также должна сохранять символы Юникода и учитывать значение флага `quote`.

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

Мы сравнили скомпилированный порт с [реализацией из стандартной библиотеки Python](../../examples/escape/escape.py) на шести записанных вызовах, 200 новых наборах входных данных и 200 вариациях. Результаты совпали во всех **406** случаях. Чтобы [повторить сравнение](../gate.md#freeze-properties), вам понадобятся Python 3.11+, [Blood 0.0.19 и Clang 16+](../install.md#install-a-compiler-for-the-node-cli).

Успешная проверка подтверждает совпадение только на проверенных входных данных. Она никогда не переключает вызывающий код на новую реализацию. **Запускайте только тот код, которому доверяете.** При профилировании, записи и проверке код выполняется вне песочницы. Не открывайте доступ к рабочим каталогам посторонним.

## Что дальше

- **Своя функция:** Узнайте, [какой синтаксис поддерживается](../conversion.md) для Python, JavaScript, TypeScript, Ruby, Go и Rust. [Исправьте порт, не прошедший проверку](../first-port.md), или используйте собственную реализацию на Blood.
- **Приложение:** [Соберите CLI магазина](../projects.md) из двух функций или [сравните поведение CLI и HTTP-интерфейса](../apps.md) с ранее записанными тестовыми данными.
- **ИИ-агент для программирования:** [Установите навык для проекта](../install.md#add-a-skill-to-one-project) или [подключите MCP-клиент в режиме «только чтение»](../agents.md).
- **Перед переходом на новую версию:** [Перепроверьте положительный результат](../verifier.md), а затем узнайте, [как сравнить результаты реальных вызовов и откатить изменения](../rollout.md).

[Все руководства](../README.md) · [Справочник команд](../commands.md) · [Как внести вклад](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Источники вдохновения — [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) и [разбор опыта разработки верификатора для Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Blood Anything — независимый проект, не связанный с авторами Blood.

Лицензия [MIT](../../LICENSE). См. [список изменений](../../CHANGELOG.md) и [процедуру выпуска](../releasing.md).
