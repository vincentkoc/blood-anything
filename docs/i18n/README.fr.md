![La mascotte rouge de Blood branche un énorme câble sur un panneau de brassage lumineux.](../assets/signal-check.jpg)

# Blood Anything

Repérez les fonctions qui méritent d’être portées en [Blood](https://github.com/anomalyco/blood), puis vérifiez que le code natif se comporte comme le programme qu’il remplace.

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Soutenir vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Русский](README.ru.md)

## Installer l’outil et analyser votre projet

Avec **Node.js 24+** et Git, exécutez ces commandes dans le répertoire de votre projet :

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm installe l’outil en ligne de commande depuis GitHub. `plan` lit votre code source sans l’exécuter ni modifier les fichiers. Vous n’avez besoin d’aucun compilateur, modèle ou compte. Repérez les mentions `automatic` (une première version est disponible), `needs_types` (fournissez une signature ou des exemples) et `manual` (fournissez votre propre implémentation).

[Installation locale](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Configuration de l’agent](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## Quelles fonctions porter en premier ?

Profilez une exécution représentative de votre cas d’usage. Pour un test de performance en Python dans `bench.py` :

```sh
blood-anything worth-it . bench.py
```

`worth-it` exécute le script et classe les fonctions selon le temps passé dans chacune d’elles et dans les fonctions qu’elle appelle. L’estimation du gain de vitesse suppose que ce temps tombe à zéro. Si une fonction représente 2 % du temps d’exécution, même un portage parfait ne vous fera gagner que 2 % au maximum. [Mesurez les performances sur une charge de travail](../rollout.md#choose-and-record) avant de réécrire le code.

## Le code natif se comporte-t-il de la même façon ?

En Python, `html.escape` transforme `&amp;` en `&amp;amp;`. Un portage qui tente de préserver les entités existantes modifie le résultat sans le signaler. L’[implémentation en Blood](../../examples/escape/port.blood) doit aussi préserver les caractères Unicode et tenir compte de l’option `quote`.

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

Nous avons comparé la version portée et compilée à la [bibliothèque standard de Python](../../examples/escape/escape.py) sur six appels enregistrés, 200 nouvelles entrées et 200 variantes. Les résultats étaient identiques dans les **406** cas. [Lancez la comparaison](../gate.md#freeze-properties) avec Python 3.11+, [Blood 0.0.19 et Clang 16+](../install.md#install-a-compiler-for-the-node-cli).

Une vérification réussie ne vaut que pour les entrées testées. Elle ne redirige jamais les appels vers la nouvelle version. **N’exécutez que du code de confiance.** Le profilage, l’enregistrement et la vérification exécutent du code sans bac à sable. Gardez vos espaces de travail privés.

## Pour aller plus loin

- **Votre propre fonction :** [Vérifiez la syntaxe prise en charge](../conversion.md) pour Python, JavaScript, TypeScript, Ruby, Go et Rust. [Corrigez un portage qui a échoué](../first-port.md) ou fournissez votre propre implémentation en Blood.
- **Une application :** [Créez l’interface en ligne de commande d’une boutique](../projects.md) à partir de deux fonctions ou [comparez le comportement des interfaces en ligne de commande et HTTP](../apps.md) aux cas de référence enregistrés.
- **Un agent de programmation :** [Installez la compétence du projet](../install.md#add-a-skill-to-one-project) ou [connectez un client MCP en lecture seule](../agents.md).
- **Avant de changer de version :** [Mettez à l’épreuve un portage validé](../verifier.md), puis [comparez les appels en conditions réelles et revenez à la version précédente](../rollout.md).

[Tous les guides](../README.md) · [Référence des commandes](../commands.md) · [Contribuer](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Ce projet s’inspire de [rust-anything](https://github.com/erkamyaman/rust-anything), de [lean-anything](https://github.com/saviorand/lean-anything) et du [retour d’expérience sur le vérificateur de Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Il est indépendant et sans affiliation avec les auteurs de Blood.

Sous licence [MIT](../../LICENSE). Voir le [journal des modifications](../../CHANGELOG.md) et la [procédure de publication](../releasing.md).
