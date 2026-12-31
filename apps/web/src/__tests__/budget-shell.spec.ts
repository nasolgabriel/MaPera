import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createSqlJsDriver } from '../db/drivers/sqljsDriver'
import { seed, seedStarterDefaults } from '../db/seed'
import { createAccountsRepo } from '../db/repositories/accountsRepo'
import { createGoalsRepo } from '../db/repositories/goalsRepo'
import { createInvestmentValuesRepo } from '../db/repositories/investmentValuesRepo'
import { createRecurringRepo } from '../db/repositories/recurringRepo'
import { createSavedItemsRepo } from '../db/repositories/savedItemsRepo'
import { createDiscountLogsRepo } from '../db/repositories/discountLogsRepo'
import { createBudgetsRepo } from '../db/repositories/budgetsRepo'
import { createSweepsRepo } from '../db/repositories/sweepsRepo'
import { createTransactionsRepo } from '../db/repositories/transactionsRepo'
import App from '../App.vue'
import { router } from '../router'
import { SEED_TODAY, pinSeedClock } from '../test/seedClock'
import { findRewardPreset } from '../data/cardRewardPresets'
import { serializeRewardConfig } from '../domain/rewards'
import creditCardScreenRaw from '../screens/CreditCardScreen.vue?raw'
import { dbRef } from './helpers/appHarness'

vi.mock('../db', async () => (await import('./helpers/appHarness')).dbMock)

describe('app shell', () => {
  pinSeedClock()

  it('mounts and renders the Budget home route', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    router.push('/')
    await router.isReady()

    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
    })
    expect(wrapper.text()).toContain('Activity')
    expect(wrapper.text()).toContain('this month')
    expect(wrapper.find('.month-label').exists()).toBe(true)
  })

  it('opens the A1b month banner from the month chip (E2)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
    })
    await router.push('/')
    await flushPromises()

    const chip = wrapper.find('.month-chip')
    expect(chip.attributes('aria-expanded')).toBe('false')
    await chip.trigger('click')
    expect(chip.attributes('aria-expanded')).toBe('true')
    await vi.waitFor(() => expect(wrapper.findAll('.banner .cell')).toHaveLength(31))
    expect(wrapper.findAll('.banner .blank')).toHaveLength(4)
  })

  it('keeps the month banner open when clicking previous/next month arrows and updates selection on drag', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
    })
    await router.push('/')
    await flushPromises()

    const chip = wrapper.find('.month-chip')
    const initialMonth = chip.text()
    await chip.trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('.banner .cell').length).toBeGreaterThan(0))

    const nextArrow = wrapper.find('[aria-label="Next month"]')
    await nextArrow.trigger('pointerdown')
    await nextArrow.trigger('click')
    await flushPromises()

    expect(chip.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.banner').exists()).toBe(true)
    expect(chip.text()).not.toBe(initialMonth)

    const prevArrow = wrapper.find('[aria-label="Previous month"]')
    await prevArrow.trigger('pointerdown')
    await prevArrow.trigger('click')
    await flushPromises()

    expect(chip.attributes('aria-expanded')).toBe('true')
    expect(chip.text()).toBe(initialMonth)

    const cells = wrapper.findAll('.banner .cell')
    const first = cells[0]!
    const second = cells[1]!
    const hadElementFromPoint = typeof document.elementFromPoint === 'function'
    const originalElementFromPoint = document.elementFromPoint
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      writable: true,
      value: () => second.element,
    })
    try {
      const grid = wrapper.find('.banner .grid')
      await first.trigger('pointerdown', { pointerId: 1 })
      grid.element.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 50, clientY: 20 }))
      await grid.trigger('pointerup', { pointerId: 1 })
      await flushPromises()

      expect(wrapper.find('.banner').exists()).toBe(true)
      expect(second.classes()).toContain('selected')
    } finally {
      if (!hadElementFromPoint) {
        Reflect.deleteProperty(document, 'elementFromPoint')
      } else {
        Object.defineProperty(document, 'elementFromPoint', {
          configurable: true,
          writable: true,
          value: originalElementFromPoint,
        })
      }
    }

    // Day -> Month -> Year drill-down -> pick year -> pick month -> Today
    await wrapper.find('[aria-label="Choose month and year"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Choose year"]').exists()).toBe(true)

    await wrapper.find('[aria-label="Choose year"]').trigger('click')
    await flushPromises()
    const year2025 = wrapper.findAll('.picker-tile').find((b) => b.text().trim() === '2025')
    expect(year2025).toBeDefined()
    await year2025!.trigger('click')
    await flushPromises()

    const marTile = wrapper.findAll('.picker-tile').find((b) => b.text().trim() === 'Mar')
    expect(marTile).toBeDefined()
    await marTile!.trigger('click')
    await flushPromises()

    expect(wrapper.find('.banner').exists()).toBe(true)
    expect(wrapper.find('.month-year').text()).toBe('2025')
    expect(wrapper.find('.month-label').text()).toContain('March')

    await wrapper.find('.today-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.month-year').text()).toBe(SEED_TODAY.slice(0, 4))
  })

  it('has routes for all screens', () => {
    const names = router.getRoutes().map((r) => r.name)
    expect(names).toEqual(
      expect.arrayContaining([
        'budget', 'savings', 'stats', 'more', 'log', 'lock', 'caps', 'card', 'items', 'accounts', 'discounts', 'growth', 'backup',
      ]),
    )
  })

  it('mounts the caps screen (B4)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
    })
    await router.push('/caps')
    await flushPromises()
    expect(wrapper.text()).toContain('Budgets ·')
  })

  it('mounts the savings screen with hero + a goal ring (B5)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createGoalsRepo(dbRef.current).create({
      id: 'goal-laptop', name: 'Laptop fund', target_amount: 3000000,
      deadline: null, account_id: 'acc-bank', saved_amount: 1140000,
    })
    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
    })
    await router.push('/savings')
    await flushPromises()
    expect(wrapper.text()).toContain('total saved')
    expect(wrapper.text()).toContain('Laptop fund')
    expect(wrapper.find('.ring').exists()).toBe(true)
    expect(wrapper.text()).toContain('+ New goal')
  })

  it('renders investment returns + a log-value control on the savings screen (B8)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-mp2', name: 'MP2 Pag-IBIG', type: 'investment', starting_balance: 1200000, essence_color: '#7A3FD0',
      archived: false, credit_limit: null, statement_day: null, due_day: null, points_rate: null,
    })
    await createInvestmentValuesRepo(dbRef.current).create({ id: 'iv-07', account_id: 'acc-mp2', month: '2026-07', value: 1320000 })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/savings')
    await flushPromises()

    expect(wrapper.text()).toContain('MP2 Pag-IBIG')
    const invest = wrapper.find('.invest')
    expect(invest.exists()).toBe(true)
    expect(invest.text()).toContain('market')
    const logBtn = wrapper.find('.log-value')
    expect(logBtn.exists()).toBe(true)
    expect(logBtn.text()).toContain('update value')
  })

  it('renders the credit-card health screen with the three §7.8 checks (B9)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-rcbc', name: 'RCBC Flex', type: 'credit_card', starting_balance: 0, essence_color: '#B3282D',
      archived: false, credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    })
    const txns = createTransactionsRepo(dbRef.current)
    const row = (id: string, amount: number, date: string) => ({
      id, amount, kind: 'expense' as const, account_id: 'acc-rcbc', to_account_id: null,
      category_id: null, date, note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    })
    await txns.create(row('txn-card-jun-1', 489000, '2026-06-10'))
    await txns.create(row('txn-card-jun-2', 120000, '2026-06-24'))
    await txns.create(row('txn-card-jul-1', 420000, '2026-07-08'))
    await txns.create({
      id: 'txn-card-pay', amount: 489000, kind: 'transfer', account_id: 'acc-cash', to_account_id: 'acc-rcbc',
      category_id: null, date: '2026-07-05', note: 'June statement',
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/card')
    await flushPromises()

    const panel = wrapper.find('.card-health')
    expect(panel.exists()).toBe(true)
    expect(panel.text()).toContain('RCBC Flex')
    expect(wrapper.find('.total-strip').text()).toContain('5,400')
    expect(panel.text()).toContain('18%')
    expect(panel.text()).toContain('21%')
    expect(panel.text()).toContain('168 pts')
    expect(panel.text()).toContain('Jun statement')
    expect(panel.text()).toContain('Cleared ✓')
    expect(panel.text()).toContain('CARD HEALTHY')
    expect(panel.find('.pay-cta').text()).toContain('Pay RCBC Flex')
    expect(panel.classes()).not.toContain('unhealthy')
  })

  it('opens card health from the Budget-home card chip, tinted when a check is red (B9)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-rcbc', name: 'RCBC Flex', type: 'credit_card', starting_balance: 0, essence_color: '#B3282D',
      archived: false, credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    })
    await createTransactionsRepo(dbRef.current).create({
      id: 'txn-card-jun-1', amount: 489000, kind: 'expense', account_id: 'acc-rcbc', to_account_id: null,
      category_id: null, date: '2026-06-10', note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/')
    await flushPromises()

    const chip = wrapper.find('[aria-label="RCBC Flex card health"]')
    expect(chip.exists()).toBe(true)
    expect(chip.classes()).toContain('alert')

    await chip.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('card')
    expect(wrapper.text()).toContain('OVERDUE')
    expect(wrapper.text()).toContain('Overdue · ₱4,890 left')
  })

  it('renders Crisp Jewel-Toned Tactile Sheen tiles, dynamic PH rewards, overpaid IN CREDIT 0% clamp, and Pay CTA query prefill (R3)', async () => {
    expect(creditCardScreenRaw).not.toMatch(/\.sheen-tile:not\(\.selected\)[^}]*opacity\s*:/)

    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const accountsRepo = createAccountsRepo(dbRef.current)
    const txnsRepo = createTransactionsRepo(dbRef.current)

    await accountsRepo.create({
      id: 'acc-maya-cc',
      name: 'Maya Black',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#1C222D',
      archived: false,
      credit_limit: 5000000,
      statement_day: 25,
      due_day: 20, // pending on SEED_TODAY (2026-07-14)
      points_rate: 4000,
      sheen_color: '#FFE08A',
      reward_config: serializeRewardConfig(findRewardPreset('maya-black')!.config),
    })
    await accountsRepo.create({
      id: 'acc-mari-cc',
      name: 'MariBank Credit',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#0E7490',
      archived: false,
      credit_limit: 3000000,
      statement_day: 15,
      due_day: 5,
      points_rate: null,
      sheen_color: '#BAE6FD',
      reward_config: serializeRewardConfig(findRewardPreset('maribank-credit')!.config),
    })

    // Maya Black: June unpaid statement ₱4,000 + July spend ₱4,000 (20% of ₱20k income) = 100 Maya Miles
    await txnsRepo.create({
      id: 'txn-maya-jun',
      amount: 400000,
      kind: 'expense',
      account_id: 'acc-maya-cc',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-06-10',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })
    await txnsRepo.create({
      id: 'txn-maya-jul',
      amount: 400000,
      kind: 'expense',
      account_id: 'acc-maya-cc',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-07-10',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })

    // MariBank Credit: overpaid (owed = -₱1,000) + July Food spend ₱2,000 -> ₱20.00 cashback
    await txnsRepo.create({
      id: 'txn-mari-jul',
      amount: 200000,
      kind: 'expense',
      account_id: 'acc-mari-cc',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-07-08',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })
    await txnsRepo.create({
      id: 'txn-mari-overpay',
      amount: 300000,
      kind: 'transfer',
      account_id: 'acc-cash',
      to_account_id: 'acc-mari-cc',
      category_id: null,
      date: '2026-07-09',
      note: 'Advance payment',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/card')
    await flushPromises()

    expect(wrapper.find('.total-strip').text()).toContain('Total owed · 2 cards')
    const tiles = wrapper.findAll('.sheen-tile')
    expect(tiles).toHaveLength(2)
    expect(wrapper.find('.tiles-wrap').classes()).toContain('tiles-pair')

    for (const tile of tiles) {
      const style = tile.attributes('style') ?? ''
      expect(style).not.toContain('opacity:')
      expect(tile.text()).not.toContain('••••')
      expect(tile.find('svg').exists()).toBe(false)
    }

    // Selected tile 0 (MariBank Credit comes first alphabetically) -> switch explicitly by name
    const mayaTile = tiles.find((t) => t.text().includes('Maya Black'))!
    const mariTile = tiles.find((t) => t.text().includes('MariBank Credit'))!
    expect(mariTile.text()).toContain('In credit')
    await mayaTile.trigger('click')
    await flushPromises()

    expect(mayaTile.classes()).toContain('selected')
    expect(mayaTile.attributes('aria-pressed')).toBe('true')
    let panel = wrapper.find('.card-health')
    expect(panel.text()).toContain('Maya Black')
    expect(panel.text()).toContain('DUE JUL 20')
    expect(panel.text()).toContain('100 Maya Miles')
    expect(panel.classes()).not.toContain('unhealthy')

    // Click Pay Maya Black -> /log?kind=saving&to=acc-maya-cc&amount=400000
    await panel.find('.pay-cta').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/log'))
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({
      kind: 'saving',
      to: 'acc-maya-cc',
      amount: '400000',
    })

    // Go back to /card and select overpaid MariBank Credit -> IN CREDIT, 0% limit used, No balance due, Pay omits amount
    await router.push('/card')
    await flushPromises()
    const mariTile2 = wrapper.findAll('.sheen-tile').find((t) => t.text().includes('MariBank Credit'))!
    expect(mariTile2.text()).toContain('In credit')
    await mariTile2.trigger('click')
    await flushPromises()

    panel = wrapper.find('.card-health')
    expect(panel.text()).toContain('IN CREDIT')
    expect(panel.text()).toContain('0%')
    expect(panel.text()).toContain('Cleared ✓')
    expect(panel.text()).toContain('₱20.00 cashback')

    await panel.find('.pay-cta').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/log'))
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({
      kind: 'saving',
      to: 'acc-mari-cc',
    })
    wrapper.unmount()
  })

  it('Onboarding Step 2 renders 12 essence swatches and initializes sheen_color: null and reward_config: null without touching existing credit cards (R2/R3)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seedStarterDefaults(dbRef.current)
    const accountsRepo = createAccountsRepo(dbRef.current)
    const existingReward = serializeRewardConfig(findRewardPreset('maya-black')!.config)
    await accountsRepo.create({
      id: 'acc-existing-cc',
      name: 'Existing Maya Card',
      type: 'credit_card',
      starting_balance: -250000,
      essence_color: '#1C222D',
      archived: false,
      credit_limit: 5000000,
      statement_day: 15,
      due_day: 5,
      points_rate: 4000,
      sheen_color: '#FFE08A',
      reward_config: existingReward,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    try {
      await router.push('/onboarding')
      await flushPromises()

      await wrapper.find('.btn-primary').trigger('click')
      await flushPromises()
      expect(wrapper.find('.step-label').text()).toBe('Step 2 of 5')

      await wrapper.find('.custom-trigger').trigger('click')
      await flushPromises()
      expect(wrapper.findAll('.custom-composer .swatch')).toHaveLength(12)

      await wrapper.find('input[aria-label="Custom wallet name"]').setValue('GoTyme')
      await wrapper.find('.composer-add').trigger('click')
      await flushPromises()

      await wrapper.find('.btn-primary').trigger('click')
      await flushPromises()

      const rows = await accountsRepo.list()
      const cash = rows.find((a) => a.id === 'acc-cash')!
      const gotyme = rows.find((a) => a.name === 'GoTyme')!
      const existingCard = rows.find((a) => a.id === 'acc-existing-cc')!

      expect(cash.sheen_color).toBeNull()
      expect(cash.reward_config).toBeNull()
      expect(gotyme.sheen_color).toBeNull()
      expect(gotyme.reward_config).toBeNull()
      expect(existingCard).toMatchObject({
        starting_balance: -250000,
        sheen_color: '#FFE08A',
        reward_config: existingReward,
      })
    } finally {
      wrapper.unmount()
      localStorage.clear()
    }
  })

  it('renders the monthly dues card and opens the breakdown sheet (B6)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const rec = createRecurringRepo(dbRef.current)
    const tmpl = (o: Record<string, unknown>) =>
      JSON.stringify({ to_account_id: null, category_id: null, note: null, total_payments: null, interval_months: null, ...o })
    await rec.create({ id: 'rec-netflix', template: tmpl({ amount: 54900, kind: 'expense', account_id: 'acc-bank', note: 'Netflix' }), kind: 'subscription', frequency: 'monthly', next_due: '2026-07-15', auto_post: false, remaining_payments: null })
    await rec.create({ id: 'rec-spotify', template: tmpl({ amount: 14900, kind: 'expense', account_id: 'acc-bank', note: 'Spotify' }), kind: 'subscription', frequency: 'monthly', next_due: '2026-07-20', auto_post: false, remaining_payments: null })
    await rec.create({ id: 'rec-loan', template: tmpl({ amount: 230000, kind: 'expense', account_id: 'acc-bank', note: 'Gadget loan', total_payments: 24 }), kind: 'loan', frequency: 'monthly', next_due: '2026-07-30', auto_post: false, remaining_payments: 10 })
    await rec.create({ id: 'rec-google', template: tmpl({ amount: 97900, kind: 'expense', account_id: 'acc-bank', note: 'Google One', interval_months: 12 }), kind: 'bill', frequency: 'custom', next_due: '2026-08-10', auto_post: false, remaining_payments: null })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/')
    await flushPromises()

    const card = wrapper.find('.dues-card')
    expect(card.exists()).toBe(true)
    expect(card.text()).toContain('Dues this month')
    expect(card.text()).toContain('2,998')
    expect(card.text()).toContain('0 of 3 paid')

    await card.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[aria-label="Monthly dues"]').exists()).toBe(true))
    const sheet = wrapper.find('[aria-label="Monthly dues"]')
    expect(sheet.text()).toContain('14 of 24')
    expect(sheet.text()).toContain('Google One lands in August')
  })

  it('renders the statistics tabs and charts, and switches tab (B7)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/stats')
    await flushPromises()

    expect(wrapper.text()).toContain('Statistics')
    expect(wrapper.find('.line-chart').exists()).toBe(true)
    expect(wrapper.text()).toContain('Total saved')
    expect(wrapper.text()).toContain('Savings rate')

    const linePlot = wrapper.find('.line-chart .plot')
    expect(linePlot.attributes('role')).toBe('slider')
    await linePlot.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.find('.line-chart .tooltip').exists()).toBe(true)
    expect(wrapper.find('.line-chart .tooltip').text()).toContain('2026')

    const netTab = wrapper.findAll('.tab').find((b) => b.text() === 'Net')!
    await netTab.trigger('click')
    expect(wrapper.text()).toContain('Free cash flow')
    expect(wrapper.find('.month-bars').exists()).toBe(true)
  })

  it('suggests a saved item while typing, autofills it, and counts the use (B10)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    await wrapper.find('.note').setValue('Lig')
    await flushPromises()
    const suggestions = wrapper.findAll('.suggestion')
    expect(suggestions).toHaveLength(2)
    expect(suggestions[0]!.text()).toContain('Ligo Sardines')
    expect(suggestions[0]!.text()).toContain('used 23×')
    expect(suggestions[1]!.text()).toContain('Ligaya Bakery pandesal')

    await suggestions[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.find('.amount-display').text()).toContain('26.00')
    expect(wrapper.findAll('.suggestion')).toHaveLength(0)
    expect((wrapper.find('.note').element as HTMLInputElement).value).toBe('Ligo Sardines')

    await wrapper.find('.save').trigger('click')
    await flushPromises()
    const item = await createSavedItemsRepo(dbRef.current).getById('si-sardines')
    expect(item).toMatchObject({ use_count: 24, last_price: 2600, last_used_at: '2026-07-14' })
    const logged = (await createTransactionsRepo(dbRef.current).list()).find((t) => t.note === 'Ligo Sardines')
    expect(logged!.saved_item_id).toBe('si-sardines')
    expect(logged!.category_id).toBe('cat-food')
  })

  it('saves a fresh log as a library item when the toggle is on (B10)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    await wrapper.find('.note').setValue('Kopiko 3-in-1')
    await flushPromises()
    expect(wrapper.findAll('.suggestion')).toHaveLength(0)
    await wrapper.findAll('.key').find((k) => k.text() === '9')!.trigger('click')
    await wrapper.find('.as-item-box').setValue(true)
    await wrapper.find('.save').trigger('click')
    await flushPromises()

    const items = await createSavedItemsRepo(dbRef.current).list()
    const created = items.find((i) => i.name === 'Kopiko 3-in-1')!
    expect(created).toMatchObject({ usual_price: 900, use_count: 1, last_price: 900 })
  })

  it('supports whole-peso and optional decimal centavo entry on LogSheet', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    const tap = async (label: string) => {
      await wrapper.findAll('.key').find((k) => k.text() === label)!.trigger('click')
    }
    await tap('1')
    await tap('5')
    await tap('0')
    expect(wrapper.find('.amount-display').text()).toContain('150.00')

    await tap('.')
    await tap('2')
    await tap('5')
    expect(wrapper.find('.amount-display').text()).toContain('150.25')
  })

  it('hides the number pad while typing in the LogSheet note input and restores it on blur/enter/tap amount', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    expect(wrapper.find('.keypad').exists()).toBe(true)
    const noteInput = wrapper.find('input.note')

    await noteInput.trigger('focus')
    expect(wrapper.find('.keypad').exists()).toBe(false)
    expect(wrapper.find('.amount-display .cursor').exists()).toBe(false)
    expect(wrapper.find('button.save').exists()).toBe(true)

    await noteInput.trigger('blur')
    expect(wrapper.find('.keypad').exists()).toBe(true)
    expect(wrapper.find('.amount-display .cursor').exists()).toBe(true)

    await noteInput.trigger('focus')
    expect(wrapper.find('.keypad').exists()).toBe(false)
    await noteInput.trigger('keydown.enter')
    expect(wrapper.find('.keypad').exists()).toBe(true)

    await noteInput.trigger('focus')
    expect(wrapper.find('.keypad').exists()).toBe(false)
    await wrapper.find('.amount-display').trigger('click')
    expect(wrapper.find('.keypad').exists()).toBe(true)
  })

  it('mounts the saved-items library from More (B10)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/more')
    await flushPromises()
    expect(wrapper.text()).toContain('Saved items')

    await router.push('/items')
    await flushPromises()
    expect(wrapper.findAll('.item')).toHaveLength(3)
    expect(wrapper.text()).toContain('Ligo Sardines')
    expect(wrapper.text()).toContain('155g easy-open')
    expect(wrapper.text()).toContain('used 23×')

    await wrapper.findAll('.item')[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.find('.sheet[aria-label="Edit saved item"]').exists()).toBe(true)
  })

  it('discounts a fare, logs it, and counts the yearly saving (B11)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/more')
    await flushPromises()
    expect(wrapper.text()).toContain('Fare discounts')

    await router.push('/discounts')
    await flushPromises()
    expect(wrapper.findAll('.role')).toHaveLength(3)
    expect(wrapper.findAll('.mode')).toHaveLength(2)

    await wrapper.find('.base-input').setValue('15')
    await flushPromises()
    const card = wrapper.find('.result')
    expect(card.find('.rule-line').text()).toBe('student fare · 20% off · rounds to ₱0.25')
    expect(card.find('.discounted').text()).toContain('12.00')
    expect(card.find('.kept').text()).toContain('3.00')

    await wrapper.find('.log-btn').trigger('click')
    await flushPromises()

    const logged = (await createTransactionsRepo(dbRef.current).list()).find(
      (t) => t.discount_rule_id === 'fare-jeepney-student',
    )
    expect(logged!.amount).toBe(1200)
    expect(logged!.kind).toBe('expense')
    const logs = await createDiscountLogsRepo(dbRef.current).list()
    expect(logs[0]!.base_amount).toBe(1500)
    expect(wrapper.find('.yearly').text()).toBe('You saved ₱ 3 with discounts this year')
  })

  it('switches role and mode to a different rule (B11)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/discounts')
    await flushPromises()

    await wrapper.findAll('.role').find((b) => b.text() === 'Senior')!.trigger('click')
    await wrapper.findAll('.mode').find((b) => b.text() === 'Bus / Train')!.trigger('click')
    await wrapper.find('.base-input').setValue('13')
    await flushPromises()

    expect(wrapper.find('.rule-line').text()).toContain('senior fare')
    expect(wrapper.find('.discounted').text()).toContain('10.50')
    expect(wrapper.find('.kept').text()).toContain('2.50')
  })

  it('opens Growth from the Savings hero and shows streak, level, milestones (B12)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    for (const [id, date] of [['c-w28', '2026-07-07'], ['c-w29', '2026-07-13']] as const) {
      await createTransactionsRepo(dbRef.current).create({
        id, amount: 100000, kind: 'transfer', account_id: 'acc-cash', to_account_id: 'acc-bank',
        category_id: null, date, note: null,
        discount_rule_id: null, recurring_id: null, saved_item_id: null,
      })
    }
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/savings')
    await flushPromises()

    expect(wrapper.text()).toContain('2-week streak')
    await wrapper.find('.hero-growth').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('growth'))
    await flushPromises()

    expect(wrapper.text()).toContain('Saving streak')
    expect(wrapper.text()).toContain('2 weeks')
    expect(wrapper.findAll('.bars .bar')).toHaveLength(2)
    expect(wrapper.text()).toContain('A week counts when you add to savings')
    expect(wrapper.text()).toContain('Milestones')
  })

  it('sweeps last month’s leftover into savings and marks the week ×2 (B12)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createBudgetsRepo(dbRef.current).create({
      id: 'bud-food-jun', category_id: 'cat-food', month: '2026-06', cap_amount: 1000000,
    })
    await createTransactionsRepo(dbRef.current).create({
      id: 'txn-jun-food', amount: 880000, kind: 'expense', account_id: 'acc-bank', to_account_id: null,
      category_id: 'cat-food', date: '2026-06-10', note: null,
      discount_rule_id: null, recurring_id: null, saved_item_id: null,
    })
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/growth')
    await flushPromises()

    expect(wrapper.text()).toContain('June ended ₱1,200 under budget.')
    await wrapper.find('.sweep-btn').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('counts ×2 toward your streak')

    await wrapper.find('.sweep').trigger('click')
    await flushPromises()

    expect(await createSweepsRepo(dbRef.current).list()).toMatchObject([{ month: '2026-06' }])
    expect(wrapper.find('.sweep-card').exists()).toBe(false)
    expect(wrapper.text()).toContain('2 weeks')
    expect(wrapper.find('.bar.swept').exists()).toBe(true)
  })
})

describe('sub-screen back arrow (E4)', () => {
  pinSeedClock()

  const CASES: Array<[string, string, string]> = [
    ['/caps', 'Back to Budget', 'budget'],
    ['/card', 'Back to Budget', 'budget'],
    ['/growth', 'Back to Savings', 'savings'],
    ['/items', 'Back to More', 'more'],
    ['/accounts', 'Back to More', 'more'],
    ['/discounts', 'Back to More', 'more'],
    ['/lock', 'Back to More', 'more'],
    ['/backup', 'Back to More', 'more'],
  ]

  it.each(CASES)('%s returns to its parent section', async (from, label, parent) => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push(from)
    await flushPromises()

    const back = wrapper.find(`[aria-label="${label}"]`)
    expect(back.exists()).toBe(true)
    expect(back.find('svg').attributes('aria-hidden')).toBe('true')

    await back.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe(parent))
  })

  it('leaves the four hub destinations alone', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    for (const path of ['/', '/savings', '/stats', '/more']) {
      await router.push(path)
      await flushPromises()
      expect(wrapper.find('.screen-head .back').exists()).toBe(false)
    }
  })
})

describe('fresh-install empty states (C4)', () => {
  pinSeedClock()

  afterEach(() => {
    localStorage.clear()
  })

  it('mounts every route cleanly on starter defaults with zero NaN/undefined errors', async () => {
    dbRef.current = await createSqlJsDriver()
    await seedStarterDefaults(dbRef.current)
    localStorage.setItem('mapera.onboarding.v1', 'done')
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })

    try {
      const routes = [
        '/', '/savings', '/growth', '/stats', '/more',
        '/caps', '/card', '/items', '/accounts', '/discounts', '/lock', '/backup', '/log',
      ]
      for (const path of routes) {
        await router.push(path)
        await flushPromises()
        const text = wrapper.text()
        expect(text).not.toContain('NaN')
        expect(text).not.toContain('Infinity')
        expect(text).not.toContain('undefined')
        expect(text).not.toContain('[object Object]')
      }

      await router.push('/')
      await flushPromises()
      expect(wrapper.text()).toContain('Cash')
      expect(wrapper.text()).toContain('no caps set')
    } finally {
      wrapper.unmount()
      localStorage.clear()
    }
  })
})

describe('HubButton hold & navigation hub (M5)', () => {
  pinSeedClock()

  async function mountBudget() {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/')
    await flushPromises()
    return wrapper
  }

  async function withFakeHoldTimers(
    wrapper: ReturnType<typeof mount>,
    run: () => Promise<void>,
  ): Promise<void> {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(`${SEED_TODAY}T09:00:00`))
    const hadElementFromPoint = typeof document.elementFromPoint === 'function'
    const originalElementFromPoint = document.elementFromPoint
    if (!hadElementFromPoint) {
      Object.defineProperty(document, 'elementFromPoint', {
        configurable: true,
        writable: true,
        value: () => null,
      })
    }
    try {
      await run()
    } finally {
      wrapper.unmount()
      vi.clearAllTimers()
      vi.useRealTimers()
      if (!hadElementFromPoint) {
        Reflect.deleteProperty(document, 'elementFromPoint')
      } else {
        Object.defineProperty(document, 'elementFromPoint', {
          configurable: true,
          writable: true,
          value: originalElementFromPoint,
        })
      }
    }
  }

  it('charges .pressing + ring on pointerdown and navigates to /log on early pointerup', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      const hub = wrapper.find('.hub')
      const dockCenter = wrapper.find('.dock-center')
      expect(dockCenter.find('.hub-ring').exists()).toBe(true)
      expect(dockCenter.find('.hub-ring-fill').exists()).toBe(true)
      expect(hub.classes()).not.toContain('pressing')

      await hub.trigger('pointerdown', { pointerId: 1 })
      expect(hub.classes()).toContain('pressing')
      expect(hub.classes()).not.toContain('open')

      vi.advanceTimersByTime(200)
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      expect(hub.classes()).toContain('pressing')

      await hub.trigger('pointerup', { pointerId: 1 })
      await flushPromises()
      expect(hub.classes()).not.toContain('pressing')
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('log'))
    })
  })

  it('clears .pressing on early pointercancel without opening hub or leaving route', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      const hub = wrapper.find('.hub')
      await hub.trigger('pointerdown', { pointerId: 1 })
      expect(hub.classes()).toContain('pressing')

      vi.advanceTimersByTime(150)
      await flushPromises()

      await hub.trigger('pointercancel', { pointerId: 1 })
      await flushPromises()
      expect(hub.classes()).not.toContain('pressing')

      vi.advanceTimersByTime(300)
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      expect(hub.classes()).not.toContain('open')
      expect(router.currentRoute.value.name).toBe('budget')
    })
  })

  it('opens 3-group 12-tile hub via Menu tap, morphs .hub to .open, and closes on Escape / dismiss / .hub.open tap', async () => {
    const wrapper = await mountBudget()
    const hub = wrapper.find('.hub')
    const menuBtn = wrapper.find('[data-dock-menu]')

    expect(menuBtn.exists()).toBe(true)
    await menuBtn.trigger('click')
    await flushPromises()
    const overlay = wrapper.find('.hub-overlay')
    expect(overlay.exists()).toBe(true)
    expect(overlay.findAll('.hub-group')).toHaveLength(3)
    expect(overlay.findAll('.hub-tile')).toHaveLength(12)
    expect(hub.classes()).toContain('open')
    expect(hub.classes()).not.toContain('pressing')
    expect(hub.find('.hub-plus').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('.hub-overlay').exists()).toBe(false)
    expect(hub.classes()).not.toContain('open')

    await menuBtn.trigger('click')
    await flushPromises()
    expect(wrapper.find('.hub-overlay').exists()).toBe(true)
    await wrapper.find('.hub-dismiss').trigger('click')
    await flushPromises()
    expect(wrapper.find('.hub-overlay').exists()).toBe(false)
    expect(hub.classes()).not.toContain('open')

    await menuBtn.trigger('click')
    await flushPromises()
    expect(hub.classes()).toContain('open')
    await hub.trigger('pointerdown', { pointerId: 1 })
    await hub.trigger('pointerup', { pointerId: 1 })
    await flushPromises()
    expect(wrapper.find('.hub-overlay').exists()).toBe(false)
    expect(hub.classes()).not.toContain('open')
    expect(router.currentRoute.value.name).toBe('budget')
  })

  it('clears armed hold timer and pressing state when hub becomes hidden mid-hold', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      const hadVibrate = typeof navigator.vibrate === 'function'
      const originalVibrate = navigator.vibrate
      const vibrateSpy = vi.fn(() => true)
      Object.defineProperty(navigator, 'vibrate', {
        configurable: true,
        writable: true,
        value: vibrateSpy,
      })
      try {
        const hub = wrapper.find('.hub')
        await hub.trigger('pointerdown', { pointerId: 1 })
        expect(hub.classes()).toContain('pressing')

        vi.advanceTimersByTime(100)
        await flushPromises()

        await router.push('/log')
        await flushPromises()
        expect(wrapper.find('.hub').exists()).toBe(false)

        vi.advanceTimersByTime(300)
        await flushPromises()
        expect(vibrateSpy).not.toHaveBeenCalled()

        await router.push('/')
        await flushPromises()
        const restoredHub = wrapper.find('.hub')
        expect(restoredHub.exists()).toBe(true)
        expect(wrapper.find('.hub-overlay').exists()).toBe(false)
        expect(restoredHub.classes()).not.toContain('open')
        expect(restoredHub.classes()).not.toContain('pressing')
      } finally {
        if (!hadVibrate) {
          Reflect.deleteProperty(navigator, 'vibrate')
        } else {
          Object.defineProperty(navigator, 'vibrate', {
            configurable: true,
            writable: true,
            value: originalVibrate,
          })
        }
      }
    })
  })

  it('opens Fare Discount by default on 350ms hold and switches tabs via 1-tap A1 dock', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      await wrapper.find('[data-dock-route="savings"]').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('savings')

      await wrapper.find('[data-dock-route="budget"]').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('budget')

      const hub = wrapper.find('.hub')
      await hub.trigger('pointerdown', { pointerId: 1 })
      vi.advanceTimersByTime(350)
      await flushPromises()
      await hub.trigger('pointerup', { pointerId: 1 })
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('discounts')
      expect(wrapper.find('[aria-label="Close to Home"]').exists()).toBe(true)
    })
  })

  it('closes the open hub on hardware back without leaving the route (BUG-005)', async () => {
    const wrapper = await mountBudget()
    await wrapper.find('[data-dock-menu]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.hub-overlay').exists()).toBe(true)

    const handled = (window as Window & { __maperaHandleBack?: () => boolean }).__maperaHandleBack?.()
    await flushPromises()
    expect(handled).toBe(true)
    expect(wrapper.find('.hub-overlay').exists()).toBe(false)
    expect(wrapper.find('.hub').classes()).not.toContain('open')
    expect(router.currentRoute.value.name).toBe('budget')
  })

  it('hides HubButton while a text input has focus and restores it after blur (BUG-003)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
      attachTo: document.body,
    })
    await router.push('/discounts')
    await flushPromises()
    await withFakeHoldTimers(wrapper, async () => {
      expect(wrapper.find('.hub').exists()).toBe(true)

      const input = wrapper.find('.base-input').element as HTMLInputElement
      input.focus()
      input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      await flushPromises()
      expect(wrapper.find('.hub').exists()).toBe(false)

      input.blur()
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
      vi.advanceTimersByTime(100)
      await flushPromises()
      expect(wrapper.find('.hub').exists()).toBe(true)
    })
  })
})
