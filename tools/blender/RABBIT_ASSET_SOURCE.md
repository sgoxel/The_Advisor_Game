# Wild rabbit asset provenance

- Artist: CDmir; collaborator: TinyWorlds. Original: [Rabbit on OpenGameArt](https://opengameart.org/content/rabbit-0), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The original is not shipped.
- Source file: [rabbit.blend](https://opengameart.org/sites/default/files/rabbit.blend), SHA-256 `bb6deef1ee91b21380355138374cae87946451ce864502b1af68eb60f4750843`.
- Blender 4.3.2, planted seated pose; original body only, no separate fur or alpha whisker cards, bones, time curves or textures in the results. Positions baked to metres, +Y up, +Z forward, at ground level. UV samples were reduced to a flat fur palette. Two static outputs: Hero 850 triangles (20,824 bytes) and Close 429 triangles (12,668 bytes).
- Regenerate: `blender --disable-autoexec -b rabbit.blend -t 1 -P tools/blender/build_rabbit_assets.py -- src/models`.
