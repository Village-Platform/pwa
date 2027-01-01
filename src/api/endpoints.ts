import { catalog } from "./catalog";
import { account } from "./account";
import { notifications } from "./notifications";
import { owner } from "./owner";
import { config } from "./config";
import { review } from "./review";
import { devices } from "./devices";
import { users } from "./users";
import { emergency } from "./emergency";
import { engagement } from "./engagement";
import { market } from "./market";
import { food } from "./food";
import { realEstate } from "./realEstate";
import { stories } from "./stories";
import { supporters } from "./supporters";

// Every call the web app makes, one module per domain. Same endpoints, params and bodies as the
// Android AghourApi.kt and its repositories: nothing new on the server, so the shipped Android app
// and this app share one contract.
//
// To add endpoints: put them in the domain module (or a new `src/api/<domain>.js`) and spread it here.
export const Api = {
  ...catalog,
  ...account,
  ...notifications,
  ...owner,
  ...config,
  ...review,
  ...devices,
  ...users,
  ...emergency,
  ...engagement,
  ...market,
  ...food,
  ...realEstate,
  ...stories,
  ...supporters,
};
