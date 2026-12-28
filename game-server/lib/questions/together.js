/** Questions of Tous ensemble: a few obvious answers, so that agreeing is possible but not certain. No right answer. */

module.exports = `Un fruit rouge ?|Un animal de la ferme ?|Un animal qui fait peur ?|Une couleur de l’arc-en-ciel ?|Un parfum de glace ?|Un héros de Disney ?|
Un super-héros ?|Un légume que les enfants n’aiment pas ?|Un plat du dimanche ?|Une garniture de pizza ?|Un objet qu’on perd tout le temps ?|
Un métier qui fait rêver ?|Un pays où il fait chaud ?|Un pays où il fait froid ?|Une grande ville de France ?|Un monument de Paris ?|
Un sport avec un ballon ?|Un sport des Jeux d’hiver ?|Un instrument de musique ?|Quelque chose qu’on emporte à la plage ?|Quelque chose de rond ?|
Quelque chose de jaune ?|Quelque chose qui sent bon ?|Quelque chose qui fait du bruit la nuit ?|Quelque chose qu’on trouve dans un frigo ?|
Quelque chose qu’on mange avec les doigts ?|Quelque chose qui vole ?|Quelque chose qui pique ?|Quelque chose de très lent ?|Quelque chose de très rapide ?|
Un jeu de société ?|Un jeu vidéo ?|Un dessin animé ?|Un film que tout le monde connaît ?|Un chanteur ou une chanteuse ?|Un personnage de conte ?|
Un méchant célèbre ?|Une planète ?|Un insecte ?|Un poisson ?|Un animal de la savane ?|Un animal de compagnie ?|Une fleur ?|Un arbre ?|
Un moment préféré de la journée ?|Un jour de la semaine qu’on aime ?|Un mois de vacances ?|Une saison ?|Une fête de l’année ?|Un cadeau de Noël ?|
Un déguisement ?|Un gâteau d’anniversaire ?|Un petit-déjeuner ?|Un bonbon ?|Une boisson ?|Un fromage ?|Une sauce ?|Un goûter ?|
Un vêtement d’hiver ?|Un vêtement qu’on met à l’envers sans le voir ?|Une pièce de la maison ?|Un meuble ?|Un outil ?|Une matière à l’école ?|
Un objet dans un cartable ?|Un objet dans une salle de bains ?|Un moyen de transport ?|Un endroit où on fait la queue ?|Un endroit calme ?|
Un endroit pour jouer à cache-cache ?|Une excuse pour un devoir pas fait ?|Une raison d’arriver en retard ?|Un premier mot de bébé ?|Un prénom de chien ?|
Un prénom de chat ?|Un mot gentil ?|Une chose qui rend heureux ?|Une chose à faire un jour de pluie ?|Une chose à faire dans la neige ?|
Une chose à emporter sur une île déserte ?|Un super-pouvoir ?|Un nombre entre 1 et 10 ?|Une lettre de l’alphabet ?|Un animal de la mer ?|Un oiseau ?|
Une chanson d’anniversaire ou de fête ?|Un ingrédient des crêpes ?|Une attraction de fête foraine ?`.split('|').map((text) => ({ text: text.trim() }));
