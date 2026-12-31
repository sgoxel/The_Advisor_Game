import {bootstrapHydratedWorldWorker} from "./world-worker-foundation.ts";
bootstrapHydratedWorldWorker(()=>import("./pigeon-worker.ts"));
