# NØA · Un langage de programmation pour les agents IA

**Un agent peut envoyer un programme, ses tests et la liste des fichiers autorisés dans une seule requête JSON.** NØA 0.5 vérifie le programme, exécute chaque cas sur des fichiers virtuels indépendants et renvoie les exécutables Windows et Linux si tous les tests passent.

[Atelier hors ligne](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Exemple pour agent](examples/agent.json) · [Protocole](PROTOCOL.md) · [Guide du langage](LANGUAGE.md)

## Essayer la moyenne de trois mesures

Téléchargez `NOA.html` et ouvrez-le dans un navigateur. Le premier programme lit les valeurs `12.5 14.75 16.25` dans le fichier virtuel `measures.txt`, calcule leur moyenne et écrit `14.5` dans `mean.txt`. Changez les mesures, puis cliquez sur **Prévisualiser**.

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
node test-x64.js
node benchmark-x64.js
node benchmark.js
node cli.js run examples/composed.json wasm
node build.js
```

Le moteur de référence exécute du JavaScript. Le second moteur génère du WebAssembly pour certaines réductions de listes. Pour les graphes compatibles, le compilateur x64 produit directement les instructions dans une DLL. L’exporteur C reste disponible séparément.

Sur notre test de somme des carrés pairs à 4 096 valeurs, le code AVX2 a pris 555 ns contre 4 125 ns pour la variante scalaire de NØA. Ces mesures concernent la boucle de calcul seule et dépendent du processeur.

Pour développer, modifiez les sources puis exécutez `node build.js` afin de reconstruire la page autonome. L’atelier conserve ses données en mémoire. Utilisez **Exporter** pour enregistrer un programme.
