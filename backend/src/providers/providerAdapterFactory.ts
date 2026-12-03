import { env } from '../config/env.js';
import { DemoProviderAdapter } from './demoProviderAdapter.js';
import { GooglePlacesLiveAdapter } from './googlePlacesAdapter.js';
import { ProviderAdapter } from './types.js';

const demoAdapter = new DemoProviderAdapter();
const liveAdapter = new GooglePlacesLiveAdapter();

export function getProviderAdapter(): ProviderAdapter {
  return env.DEMO_MODE ? demoAdapter : liveAdapter;
}
