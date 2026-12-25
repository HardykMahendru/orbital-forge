import test from 'node:test';
import assert from 'node:assert/strict';
import { ObjectPool } from '../src/systems/ObjectPool.js';

test('ObjectPool reuses released objects and respects maxPoolSize', () => {
  let created = 0;
  let destroyed = 0;
  const pool = new ObjectPool(
    () => ({ id: ++created, active: true, destroy() { destroyed += 1; } }),
    (item) => { item.active = false; },
    2
  );

  const a = pool.acquire();
  const b = pool.acquire();
  const c = pool.acquire();
  assert.equal(created, 3);

  pool.release(a);
  pool.release(b);
  pool.release(c); // Exceeds maxPoolSize 2, should destroy
  assert.equal(destroyed, 1);

  const reused = pool.acquire();
  assert.equal(reused.id, b.id);
  assert.equal(created, 3);
});
