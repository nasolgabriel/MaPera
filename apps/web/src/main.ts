import { createApp } from 'vue'
import { createPinia } from 'pinia'

import './theme/fonts.css'

import './theme/base.css'
import { useThemeStore } from './stores/theme'
import { useNavStore } from './stores/nav'
import { router } from './router'
import App from './App.vue'

const pinia = createPinia()
useThemeStore(pinia).hydrate()
useNavStore(pinia).hydrate()

createApp(App).use(pinia).use(router).mount('#app')
