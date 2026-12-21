# NØA · Un langage de programmation pour les agents IA

L’agent fournit des exemples, reçoit un programme exécutable et peut le corriger instruction par instruction. NØA 0.2 travaille sur des nombres et des listes. Le moteur fonctionne localement, sans dépendance ni modèle neuronal.

[Ouvrir l’atelier hors ligne](https://github.com/ysfAskri/noa/raw/refs/heads/main/NOA.html) · [Protocole des agents](PROTOCOL.md) · [Mesures de performance](BENCHMARKS.md)

## Essayer la synthèse

1. Enregistrez `NOA.html` et ouvrez-le dans un navigateur.
2. Cliquez sur **Synthétiser**. Trois exemples donnent deux solutions minimales après 126 essais. L’une filtre les nombres pairs puis les élève au carré. L’autre commence par les carrés.
3. Cliquez sur une solution pour afficher son code. **Pas à pas** ouvre la trace et avance d’une instruction. **Tester WebAssembly** compare les résultats du programme courant avec ceux de l’interpréteur.
4. Choisissez **Calcul répété** puis **Factoriser**. NØA crée une opération dans `defs` et réutilise son nom aux deux endroits. Le programme principal passe de neuf à cinq instructions et le résultat reste 120.
5. Pour obtenir du C, revenez à **Carrés pairs**. Dans **Requête agent**, sélectionnez **emitC**, puis **Envoyer** et **Télécharger le code C**.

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
node benchmark.js
node cli.js run examples/composed.json wasm
node build.js
```

Le moteur de référence exécute du JavaScript. Le second moteur génère du WebAssembly pour certaines réductions de listes. La cible native génère une fonction C spécialisée pour une liste d’entiers signés de 16 bits et certaines opérations. La compilation en code machine nécessite un compilateur C.

Sur notre test de somme des carrés pairs à 4 096 valeurs, le code C généré avec AVX2 a pris 688 ns contre 1 499 ns pour la plus rapide des deux boucles C écrites à la main. À huit valeurs, le C écrit à la main a gagné. Ces mesures concernent le calcul seul. Elles ne permettent pas de classer les langages en général.

Pour développer, modifiez les sources puis exécutez `node build.js` afin de reconstruire la page autonome. L’atelier conserve ses données en mémoire. Utilisez **Exporter** pour enregistrer un programme.
