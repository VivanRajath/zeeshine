# 3D asset credits

Source files live here; `npm run textures` converts them into `public/textures/*.webp`.

| Asset | Used for | Source | Licence |
|---|---|---|---|
| asphalt_02 | road | https://polyhaven.com/a/asphalt_02 | CC0 |
| aerial_grass_rock | ground, lawns | https://polyhaven.com/a/aerial_grass_rock | CC0 |
| plastered_wall_02 | house walls | https://polyhaven.com/a/plastered_wall_02 | CC0 |
| concrete_floor_02 | yards, plinths, driveway | https://polyhaven.com/a/concrete_floor_02 | CC0 |
| corrugated_iron_02 (normal map) | warehouse cladding detail | https://polyhaven.com/a/corrugated_iron_02 | CC0 |
| kloofendal_48d_partly_cloudy_puresky | sky + image-based lighting | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky | CC0 |
| ez-tree generator, bark + leaf textures | trees and shrubs (`lib/scene/trees.js`) | https://github.com/dgreenheck/ez-tree | MIT (see `lib/scene/EZ_TREE_LICENSE.txt`); oak bark from Poly Haven (CC0), pine bark from TextureCan |

## Location map (second design)
- `public/images/map-kaladhungi.webp`, built by `scripts/build-map.mjs` from `assets-src/map/kaladhungi-osm.json`.
- Data: © OpenStreetMap contributors, available under the Open Database Licence (ODbL 1.0), https://www.openstreetmap.org/copyright. Downloaded once via the Overpass API (overpass-api.de). The credit line must stay visible wherever the map is shown (the site shows it on screen during the map scene and in the image itself).
