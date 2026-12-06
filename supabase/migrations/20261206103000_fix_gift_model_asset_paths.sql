-- Moshi: corrige les chemins de 9 modèles GLTF dont le nom en base
-- ne correspondait pas au fichier réellement présent dans public/gifts/models.
-- Migration idempotente : seules les anciennes valeurs exactes sont modifiées.
update public.gifts as g
set model_url = fixes.corrected_model_url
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
where g.model_url = fixes.old_model_url;

-- Sept icônes absentes de icon_url sont maintenant disponibles dans R2
-- via la route applicative qui lit gifts/icons/{id}.svg.
update public.gifts
set icon_url = '/api/gifts/icons/' || id::text
where id in (
  '86097f01-c459-47b7-9183-fe14210ebee7',
  '2a04f868-01e6-4746-8836-4f560e78e775',
  '111ed92b-f6f8-4fe1-80da-dee9939cb80f',
  'b0235617-9d29-41ed-8123-d89c413d1833',
  'c90da28e-f7fa-4bd5-8b6a-c3089b444219',
  '3e7b274c-a4bc-45e8-b84c-e08b32a8e128',
  '20532b22-bbe8-4aab-8836-b3cc14dd0ff6'
)
and nullif(btrim(icon_url), '') is null;
