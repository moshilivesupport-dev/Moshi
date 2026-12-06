-- ROLLBACK MANUEL de 20261206103000_fix_gift_model_asset_paths.sql
-- Restaure les anciennes valeurs model_url pour les 9 cadeaux concernés.
update public.gifts as g
set model_url = fixes.old_model_url
from (values
  ('/gifts/models/animaux-16-baleine-geante.gltf', '/gifts/models/baleine-geante.gltf'),
  ('/gifts/models/animaux-17-elephant-royal.gltf', '/gifts/models/elephant-royal.gltf'),
  ('/gifts/models/animaux-18-phenix-flamboyant.gltf', '/gifts/models/phenix-flamboyant.gltf'),
  ('/gifts/models/animaux-19-dragon-de-cristal.gltf', '/gifts/models/dragon-cristal.gltf'),
  ('/gifts/models/nourriture-16-banquet-royal.gltf', '/gifts/models/banquet-royal.gltf'),
  ('/gifts/models/nourriture-22-banquet-legendaire-moshi.gltf', '/gifts/models/banquet-legendaire-moshi.gltf'),
  ('/gifts/models/royal-05-couronne-doree.gltf', '/gifts/models/couronne-doree.gltf'),
  ('/gifts/models/vehicules-17-hypercar-legendaire.gltf', '/gifts/models/hypercar-legendaire.gltf'),
  ('/gifts/models/vehicules-22-collection-automobile-moshi.gltf', '/gifts/models/collection-automobile-moshi.gltf')
) as fixes(old_model_url, corrected_model_url)
where g.model_url = fixes.corrected_model_url;
