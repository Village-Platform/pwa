// Feature flags now live in the app config store; this keeps the older import path working.
export { startFeatureFlags, useFlag, useRefreshFeatures, __setFeaturesForTest } from "./appConfig";
