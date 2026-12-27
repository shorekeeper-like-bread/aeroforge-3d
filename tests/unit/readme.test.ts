import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Program } from '../../src/engine/firmware/program.ts';
import { getPreset } from '../../src/engine/workbench/presets.ts';
import { Flight } from '../support/flight.ts';
import { compileOk } from '../support/nodeThread.ts';

/** What the README promises has to be true. */

const text = readFileSync('README.md', 'utf8');
const examples = Array.from(text.matchAll(/```ts\n([\s\S]*?)```/g), (m) => m[1]!);

const fly = async (source: string): Promise<Flight> => {
  const program = new Program(await compileOk(source, 'readme.ts'));
  return new Flight({ build: getPreset('freestyle-5').build, firmware: program.load });
};

describe('README', () => {
  it('links to files that exist', () => {
    const links = Array.from(text.matchAll(/\]\((?!http)([^)#]+)\)/g), (m) => m[1]!);
    expect(links.length).toBeGreaterThan(4);
    for (const l of links) expect(existsSync(l), l).toBe(true);
  });

  it('has a mission example that takes off, flies 30 m north and stays there', async () => {
    const f = (await fly(examples[1]!)).arm().run(25);
    const { pos } = f.session.drone;
    expect(f.link.errors).toEqual([]);
    expect(f.logs).toContain('Taking off');
    expect(pos.y).toBeGreaterThan(17);
    expect(Math.abs(-pos.z - 30)).toBeLessThan(3);
    expect(Math.abs(pos.x)).toBeLessThan(3);
  });

  it('has a low-level example that damps a roll', async () => {
    const rate = async (source: string): Promise<number> => {
      const f = (await fly(source)).arm();
      f.session.sticks.throttle = 0.9;
      f.run(0.6);
      f.session.drone.omega.z = -4;
      f.run(0.15);
      expect(f.link.errors).toEqual([]);
      return Math.abs(f.session.drone.omega.z);
    };
    const without = await rate(examples[0]!.replace('-0.04 *', '0 *'));
    expect(await rate(examples[0]!)).toBeLessThan(without * 0.6);
  });
});
