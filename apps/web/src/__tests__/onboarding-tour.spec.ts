import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createSqlJsDriver } from '../db/drivers/sqljsDriver'
import { seed, seedStarterDefaults } from '../db/seed'
import { createAccountsRepo } from '../db/repositories/accountsRepo'
import { createBudgetsRepo } from '../db/repositories/budgetsRepo'
import type { SqlDriver } from '../db/driver'
import App from '../App.vue'
import { router } from '../router'
import { pinSeedClock } from '../test/seedClock'
import { useLedgerStore } from '../stores/ledger'
import { useOnboardingStore } from '../stores/onboarding'
import GuidedTourOverlay from '../components/GuidedTourOverlay.vue'
import { dbRef } from './helpers/appHarness'

vi.mock('../db', async () => (await import('./helpers/appHarness')).dbMock)

describe('onboarding & guided tour', () => {
  pinSeedClock()

  let activeWrapper: ReturnType<typeof mount> | null = null
  let activePinia: ReturnType<typeof createPinia> | null = null

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    if (activePinia) {
      useOnboardingStore(activePinia).dismissToast()
    }
    activeWrapper?.unmount()
    activeWrapper = null
    activePinia = null
    localStorage.clear()
  })

  async function mountFreshApp(seedFn: (db: SqlDriver) => Promise<void> = seedStarterDefaults) {
    dbRef.current = await createSqlJsDriver()
    await seedFn(dbRef.current)
    await router.push('/')
    await router.isReady()
    const pinia = createPinia()
    const wrapper = mount(App, {
      global: { plugins: [pinia, router] },
      attachTo: document.body,
    })
    activePinia = pinia
    activeWrapper = wrapper
    await flushPromises()
    return { wrapper, pinia }
  }

  async function advanceToStep2(wrapper: ReturnType<typeof mount>): Promise<void> {
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'), { timeout: 4000 })
    await flushPromises()
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 2 of 5')
  }

  async function advanceToStep3(wrapper: ReturnType<typeof mount>): Promise<void> {
    await advanceToStep2(wrapper)
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 3 of 5')
  }

  it('redirects fresh installs from / to /onboarding and hides HubButton', async () => {
    const { wrapper } = await mountFreshApp(seedStarterDefaults)

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'), { timeout: 4000 })
    await flushPromises()
    expect(wrapper.text()).toContain('Welcome to MaPera')
    expect(wrapper.find('.hub').exists()).toBe(false)
  })

  it('keeps upgraders and ?seed=demo on / and auto-persists done flags', async () => {
    const { wrapper: upgraderWrapper } = await mountFreshApp(seed)
    expect(router.currentRoute.value.name).toBe('budget')
    expect(upgraderWrapper.text()).toContain('Activity')
    expect(localStorage.getItem('mapera.onboarding.v1')).toBe('done')
    expect(localStorage.getItem('mapera.tour.v1')).toBe('done')

    upgraderWrapper.unmount()
    activeWrapper = null
    activePinia = null
    localStorage.clear()

    const originalHref = window.location.href
    window.history.replaceState(null, '', '/?seed=demo')
    try {
      const { wrapper: demoWrapper } = await mountFreshApp(seedStarterDefaults)
      expect(router.currentRoute.value.name).toBe('budget')
      expect(demoWrapper.find('.hub').exists()).toBe(true)
      expect(localStorage.getItem('mapera.onboarding.v1')).toBe('done')
      expect(localStorage.getItem('mapera.tour.v1')).toBe('done')
    } finally {
      window.history.replaceState(null, '', originalHref)
    }
  })

  it('toggles presets, validates duplicates, adds custom wallets, and persists starting balances in centavos', async () => {
    const { wrapper } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep2(wrapper)

    const mayaChip = wrapper.findAll('.preset-chip').find((c) => c.text().includes('Maya'))!
    await mayaChip.trigger('click')
    await flushPromises()
    expect(mayaChip.attributes('aria-pressed')).toBe('true')

    await wrapper.find('.custom-trigger').trigger('click')
    await flushPromises()
    const customName = wrapper.find('input[aria-label="Custom wallet name"]')

    await customName.setValue('  maya  ')
    await wrapper.find('.composer-add').trigger('click')
    await flushPromises()
    expect(wrapper.find('.custom-composer [role="alert"]').text()).toContain('already exists')

    await customName.setValue('Seabank')
    await wrapper.findAll('.type-pill').find((t) => t.text() === 'E-wallet')!.trigger('click')
    await wrapper.find('.swatch[aria-label="Pick color #E8641B"]').trigger('click')
    await wrapper.find('.composer-add').trigger('click')
    await flushPromises()
    expect(wrapper.find('.custom-composer').exists()).toBe(false)

    await wrapper.find('input[aria-label="Cash starting balance"]').setValue('1500')
    await wrapper.find('input[aria-label="Maya starting balance"]').setValue('2500')
    await wrapper.find('input[aria-label="Seabank starting balance"]').setValue('500')
    await flushPromises()

    const continueBtn = wrapper.find('.btn-primary')
    expect(continueBtn.text()).toBe('Continue with 3 wallets')
    await continueBtn.trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 3 of 5')

    const accounts = await createAccountsRepo(dbRef.current!).list()
    expect(accounts.find((a) => a.id === 'acc-cash')).toMatchObject({
      name: 'Cash',
      starting_balance: 150000,
      archived: false,
    })
    expect(accounts.find((a) => a.id === 'acc-maya')).toMatchObject({
      name: 'Maya',
      type: 'ewallet',
      starting_balance: 250000,
      archived: false,
    })
    expect(accounts.find((a) => a.name === 'Seabank')).toMatchObject({
      name: 'Seabank',
      type: 'ewallet',
      essence_color: '#E8641B',
      starting_balance: 50000,
      archived: false,
    })

    await wrapper.find('.chrome-back').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 2 of 5')
    await wrapper.findAll('.preset-chip').find((c) => c.text().includes('Maya'))!.trigger('click')
    await wrapper.find('.remove-wallet-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.btn-primary').text()).toBe('Continue with 1 wallet')
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 3 of 5')

    const reconciledAccounts = await createAccountsRepo(dbRef.current!).list()
    expect(reconciledAccounts.find((a) => a.id === 'acc-cash')?.archived).toBe(false)
    expect(reconciledAccounts.find((a) => a.id === 'acc-maya')?.archived).toBe(true)
    expect(reconciledAccounts.find((a) => a.name === 'Seabank')?.archived).toBe(true)
  })

  it('adds an optional credit card with PH reward preset and metallic sheen on Step 2', async () => {
    const { wrapper } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep2(wrapper)

    await wrapper.find('.card-trigger').trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Add credit card"]').exists()).toBe(true)

    await wrapper.findAll('.card-preset-btn').find((b) => b.text().includes('BPI Amore'))!.trigger('click')
    await wrapper.find('input[aria-label="Credit limit"]').setValue('80000')
    await wrapper.find('.sheen-swatch[aria-label="Sheen #FBCFE8"]').trigger('click')
    await wrapper.find('.card-sheet .btn-primary').trigger('click')
    await flushPromises()

    expect(wrapper.find('[aria-label="Add credit card"]').exists()).toBe(false)
    expect(wrapper.find('.card-row').text()).toContain('BPI Amore Cashback')
    expect(wrapper.find('.btn-primary').text()).toBe('Continue with 2 accounts')

    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 3 of 5')

    const accounts = await createAccountsRepo(dbRef.current!).list()
    const card = accounts.find((a) => a.type === 'credit_card')
    expect(card).toMatchObject({
      name: 'BPI Amore Cashback',
      type: 'credit_card',
      credit_limit: 8000000,
      sheen_color: '#FBCFE8',
      archived: false,
    })
    expect(card?.reward_config).toContain('bpi-amore')
  })

  it('persists Quick 50/30/20 caps, By-category custom caps, and clears caps on Back/Skip', async () => {
    const { wrapper, pinia } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep3(wrapper)
    const store = useLedgerStore(pinia)

    await wrapper.find('input[aria-label="Monthly budget total"]').setValue('15000')
    await flushPromises()
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 4 of 5')

    let budgets = await createBudgetsRepo(dbRef.current!).list()
    expect(budgets.find((b) => b.category_id === 'cat-food')).toMatchObject({
      month: store.liveMonth,
      cap_amount: 750000,
    })
    expect(budgets.find((b) => b.category_id === 'cat-bills')).toMatchObject({
      month: store.liveMonth,
      cap_amount: 450000,
    })
    expect(budgets.find((b) => b.category_id === 'cat-shopping')).toMatchObject({
      month: store.liveMonth,
      cap_amount: 300000,
    })

    await wrapper.find('.chrome-back').trigger('click')
    await flushPromises()
    await wrapper.findAll('button[role="tab"]').find((t) => t.text() === 'By category')!.trigger('click')
    await flushPromises()

    await wrapper.find('input[aria-label="Food cap"]').setValue('6000')
    await wrapper.find('input[aria-label="Transport cap"]').setValue('1500')
    await wrapper.find('input[aria-label="Bills cap"]').setValue('2000')
    await wrapper.find('input[aria-label="Shopping cap"]').setValue('')
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 4 of 5')

    budgets = await createBudgetsRepo(dbRef.current!).list()
    expect(budgets.find((b) => b.category_id === 'cat-food')?.cap_amount).toBe(600000)
    expect(budgets.find((b) => b.category_id === 'cat-transport')?.cap_amount).toBe(150000)
    expect(budgets.find((b) => b.category_id === 'cat-bills')?.cap_amount).toBe(200000)
    expect(budgets.find((b) => b.category_id === 'cat-shopping')).toBeUndefined()

    await wrapper.find('.chrome-back').trigger('click')
    await flushPromises()
    await wrapper.findAll('button[role="tab"]').find((t) => t.text() === 'Quick total')!.trigger('click')
    await flushPromises()
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    budgets = await createBudgetsRepo(dbRef.current!).list()
    expect(budgets.find((b) => b.category_id === 'cat-transport')).toBeUndefined()
    expect(budgets.find((b) => b.category_id === 'cat-food')?.cap_amount).toBe(750000)
    expect(budgets.find((b) => b.category_id === 'cat-bills')?.cap_amount).toBe(450000)
    expect(budgets.find((b) => b.category_id === 'cat-shopping')?.cap_amount).toBe(300000)

    await wrapper.find('.chrome-back').trigger('click')
    await flushPromises()
    await wrapper.find('.btn-secondary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 4 of 5')
    expect(await createBudgetsRepo(dbRef.current!).list()).toHaveLength(0)
  })

  it('practices Hub gestures on Step 4, completes Step 5 with tour offer, and persists Skip across remounts', async () => {
    const { wrapper } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep3(wrapper)
    await wrapper.find('.btn-secondary').trigger('click')
    await flushPromises()

    expect(wrapper.find('.step-label').text()).toBe('Step 4 of 5')
    expect(wrapper.find('.btn-primary').text()).toBe('Continue')
    expect(wrapper.findAll('.check-badge.done')).toHaveLength(0)

    await wrapper.findAll('.fallback-btn').find((b) => b.text() === 'Simulate tap')!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.check-badge.done')).toHaveLength(1)
    expect(wrapper.find('.coach-pill').text()).toContain('Log Entry opened.')

    await wrapper.findAll('.fallback-btn').find((b) => b.text() === 'Simulate hold')!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.check-badge.done')).toHaveLength(2)
    expect(wrapper.find('.shortcut-preview.open').exists()).toBe(true)
    expect(wrapper.find('.shortcut-preview-title').text()).toBe('Fare Discount opened')
    expect(wrapper.find('.coach-pill').text()).toBe('Both gestures work.')
    expect(wrapper.find('.btn-primary').text()).toBe('Continue')

    await wrapper.findAll('.shortcut-chip').find((c) => c.text().includes('Menu Hub'))!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.hub-arc-chip.open')).toHaveLength(4)

    await wrapper.findAll('.style-pill').find((b) => b.text().includes('Navy'))!.trigger('click')
    await wrapper.findAll('.shortcut-chip').find((c) => c.text().includes('Off'))!.trigger('click')
    await flushPromises()
    expect(wrapper.find('.hub-circle').classes()).toContain('navy')
    expect(wrapper.find('.check-badge.off').exists()).toBe(true)
    expect(wrapper.findAll('.fallback-btn').some((b) => b.text() === 'Simulate hold')).toBe(false)
    expect(wrapper.find('.coach-pill').text()).toBe('Tap works · Hold shortcut is off.')

    await wrapper.findAll('.shortcut-chip').find((c) => c.text().includes('Accounts'))!.trigger('click')
    await flushPromises()

    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 5 of 5')
    expect(wrapper.text()).toContain('Hold +: Accounts')
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('budget'))
    expect(localStorage.getItem('mapera.onboarding.v1')).toBe('done')
    expect(localStorage.getItem('mapera.tour.v1')).toBeNull()
    expect(wrapper.find('.tour-offer').exists()).toBe(true)

    wrapper.unmount()
    activeWrapper = null
    activePinia = null
    localStorage.clear()

    const { wrapper: skipWrapper } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep2(skipWrapper)
    await skipWrapper.find('.chrome-skip').trigger('click')
    await flushPromises()

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('budget'))
    expect(localStorage.getItem('mapera.onboarding.v1')).toBe('skipped')
    expect(skipWrapper.find('.tour-offer').exists()).toBe(false)

    skipWrapper.unmount()
    activeWrapper = null
    activePinia = null

    await router.push('/')
    await router.isReady()
    const remountPinia = createPinia()
    const remountWrapper = mount(App, {
      global: { plugins: [remountPinia, router] },
      attachTo: document.body,
    })
    activePinia = remountPinia
    activeWrapper = remountWrapper
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('budget')
    expect(remountWrapper.text()).toContain('Activity')
  })

  it('supports backup restore from onboarding and returns to /onboarding on Back', async () => {
    const seedDriver = await createSqlJsDriver()
    await seed(seedDriver)
    dbRef.current = seedDriver
    const exportPinia = createPinia()
    const exportStore = useLedgerStore(exportPinia)
    await exportStore.load()
    const backupJson = await exportStore.exportBackupJson()

    const { wrapper } = await mountFreshApp(seedStarterDefaults)
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'), { timeout: 4000 })
    await flushPromises()

    await wrapper.find('.restore-link').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/backup?from=onboarding'))
    await flushPromises()
    expect(wrapper.find('.hub').exists()).toBe(false)

    const backBtn = wrapper.find('[aria-label="Back to Onboarding"]')
    expect(backBtn.exists()).toBe(true)
    await backBtn.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'), { timeout: 4000 })
    await flushPromises()

    await wrapper.find('.restore-link').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/backup?from=onboarding'))
    await flushPromises()

    const fileInput = wrapper.find('input.file-input')
    const file = new File([backupJson], 'mapera-backup.json', { type: 'application/json' })
    Object.defineProperty(fileInput.element, 'files', { value: [file], configurable: true })
    await fileInput.trigger('change')
    await vi.waitFor(() => expect(wrapper.find('.summary').exists()).toBe(true))

    await wrapper.find('button.danger').trigger('click')
    await flushPromises()

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('budget'))
    expect(localStorage.getItem('mapera.onboarding.v1')).toBe('done')
    expect(localStorage.getItem('mapera.tour.v1')).toBe('done')
    expect(wrapper.text()).toContain('July salary')
  })

  it('steps back from Step 3 to Step 2 on hardware back without exiting onboarding', async () => {
    const { wrapper } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep3(wrapper)

    const handled = (window as Window & { __maperaHandleBack?: () => boolean }).__maperaHandleBack?.()
    await flushPromises()

    expect(handled).toBe(true)
    expect(router.currentRoute.value.name).toBe('onboarding')
    expect(wrapper.find('.step-label').text()).toBe('Step 2 of 5')
  })

  it('walks all 7 guided tour stops across screens, supports Skip tour, and replays from More → App guide', async () => {
    const { wrapper } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep3(wrapper)
    await wrapper.find('.btn-secondary').trigger('click')
    await flushPromises()
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('budget'))

    await wrapper.find('.tour-offer-start').trigger('click')
    await flushPromises()

    const expectedStops: Array<{ index: number; route: string; tourId: string }> = [
      { index: 1, route: '/', tourId: 'month' },
      { index: 2, route: '/', tourId: 'donut' },
      { index: 3, route: '/', tourId: 'wallets' },
      { index: 4, route: '/', tourId: 'hub' },
      { index: 5, route: '/savings', tourId: 'savings-hero' },
      { index: 6, route: '/stats', tourId: 'stats-bars' },
      { index: 7, route: '/more', tourId: 'more-replay' },
    ]

    for (let i = 0; i < expectedStops.length; i += 1) {
      const stop = expectedStops[i]!
      await vi.waitFor(() => {
        expect(router.currentRoute.value.path).toBe(stop.route)
        expect(wrapper.find('.coach-kicker').text()).toContain(`Guide ${stop.index} of 7`)
        expect(document.querySelector(`[data-tour-id="${stop.tourId}"]`)).not.toBeNull()
      })
      if (stop.tourId === 'hub') {
        expect(wrapper.find('.coach-body').text()).toContain('Fare Discount')
      }
      const nextBtn = wrapper.find('.coach-next')
      expect(nextBtn.text()).toBe(i === expectedStops.length - 1 ? 'Done' : 'Next')
      await nextBtn.trigger('click')
      await flushPromises()
    }

    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
    expect(wrapper.find('.tour-overlay').exists()).toBe(false)
    expect(localStorage.getItem('mapera.tour.v1')).toBe('done')
    expect(wrapper.find('.tour-toast').text()).toContain('Tour finished · Replay in More → App guide')

    await router.push('/more')
    await flushPromises()
    await wrapper.find('[data-tour-id="more-replay"]').trigger('click')
    await flushPromises()

    await vi.waitFor(() => {
      expect(wrapper.find('.tour-overlay').exists()).toBe(true)
      expect(router.currentRoute.value.path).toBe('/')
      expect(wrapper.find('.coach-kicker').text()).toContain('Guide 1 of 7')
    })

    await wrapper.find('.coach-skip').trigger('click')
    await flushPromises()
    expect(wrapper.find('.tour-overlay').exists()).toBe(false)
    expect(localStorage.getItem('mapera.tour.v1')).toBe('skipped')
    expect(wrapper.find('.tour-toast').text()).toContain('Guide skipped · Replay in More → App guide')
  })

  it('keeps direct /log launch on /log with starter DB and clean localStorage, while / redirects to /onboarding', async () => {
    dbRef.current = await createSqlJsDriver()
    await seedStarterDefaults(dbRef.current)
    await router.push('/log')
    await router.isReady()
    const pinia = createPinia()
    const wrapper = mount(App, {
      global: { plugins: [pinia, router] },
      attachTo: document.body,
    })
    activePinia = pinia
    activeWrapper = wrapper
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('log')
    expect(wrapper.find('[aria-label="Date"]').exists()).toBe(true)

    await router.push('/')
    await flushPromises()
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'), { timeout: 4000 })
  })

  it('dismisses active tour when navigating externally mid-tour (e.g. browser Back / route push)', async () => {
    const { wrapper, pinia } = await mountFreshApp(seed)
    const onboarding = useOnboardingStore(pinia)
    onboarding.startTour()
    await flushPromises()

    for (let i = 0; i < 4; i += 1) {
      await wrapper.find('.coach-next').trigger('click')
      await flushPromises()
    }
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/savings')
      expect(wrapper.find('.coach-kicker').text()).toContain('Guide 5 of 7')
    })

    await router.push('/')
    await flushPromises()
    expect(onboarding.tourActive).toBe(false)
    expect(onboarding.tourStatus).toBe('skipped')
    expect(localStorage.getItem('mapera.tour.v1')).toBe('skipped')
  })

  it('cancels pending rAF callbacks when unmounted mid-tour route transition', async () => {
    const localRouter = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div data-tour-id="hub"></div>' } },
        {
          path: '/savings',
          component: async () => {
            await new Promise((resolve) => setTimeout(resolve, 15))
            return { template: '<div data-tour-id="savings-hero"></div>' }
          },
        },
        { path: '/stats', component: { template: '<div data-tour-id="stats-bars"></div>' } },
        { path: '/more', component: { template: '<div data-tour-id="more-replay"></div>' } },
      ],
    })
    await localRouter.push('/')
    await localRouter.isReady()

    const pinia = createPinia()
    const onboarding = useOnboardingStore(pinia)
    const Host = defineComponent({
      components: { GuidedTourOverlay },
      template: '<router-view /><GuidedTourOverlay />',
    })
    const wrapper = mount(Host, {
      global: { plugins: [pinia, localRouter] },
      attachTo: document.body,
    })

    const pendingRafs = new Map<number, FrameRequestCallback>()
    let nextRafId = 1
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextRafId++
      pendingRafs.set(id, cb)
      return id
    })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      pendingRafs.delete(id)
    })

    try {
      onboarding.startTour()
      onboarding.tourStop = 3
      await flushPromises()
      expect(pendingRafs.size).toBeGreaterThan(0)

      onboarding.nextTourStop()
      await nextTick()
      rafSpy.mockClear()

      wrapper.unmount()
      expect(pendingRafs.size).toBe(0)
      expect(cancelSpy).toHaveBeenCalled()

      await new Promise((resolve) => setTimeout(resolve, 25))
      await flushPromises()
      await nextTick()
      expect(rafSpy).not.toHaveBeenCalled()
    } finally {
      rafSpy.mockRestore()
      cancelSpy.mockRestore()
      onboarding.reset()
    }
  })

  it('moves focus into .tour-coach and traps Tab / Shift+Tab within tour controls', async () => {
    const { wrapper, pinia } = await mountFreshApp(seed)
    const onboarding = useOnboardingStore(pinia)
    onboarding.startTour()
    await flushPromises()

    await vi.waitFor(() => expect(wrapper.find('.tour-coach').exists()).toBe(true))
    const coachEl = wrapper.find('.tour-coach').element
    const overlay = wrapper.find('.tour-overlay')
    const skipBtn = wrapper.find('.coach-skip').element
    const nextBtn = wrapper.find('.coach-next').element
    const monthChip = wrapper.find('.month-chip').element

    expect(coachEl.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).toBe(skipBtn)

    await overlay.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(nextBtn)
    expect(document.activeElement).not.toBe(monthChip)
    expect(coachEl.contains(document.activeElement)).toBe(true)

    await overlay.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(skipBtn)
    expect(coachEl.contains(document.activeElement)).toBe(true)

    await overlay.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(nextBtn)
    expect(document.activeElement).not.toBe(monthChip)
    expect(coachEl.contains(document.activeElement)).toBe(true)
  })
})
