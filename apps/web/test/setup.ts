import { createPinia, setActivePinia } from "pinia";

import { setTransport } from "../src/api/client.ts";
import { createMockApi } from "../mock/api.ts";

export function freshApp() {
  setActivePinia(createPinia());
  const api = createMockApi();
  api.state.signedIn = true;
  setTransport(api.transport);
  return api;
}
