# Blood Anything

**Portiere deinen Code nach [Blood](https://blood-lang.org/), eine Funktion nach der anderen.**

Blood Anything übersetzt unterstützte Funktionen aus **Python, JavaScript, TypeScript, Ruby, Go und Rust** in bearbeitbare `.blood`-Dateien. Es kompiliert die Portierung und führt beide Versionen mit denselben Eingaben aus. Bei Abweichungen siehst du die Eingabe und beide Ergebnisse, bevor du einen Aufrufer änderst.

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) ist eine Systemprogrammiersprache im Pre-Alpha-Stadium mit Rust-ähnlicher Syntax. Sie prüft Besitzverhältnisse zur Compilezeit und erzeugt native Programme ohne Garbage Collector.

![Das rote Maskottchen von Blood steckt einen riesigen Stecker in ein leuchtendes Steckfeld.](../assets/signal-check.jpg)

[![Node.js ab Version 24](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc unterstützen](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md)

## Warum nach Blood portieren?

Du möchtest einen TypeScript-Befehl an jemanden ohne Node weitergeben. Das [Shop-Beispiel](../projects.md) verbindet portierte JavaScript- und TypeScript-Funktionen mit einem Einstiegspunkt in Blood. Das eigenständige Programm stimmt in allen acht Testfällen mit dem Original überein.

Blood unterstützt auch WebAssembly als Ziel. Dieses Werkzeug prüft ausschließlich native Builds. Wenn Geschwindigkeit wichtig ist, [miss einen echten Workload](../rollout.md#choose-and-record), bevor du eine Funktion auswählst.

## Blood Anything installieren und dein Projekt analysieren

Führe diese Befehle mit **Node.js 24+** und Git in deinem Projekt aus.

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm installiert das Werkzeug von GitHub. `plan` liest den Quellcode, ohne ihn auszuführen oder Dateien zu ändern. Die Analyse braucht weder Compiler noch Modell oder Konto. Achte auf `automatic` (ein Entwurf ist verfügbar), `needs_types` (Signatur oder Beispiele ergänzen) und `manual` (die Portierung selbst schreiben).

[Lokale Installation](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Einrichtung für Agenten](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## Von JavaScript zu Blood

Mitglieder und Bestellungen ab 50 Dollar erhalten kostenlosen Versand. Die Beträge sind ganzzahlige Cent-Werte. Hier ist der [JavaScript-Quellcode](../../examples/pricing.mjs).

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

Die veröffentlichte CLI erzeugt diese Blood-Funktion. `a0` ist die Zwischensumme und `a1` der Mitgliedsstatus.

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

Führe die installierte Demo mit [Blood 0.0.19 und Clang 16+](../install.md#install-a-compiler-for-the-node-cli) in einem neuen Verzeichnis aus.

```sh
blood-anything demo shipping
node shipping/check.mjs
```

Die Demo prüft zuerst eine [fehlerhafte Portierung](../../examples/wrong.blood) mit `>` statt `>=`. Ihre drei ursprünglichen Beispiele bestehen. Bei `[5000, false]` liefert das Original `0`, die fehlerhafte Portierung aber `795`. Ein Nichtmitglied mit genau 50 Dollar Bestellwert würde fälschlich 7,95 Dollar Versand zahlen.

Die erzeugte Portierung stimmte bei **allen 103 Aufrufen** überein und bestand **einen nativen Test sowie zwei stichprobenbasierte Eigenschaftsprüfungen**. Lies `shipping/work/port.blood` und die Prüfergebnisse. Der exportierte Client gibt `Shipping boundary verified.` aus.

**Führe nur vertrauenswürdigen Code aus.** Profiling, Aufzeichnung und Verifikation führen Code ohne Sandbox aus. Halte Arbeitsverzeichnisse privat. Eine bestandene Prüfung deckt die getesteten Eingaben ab. Sie beweist keine allgemeine Korrektheit und schaltet keine Aufrufer um.

Verwende für eine zweite Portierung den Quellcode und die Fälle der Demo in einem neuen Arbeitsverzeichnis.

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

Ersetze Quelldatei, Funktionsnamen und Fälle durch deine eigenen. Prüfe zuerst die [unterstützten Grenzen](../conversion.md). [Nutze deine eigene Funktion](../first-port.md#bring-your-own-function) oder eine manuelle Bridge, wenn die CLI keinen Entwurf erzeugen kann.

Auch eine handgeschriebene Portierung ist möglich. Unsere [Blood-Version von Pythons `html.escape`](../../examples/escape/port.blood) stimmte bei **406 Aufrufen** mit der Standardbibliothek überein. Die Fälle prüfen Unicode, Anführungszeichen und das erneute Escapen von `&amp;`. [Führe den Vergleich aus](../gate.md#freeze-properties), mit Python 3.11+ und der nativen Toolchain.

## Was solltest du zuerst portieren?

Profile eine Ausführung, die für dich wichtig ist. Verwende einen Python-Benchmark in `bench.py`.

```sh
blood-anything worth-it . bench.py
```

`worth-it` führt das Skript aus und ordnet Funktionen nach ihrer eigenen Laufzeit und der Laufzeit ihrer Aufrufe. Die Schätzung nimmt an, dass diese Zeit auf null sinkt. Belegt eine Funktion 2 % der gesamten Laufzeit, spart selbst eine perfekte Portierung höchstens 2 %. [Miss einen Workload](../rollout.md#choose-and-record), bevor du Code neu schreibst.

## Nächste Schritte

- **Deine eigene Funktion** — [Prüfe die unterstützte Syntax](../conversion.md), [repariere eine fehlgeschlagene Portierung](../first-port.md) oder liefere deine eigene Blood-Implementierung.
- **Eine Anwendung** — [Baue das Shop-Programm](../projects.md) oder [vergleiche CLI- und HTTP-Verhalten](../apps.md) mit aufgezeichneten Fixtures.
- **Ein Coding-Agent** — [Installiere den Projekt-Skill](../install.md#add-a-skill-to-one-project) oder [verbinde einen schreibgeschützten MCP-Client](../agents.md).
- **Vor einer Umschaltung** — [Fordere ein bestandenes Ergebnis heraus](../verifier.md), dann [vergleiche echte Aufrufe und plane den Rollback](../rollout.md).

[Alle Anleitungen](../README.md) · [Befehlsreferenz](../commands.md) · [Mitwirken](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Inspiriert von [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) und [dem Rückblick auf den Verifier von Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Blood Anything ist ein unabhängiges Projekt und steht in keiner Verbindung zum Entwicklungsteam von Blood.

Lizenziert unter [MIT](../../LICENSE). Siehe [Änderungsprotokoll](../../CHANGELOG.md) und [Release-Anleitung](../releasing.md).
