/** Cards of Sans le dire: the word, then the four words that come to mind first and must not be said. */

module.exports = `Plage: sable, mer, vacances, maillot|Pizza: Italie, fromage, tomate, four|École: maître, classe, élève, apprendre|Noël: cadeau, sapin, décembre, père|Chat: miauler, souris, animal, griffes|
Pompier: feu, camion, échelle, eau|Glace: froid, cornet, été, vanille|Football: ballon, but, équipe, pied|Parapluie: pluie, mouillé, ouvrir, main|Avion: voler, pilote, ciel, aéroport|
Dentiste: dent, carie, mal, bouche|Anniversaire: gâteau, bougie, âge, fête|Pirate: bateau, trésor, perroquet, mer|Vampire: sang, dents, nuit, ail|Girafe: cou, long, Afrique, taches|
Chocolat: noir, lait, Pâques, tablette|Vélo: pédale, roue, guidon, rouler|Lit: dormir, chambre, nuit, matelas|Cinéma: film, écran, pop-corn, salle|Téléphone: appeler, portable, écran, sonner|
Neige: blanc, froid, hiver, flocon|Crêpe: pâte, sucre, poêle, Bretagne|Fantôme: drap, peur, mort, maison|Magicien: baguette, tour, lapin, chapeau|Zoo: animaux, cage, visiter, lion|
Mariage: robe, bague, église, couple|Piscine: nager, eau, plonger, maillot|Docteur: malade, soigner, hôpital, médicament|Banane: jaune, singe, fruit, peau|Robot: machine, métal, humain, électrique|
Camping: tente, dormir, vacances, dehors|Moustique: piquer, insecte, été, gratter|Tour Eiffel: Paris, fer, monter, monument|Astronaute: espace, fusée, Lune, combinaison|Fromage: lait, vache, souris, trou|
Escargot: lent, coquille, salade, bave|Halloween: citrouille, bonbon, déguiser, octobre|Lunettes: voir, yeux, verres, nez|Boulanger: pain, baguette, four, croissant|Savon: laver, mains, bulle, propre|
Cirque: clown, chapiteau, acrobate, lion|Guitare: cordes, musique, jouer, instrument|Miroir: reflet, regarder, verre, soi|Volcan: lave, montagne, éruption, feu|Sorcière: balai, magie, chapeau, potion|
Bibliothèque: livre, lire, silence, emprunter|Ascenseur: monter, étage, bouton, immeuble|Dinosaure: préhistoire, disparu, géant, fossile|Coiffeur: cheveux, couper, ciseaux, salon|Abeille: miel, ruche, piquer, fleur|
Réveil: matin, sonner, dormir, heure|Cochon: rose, ferme, jambon, boue|Spaghetti: pâtes, Italie, sauce, long|Bébé: pleurer, couche, petit, naître|Chaussette: pied, chaussure, paire, trou|
Pyramide: Égypte, pharaon, triangle, momie|Arc-en-ciel: couleurs, pluie, soleil, ciel|Kangourou: Australie, sauter, poche, boxe|Embouteillage: voiture, route, bloqué, klaxon|Déménagement: carton, maison, camion, changer|
Karaoké: chanter, micro, paroles, musique|Valise: voyage, vêtements, roulettes, partir|Coccinelle: rouge, points, insecte, voler|Château: roi, tour, princesse, Moyen Âge|Frites: pommes de terre, huile, ketchup, sel|
Ronfler: dormir, bruit, nez, nuit|Tatouage: peau, dessin, aiguille, encre|Yaourt: lait, pot, cuillère, dessert|Skier: neige, montagne, bâtons, descendre|Loup: forêt, hurler, chien, grand-mère|
Aspirateur: poussière, ménage, sac, bruit|Mot de passe: secret, ordinateur, code, compte|Selfie: photo, téléphone, soi, sourire|Cache-cache: compter, trouver, jeu, caché|Trampoline: sauter, rebondir, haut, filet|
Orage: éclair, tonnerre, pluie, foudre|Statue: pierre, bouger, musée, sculpter|Carnaval: déguiser, masque, confettis, défilé|Barbecue: griller, viande, saucisse, été|Tortue: lente, carapace, lièvre, mer|
Photo: appareil, souvenir, image, sourire|Médaille: or, gagner, sport, podium|Supermarché: courses, caddie, caisse, acheter|Vacances: été, repos, partir, travail|Cauchemar: rêve, peur, nuit, dormir|
Oreiller: tête, lit, plumes, dormir|Croissant: matin, beurre, boulangerie, lune|Jongler: balles, cirque, lancer, mains|Grève: train, travail, arrêter, manifester|Horoscope: signe, astres, avenir, naissance|
Fou rire: rigoler, drôle, arrêter, larmes|Secret: dire, garder, cacher, chut|Retard: heure, attendre, montre, excuse|Bisou: joue, lèvres, embrasser, amour|Gourmand: manger, sucre, dessert, ventre|
Wifi: Internet, connexion, code, box|Emoji: téléphone, message, visage, sourire|Raclette: fromage, hiver, pommes de terre, fondre|Pétanque: boule, cochonnet, sud, lancer|Belle-mère: mari, femme, famille, maman|
Randonnée: marcher, montagne, sac, chaussures|Télécommande: télévision, bouton, chaîne, canapé|Chewing-gum: mâcher, bulle, bouche, menthe|Poubelle: déchet, jeter, sac, trier|Hérisson: piquant, boule, jardin, animal`
  .split('|').map((line) => line.trim().split(': ')).map(([text, ban]) => ({ text, ban: ban.split(', ') }));
