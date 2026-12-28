/** Themes of La patate chaude: wide enough to last a minute at full speed. */

module.exports = `Des animaux à quatre pattes|Des choses rouges|Des prénoms qui finissent par A|Des fruits|Des légumes|Des pays|Des villes de France|Des métiers|Des sports|Des choses rondes|
Des choses qu’on trouve dans une cuisine|Des choses qu’on trouve dans un cartable|Des parfums de glace|Des garnitures de pizza|Des dessins animés|Des films|Des super-héros ou des méchants|Des personnages de contes|Des chansons|Des chanteurs ou des groupes|
Des marques de voitures|Des moyens de transport|Des vêtements|Des parties du corps|Des instruments de musique|Des animaux de la mer|Des oiseaux|Des insectes|Des choses qui volent|Des choses qui piquent|
Des choses froides|Des choses chaudes|Des choses qui font du bruit|Des choses qui sentent mauvais|Des choses qui coulent|Des choses à emporter à la plage|Des choses qu’on fait le matin|Des choses qu’on fait en vacances|Des excuses pour un retard|Des raisons de se lever la nuit|
Des mots qui riment avec « chat »|Des mots qui riment avec « maison »|Des mots qui commencent par « ch »|Des mots qui commencent par P|Des mots de trois lettres|Des mots qu’on dit à un chien|Des mots gentils|Des insultes de pirate|Des gros plats d’hiver|Des bonbons ou des gâteaux|
Des fromages|Des boissons|Des choses qu’on tartine|Des choses vertes|Des choses jaunes|Des choses minuscules|Des choses plus grandes qu’un éléphant|Des choses en bois|Des choses qui se cassent|Des choses qui brillent|
Des jeux de société|Des jeux vidéo|Des jeux de récré|Des objets d’une salle de bains|Des outils|Des choses qu’on achète en grande surface|Des monuments|Des choses qu’on perd tout le temps|Des noms de chien|Des choses qu’on voit dans le ciel`
  .split('|').map((text) => ({ text: text.trim() }));
