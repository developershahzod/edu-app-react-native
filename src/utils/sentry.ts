import { APP_VERSION, BUILD_NO } from '@env';

import { isEnvProduction } from './env';

// Sentry removed — replace with a no-op function
export const navigationIntegration = null;

export const initSentry = () => {
  // Do nothing — Sentry removed
};
