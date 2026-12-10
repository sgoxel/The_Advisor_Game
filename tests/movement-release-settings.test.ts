import assert from "node:assert/strict";
import { test } from "node:test";
import { movementReleaseSettings } from "../src/movement-release-settings.ts";

test("ordinary and historical preview links both enable the two verified movement releases", () => {
  const both = {residentFocus:true,animalFocus:true};
  for (const query of [undefined,"","?resident-focus=1","?animal-focus=1","?resident-focus=1&animal-focus=1","?renderer=webgl2"])
    assert.deepEqual(movementReleaseSettings(query),both);
});

test("only an explicit opt-out disables its own movement release", () => {
  assert.deepEqual(movementReleaseSettings("?resident-focus=0"),{residentFocus:false,animalFocus:true});
  assert.deepEqual(movementReleaseSettings("?animal-focus=0"),{residentFocus:true,animalFocus:false});
  assert.deepEqual(movementReleaseSettings("?animal-focus=0&resident-focus=0"),{residentFocus:false,animalFocus:false});
});
