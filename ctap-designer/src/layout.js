// All coordinates here are in graph units, including the visible rectangle.
function shift(start, size, extent, padding) {
  if (start >= 0 && start + size <= extent) return 0;
  if (size > extent) return Math.min(padding, extent / 10) - start;
  const inset = Math.min(padding, (extent - size) / 2);
  return start < 0 ? inset - start : extent - inset - start - size;
}

export function panToShow(card, viewport) {
  return {
    x: shift(card.x - viewport.x, card.width, viewport.width, viewport.padding),
    y: shift(card.y - viewport.y, card.height, viewport.height, viewport.padding),
  };
}

// Keep automatic placements clear as earlier cards expand and collapse.
export function freePosition({ x, y }, size, cards) {
  for (const card of cards) {
    if (
      x < card.x + card.width + 36 &&
      x + size.width + 36 > card.x &&
      y < card.y + card.height + 36 &&
      y + size.height + 36 > card.y
    )
      y = card.y + card.height + 36;
  }
  return { x, y };
}

export function rightOf(card) {
  return { x: card.x + card.width + 70, y: card.y };
}

export function placeSegment(size, cards, viewport, last) {
  const candidates = [];
  if (last) candidates.push(rightOf(last));
  const top = viewport.y + viewport.padding;
  const left =
    viewport.x + Math.min(viewport.padding, Math.max(0, viewport.width - size.width) / 2);
  const columns = new Set(cards.map((card) => card.x));
  columns.add(left);
  for (const card of cards) columns.add(rightOf(card).x);
  for (const x of columns) candidates.push({ x, y: top });

  let best,
    distance = Infinity;
  for (const candidate of candidates) {
    const pos = freePosition(candidate, size, cards);
    const pan = panToShow({ ...pos, ...size }, viewport);
    const cost = Math.hypot(pan.x, pan.y);
    if (cost < distance) {
      best = pos;
      distance = cost;
      if (!cost) break;
    }
  }
  return best;
}
