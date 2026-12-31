import {bootstrapHydratedWorldWorker} from "./world-worker-foundation.ts";
bootstrapHydratedWorldWorker(()=>import("./globe-worker.ts"));
