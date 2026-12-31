import { createRouter, createWebHistory } from "vue-router";

import ApprovalsPage from "./pages/ApprovalsPage.vue";
import CompaniesPage from "./pages/CompaniesPage.vue";
import ConnectPage from "./pages/ConnectPage.vue";
import HomePage from "./pages/HomePage.vue";
import LogPage from "./pages/LogPage.vue";
import SettingsPage from "./pages/SettingsPage.vue";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: HomePage },
    { path: "/approvals", component: ApprovalsPage },
    { path: "/companies", component: CompaniesPage },
    { path: "/log", component: LogPage },
    { path: "/connect", component: ConnectPage },
    { path: "/settings", component: SettingsPage },
    { path: "/:unknown(.*)*", redirect: "/" },
  ],
});
