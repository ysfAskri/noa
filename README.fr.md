# NØA · Un langage de programmation pour les agents IA

NØA 0.4 compile un programme texte ou JSON en application console autonome pour Windows x64. Le compilateur est écrit en JavaScript. Il génère les instructions machine et construit le fichier Windows directement, sans passer par le C.

[Ouvrir l’atelier hors ligne](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Protocole des agents](PROTOCOL.md) · [Mesures de performance](BENCHMARKS.md)

## Créer un exécutable

Ouvrez **Programmes** dans l’atelier. Changez l’argument de 4 à 8 et cliquez sur **Prévisualiser**. Le résultat passe de 20 à 120. **Compiler en .exe** télécharge le programme. Lancez-le depuis un terminal Windows x64 pour lire sa sortie.

Depuis le dépôt avec Node.js 22 ou plus récent, vous pouvez également lancer ces commandes.

```powershell
node cli.js build examples/energy.noa energy.exe
.\energy.exe 4
.\energy.exe 8
```

L’exécutable fonctionne sans Node.js ni Python. Pour désactiver les optimisations, ajoutez `O0` après un nouveau nom de fichier de sortie. Le compilateur refuse d’écraser un fichier existant.

Les programmes acceptent les fonctions récursives, les entiers signés de 8 à 64 bits, les tableaux locaux, les conditions, les boucles `for` et `while`, `break` et `continue`. Les bornes supérieures sont exclues. Consultez [le guide du langage](LANGUAGE.md) et les [exemples](examples).

Le niveau O2 par défaut simplifie les expressions, supprime les blocs inaccessibles, intègre de petits appels, attribue des registres aux variables et raccourcit les sauts. Ces optimisations sont réalisées à la compilation. Les mesures de variantes décrites ci-dessous concernent les DLL des graphes numériques.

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
node test-x64.js
node benchmark-x64.js
node benchmark.js
node cli.js run examples/composed.json wasm
node build.js
```

Le moteur de référence exécute du JavaScript. Le second moteur génère du WebAssembly pour certaines réductions de listes. Le compilateur x64 produit directement les instructions dans une DLL. L’exporteur C reste disponible séparément.

Sur notre test de somme des carrés pairs à 4 096 valeurs, le code AVX2 a pris 555 ns contre 4 125 ns pour la variante scalaire de NØA. Ces mesures concernent la boucle de calcul seule et dépendent du processeur.

Pour développer, modifiez les sources puis exécutez `node build.js` afin de reconstruire la page autonome. L’atelier conserve ses données en mémoire. Utilisez **Exporter** pour enregistrer un programme.
