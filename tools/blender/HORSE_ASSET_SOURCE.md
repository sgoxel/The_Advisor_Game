# Horse preview meshes

Horse by Quaternius, [Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html), CC0-1.0. The source [Horse.glb](https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/main/public/glb/animals_pack/Horse.glb) is a glTF packaging of that model. SHA-256: `fbddb2c97179eca896ec69c985cd9cc74540484510776c400df64e088e9f2414`.

From the repository root:

```sh
blender -b -t 1 --disable-autoexec -P tools/blender/build_horse_assets.py -- ./Horse.glb src/models
```

The script samples Idle (frame 0) and Eating (frame 72), welds coincident source vertices before simplification, and packs grounded metre-scale faces into 980-triangle Hero and 540-triangle Close GLBs. Idle length is 2.65 m. Only the resulting poses are in the preview; the upstream animation clips are not included. The caller supplies already authorized horse herds; normal gameplay does not use the controlled preview.
