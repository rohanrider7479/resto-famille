# Resto en famille

Application web pour iPhone (et tout téléphone) qui trouve, autour de votre position, les restaurants adaptés aux enfants, avec leur note, leur adresse et leur site.

## Fonctionnement

- **Partager ma position** : utilise le GPS du téléphone (Safari demande l'autorisation la première fois). On peut aussi taper une adresse.
- **Résultats en liste**, sans carte. Pour chaque restaurant : la note, l'**adresse** (touchez-la pour l'itinéraire dans Plans), le **site** du restaurant et un lien vers **Google Maps** (avis, photos).
- **Favoris** : touchez le cœur d'un restaurant pour le retrouver en haut de l'app à chaque visite.
- Design appétissant : salutation selon l'heure, icône par type de cuisine, étoiles animées, ruban « Coup de cœur famille », thème sombre automatique.
- Les critères, les favoris et la clé Google sont gardés sur le téléphone. La position n'est pas enregistrée.
- **Mise à jour automatique** : l'app vérifie `version.json` à l'ouverture et se recharge quand une nouvelle version est en ligne.

## Sources des restaurants

1. **Google Maps** (Places API New), si une clé Google est enregistrée sur le téléphone (« Nos critères › Résultats Google Maps ») :
   20 lieux au plus par recherche, note moyenne des avis Google, nombre d'avis, site, adresse, ouvert ou fermé,
   et les informations famille de Google : adapté aux enfants, menu enfant, toilettes, accès poussette, terrasse, végétarien.
2. **OpenStreetMap** sinon (gratuit, sans clé), ou si Google refuse la recherche : serveur Overpass, puis le service de secours
   Nominatim (40 lieux au plus par type) si Overpass ne répond pas. Note famille : une étoile par équipement enfant confirmé.

### Obtenir une clé Google

1. Sur console.cloud.google.com, créer un projet et activer la facturation (carte bancaire). Google offre chaque mois
   1 000 recherches avec ces informations ; au-delà, environ 0,04 $ par recherche (tarif de décembre 2026, à vérifier sur la page des tarifs Google Maps Platform).
2. « API et services › Bibliothèque » : activer **Places API (New)**.
3. « API et services › Identifiants » : créer une clé API, puis la restreindre :
   sites web autorisés `https://<votre-compte>.github.io/*`, API autorisée : Places API (New).
4. Dans l'app : « Nos critères › Résultats Google Maps », coller la clé, « Enregistrer ». La clé est testée, puis gardée sur ce téléphone seulement.

Règles de Google respectées : mention « Google Maps » au-dessus des résultats ; pour les favoris Google, seul l'identifiant du lieu est gardé (le nom et l'adresse sont redemandés à Google à l'ouverture).

## Mise en ligne (GitHub Pages)

La géolocalisation exige une adresse en `https`. GitHub Pages en fournit une gratuitement :

1. Mettre ces fichiers dans un dépôt GitHub public.
2. Settings › Pages › Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. Ouvrir `https://<votre-compte>.github.io/<nom-du-depot>/` dans Safari sur l'iPhone.
4. Bouton Partager de Safari › « Sur l'écran d'accueil » pour l'avoir comme une app.

À chaque mise à jour du code : changer le numéro de version dans `app.js` (`APP_VERSION`), dans `version.json` et dans `index.html` (`?v=`).

## Limites

Les informations « famille » (Google ou OpenStreetMap) sont souvent incomplètes. L'app affiche « non renseigné » quand l'information manque, et masque seulement les lieux qui indiquent explicitement ne pas avoir un critère choisi. Pour une allergie, appelez toujours le restaurant.

Données : Google Maps (avec votre clé) ou © contributeurs OpenStreetMap, licence ODbL.
