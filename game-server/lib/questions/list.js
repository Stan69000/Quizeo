/** Categories of Le petit bac. `fun` ones ask for imagination: any answer the others accept is good. */

const CLASSIC = `Un prénom|Un animal|Un fruit ou un légume|Un pays ou une ville|Un métier|Un objet de la maison|Un vêtement|Un plat|Un personnage célèbre|Un sport ou un loisir|
Quelque chose à l’école|Un film ou un dessin animé|Une marque|Une partie du corps|Quelque chose dans un frigo|Un moyen de transport|Quelque chose à la plage|Un instrument ou un bruit|Un verbe|Quelque chose dans la nature`;
const FUN = `Une excuse pour un retard|Un nom de chien ridicule|Quelque chose qui sent mauvais|Un cadeau raté|Quelque chose qui fait peur la nuit|Un parfum de glace immonde|Un super-pouvoir inutile|Une raison de pleurer|
Quelque chose qu’on cache|Un nom de groupe de rock|Quelque chose qui colle|Ce qu’on dit en se cognant|Une chose à ne pas mettre dans une valise|Un métier qui n’existe pas|Quelque chose de plus gros qu’une vache|
Un surnom gentil|Une chose qu’on perd toujours|Quelque chose qu’on fait en cachette|Une raison de ne pas faire ses devoirs|Quelque chose dans la poche d’un magicien|Un mot doux|Un ingrédient de potion|Quelque chose qui énerve|Le nom d’une planète inconnue`;

const list = (texts, fun) => texts.split('|').map((text) => ({ text: text.trim(), fun }));
module.exports = [...list(CLASSIC, false), ...list(FUN, true)];
