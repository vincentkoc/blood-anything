![La mascotte rouge de Blood montre un pic plus élevé sur l’un des deux écrans. Le reste des tracés est identique.](../assets/signal-check.jpg)

# Blood Anything

Portez une fonction en [Blood](https://github.com/anomalyco/blood) et comparez la version compilée à l’originale avant de modifier le code qui l’appelle.

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Soutenir vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Русский](README.ru.md)

**Factureriez-vous 7,95 $ de frais de livraison pour une commande de 50 $ ?** La [fonction d’origine](../../examples/pricing.mjs) offre la livraison dès 50 $ d’achat. Une [version portée à laquelle il manque un `=`](../../examples/wrong.blood) se compile et donne les bons résultats pour les trois exemples enregistrés. Aucun ne porte sur une commande de 50 $ tout juste.

Blood Anything exécute les deux versions avec de nouvelles données, notamment des montants proches de ceux des exemples. Voici ce que révèle la démo :

> `Wrong port matched 3 examples, then failed at [5000,false] (expected 0, got 795).`
>
> `Generated port matched 103 calls, passed 1 native test and 2 properties.`

`5000` correspond au sous-total en cents. `false` indique que le client n’est pas membre. À un client non membre dont la commande atteint exactement le seuil de gratuité de la livraison, cette erreur coûte 7,95 $.

## Installer sans cloner le dépôt

Utilisez npx pour essayer ou Homebrew pour disposer de la commande dans votre terminal. La commande skills ajoute des instructions au projet courant. Installez la CLI séparément.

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

Le paquet npm prévu est `@vincentkoc/blood-anything`. Sa publication dans le registre est en attente. Consultez le [guide d’installation](../install.md) pour le compilateur et les options hors ligne.

## Essayer à partir d’une copie locale du dépôt

Avec **Node.js 24+** et Git, téléchargez les dépendances et préparez l’exemple. Cette étape ne nécessite pas de compilateur et n’exécute pas le code de l’exemple.

```sh
git clone https://github.com/vincentkoc/blood-anything.git
cd blood-anything
npm ci --ignore-scripts
node bin/blood-anything.mjs demo .ports/study --prepare-only
```

Ouvrez `.ports/study/README.md` pour examiner les commandes. Pour lancer la démo, installez **Clang 16+** et restez dans la même session de terminal. Les deux premières commandes téléchargent [Blood 0.0.19](../install.md#install-a-compiler-for-the-node-cli) et l’ajoutent au chemin de recherche de cette session. Sautez-les si vous disposez déjà de cette version et de sa bibliothèque standard.

```sh
node bin/blood-anything.mjs toolchain install .ports/compiler
export PATH="$PWD/.ports/compiler:$PATH"
node bin/blood-anything.mjs doctor --build --language javascript
node bin/blood-anything.mjs demo .ports/first
node .ports/first/check.mjs
```

La dernière commande appelle le client exporté et affiche `Shipping boundary verified.` Utilisez un nouveau répertoire pour chaque démo. Vous préférez [npx](../install.md#run-without-a-checkout) ou [Homebrew](../install.md#install-with-homebrew) ? Les deux permettent d’exécuter l’exemple sans cloner le dépôt.

## Porter et exécuter une fonction

**N’exécutez que du code de confiance.** L’outil en ligne de commande exécute les modules sources, les étapes de compilation, les tests et les binaires natifs sans bac à sable. Gardez vos espaces de travail privés : ils contiennent des chemins, des données d’entrée et des résultats.

Depuis la même copie du dépôt, convertissez directement la fonction de calcul des frais de livraison et appelez-la avec les [trois cas d’origine](../../examples/cases.json) :

```sh
node bin/blood-anything.mjs convert examples/pricing.mjs shipping .ports/shipping \
  --cases examples/cases.json --tests examples/port_tests.blood \
  --props examples/properties.json --seed 42
node bin/blood-anything.mjs call .ports/shipping examples/cases.json
```

Vous devriez obtenir `103/103` résultats identiques et voir s’afficher `results [795,0,0]`. Examinez `.ports/shipping/port.blood` et le verdict dans `.ports/shipping/gate.json`. Une vérification réussie ne vaut que pour les entrées testées, pas pour tous les appels possibles. Elle ne redirige jamais vos appels vers la nouvelle version.

## Pour aller plus loin

- **Votre propre fonction :** [Vérifiez la syntaxe prise en charge](../conversion.md) pour Python, JavaScript, TypeScript, Ruby, Go et Rust. [Corrigez un portage qui a échoué](../first-port.md) ou fournissez votre propre implémentation en Blood.
- **Une application :** [Créez l’interface en ligne de commande d’une boutique](../projects.md) à partir de deux fonctions ou [comparez le comportement des interfaces en ligne de commande et HTTP](../apps.md) aux cas de référence enregistrés.
- **Un agent de programmation :** [Installez la compétence du projet](../install.md#add-a-skill-to-one-project) ou [connectez un client MCP en lecture seule](../agents.md).
- **Avant de changer de version :** [Mettez à l’épreuve un portage validé](../verifier.md), puis [comparez les appels en conditions réelles et revenez à la version précédente](../rollout.md).

[Tous les guides](../README.md) · [Référence des commandes](../commands.md) · [Contribuer](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Ce projet s’inspire de [rust-anything](https://github.com/erkamyaman/rust-anything), de [lean-anything](https://github.com/saviorand/lean-anything) et du [retour d’expérience sur le vérificateur de Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Il est indépendant et sans affiliation avec les auteurs de Blood.

Sous licence [MIT](../../LICENSE). Voir le [journal des modifications](../../CHANGELOG.md) et la [procédure de publication](../releasing.md).
