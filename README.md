# Resto en famille

Application web pour iPhone (et tout téléphone) qui trouve, autour de votre position, les restaurants adaptés aux enfants : chaise haute, coin jeux, table à langer, accès poussette, terrasse, régimes alimentaires, horaires d'ouverture.

## Fonctionnement

- **Partager ma position** : utilise le GPS du téléphone (Safari demande l'autorisation la première fois). On peut aussi taper une adresse.
- **Résultats en liste**, sans carte. Pour chaque restaurant :
  - une **note famille sur 5** : une étoile par équipement enfant confirmé (chaise haute, coin jeux, table à langer, accès poussette, terrasse), une demi-étoile s'il l'est en partie ;
  - l'**adresse** (touchez-la pour l'itinéraire dans Plans) ;
  - le **site** du restaurant (ou sa page Facebook ; sinon un lien de recherche Google) ;
  - un lien **« Voir les avis Google »** pour les avis des clients.
- **Restaurants** : données OpenStreetMap via l'API Overpass (gratuite, sans clé).
  Si ce serveur ne répond pas (surchargé, code 429…), l'appli bascule toute seule sur le service de secours
  Nominatim (40 lieux au plus par type) et n'essaie plus le serveur principal pendant 15 minutes.
- **Adresses** : étiquettes OpenStreetMap, complétées par le service Nominatim (une seule requête pour toute la liste).
- **Favoris** : touchez le cœur d'un restaurant pour le retrouver en haut de l'app à chaque visite.
- Design appétissant : salutation selon l'heure, icône par type de cuisine, étoiles animées, ruban « Coup de cœur famille » pour le mieux noté, thème sombre automatique.
- Les critères et les favoris sont gardés sur le téléphone. La position n'est pas enregistrée.

## Mise en ligne (GitHub Pages)

La géolocalisation exige une adresse en `https`. GitHub Pages en fournit une gratuitement :

1. Mettre ces fichiers dans un dépôt GitHub public.
2. Settings › Pages › Source : « Deploy from a branch », branche `main`, dossier `/ (root)`.
3. Ouvrir `https://<votre-compte>.github.io/<nom-du-depot>/` dans Safari sur l'iPhone.
4. Bouton Partager de Safari › « Sur l'écran d'accueil » pour l'avoir comme une app.

## Limites

Les informations « famille » sont ajoutées par des bénévoles d'OpenStreetMap : elles sont souvent incomplètes. L'app affiche « non renseigné » quand l'information manque, et masque seulement les lieux qui indiquent explicitement ne pas avoir un critère choisi. Pour une allergie, appelez toujours le restaurant.

Données © contributeurs OpenStreetMap, licence ODbL.
