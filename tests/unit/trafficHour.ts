import assert from 'node:assert/strict';
import test from 'node:test';
import { run } from './trafficRun.ts';

/** The two hour tests together drive one full hour at rush hour with the slider at maximum. They are two files so they run side by side. */
export function hour(name: string, drives: [seed: number, minutes: number, speed: number][]): void {
  test(`traffic at maximum density, ${name}: no lasting jam, nobody drives through anybody`, () => {
    for (const [seed, minutes, speed] of drives) {
      const r = run(seed, minutes, speed);
      console.log(`    city ${seed}: ${minutes} min, ${r.cars} cars, ${r.passed} junctions crossed, ${r.overtook} lane changes on highways, mean ${r.meanSpeed.toFixed(1)} m/s, longest stand ${r.longest.toFixed(0)} s`);
      assert.deepEqual([...r.hits], [], 'cars inside each other');
      assert.ok(r.longest < 150, `a car stood still for ${r.longest} s`);
      assert.equal(r.givenUp, 0, 'cars had to be taken away');
      assert.ok(r.meanSpeed > 3.5, 'traffic flows');
      assert.ok(r.cars > (speed > 20 ? 110 : 190), `${r.cars} cars`);
      assert.equal(r.red, 0, 'nobody enters on red');
    }
  });
}
