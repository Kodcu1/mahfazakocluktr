/**
 * TC39 Upsert (Map / WeakMap getOrInsert & getOrInsertComputed) browser compatibility polyfill.
 * Required by pdfjs-dist v6+ on browsers/WebViews that do not yet natively implement these methods.
 */

type MapLikePrototype = Record<string, unknown> & {
  has: (key: unknown) => boolean;
  get: (key: unknown) => unknown;
  set: (key: unknown, value: unknown) => unknown;
};

function defineIfMissing(
  proto: object | null | undefined,
  methodName: string,
  fn: (...args: unknown[]) => unknown
): void {
  if (!proto) return;
  const record = proto as Record<string, unknown>;
  if (typeof record[methodName] === 'function') return;
  Object.defineProperty(proto, methodName, {
    value: fn,
    writable: true,
    enumerable: false,
    configurable: true,
  });
}

function getOrInsertImpl(this: MapLikePrototype, key: unknown, defaultValue: unknown): unknown {
  if (this.has(key)) {
    return this.get(key);
  }
  this.set(key, defaultValue);
  return defaultValue;
}

function getOrInsertComputedImpl(
  this: MapLikePrototype,
  key: unknown,
  callbackfn: unknown
): unknown {
  if (typeof callbackfn !== 'function') {
    throw new TypeError('callbackfn is not a function');
  }
  if (this.has(key)) {
    return this.get(key);
  }
  const value = (callbackfn as (k: unknown) => unknown)(key);
  this.set(key, value);
  return value;
}

export function installMapGetOrInsertPolyfills(targets?: {
  mapProto?: object | null;
  weakMapProto?: object | null;
}): void {
  const mapProto =
    targets && 'mapProto' in targets
      ? targets.mapProto
      : typeof Map !== 'undefined'
        ? Map.prototype
        : null;

  const weakMapProto =
    targets && 'weakMapProto' in targets
      ? targets.weakMapProto
      : typeof WeakMap !== 'undefined'
        ? WeakMap.prototype
        : null;

  defineIfMissing(mapProto, 'getOrInsert', getOrInsertImpl);
  defineIfMissing(mapProto, 'getOrInsertComputed', getOrInsertComputedImpl);
  defineIfMissing(weakMapProto, 'getOrInsert', getOrInsertImpl);
  defineIfMissing(weakMapProto, 'getOrInsertComputed', getOrInsertComputedImpl);
}

// Install immediately on module evaluation so any downstream pdfjs-dist import sees these methods.
installMapGetOrInsertPolyfills();
