import test from "node:test";
import {verifiedIdentityCases,verifyWorldDeltaCases} from "./fixtures/world-entity-delta-cases-1396.ts";

test("verified two-SEED native identity fixtures isolate sparse durable terminal slots; inspection and refused proposals never write",()=>{
 verifyWorldDeltaCases(...verifiedIdentityCases());
});
