# Blood Anything

**Portez votre code vers [Blood](https://blood-lang.org/), une fonction à la fois.**

Blood Anything traduit les fonctions prises en charge en **Python, JavaScript, TypeScript, Ruby, Go et Rust** en fichiers `.blood` modifiables. Il compile le portage et exécute les deux versions avec les mêmes entrées. En cas de différence, vous voyez l’entrée et les deux résultats avant de modifier un appelant.

[Blood](https://github.com/anomalyco/blood/tree/v0.0.19) est un langage système en pré-alpha avec une syntaxe proche de Rust. Il vérifie la propriété des données à la compilation et produit des exécutables natifs sans ramasse-miettes.

![La mascotte rouge de Blood branche un énorme câble sur un panneau de brassage lumineux.](../assets/signal-check.jpg)

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Soutenir vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Русский](README.ru.md)

## Pourquoi porter du code vers Blood ?

Vous voulez distribuer une commande TypeScript à une personne qui n’a pas Node. L’[exemple de boutique](../projects.md) associe des fonctions JavaScript et TypeScript portées à un point d’entrée Blood. La commande autonome reproduit le comportement de l’original sur les huit cas de test.

Blood cible aussi WebAssembly. Cet outil vérifie uniquement les compilations natives. Si la vitesse compte, [mesurez une charge réelle](../rollout.md#choose-and-record) avant de choisir une fonction à porter.

## Installer l’outil et analyser votre projet

Avec **Node.js 24+** et Git, exécutez ces commandes dans votre projet.

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm installe l’outil depuis GitHub. `plan` lit le code sans l’exécuter ni modifier les fichiers. Cette analyse ne demande ni compilateur, ni modèle, ni compte. Les résultats indiquent `automatic` (une ébauche est disponible), `needs_types` (fournissez une signature ou des exemples) ou `manual` (écrivez le portage).

[Installation locale](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Configuration de l’agent](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## De JavaScript à Blood

La livraison est gratuite pour les membres ou pour une commande d’au moins 50 dollars. Les montants sont des nombres entiers de cents. Voici le [code JavaScript](../../examples/pricing.mjs).

```js
export function shipping(subtotal, member) {
  return member || subtotal >= 5000 ? 0 : 795;
}
```

La version publiée de l’outil génère cette fonction Blood. `a0` représente le sous-total et `a1` l’adhésion.

```blood
pub fn port(a0: i64, a1: bool) -> i64 {
    return (if (a1 || (a0 >= 5000)) { 0 } else { 795 })
}
```

Avec [Blood 0.0.19 et Clang 16+](../install.md#install-a-compiler-for-the-node-cli), lancez la démonstration installée dans un nouveau répertoire.

```sh
blood-anything demo shipping
node shipping/check.mjs
```

La démonstration essaie d’abord un [portage incorrect](../../examples/wrong.blood) qui utilise `>` au lieu de `>=`. Ses trois exemples initiaux passent. Pour `[5000, false]`, l’original renvoie `0`, mais le portage incorrect renvoie `795`. Une personne non membre qui commande pour exactement 50 dollars paierait à tort 7,95 dollars de livraison.

Le portage généré a reproduit **les 103 appels** et réussi **un test natif et deux propriétés échantillonnées**. Consultez `shipping/work/port.blood` et les résultats de sa vérification. Le client exporté affiche `Shipping boundary verified.`

**Exécutez uniquement du code de confiance.** Le profilage, l’enregistrement et la vérification exécutent du code sans bac à sable. Gardez les espaces de travail privés. Un résultat positif couvre les entrées échantillonnées. Il ne prouve pas la correction et ne modifie pas les appelants.

Pour commencer un second portage, réutilisez le code et les cas de la démonstration dans un nouvel espace de travail.

```sh
blood-anything convert shipping/pricing.mjs shipping .ports/fees --cases shipping/cases.json
```

Remplacez le fichier source, le nom de la fonction et les cas par les vôtres. Vérifiez d’abord les [limites prises en charge](../conversion.md). [Apportez votre propre fonction](../first-port.md#bring-your-own-function) ou utilisez un pont manuel si l’outil ne peut pas générer d’ébauche.

Un portage écrit à la main convient aussi. Notre [version Blood de `html.escape` de Python](../../examples/escape/port.blood) a reproduit **406 appels** à la bibliothèque standard. Les cas couvrent Unicode, les guillemets et le rééchappement de `&amp;`. [Exécutez la comparaison](../gate.md#freeze-properties) avec Python 3.11+ et la chaîne de compilation native.

## Quelle fonction porter en premier ?

Profilez une exécution qui vous importe. Utilisez un benchmark Python dans `bench.py`.

```sh
blood-anything worth-it . bench.py
```

`worth-it` exécute le script et classe les fonctions selon le temps passé dans chacune et dans les fonctions qu’elle appelle. L’estimation du gain suppose que ce temps devient nul. Si une fonction prend 2 % du temps total, même un portage parfait ne peut économiser que 2 %. [Mesurez une charge de travail](../rollout.md#choose-and-record) avant de réécrire le code.

## Pour continuer

- **Votre propre fonction** — [Vérifiez la syntaxe prise en charge](../conversion.md), [réparez un portage](../first-port.md) ou fournissez votre implémentation Blood.
- **Une application** — [Construisez la commande de boutique](../projects.md) ou [comparez les comportements CLI et HTTP](../apps.md) avec des fixtures enregistrées.
- **Un agent de programmation** — [Installez la compétence du projet](../install.md#add-a-skill-to-one-project) ou [connectez un client MCP en lecture seule](../agents.md).
- **Avant une bascule** — [Mettez un résultat positif à l’épreuve](../verifier.md), puis [comparez les appels réels et préparez le retour arrière](../rollout.md).

[Tous les guides](../README.md) · [Référence des commandes](../commands.md) · [Contribuer](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Ce projet s’inspire de [rust-anything](https://github.com/erkamyaman/rust-anything), de [lean-anything](https://github.com/saviorand/lean-anything) et du [retour d’expérience sur le vérificateur de Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Il est indépendant et sans affiliation avec les auteurs de Blood.

Sous licence [MIT](../../LICENSE). Voir le [journal des modifications](../../CHANGELOG.md) et la [procédure de publication](../releasing.md).
