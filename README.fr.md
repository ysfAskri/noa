# NØA 0.1

Ouvrir NOA.html dans un navigateur. Tout fonctionne localement. Le fichier contient une copie du moteur et les quatre exemples. Le bouton Réinitialiser conserve le code et efface la trace. Pas à pas recommence après la dernière étape.

## Moteur JavaScript

Avec Node.js, lancer node test.js pour les tests. Exemple dans un fichier .js placé à côté de noa.js

    const noa = require("./noa");
    const p = {nodes:[[2,"sum",1],[0,"input",[1,2,3,4]],[1,"even",0]],out:2};
    console.log(noa.compile(p)); // ordre des dépendances
    for (const step of noa.steps(p)) console.log(step);
    console.log(noa.run(p)); // 6

Chaque ligne est un tableau [id, opération, ...arguments]. Les identifiants sont des entiers naturels uniques. Seul input prend une valeur littérale. Les autres arguments sont des références. Le graphe est acyclique et chaque nœud doit contribuer à la sortie out. Une dépendance partagée est calculée une seule fois par exécution.

- input accepte un nombre fini ou un tableau de nombres finis.
- even et odd filtrent les entiers pairs et impairs. square donne les carrés. sort trie par ordre croissant.
- sum et count donnent la somme et la longueur.
- add, sub, mul et div prennent deux nombres dans cet ordre. Une division par zéro interrompt le calcul.

Limites de 64 nœuds et de 4096 éléments par liste. Nombres JavaScript en double précision, donc arrondis possibles. La machine virtuelle interprète le plan en série. Pas de modèle neuronal ni de compilation en code machine.

Pour reconstruire la page après modification du moteur, remplacer le marqueur /*CORE*/ du fichier template.html par le contenu de noa.js et enregistrer sous NOA.html en UTF-8.
