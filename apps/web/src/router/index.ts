import { createRouter, createWebHashHistory } from 'vue-router';
import BudgetScreen from '../screens/BudgetScreen.vue';
import { ROUTE_META, type AppRouteMeta } from './backMap';

declare module 'vue-router' {
  interface RouteMeta extends Partial<AppRouteMeta> {}
}

export const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior() {
    return { top: 0, left: 0 };
  },
  routes: [
    { path: '/', name: 'budget', meta: ROUTE_META.budget, component: BudgetScreen },
    { path: '/onboarding', name: 'onboarding', meta: ROUTE_META.onboarding, component: () => import('../screens/OnboardingScreen.vue') },
    { path: '/savings', name: 'savings', meta: ROUTE_META.savings, component: () => import('../screens/SavingsScreen.vue') },
    { path: '/growth', name: 'growth', meta: ROUTE_META.growth, component: () => import('../screens/GrowthScreen.vue') },
    { path: '/stats', name: 'stats', meta: ROUTE_META.stats, component: () => import('../screens/StatisticsScreen.vue') },
    { path: '/more', name: 'more', meta: ROUTE_META.more, component: () => import('../screens/MoreScreen.vue') },
    { path: '/caps', name: 'caps', meta: ROUTE_META.caps, component: () => import('../screens/CapsScreen.vue') },
    { path: '/card', name: 'card', meta: ROUTE_META.card, component: () => import('../screens/CreditCardScreen.vue') },
    { path: '/items', name: 'items', meta: ROUTE_META.items, component: () => import('../screens/SavedItemsScreen.vue') },
    { path: '/accounts', name: 'accounts', meta: ROUTE_META.accounts, component: () => import('../screens/AccountsScreen.vue') },
    { path: '/discounts', name: 'discounts', meta: ROUTE_META.discounts, component: () => import('../screens/DiscountsScreen.vue') },
    { path: '/log', name: 'log', meta: ROUTE_META.log, component: () => import('../screens/LogSheetScreen.vue') },
    { path: '/lock', name: 'lock', meta: ROUTE_META.lock, component: () => import('../screens/LockScreen.vue') },
    { path: '/backup', name: 'backup', meta: ROUTE_META.backup, component: () => import('../screens/BackupScreen.vue') },
    { path: '/support', name: 'support', meta: ROUTE_META.support, component: () => import('../screens/SupportScreen.vue') },
  ],
});
