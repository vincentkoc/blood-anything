![Das rote Maskottchen von Blood steckt einen riesigen Stecker in ein leuchtendes Steckfeld.](../assets/signal-check.jpg)

# Blood Anything

Finde heraus, bei welchen Funktionen sich eine Portierung nach [Blood](https://github.com/anomalyco/blood) lohnt. Vergleiche dann das Verhalten des nativen Codes mit dem des Programms, das er ersetzt.

[![Node.js ab Version 24](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc unterstützen](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md)

## Blood Anything installieren und dein Projekt analysieren

Du brauchst **Node.js 24+** und Git. Führe im Projektverzeichnis diese Befehle aus:

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm installiert die CLI direkt von GitHub. `plan` liest deinen Quellcode, ohne ihn auszuführen oder Dateien zu ändern. Du brauchst weder einen Compiler noch ein Modell oder ein Benutzerkonto. Achte auf die Kennzeichnungen `automatic` (ein Entwurf ist verfügbar), `needs_types` (gib eine Signatur oder Beispiele an) und `manual` (stelle eine eigene Implementierung bereit).

[Lokale Installation](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Einrichtung für Agenten](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## Welche Funktion solltest du zuerst portieren?

Miss mit einem Profiler die Laufzeit eines für dich wichtigen Programmablaufs. Für einen Python-Benchmark in `bench.py` geht das so:

```sh
blood-anything worth-it . bench.py
```

`worth-it` führt das Skript aus und sortiert die Funktionen danach, wie viel Zeit sie selbst und die von ihnen aufgerufenen Funktionen zusammen beanspruchen. Die Schätzung des möglichen Geschwindigkeitsgewinns geht davon aus, dass diese Zeit auf null sinkt. Entfallen 2 % der Gesamtlaufzeit auf eine Funktion, sparst du selbst mit einer perfekten Portierung höchstens 2 %. [Miss die Laufzeit unter realistischen Bedingungen](../rollout.md#choose-and-record), bevor du den Code neu schreibst.

## Verhält sich der native Code genauso wie das Original?

In Python macht `html.escape` aus `&amp;` die Zeichenfolge `&amp;amp;`. Eine Portierung, die vorhandene HTML-Entitäten unverändert lässt, verändert unbemerkt das Ergebnis. Die [Implementierung in Blood](../../examples/escape/port.blood) muss außerdem Unicode-Zeichen erhalten und den Wert des Parameters `quote` berücksichtigen.

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

Wir haben die kompilierte Portierung mit der [Python-Standardbibliothek](../../examples/escape/escape.py) verglichen. Dazu haben wir sechs aufgezeichnete Aufrufe, 200 neue Eingaben und 200 Varianten getestet. In allen **406** Fällen stimmten die Ergebnisse überein. Für den [Vergleich](../gate.md#freeze-properties) brauchst du Python 3.11+, [Blood 0.0.19 und Clang 16+](../install.md#install-a-compiler-for-the-node-cli).

Eine bestandene Prüfung gilt nur für die getesteten Eingaben. Die Aufrufe in deinem Code werden nie automatisch umgestellt. **Führe nur Code aus, dem du vertraust.** Beim Profiling, bei der Aufzeichnung und bei der Überprüfung wird Code ohne Sandbox ausgeführt. Halte deine Arbeitsverzeichnisse privat.

## Nächste Schritte

- **Eigene Funktion:** Sieh nach, [welche Syntax unterstützt wird](../conversion.md) – für Python, JavaScript, TypeScript, Ruby, Go und Rust. [Korrigiere eine fehlerhafte Portierung](../first-port.md) oder schreibe deine eigene Implementierung in Blood.
- **Anwendung:** [Erstelle die Shop-CLI](../projects.md) aus zwei Funktionen oder [vergleiche das Verhalten von CLI und HTTP-Schnittstelle](../apps.md) mit aufgezeichneten Testdaten.
- **Programmieragent:** [Installiere den Skill für dein Projekt](../install.md#add-a-skill-to-one-project) oder [binde einen MCP-Client mit reinem Lesezugriff an](../agents.md).
- **Vor der Umstellung:** [Stelle ein positives Prüfergebnis auf die Probe](../verifier.md). Lerne dann, [wie du Aufrufe im laufenden Betrieb vergleichst und die Umstellung rückgängig machst](../rollout.md).

[Alle Anleitungen](../README.md) · [Befehlsreferenz](../commands.md) · [Mitwirken](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Inspiriert von [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) und [dem Rückblick auf den Verifier von Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Blood Anything ist ein unabhängiges Projekt und steht in keiner Verbindung zum Entwicklungsteam von Blood.

Lizenziert unter [MIT](../../LICENSE). Siehe [Änderungsprotokoll](../../CHANGELOG.md) und [Release-Anleitung](../releasing.md).
