# NØA · Un langage de programmation pour les agents IA

**NØA 0.8 permet à un agent de proposer plusieurs programmes courts, de corriger des erreurs à partir d’exemples et de sélectionner la solution valide la plus rapide sur les entrées fournies.**

[Atelier hors ligne](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Requête de sélection](examples/select.json) · [Protocole](PROTOCOL.md) · [Guide du langage](LANGUAGE.md) · [Mesures](BENCHMARKS.md)

## Générer uniquement le calcul

```text
#sum(D,d*d)
```

Pour `123`, le résultat est `14`. L’hôte peut ajouter lui-même le préfixe `#`. Les arguments entiers s’appellent `a`, `b` et `c`. La lettre `D` désigne les chiffres décimaux de `a`. Le compilateur produit une boucle native sans créer de tableau intermédiaire.

| Programme | Calcul | Exemple |
| --- | --- | --- |
| `#gcd` | PGCD de a et b | 84, 30 → 6 |
| `#sum(i*i)` | Somme des carrés de 1 à a inclus | 5 → 55 |
| `#count(D,d==0)` | Nombre de zéros décimaux | 1020 → 2 |
| `#fib(a,2,1)` | Récurrence de Fibonacci avec deux valeurs initiales | 0 → 2 |

```js
const noa = require("./noa");
const task = "Somme des carrés des chiffres d’un entier positif";
const { guide } = noa.request({ action: "guide", task, terse: true });
// Fournir au modèle la tâche, les noms des paramètres et la fiche.
const program = "#" + "sum(D,d*d)";
console.log(noa.request({ action: "run", program, args: [123] }).value); // "14"
console.log(noa.request({ action: "pack", program: "@gcd(arg(0),arg(1))" }).program); // "#gcd"
```

**Combien de tokens gagne-t-on face à Python ?** Avec la consigne directe, Claude Opus 5.5 a utilisé **8 352 tokens API pour NØA contre 9 060 pour Python** sur 100 problèmes de calcul entier. Avec la première fiche, NØA en consommait 44 de plus. Les deux langages ont réussi les 100 problèmes dans chaque essai. Au total, NØA a utilisé 3,69 % de tokens API en moins et coûté 9,86 % de plus à cause des tokens de sortie. [Comparer les deux essais et leurs temps d’exécution](BENCHMARKS.md).

## Commencer par une compétition entre trois programmes

Dans **Agents IA**, trois solutions tentent de calculer la somme des entiers de 1 à n. La boucle passe les tests. Le correcteur remplace le signe moins de `n*(n-1)/2` par un signe plus. La solution `n*n` renvoie 16 pour 4 au lieu de 10 et se trouve écartée. Désactivez la correction automatique, puis cliquez sur **Tester et classer** pour observer la différence.

Deux cas réservés permettent de vérifier chaque proposition après la recherche. Ils peuvent éliminer une solution. Leurs durées sont exclues du classement. Le bouton **Ouvrir dans le compilateur** transfère le programme retenu à l’éditeur.

![L’atelier compare trois programmes dans le navigateur. La formule gagne après correction.](lab.png)

Avec Node.js 22 ou plus récent, lancez ces commandes depuis le dépôt.

```sh
node cli.js compact examples/energy.noa
node cli.js repair examples/repair.json
node cli.js select examples/select.json
node cli.js select examples/select.json --native
```

Le format court commence par `@`. Le programme `@n:=arg(0);^n*(n+1)/2` lit le premier argument et renvoie la somme. La forme `:=` déclare une variable et `^` renvoie une valeur. Sur les huit exemples du dépôt, le compteur `o200k_base` donne 485 tokens pour ce format, 739 pour les sources et 1 374 pour le JSON minifié. Le comptage exclut les requêtes et les tests.

L’action `repair` essaie des corrections locales et renvoie leur historique. Le nombre d’essais est limité à 48 par défaut. L’action `select` compare deux à huit programmes et classe les candidats validés selon la médiane de sept mesures. La requête JSON et l’atelier mesurent l’interpréteur. Pour obtenir les exécutables du gagnant, ajoutez `"targets": ["windows-x64", "linux-x64"]` à la requête.

La commande locale `--native` exécute du code machine sur la machine hôte. Elle accepte des calculs de confiance sans fichiers ni affichage, avec des arguments entiers et un champ `expected.value` au format texte pour chaque résultat attendu. Le classement dépend du matériel et des entrées. L’exemple suppose des entiers positifs ou nuls assez petits pour éviter les débordements. Les tests ne couvrent que les cas fournis.

## Essayer la moyenne de trois mesures

Téléchargez `NOA.html` et ouvrez-le dans un navigateur. Dans **Programmes**, l’exemple de moyenne lit les valeurs `12.5 14.75 16.25` dans le fichier virtuel `measures.txt`, calcule leur moyenne et écrit `14.5` dans `mean.txt`. Changez les mesures, puis cliquez sur **Prévisualiser**.

**Voir le JSON** affiche les instructions que peut générer un agent. **Requête pour agent** télécharge une requête `compile` pour la cible sélectionnée. Elle contient les données virtuelles et reprend la sortie observée comme test de régression. Relisez les résultats et les accès proposés avant de les confier à un agent.

À la racine du dépôt, avec Node.js 22 ou plus récent, lancez la [requête complète](examples/agent.json) en PowerShell.

```powershell
Get-Content -Raw examples/agent.json | node cli.js
```

Sous Linux, utilisez `node cli.js < examples/agent.json`. Le programme, les tests et la réponse sont en JSON. Le champ `artifacts` contient les deux exécutables encodés en base64. Remplacez `14.5` par `15` dans la sortie attendue du premier cas. NØA indique le champ en échec, la valeur attendue et celle obtenue, puis renvoie une liste vide d’exécutables.

| Action | Utilité pour l’agent |
| --- | --- |
| `describe` | Découvrir les types, les instructions, les limites et les erreurs |
| `check` | Vérifier les types et recenser les lectures, écritures et ajouts |
| `run` | Exécuter un programme avec des fichiers virtuels |
| `verify` | Comparer chaque résultat aux attentes et localiser un écart |
| `compile` | Vérifier les cas puis produire les exécutables demandés |

Un outil qui pilote l’agent peut fixer `allowFiles` pour `check` et `compile`. Toute opération sur un chemin absent de la liste de l’opération entraîne `FILE_DENIED`. Une liste vide par défaut pour chaque opération omise permet de bloquer tous les accès avec `{}`. Ce contrôle porte sur les chemins écrits dans le programme. Il faut isoler les exécutables non fiables au moment de les lancer.

## Compiler pour Windows et Linux

```sh
node cli.js verify examples/mean.noa examples/mean-cases.json
node cli.js build examples/mean.noa mean.exe
node cli.js build examples/mean.noa mean.elf
```

Placez l’exécutable et une copie de [measures.txt](examples/measures.txt) dans un nouveau dossier. Depuis ce dossier, lancez `.\mean.exe` sur Windows x64 ou `./mean.elf` sur Linux x86-64 avec glibc. Le programme **crée ou remplace le fichier réel `mean.txt`**. Le mode `run-files` de la ligne de commande travaille lui aussi sur le disque. Les fichiers virtuels de la prévisualisation restent en mémoire.

Le compilateur écrit en JavaScript génère directement les instructions x86-64 et les fichiers PE32+ ou ELF64. Il fonctionne sans compilation intermédiaire en C. Les exécutables utilisent les bibliothèques système pour la mémoire, les fichiers et les conversions décimales. L’option `O0` désactive les optimisations de compilation.

La version 0.5 ajoute les nombres flottants `f64`, les [tableaux dynamiques](examples/heap.noa) avec `alloc`, `alloc_f64`, `bytes`, `resize` et `free`, ainsi que [la lecture et l’écriture binaires](examples/copy.noa). NØA libère aussi les tableaux à la sortie du bloc. Un fichier d’entrée peut atteindre 1 Mio et un tableau dynamique 1 048 576 éléments.

## Compiler un graphe en DLL

Dans **Graphes → Code machine**, l’atelier affiche les octets générés. Sélectionnez une variante puis **Exporter la DLL**. La variante scalaire fonctionne sur Windows x64. La variante AVX2 exige un processeur compatible.

Avec Node.js 22 ou plus récent, cette commande produit une DLL depuis n’importe quel système compatible avec Node. Elle ne nécessite ni C, ni assembleur, ni éditeur de liens externe.

```sh
node cli.js build examples/energy.json energy.dll scalar
```

Sur Windows x64 avec Python 3.10+ en 64 bits, les commandes suivantes mesurent les variantes disponibles, réutilisent le choix enregistré et exportent la DLL retenue. Python sert à charger les DLL et chronométrer les calculs.

```sh
node cli.js tune examples/energy.json
node cli.js run examples/energy.json auto
node cli.js build examples/energy.json optimized.dll
```

Le compilateur vérifie chaque variante sur 45 entrées avant la mesure. La commande `tune` relance les mesures. Le cache local `.noa-cache` contient des noms de variantes et des temps. Les entrées restent distinctes du code produit. Vous pouvez donc réutiliser la même DLL avec de nouvelles valeurs.

Cette cible accepte une liste de 4 096 entiers signés de 16 bits au maximum, un filtre de parité facultatif, au plus une élévation au carré, puis une somme ou un comptage. Les autres programmes restent exécutables avec le moteur de référence. Consultez le [guide natif et son exemple d’appel](X64.md).

## Essayer la synthèse

1. Enregistrez `NOA.html`, ouvrez-le dans un navigateur et choisissez **Graphes**.
2. Cliquez sur **Synthétiser**. Trois exemples donnent deux solutions minimales après 126 essais. L’une filtre les nombres pairs puis les élève au carré. L’autre commence par les carrés.
3. Cliquez sur une solution pour afficher son code. **Pas à pas** ouvre la trace et avance d’une instruction. **Tester WebAssembly** compare les résultats du programme courant avec ceux de l’interpréteur.
4. Choisissez **Calcul répété** puis **Factoriser**. NØA crée une opération dans `defs` et réutilise son nom aux deux endroits. Le programme principal passe de neuf à cinq instructions et le résultat reste 120.
5. Pour obtenir du code machine, revenez à **Carrés pairs** et ouvrez **Code machine**.

La synthèse explore les suites de une à cinq opérations à un argument. Plusieurs solutions peuvent satisfaire les mêmes exemples. L’action `audit` permet de rechercher une différence sur un domaine fini.

## Modifier un programme depuis un agent

Avec Node.js 22 ou plus récent, lancez ce code à la racine du dépôt.

```js
const noa = require("./noa");
const program = require("./examples/composed.json");
const edits = [{scope:"evenEnergy",id:1,was:"even",op:"odd",args:[0]}];
const result = noa.request({action:"patch",program,edits});
if (result.ok) console.log(noa.run(result.program)); // 84
else console.log(result.error);
```

Chaque ligne de `nodes` indique l’identifiant, l’opération et ses arguments. Seul `input` accepte une valeur directe. Les autres arguments désignent des identifiants. Le champ `out` choisit la sortie. Dans une définition, les identifiants des paramètres commencent à zéro. Les traces distinguent les appels grâce à des chemins comme `3/1` et `7/1`.

## Mesurer les performances

```sh
node test.js
node test-exe.js
node test-v5.js
node test-v6.js
node test-v7.js
node test-v8.js
node test-x64.js
node benchmark-x64.js
node benchmark.js
node cli.js run examples/composed.json wasm
node build.js
```

Le moteur de référence exécute du JavaScript. Le second moteur génère du WebAssembly pour certaines réductions de listes. Pour les graphes compatibles, le compilateur x64 produit directement les instructions dans une DLL. L’exporteur C reste disponible séparément.

Sur notre test de somme des carrés pairs à 4 096 valeurs, le code AVX2 a pris 555 ns contre 4 125 ns pour la variante scalaire de NØA. Ces mesures concernent la boucle de calcul seule et dépendent du processeur.

Pour développer, modifiez les sources puis exécutez `node build.js` afin de reconstruire la page autonome. L’atelier conserve ses données en mémoire. Utilisez **Exporter** pour enregistrer un programme.
