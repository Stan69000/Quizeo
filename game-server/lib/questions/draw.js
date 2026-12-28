/** Words of Dessine et devine, from the easiest (1) to the hardest (3). `accept` lists other names of the same thing. */

const EASY = `soleil|maison|chat|fleur|poisson|arbre|voiture|bateau|cœur|étoile|lune|banane|pomme|escargot|serpent|papillon|parapluie|lunettes|chapeau|nuage|
  bougie|échelle|clé|ballon|livre|crayon|table|chaise|lit|porte|carotte|fraise|cerise|glace|gâteau|œuf|sapin|bonhomme de neige|arc-en-ciel|fantôme|
  araignée|souris|lapin|éléphant|girafe|canard|tortue|cactus|champignon|main|pied|nez|dent|oreille|chaussette|ciseaux|fourchette|tasse|avion|vélo`;
const MEDIUM = `pirate|sorcière|dragon|robot|licorne|sirène|dinosaure|extraterrestre|crocodile|requin|pingouin|kangourou|hérisson|chauve-souris|pieuvre|baleine|
  château|phare|moulin|tente|igloo|pont|pyramide|volcan|île déserte|cascade|fusée|sous-marin|hélicoptère|montgolfière|tracteur|train|camion de pompiers|
  guitare|piano|tambour|trompette|casque|couronne|épée|trésor|loupe|aimant|arrosoir|tondeuse|aspirateur|réveil|sablier|cerf-volant|toboggan|balançoire|
  trampoline|skateboard|pizza|hamburger|sushi|crêpe|ananas|barbe|moustache|squelette|cheminée|boussole|parachute|épouvantail|ruche|toile d’araignée`;
const HARD = `embouteillage|tremblement de terre|mariage|anniversaire|camping|pique-nique|embrasser|éternuer|ronfler|bâiller|jongler|patinage|escalade|
  plongée|karaoké|feu d’artifice|cinéma|bibliothèque|supermarché|école|hôpital|dentiste|coiffeur|magicien|chef d’orchestre|astronaute|jardinier|boulanger|
  policier|cauchemar|coup de soleil|mal de ventre|gourmandise|chatouille|cache-cache|marelle|corde à sauter|bataille d’oreillers|tour de magie|
  grasse matinée|course en sac|chaises musicales|boule à neige|tour de Pise|grande roue|montagnes russes|chasse au trésor|marée basse|orage|canicule|
  avalanche|éclipse|invisible|jaloux|amoureux|timide|fatigué|vacances|devoirs|Noël|Halloween|poisson d’avril`;

const ACCEPT = {
  voiture: ['auto', 'bagnole'], vélo: ['bicyclette'], pingouin: ['manchot'], pieuvre: ['poulpe'], extraterrestre: ['alien', 'martien'], ballon: ['balle'],
  glace: ['cornet de glace'], tasse: ['mug'], sapin: ['sapin de Noël'], école: ['classe'], réveil: ['réveille-matin'], astronaute: ['cosmonaute', 'spationaute'],
  embrasser: ['bisou'], ronfler: ['ronflement'], éternuer: ['éternuement'], bâiller: ['bâillement'], jongler: ['jongleur', 'jonglage'], hamburger: ['burger'],
  'montagnes russes': ['grand huit'], 'bataille d’oreillers': ['bataille de polochons'], chatouille: ['guili'], policier: ['police'], patinage: ['patin à glace', 'patineur'],
  escalade: ['grimper'], plongée: ['plongeur'], amoureux: ['amour'], cauchemar: ['mauvais rêve'], magicien: ['prestidigitateur'], camping: ['camper'], trésor: ['coffre au trésor'],
  tambour: ['batterie'], épée: ['sabre'], casque: ['casque de moto'], train: ['locomotive'], skateboard: ['skate', 'planche à roulettes'], bateau: ['voilier'],
};

module.exports = [EASY, MEDIUM, HARD].flatMap((list, i) => list.split('|').map((word) => word.trim())
  .map((text) => ({ text, level: i + 1, ...(ACCEPT[text] ? { accept: ACCEPT[text] } : {}) })));
