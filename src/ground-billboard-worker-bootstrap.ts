import {bootstrapHydratedWorldWorker} from "./world-worker-foundation.ts";
bootstrapHydratedWorldWorker(()=>import("./ground-billboard-worker.ts"));
