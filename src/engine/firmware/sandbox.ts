/**
 * What is left of the global scope for user firmware: the language itself, nothing of the browser. An allow-list,
 * because a deny-list would silently age with every new web API.
 */
const LANGUAGE = new Set([
  'AggregateError', 'Array', 'ArrayBuffer', 'Atomics', 'BigInt', 'BigInt64Array', 'BigUint64Array', 'Boolean', 'DataView', 'Date', 'Error', 'EvalError',
  'FinalizationRegistry', 'Float16Array', 'Float32Array', 'Float64Array', 'Function', 'Infinity', 'Int16Array', 'Int32Array', 'Int8Array', 'Intl', 'Iterator',
  'JSON', 'Map', 'Math', 'NaN', 'Number', 'Object', 'Promise', 'Proxy', 'RangeError', 'ReferenceError', 'Reflect', 'RegExp', 'Set', 'String', 'SuppressedError',
  'Symbol', 'SyntaxError', 'TypeError', 'URIError', 'Uint16Array', 'Uint32Array', 'Uint8Array', 'Uint8ClampedArray', 'WeakMap', 'WeakRef', 'WeakSet',
  'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'eval', 'globalThis', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'undefined',
]);

const forbidden = function (): never {
  throw new EvalError('Code cannot be created from text on the flight controller.');
};

/**
 * Removes network, storage, timers, messaging and code generation from this thread, for good. Call it in a worker of
 * its own, after everything that is still needed has been captured. Returns the names that could not be removed.
 */
export const sealScope = (scope: object = globalThis): string[] => {
  const left: string[] = [];
  for (let o: object | null = scope; o && o !== Object.prototype; o = Object.getPrototypeOf(o) as object | null) {
    for (const key of Reflect.ownKeys(o)) {
      if (typeof key === 'string' && LANGUAGE.has(key)) continue;
      if (Reflect.deleteProperty(o, key)) continue;
      Reflect.defineProperty(o, key, { value: undefined });
      if (Reflect.get(o, key) !== undefined) left.push(String(key));
    }
  }
  // `import()` hidden in a string would still reach the network, so strings must never become code.
  Object.defineProperty(forbidden, 'prototype', { value: Function.prototype });
  for (const f of [() => {}, async () => {}, function* () {}, async function* () {}]) {
    Object.defineProperty(Object.getPrototypeOf(f), 'constructor', { value: forbidden, writable: false, configurable: false });
  }
  for (const key of ['eval', 'Function']) Object.defineProperty(scope, key, { value: forbidden, writable: false, configurable: false });
  return left;
};
