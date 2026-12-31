import "@quasar/extras/material-icons/material-icons.css";
import "quasar/dist/quasar.css";

import { createPinia } from "pinia";
import { Quasar } from "quasar";
import { createApp } from "vue";

import App from "./App.vue";
import { router } from "./router.ts";

createApp(App).use(createPinia()).use(router).use(Quasar, {}).mount("#app");
