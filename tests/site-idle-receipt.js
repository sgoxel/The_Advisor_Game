// Only rendered, contiguous comparable frames can prove an idle layout. A
// positive witness never hides later unchanged-input work in the same receipt.
const key = row => JSON.stringify(row);
const unchanged = delta => delta.every(count => count === 0);
const onePlacement = delta => delta[0] === 1 && delta[1] === 1 && delta[2] === 0;
const formatFrame = frame => ({
  at: frame.at, input: frame.input, uiRevision: frame.uiRevision,
  obstacles: frame.obstacles, counters: frame.counters,
});

export function assessSiteIdle(frames) {
  let previous, stableStart, transitions = 0, witness = null;
  let geometryChange, deferred;
  const consumedInvalidations = [];
  for (const frame of frames) {
    if (!frame.ready || !frame.rendered || !Number.isFinite(frame.at) ||
        !Number.isSafeInteger(frame.uiRevision) ||
        !Array.isArray(frame.obstacles) || !Array.isArray(frame.counters) ||
        frame.counters.length !== 3 || !frame.counters.every(Number.isSafeInteger)) {
      previous = geometryChange = deferred = stableStart = undefined;
      transitions = 0;
      continue;
    }
    if (!previous) { previous = frame; continue; }
    if (frame.at <= previous.at) {
      return { ok: false, reason: "non-monotonic-rendered-frames" };
    }
    const delta = frame.counters.map((counter, i) => counter - previous.counters[i]);
    if (delta.some(count => count < 0)) {
      return { ok: false, reason: "counter-reset", before: formatFrame(previous), after: formatFrame(frame) };
    }
    const sameInputs = key(frame.input) === key(previous.input);
    const sameGeometry = key(frame.obstacles) === key(previous.obstacles);
    const uiStep = frame.uiRevision - previous.uiRevision;
    if (sameInputs && sameGeometry && uiStep === 0) {
      if (!unchanged(delta)) {
        // Only the immediate next equal transition can consume one witnessed UI
        // invalidation, and only when its counters did not already consume it.
        if (!deferred || !onePlacement(delta)) {
          return {
            ok: false, reason: "stable-input-work", before: formatFrame(previous),
            after: formatFrame(frame), delta, consumedInvalidations,
          };
        }
        consumedInvalidations.push({ ...deferred, consumedAt: frame.at });
        stableStart = undefined;
        transitions = 0;
      } else {
        stableStart ??= previous;
        transitions++;
        const durationMs = frame.at - stableStart.at;
        if (durationMs >= 160 && transitions >= 3) {
          witness = { from: stableStart.at, to: frame.at, durationMs, transitions, counters: frame.counters };
        }
      }
      geometryChange = deferred = undefined;
    } else {
      stableStart = undefined;
      transitions = 0;
      // ResizeObserver may publish its revision one rAF after the real obstacle
      // rect changes. Match only consecutive frames with unchanged non-HUD input
      // and no counter increment until the one associated revision has appeared.
      const realGeometryAt = sameInputs && !sameGeometry ? frame.at : geometryChange;
      deferred = sameInputs && uiStep === 1 && unchanged(delta) && realGeometryAt !== undefined
        ? { geometryAt: realGeometryAt, revisionAt: frame.at, revision: frame.uiRevision }
        : undefined;
      geometryChange = sameInputs && !sameGeometry && uiStep === 0 && unchanged(delta)
        ? frame.at : undefined;
    }
    previous = frame;
  }
  return witness ? { ok: true, witness, consumedInvalidations }
    : { ok: false, reason: "no-stable-window", consumedInvalidations };
}

// This is evaluated in the actual browser. Use the same selector order and
// visibility/rect rules as labelObstacles, without calling it or mutating the
// revision, counters, world, overlay, geometry or the normal site checks.
export function collectSiteIdleFrames(targetCode) {
  const selectors = [
    ".masthead", "#region-panel", "#cell-panel", "#travel-panel",
    "#transport-panel", "#critical-site-panel:not([hidden])", ".bottom-bar",
    ".map-controls", ".telemetry", "#focus-coordinates", "#centre-marker",
    "#political-labels .political-label", "#map-labels .map-label",
  ];
  return new Promise(resolve => {
    const frames = [];
    let raf = 0;
    const finish = () => {
      clearTimeout(deadline);
      cancelAnimationFrame(raf);
      resolve(frames);
    };
    const deadline = setTimeout(finish, 10000);
    const capture = at => {
      const site = window.advisorSites.state;
      const world = window.advisorWorld.state;
      const view = world.view;
      const obstacles = [];
      for (const selector of selectors) {
        for (const node of document.querySelectorAll(selector)) {
          const style = getComputedStyle(node);
          if (style.display === "none" || style.visibility === "hidden") continue;
          const rect = node.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0)
            obstacles.push([rect.x, rect.y, rect.width, rect.height, node.id === "centre-marker"]);
        }
      }
      frames.push({
        at,
        ready: world.ready && world.presentation === "flat" && world.scaleLabel === "1/1000" &&
          site.visibleCodes.includes(targetCode) && document.fonts.status === "loaded",
        // The site overlay runs in rAF too; require a visible rAF and real
        // engine draws, not a wall-clock sleep or a claim about GPU readback.
        rendered: document.visibilityState === "visible" && world.performance.drawCalls > 0,
        terrain: { settled: world.settled, pending: world.pending },
        input: {
          view: [view.x, view.z, view.halfHeight, view.yaw, view.aspect],
          viewport: [innerWidth, innerHeight, devicePixelRatio],
          politicalRevision: window.politicalAtlas.state.labelLayoutRevision,
          fonts: document.fonts.status,
          selected: site.selectedCode, visible: site.visibleCodes,
        },
        uiRevision: site.uiLayoutRevision,
        obstacles,
        counters: [site.placementPassCount, site.obstacleMeasureCount, site.nearbyQueryCount],
      });
      if (frames.length >= 360) finish();
      else raf = requestAnimationFrame(capture);
    };
    raf = requestAnimationFrame(capture);
  });
}
