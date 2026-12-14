import test from "node:test";
import assert from "node:assert/strict";
import { freePosition, placeSegment, panToShow } from "../src/layout.js";

const viewport = { x: 0, y: 0, width: 1000, height: 600, padding: 32 };
const size = { width: 360, height: 320 };
const first = { x: 24, y: 24, width: 360, height: 620 };
const second = { x: 454, y: 24, ...size };

test("fill the space to the right, then wrap below the shorter column", () => {
  assert.deepEqual(placeSegment(size, [first], viewport, first), { x: 454, y: 24 });
  assert.deepEqual(placeSegment(size, [first, second], viewport, second), { x: 454, y: 380 });
});

test("avoid moved cards and follow changes in height", () => {
  const moved = { ...second, x: 410, height: 480 };
  assert.deepEqual(freePosition(second, size, [first, moved]), { x: 454, y: 540 });
  assert.deepEqual(freePosition(second, size, [first]), { x: 454, y: 24 });
});

test("pan only on clipped axes and show the top of an oversized card", () => {
  assert.deepEqual(panToShow(second, viewport), { x: 0, y: 0 });
  assert.deepEqual(panToShow({ ...second, y: 380 }, viewport), { x: 0, y: -132 });
  assert.deepEqual(panToShow({ ...first, x: -40, y: 700 }, viewport), { x: 72, y: -668 });
});

test("use empty space in a panned viewport before leaving it", () => {
  const away = { ...viewport, x: 1500, y: -200 };
  const pos = placeSegment(size, [first], away, first);
  assert.deepEqual(panToShow({ ...pos, ...size }, away), { x: 0, y: 0 });
});

test("use the available margin when a card barely fits", () => {
  const narrow = { ...viewport, width: 370 };
  assert.deepEqual(panToShow(second, narrow), { x: -449, y: 0 });
});
