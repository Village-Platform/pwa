import { Api } from "../../api/endpoints";
import { supportAvailable, useAppConfig, useRefreshFeatures } from "../../lib/appConfig";
import { useLoad } from "../../lib/hooks";
import { openRequest, supportMethods } from "../../lib/supporter";

/** What choosing a plan and paying for it need. `data` waits for the app config too. */
export function useSupporterPlans() {
  useRefreshFeatures();
  const config = useAppConfig();
  const load = useLoad(async () => {
    const [plans, requests] = await Promise.all([Api.supporterPlans(), Api.supporterRequests()]);
    return { plans: plans.data, open: openRequest(requests.data) };
  });
  const support = config && supportAvailable(config.support);
  return {
    data: config ? load.data : null,
    error: load.error,
    reload: load.reload,
    support,
    methods: supportMethods(support),
  };
}
