/** Cards of Dis, mot, mime, besides those the players write: known at nine, and possible to mime. */

module.exports = `Harry Potter|Spider-Man|Batman|Cendrillon|Blanche-Neige|Pinocchio|Peter Pan|Astérix|Obélix|Mario|Pikachu|Dark Vador|Napoléon|Cléopâtre|Louis XIV|
Zorro|Tarzan|King Kong|Dracula|La Joconde|Le Petit Chaperon rouge|Le Chat botté|Le père Noël|La petite souris|Mickey|Shrek|La Reine des neiges|Sherlock Holmes|Robin des Bois|Charlie Chaplin|
Un arbitre énervé|Un chef d’orchestre|Un gardien de but|Une statue|Un bébé qui a faim|Un cow-boy|Un ninja|Une momie|Un zombie|Un robot en panne|Un magicien raté|Un serveur maladroit|Une danseuse étoile|Un boxeur|Un surfeur|
Un astronaute|Un détective|Un voleur|Un roi très fier|Un touriste perdu|Un fakir|Un dompteur|Un plongeur|Un jongleur|Un coiffeur|Un dentiste|Un DJ|Un pêcheur|Un parachutiste|Un somnambule|
Un crabe|Une autruche|Un gorille|Un flamant rose|Un kangourou|Un escargot pressé|Un paon|Une poule qui couve|Un chat qui se lave|Un ours qui se gratte|Une girafe qui boit|Un moustique|Un serpent|Un pingouin|Un taureau|
Une machine à laver|Un grille-pain|Un parapluie retourné|Un aspirateur|Un ascenseur bondé|Une porte tournante|Un ballon qui se dégonfle|Un essuie-glace|Un feu d’artifice|Une guirlande|
Prendre un selfie|Marcher sur une brique de jeu|Rater son bus|Passer un examen|Faire la vaisselle|Monter une tente|Manger trop pimenté|Ouvrir un cadeau raté|Changer une couche|Promener un chien géant|
Faire du patin à glace|Jouer du violon|Soulever des haltères|Chercher ses clés|Éplucher un oignon|Attraper un poisson|Se réveiller en retard|Marcher sur la Lune|Traverser la jungle|Danser la valse`
  .split('|').map((text) => ({ text: text.trim() }));
