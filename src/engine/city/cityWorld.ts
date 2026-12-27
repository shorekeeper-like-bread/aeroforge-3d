import { CollisionWorld } from '../physics/world.ts';
import type { City } from './cityGenerator.ts';
import { TrafficField } from './traffic.ts';

/** The city as the physics sees it: every solid in one tree, and the cars around the drone. */
export const cityWorld = (city: City): CollisionWorld => new CollisionWorld(city.prims, new TrafficField(city.traffic));
