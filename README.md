# Resto en famille

Application web pour iPhone (et tout téléphone) qui trouve, autour de votre position, les restaurants qui confirment vos critères famille, avec leur adresse et leur site. Avec Google Maps, les filtres famille sont créés d'après les avis publics. Sans notes ni étoiles.

## Fonctionnement

- **Partager ma position** : utilise le GPS du téléphone (Safari demande l'autorisation la première fois). On peut aussi taper une adresse.
- **Résultats en liste**, sans carte, du plus proche au plus loin. Pour chaque lieu : l'**adresse** (touchez-la pour l'itinéraire dans Plans), le **site** du restaurant, un lien vers **Google Maps**, et en pastilles vertes ce que le lieu confirme. Aucune note ni étoile.
- **Filtrage strict** : seuls les lieux qui confirment **tous** les critères cochés sont affichés. Un lieu qui n'indique pas un critère est masqué, comme un lieu qui indique ne pas l'avoir. Au-dessus de la liste, l'app dit combien de lieux sont masqués et pourquoi. « Seulement les lieux ouverts maintenant » masque aussi les lieux aux horaires inconnus.
- **Filtres créés d'après les avis publics** (avec Google Maps) : l'app lit les avis Google de chaque lieu trouvé et crée un filtre
  pour chaque sujet dont ils parlent, avec le nombre de lieux : Enfants, Chaise haute, Menu enfant, Jeux pour enfants,
  Table à langer, Poussette, Terrasse, Végétarien, Sans gluten, Parking. Un sujet est confirmé pour un lieu quand au moins
  un avis en parle sans négation (« pas de », « aucun », « dommage », « à éviter »…) et qu'aucun avis ne dit le contraire.
  Chaque lieu affiché montre la phrase de l'avis qui le confirme, avec le nom de son auteur et un lien « Lire l'avis ».
  Les filtres sont au-dessus de la liste et dans « Nos critères » ; « Enfants » est coché au départ.
- **Favoris** : touchez le cœur d'un restaurant pour le retrouver en haut de l'app à chaque visite.
- Design appétissant : salutation selon l'heure, icône par type de cuisine, thème sombre automatique.
- Les critères, les favoris et la clé Google sont gardés sur le téléphone. La position n'est pas enregistrée.
- **Mise à jour automatique** : l'app vérifie `version.json` à l'ouverture et se recharge quand une nouvelle version est en ligne.

## Sources des restaurants

1. **Google Maps** (Places API New), si une clé Google est enregistrée sur le téléphone (« Nos critères › Résultats Google Maps ») :
   recherche par texte (Text Search) par type de lieu, dans la zone choisie, 20 lieux par page. Si moins de 10 lieux confirment
   vos critères, l'app demande la page suivante, jusqu'à 3 pages (60 lieux par type) ; le bouton « Chercher d'autres lieux »
   demande la page suivante. Informations utilisées : adresse, site, ouvert ou fermé, et les avis publics (5 au plus par lieu,
   les plus pertinents selon Google, traduits en français par Google si besoin). Les cases famille de Google (« adapté aux
   enfants »…) ne sont plus utilisées. Changer un filtre ne refait pas de recherche Google : il s'applique aux lieux déjà reçus.
2. **OpenStreetMap** sinon (gratuit, sans clé), ou si Google refuse la recherche : serveur Overpass, puis le service de secours
   Nominatim (40 lieux au plus par type) si Overpass ne répond pas. Critères : chaise haute, coin jeux, table à langer,
   accès poussette, terrasse, régimes ; « en partie » (limited) compte comme confirmé.

### Obtenir une clé Google

1. Sur console.cloud.google.com, créer un projet et activer la facturation (carte bancaire). Google offre chaque mois
   1 000 requêtes avec ces informations ; au-delà, environ 0,04 $ par requête (tarif de décembre 2026, à vérifier sur la page des tarifs Google Maps Platform).
   Une recherche utilise 1 à 3 requêtes par type de lieu (une par page de 20 lieux), plus une par « Chercher d'autres lieux ».
2. « API et services › Bibliothèque » : activer **Places API (New)**.
3. « API et services › Identifiants » : créer une clé API, puis la restreindre :
   sites web autorisés `https://<votre-compte>.github.io/*`, API autorisée : Places API (New).
4. Dans l'app : « Nos critères › Résultats Google Maps », coller la clé, « Enregistrer ». La clé est testée, puis gardée sur ce téléphone seulement.

Règles de Google respectées : mention « Google Maps » au-dessus des résultats ; extraits d'avis affichés avec le nom de leur auteur (lien vers son profil) et un lien vers l'avis ; les avis ne sont pas enregistrés ; pour les favoris Google, seul l'identifiant du lieu est gardé (le nom et l'adresse sont redemandés à Google à l'ouverture).

## Mise en ligne (GitHub Pages)

La géolocalisation exige une adresse en `https`. GitHub Pages en fournit une gratuitement :

1. Mettre ces fichiers dans un dépôt GitHub public.
2. Settings › Pages › Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. Ouvrir `https://<votre-compte>.github.io/<nom-du-depot>/` dans Safari sur l'iPhone.
4. Bouton Partager de Safari › « Sur l'écran d'accueil » pour l'avoir comme une app.

À chaque mise à jour du code : changer le numéro de version dans `app.js` (`APP_VERSION`), dans `version.json` et dans `index.html` (`?v=`).

## Limites

Google ne transmet que 5 avis par lieu : un bon restaurant est masqué si aucun de ces 5 avis ne parle du sujet choisi. La lecture des avis se fait par mots et tournures (pas d'intelligence artificielle) : l'ironie ou une phrase compliquée peuvent la tromper, d'où l'extrait affiché pour vérifier. Pour voir plus de lieux : décocher un filtre, « Chercher d'autres lieux » ou agrandir la distance.

Sans clé Google, les critères viennent des fiches OpenStreetMap, souvent incomplètes. « Accès poussette » y correspond à l'information « entrée accessible en fauteuil roulant ». Pour une allergie, appelez toujours le restaurant.

Données : Google Maps (avec votre clé) ou © contributeurs OpenStreetMap, licence ODbL.
