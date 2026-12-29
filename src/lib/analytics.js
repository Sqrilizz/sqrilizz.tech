async function enableAnalytics() {
  const [{ inject }, { injectSpeedInsights }] = await Promise.all([
    import("@vercel/analytics"),
    import("@vercel/speed-insights"),
  ]);
  inject({ mode: "production" });
  injectSpeedInsights();
}

if (import.meta.env.PROD) {
  if (window.requestIdleCallback) {
    window.requestIdleCallback(
      () => {
        enableAnalytics().catch(() => {});
      },
      { timeout: 5000 },
    );
  } else {
    window.setTimeout(() => {
      enableAnalytics().catch(() => {});
    }, 3000);
  }
}
