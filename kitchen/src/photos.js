// The photo deck: a shuffled, wrapping list of the kiosk's photos.

export const photoUrl = (id) => '/api/photo/' + id;

function shuffle(items, random) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createPhotoDeck({ fetch = window.fetch.bind(window), random = Math.random } = {}) {
  let order = []; // photo ids, in play order
  const mtimes = new Map();
  let index = 0;
  let why = null;

  const item = (i) => (order.length ? { id: order[i], mtime: mtimes.get(order[i]) } : null);

  // Throws when the scan cannot be fetched: the caller keeps the deck it has and retries later.
  async function refresh() {
    const res = await fetch('/api/photos');
    if (!res.ok) throw new Error('photos: HTTP ' + res.status);
    const body = await res.json();
    if (!body || !Array.isArray(body.photos)) throw new Error('photos: bad response');
    const listed = new Map(body.photos.map((p) => [p.id, p.mtime]));
    const currentId = order[index];
    const kept = order.filter((id) => listed.has(id));
    const added = shuffle([...listed.keys()].filter((id) => !order.includes(id)), random);
    order = kept.concat(added);
    mtimes.clear();
    for (const [id, mtime] of listed) mtimes.set(id, mtime);
    const at = order.indexOf(currentId);
    index = at >= 0 ? at : 0;
    why = order.length ? null : (typeof body.reason === 'string' ? body.reason : 'empty');
  }

  return {
    refresh,
    current: () => item(index),
    peek: () => (order.length ? item((index + 1) % order.length) : null),
    size: () => order.length,
    next() {
      if (order.length) index = (index + 1) % order.length;
      return item(index);
    },
    prev() {
      if (order.length) index = (index - 1 + order.length) % order.length;
      return item(index);
    },
    reason: () => why,
  };
}
