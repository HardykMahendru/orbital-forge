/**
 * Lightweight zero-dependency object pool to avoid GC spikes during heavy combat.
 */
export class ObjectPool {
  constructor(factory, resetFn, maxPoolSize = 96) {
    this.factory = factory;
    this.resetFn = resetFn;
    this.maxPoolSize = maxPoolSize;
    this.free = [];
  }

  acquire() {
    if (this.free.length > 0) {
      return this.free.pop();
    }
    return this.factory();
  }

  release(item) {
    if (!item) return;
    if (this.resetFn) this.resetFn(item);
    if (this.free.length < this.maxPoolSize) {
      this.free.push(item);
    } else if (typeof item.destroy === 'function') {
      item.destroy();
    }
  }

  clear() {
    this.free.length = 0;
  }
}
