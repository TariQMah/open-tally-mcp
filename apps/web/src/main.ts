// Must stay first: it removes the sign-in code from the address before the router reads it.
import { onNewSignInCode, signInCode } from "./signInCode.ts";
import "quasar/dist/quasar.css";
import "./styles.css";

import { createPinia } from "pinia";
import { Dark, Quasar } from "quasar";
import { createApp, watch } from "vue";
import { z } from "zod";

import App from "./App.vue";
import { listenForKeys } from "./lib/commands.ts";
import { iconSet } from "./lib/icons.ts";
import { rememberDraft, takeDraft } from "./lib/linkedDraft.ts";
import { router } from "./router.ts";
import { keyHints } from "./lib/ui.ts";
import { useSessionStore } from "./stores/session.ts";
import { savedTheme } from "./theme.ts";

// The content security policy forbids generated code; this stops Zod from even trying.
z.config({ jitless: true });

const pinia = createPinia();
createApp(App).use(pinia).use(router).use(Quasar, { iconSet }).mount("#app");
Dark.set(savedTheme());
document.body.classList.toggle("no-keys", !keyHints.value);
listenForKeys();

const session = useSessionStore(pinia);
// A linked entry waits for the sign-in, even if that happens in another tab.
const linked = new URLSearchParams(location.search).get("draft");
watch(
  () => session.state,
  (state) => {
    if (state === "signedOut" && linked) rememberDraft(linked, localStorage);
    if (state !== "signedIn") return;
    const id = takeDraft(localStorage);
    if (id && !linked) void router.replace({ path: "/approvals", query: { draft: id } });
  },
);
void session.start(signInCode);
onNewSignInCode((code) => void session.start(code));
