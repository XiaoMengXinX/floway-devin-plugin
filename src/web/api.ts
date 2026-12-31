import type { DevinRoutes } from '../server/index.ts';
import { DEVIN_KIND } from '../identity.ts';
import { createUpstreamApiClient } from '@floway-dev/upstream-web';

export const devinApi = createUpstreamApiClient<DevinRoutes>(DEVIN_KIND);
