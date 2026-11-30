export const onboardingStoragePrefix = 'pocket.pipa.onboarding.v1.';

export function startPracticeVisit() {
  if (!__MOCK_AUTH__) return;
  try {
    for (const entry of Object.keys(sessionStorage)) {
      if (entry.startsWith(onboardingStoragePrefix)) sessionStorage.removeItem(entry);
    }
  } catch { /* Practice still works without stored progress. */ }
}
