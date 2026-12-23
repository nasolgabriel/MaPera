import { createRouter, createWebHashHistory } from 'vue-router'

// Hash history: safe inside Capacitor's WebView (no server-side routing).
export const router = createRouter({
  history: createWebHashHistory(),
  scrollBehavior() {
    return { top: 0, left: 0 };
  },
  routes: [
    { path: '/', name: 'budget', component: () => import('../screens/BudgetScreen.vue') },
    { path: '/onboarding', name: 'onboarding', component: () => import('../screens/OnboardingScreen.vue') },
    { path: '/savings', name: 'savings', component: () => import('../screens/SavingsScreen.vue') },
    { path: '/growth', name: 'growth', component: () => import('../screens/GrowthScreen.vue') },
    { path: '/stats', name: 'stats', component: () => import('../screens/StatisticsScreen.vue') },
    { path: '/more', name: 'more', component: () => import('../screens/MoreScreen.vue') },
    { path: '/caps', name: 'caps', component: () => import('../screens/CapsScreen.vue') },
    { path: '/card', name: 'card', component: () => import('../screens/CreditCardScreen.vue') },
    { path: '/items', name: 'items', component: () => import('../screens/SavedItemsScreen.vue') },
    { path: '/accounts', name: 'accounts', component: () => import('../screens/AccountsScreen.vue') },
    { path: '/discounts', name: 'discounts', component: () => import('../screens/DiscountsScreen.vue') },
    { path: '/log', name: 'log', component: () => import('../screens/LogSheetScreen.vue') },
    { path: '/lock', name: 'lock', component: () => import('../screens/LockScreen.vue') },
    { path: '/backup', name: 'backup', component: () => import('../screens/BackupScreen.vue') },
    { path: '/support', name: 'support', component: () => import('../screens/SupportScreen.vue') },
  ],
})
