import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("WP #355 the page paints a dark loading shell before any stylesheet arrives", () => {
  // The application stylesheet is imported by the module graph (main.ts imports
  // style.css), so on a cold load it lands seconds after first paint. Without an
  // inline critical shell the browser painted raw unstyled HTML: a white page with
  // loose buttons and text. These rules must stay inline in <head>.
  const head = html.slice(0, html.indexOf("</head>"));
  const inline = /<style>([\s\S]*?)<\/style>/.exec(head);
  assert.ok(inline, "index.html must carry an inline critical stylesheet in <head>");
  const css = inline![1];

  assert.match(css, /background:\s*#162521/i, "the page background is dark from the first frame");
  assert.match(css, /#loading\s*\{[^}]*position:\s*fixed/i, "the loading overlay covers the screen immediately");
  assert.match(css, /#loading\s*\{[^}]*inset:\s*0/i, "the overlay is full-bleed");
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important/i,
    "an early hidden attribute still hides, because an id rule outranks the UA rule");
});

test("WP #355 the critical shell cannot outrank the real stylesheet", () => {
  // The inline block must load before the application stylesheet so the real one
  // wins the cascade. The stylesheet arrives with the module graph, after <head>,
  // so anything inline in <head> is automatically earlier.
  const headEnd = html.indexOf("</head>");
  const inlineAt = html.indexOf("<style>");
  assert.ok(inlineAt > 0 && inlineAt < headEnd, "the shell is inside <head>");
  // Match the real source markup, not the inline guard's CSS selector string
  // `script[type="module"]`, which deliberately occurs earlier in the head.
  const entries = [...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="\/src\/bootstrap\.ts"[^>]*>/g)];
  assert.equal(entries.length, 1, "one actual application entry module");
  assert.ok(entries[0].index! > headEnd, "the application module loads after <head>");
  const guardAt = html.indexOf('<script id="advisor-critical-guard">');
  assert.ok(inlineAt < guardAt && guardAt < headEnd && guardAt < entries[0].index!,
    "the independent classic recovery guard runs after critical CSS and before the application module");
  const loadingTag = /<div id="loading"[^>]*>/.exec(html);
  assert.ok(loadingTag, "the loading overlay exists in the markup");
  assert.ok(!/\shidden(?=[\s>/])/.test(loadingTag![0]),
    "the overlay is visible at first paint, not hidden until script runs");
});

test("WP #1347 critical recovery keeps raw controls hidden without replacing the normal loading cascade", () => {
  const head = html.slice(0, html.indexOf("</head>"));
  const inline = /<style>([\s\S]*?)<\/style>/.exec(head)![1];
  assert.match(html, /<html\b[^>]*data-advisor-shell="pending"/, "pending shell exists before scripts run");
  assert.match(inline, /\.icon-sprite\s*\{[^}]*width:\s*0;[^}]*height:\s*0;[^}]*overflow:\s*hidden/,
    "SVG symbol sheet never paints oversized controls without external CSS");
  assert.match(inline, /html\[data-advisor-shell="blocked"\] body > :not\(#advisor-critical-recovery\)\s*\{\s*visibility:\s*hidden\s*!important/,
    "only the independent recovery panel is exposed while core presentation is absent");
  assert.match(inline, /#advisor-critical-recovery\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0/);
  assert.match(html, /<div id="advisor-critical-recovery"[^>]*\shidden(?=[\s>])/, "healthy loading does not show a recovery error");
  assert.match(html, /<button id="advisor-critical-retry"[^>]*>Retry game<\/button>/);
  const entryCss = readFileSync(new URL("../src/seed-dialog.css", import.meta.url), "utf8");
  const mainCss = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(entryCss, /--advisor-entry-css:\s*1/);
  assert.match(mainCss, /--advisor-main-css:\s*1/);
});

test("WP #355 the loading overlay is released only by the composite readiness gate", () => {
  // The overlay used to fade at terrain-coherent, showing a town with no people for
  // about seven measured seconds. It must not be dismissed before the resident gate.
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const dismissals = [...main.matchAll(/loading"\)\.classList\.add\("done"\)/g)];
  assert.equal(dismissals.length, 2,
    "exactly two release paths: genuine readiness, and the bounded honesty fallback");
  for (const match of dismissals) {
    // Both release paths mark the startup overlay as complete, not all underlying work.
    const before = main.slice(Math.max(0, match.index! - 900), match.index!);
    assert.match(before, /initialWorldComplete\s*=\s*true/,
      "a release only happens once the initial world is declared complete");
  }
  assert.match(main, /LOADING_READINESS_TIMEOUT_MS\s*=\s*120_000/,
    "the wait is bounded to the two minutes the owner accepts, so a fault cannot hang");
});
