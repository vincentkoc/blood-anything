![Das rote Maskottchen von Blood zeigt auf einen höheren Ausschlag auf einem von zwei Monitoren. Ansonsten sind die Kurven identisch.](../assets/signal-check.jpg)

# Blood Anything

Portiere eine Funktion nach [Blood](https://github.com/anomalyco/blood) und vergleiche die kompilierte Version mit dem Original, bevor du die Aufrufe umstellst.

[![Node.js ab Version 24](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![vincentkoc unterstützen](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Русский](README.ru.md)

**Würdest du bei einem Bestellwert von 50 $ noch 7,95 $ Versandkosten berechnen?** Im [Original](../../examples/pricing.mjs) ist der Versand ab 50 $ kostenlos. Eine [Portierung, in der ein einziges `=` fehlt](../../examples/wrong.blood), lässt sich kompilieren und besteht alle drei aufgezeichneten Testfälle. Keiner davon prüft den Bestellwert von genau 50 $.

Blood Anything führt beide Versionen mit neuen Eingaben aus, darunter auch Beträge, die nahe an den Beispielwerten liegen. Die Demo zeigt folgendes Ergebnis:

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` ist die Zwischensumme in Cent. `false` bedeutet, dass die bestellende Person kein Mitglied ist. Wer kein Mitglied ist, zahlt durch den Fehler genau an der Grenze zum kostenlosen Versand 7,95 $ zu viel.

## Ohne lokalen Klon installieren

Nutze npx zum Ausprobieren oder Homebrew für einen Befehl im Suchpfad. Der skills-Befehl fügt dem aktuellen Projekt Anweisungen hinzu. Die CLI wird separat installiert.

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

Das vorgesehene npm-Paket heißt `@vincentkoc/blood-anything`. Die Veröffentlichung in der Registry steht noch aus. Die [Installationsanleitung](../install.md) erklärt Compiler und Offline-Nutzung.

## Im lokalen Klon ausprobieren

Mit **Node.js 24+** und Git kannst du die Abhängigkeiten herunterladen und das Beispiel vorbereiten. Dafür brauchst du keinen Compiler. Der Beispielcode wird noch nicht ausgeführt.

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

Sieh dir die Befehle in `.ports/study/README.md` an. Um die Demo auszuführen, installiere **Clang 16+** und verwende dieselbe Shell wie zuvor. Die ersten beiden Zeilen laden [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli) herunter und erweitern den Suchpfad dieser Shell. Wenn du diese Version samt Standardbibliothek bereits installiert hast, überspringe beide Zeilen.

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

Der letzte Befehl ruft den exportierten Client auf und gibt `Shipping boundary verified.` aus. Verwende für jede Demo ein neues Verzeichnis. Nutzt du lieber [npx](../install.md#run-without-a-checkout) oder [Homebrew](../install.md#install-with-homebrew)? Mit beiden kannst du das Beispiel ausführen, ohne das Repository zu klonen.

## Eine Portierung ausführen

**Führe nur Code aus, dem du vertraust.** Die CLI führt Quellmodule, Builds, Tests und native Programme ohne Sandbox aus. Halte deine Arbeitsverzeichnisse privat: Sie enthalten Pfade, Eingaben und Ergebnisse.

Im selben Klon kannst du die Funktion zur Berechnung der Versandkosten direkt konvertieren und die portierte Version mit den [drei ursprünglichen Testfällen](../../examples/cases.json) aufrufen:

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

Du solltest `103/103` Übereinstimmungen und die Ausgabe `results [795,0,0]` sehen. Prüfe `.ports/shipping/port.blood` und das Prüfergebnis in `.ports/shipping/gate.json`. Eine bestandene Prüfung gilt nur für die getesteten Eingaben, nicht für alle möglichen Aufrufe. Die Aufrufe in deinem Code werden nie automatisch umgestellt.

## Nächste Schritte

- **Eigene Funktion:** Sieh nach, [welche Syntax unterstützt wird](../conversion.md) – für Python, JavaScript, TypeScript, Ruby, Go und Rust. [Korrigiere eine fehlerhafte Portierung](../first-port.md) oder schreibe deine eigene Implementierung in Blood.
- **Anwendung:** [Erstelle die Shop-CLI](../projects.md) aus zwei Funktionen oder [vergleiche das Verhalten von CLI und HTTP-Schnittstelle](../apps.md) mit aufgezeichneten Testdaten.
- **Programmieragent:** [Installiere den Skill für dein Projekt](../install.md#add-a-skill-to-one-project) oder [binde einen MCP-Client mit reinem Lesezugriff an](../agents.md).
- **Vor der Umstellung:** [Stelle ein positives Prüfergebnis auf die Probe](../verifier.md). Lerne dann, [wie du Aufrufe im laufenden Betrieb vergleichst und die Umstellung rückgängig machst](../rollout.md).

[Alle Anleitungen](../README.md) · [Befehlsreferenz](../commands.md) · [Mitwirken](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Inspiriert von [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) und [dem Rückblick auf den Verifier von Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Blood Anything ist ein unabhängiges Projekt und steht in keiner Verbindung zum Entwicklungsteam von Blood.

Lizenziert unter [MIT](../../LICENSE). Siehe [Änderungsprotokoll](../../CHANGELOG.md) und [Release-Anleitung](../releasing.md).
