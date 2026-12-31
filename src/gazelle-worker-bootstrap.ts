import {bootstrapHydratedWorldWorker} from "./world-worker-foundation.ts";
bootstrapHydratedWorldWorker(()=>import("./gazelle-worker.ts"));
