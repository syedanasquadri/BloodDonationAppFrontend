import * as Sentry from "@sentry/react-native";

const SENTRY_DSN = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() ?? "";

export const isSentryEnabled = Boolean(SENTRY_DSN);

export const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: true,
});

if (isSentryEnabled) {
  Sentry.init({
    dsn: SENTRY_DSN,
    sendDefaultPii: false,
    tracesSampleRate: __DEV__ ? 0 : 0.2,
    integrations: [navigationIntegration],
  });
}

/**
 * Reports an unexpected error to Sentry when EXPO_PUBLIC_SENTRY_DSN is configured.
 */
export const captureException = (
  error: unknown,
  context?: Record<string, unknown>,
): void => {
  if (!isSentryEnabled) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
};

export { Sentry };
