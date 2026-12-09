import assert from "node:assert/strict";
import { test } from "node:test";
import { dogRouteCertificate, type DogRouteSnapshot, type DogRouteTile } from "../src/dog-route-certificate.ts";
import { villages } from "../src/geography.ts";
import { sourceUnitsPerMetreAt } from "../src/physical-scale.ts";
import { wrapSourceX } from "../src/planet.ts";
import { certifiedDomesticDogForSettlementHome, ownedDogHomeObstacle, seededDogHousehold } from "../src/world-domestic-dog.ts";
import { featuresFor, resolvedSettlementHomeDoorFor, tileForPosition } from "../src/world.ts";

const place = villages[0], index = 37;
const publicDry: DogRouteTile = { access: "public", dry: true, clear: true, maxGrade: 0 };

function setup() {
  const home = seededDogHousehold(place, index), door = resolvedSettlementHomeDoorFor(place, index);
  assert.ok(home && door);
  const metres = sourceUnitsPerMetreAt(home.home.z);
  const at = (east: number, south: number) => ({
    x: wrapSourceX(home.home.x + east * metres.x), z: home.home.z + south * metres.z,
  });
  const snapshot: DogRouteSnapshot = { homeId: home.homeId, settlementId: home.settlementId, ownerId: home.ownerId,
    origin: home.home, minX: -8, minZ: -8, width: 16, depth: 16, cells: Array(16 * 16).fill(publicDry) };
  const stock = { id: "controlled-registered-dog", homeId: home.homeId, settlementId: home.settlementId, ownerId: home.ownerId };
  return { home, door, at, snapshot, stock };
}

test("whole-footprint cells reject unknown, wet, steep and foreign adjoining space", () => {
  const { home, at, snapshot } = setup();
  const a = at(.30, .12), b = at(1.72, .12);
  const clean = dogRouteCertificate(home, snapshot, [])!;
  assert.equal(clean(a, b, .45), true);
  assert.equal(clean(a, at(8.5, 0), .45), false, "missing outer coverage is not empty ground");
  assert.equal(dogRouteCertificate(home, { ...snapshot, homeId: "other" }, []), null);
  assert.equal(dogRouteCertificate(home, { ...snapshot, origin: at(.01, 0) }, []), null);
  assert.equal(dogRouteCertificate(home, { ...snapshot, cells: [] }, []), null);
  // Radius reaches the adjacent -Z row while its centre never enters that row.
  const index = (7 * 16) + 9;
  for (const cell of [null, { ...publicDry, dry: false }, { ...publicDry, clear: false },
    { ...publicDry, maxGrade: .5 }, { ...publicDry, ownerId: "foreign" },
    { ...publicDry, access: "household" as const, ownerId: "foreign" }]) {
    const cells = [...snapshot.cells]; cells[index] = cell;
    const certificate = dogRouteCertificate(home, { ...snapshot, cells }, [])!;
    assert.equal(certificate(a, b, .45), false);
    assert.equal(certificate(a, b, .10), true);
    cells[index] = publicDry;
    assert.equal(certificate(a, b, .45), false, "issued snapshot cannot be mutated through caller data");
  }
  const cells = [...snapshot.cells];
  cells[index] = { ...publicDry, access: "household", ownerId: home.ownerId };
  assert.equal(dogRouteCertificate(home, { ...snapshot, cells }, [])!(a, b, .45), true);
});

test("the fixed Alderwick residence footprint rejects movement through the real front wall", () => {
  const { home, door, at, snapshot, stock } = setup();
  const tiles = new Map<string, ReturnType<typeof tileForPosition>>();
  for (const dx of [-12, 0, 12]) for (const dz of [-12, 0, 12]) {
    const p = at(dx, dz), tile = tileForPosition(p.x, p.z, 13);
    tiles.set(tile.key, tile);
  }
  const all = [...tiles.values()].flatMap(featuresFor);
  const house = ownedDogHomeObstacle(place, index, all);
  assert.ok(house, "the fixed test window must emit the matching real home, not a fabricated box");
  assert.ok(house.widthM >= 3 && house.depthM >= 3);
  assert.equal(ownedDogHomeObstacle(place, index, []), null);
  const emittedHome = all.find(f => f.kind === "residence" && f.ownerId === home.ownerId)!;
  assert.equal(ownedDogHomeObstacle(place, index, [...all, emittedHome]), null);
  assert.equal(ownedDogHomeObstacle(place, index, [{ ...emittedHome, entranceX: door.x + .001 }]), null);
  const s = Math.sin(house.yawRad), c = Math.cos(house.yawRad);
  const street = [home.home, at(2.2 * s, 2.2 * c), at(3.8 * s + .3 * c, 3.8 * c - .3 * s)];
  const wall = at(-1.6 * s, -1.6 * c);
  assert.equal(dogRouteCertificate(home, snapshot, [])!(home.home, wall, .45), true);
  assert.equal(dogRouteCertificate(home, snapshot, [house])!(home.home, wall, .45), false);
  assert.equal(dogRouteCertificate(home, snapshot, [house])!(home.home, home.home, .45), true);
  const dog = certifiedDomesticDogForSettlementHome(place, index, stock, street, snapshot, all);
  assert.ok(dog, "outward route uses real house footprint, real point ground and controlled access cells");
  assert.equal(certifiedDomesticDogForSettlementHome(place, index, stock, street, null, all), null);
  assert.equal(certifiedDomesticDogForSettlementHome(place, index, stock, street, snapshot, []), null);
});
