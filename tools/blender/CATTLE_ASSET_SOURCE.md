# Cattle asset provenance

- Model and authored Idle/Eating poses: Quaternius, [Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html), CC0.
- Source copy: [Cow.glb in quaternius-showcase](https://github.com/trebeljahr/quaternius-showcase/blob/main/public/glb/animals_pack/Cow.glb); SHA-256 `23f82a318dd3c05f94b8c4d377752a33d4dabefd244f6f4548102aee36be183e`.
- Rebuild with Blender 4.3: `blender --disable-autoexec -b -t 1 -P tools/blender/build_cattle_assets.py -- path/to/Cow.glb src/models`.
- Baked at 2.5 m reference length with no GPU skinning, no external textures, and a shared ground origin. Idle and Eating are frozen reference poses rather than full animation clips. Distinct coat rendering and chewing motion are not part of this increment.
