import { basisInitialize, type AppBase, type ContainerResource } from "playcanvas";

let basisConfigured = false;

export function loadNpcContainer(app: AppBase, url: string): Promise<ContainerResource> {
  if (!basisConfigured) {
    const path = new URL("wasm/basis/", document.baseURI);
    basisInitialize({
      glueUrl: new URL("basis.wasm.js", path).href,
      wasmUrl: new URL("basis.wasm.wasm", path).href,
      fallbackUrl: new URL("basis.js", path).href,
      lazyInit: true,
    });
    basisConfigured = true;
  }

  return new Promise((resolve, reject) => {
    app.assets.loadFromUrl(url, "container", (error, asset) => {
      if (error || !asset?.resource) {
        reject(new Error(`NPC model ${url}: ${error ?? "missing container resource"}`));
        return;
      }
      resolve(asset.resource as ContainerResource);
    });
  });
}
