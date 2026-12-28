/** Pairs of L'imposteur: close enough to share clues, different enough to be caught. Either word can be the impostor's. */

module.exports = `chat/tigre|chien/loup|café/thé|pizza/quiche|plage/piscine|vélo/trottinette|avion/hélicoptère|guitare/violon|pomme/poire|citron/pamplemousse|
montagne/colline|lune/soleil|neige/pluie|bus/métro|train/tramway|crêpe/gaufre|glace/sorbet|chocolat/caramel|fourchette/cuillère|assiette/bol|
lit/canapé|chaise/tabouret|couteau/ciseaux|lampe/bougie|savon/shampoing|serviette/peignoir|écharpe/bonnet|gants/moufles|bottes/chaussons|jupe/robe|
football/rugby|tennis/ping-pong|ski/snowboard|judo/karaté|natation/plongée|école/bibliothèque|médecin/dentiste|pompier/policier|boulanger/pâtissier|magicien/clown|
pirate/chevalier|sorcière/fée|vampire/fantôme|princesse/reine|dragon/dinosaure|père Noël/lutin|abeille/guêpe|papillon/libellule|grenouille/crapaud|lapin/hamster|
cheval/âne|mouton/chèvre|poule/canard|requin/dauphin|baleine/orque|pingouin/pélican|lion/panthère|singe/gorille|serpent/lézard|souris/rat|
ketchup/mayonnaise|beurre/confiture|frites/chips|spaghetti/lasagnes|hamburger/hot-dog|soupe/purée|fromage/yaourt|fraise/framboise|abricot/pêche|banane/ananas|
carotte/radis|tomate/poivron|camping/hôtel|cinéma/théâtre|musée/château|zoo/cirque|fête foraine/parc aquatique|anniversaire/mariage|Noël/Pâques|vacances/week-end|
téléphone/tablette|télévision/ordinateur|photo/dessin|livre/journal|stylo/crayon|colle/ruban adhésif|sac à dos/valise|parapluie/parasol|montre/réveil|miroir/fenêtre|
ascenseur/escalier|porte/portail|balcon/terrasse|jardin/forêt|rivière/lac|île/désert|orage/tempête|étoile/planète|fusée/satellite|robot/extraterrestre|
tatouage/maquillage|moustache/barbe|perruque/chapeau|collier/bracelet|oreiller/couverture|aspirateur/balai|four/micro-ondes|frigo/congélateur|bain/douche|dentifrice/chewing-gum`
  .split('|').map((pair) => ({ text: '', pair: pair.trim().split('/') }));
