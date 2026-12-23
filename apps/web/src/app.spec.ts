import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createSqlJsDriver } from './db/drivers/sqljsDriver'
import { seed, seedStarterDefaults } from './db/seed'
import { createAccountsRepo } from './db/repositories/accountsRepo'
import { createGoalsRepo } from './db/repositories/goalsRepo'
import { createInvestmentValuesRepo } from './db/repositories/investmentValuesRepo'
import { createRecurringRepo } from './db/repositories/recurringRepo'
import { createSavedItemsRepo } from './db/repositories/savedItemsRepo'
import { createDiscountLogsRepo } from './db/repositories/discountLogsRepo'
import { createBudgetsRepo } from './db/repositories/budgetsRepo'
import { createSweepsRepo } from './db/repositories/sweepsRepo'
import { createTransactionsRepo } from './db/repositories/transactionsRepo'
import type { SqlDriver } from './db/driver'
import App from './App.vue'
import { router } from './router'
import { SEED_TODAY, pinSeedClock } from './test/seedClock'
import { useLockStore } from './stores/lock'
import { useThemeStore } from './stores/theme'
import { useLedgerStore } from './stores/ledger'
import { useOnboardingStore } from './stores/onboarding'
import GuidedTourOverlay from './components/GuidedTourOverlay.vue'
import { essenceFor, essenceInk } from './theme/essence'
import budgetScreenRaw from './screens/BudgetScreen.vue?raw'

// Screens call store.load() → getDb() on mount; point it at a fresh in-memory driver
// so the smoke tests never touch the real jeep-sqlite/jsdom path.
const { dbRef, dbKeyRef } = vi.hoisted(() => ({
  dbRef: { current: null as SqlDriver | null },
  dbKeyRef: { current: null as string | null },
}))
vi.mock('./db', () => ({
  getDb: async () => dbRef.current,
  setDbKey: (k: string | null) => {
    dbKeyRef.current = k
  },
  hasDbKey: () => dbKeyRef.current !== null,
  closeDb: async () => undefined,
  encryptDatabase: async () => undefined,
  rekeyDatabase: async () => undefined,
}))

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
    // B3 Budget home: month switcher header + Activity section are always rendered.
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
    // July 2026: 2 leading blanks + 31 day buttons, padded to 35 cells.
    expect(wrapper.findAll('.banner .cell')).toHaveLength(31)
    expect(wrapper.findAll('.banner .blank')).toHaveLength(4)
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
    await flushPromises() // lazy route component import + store.load()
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
    await flushPromises() // lazy route component import + store.load()
    expect(wrapper.text()).toContain('total saved')
    expect(wrapper.text()).toContain('Laptop fund')
    expect(wrapper.find('.ring').exists()).toBe(true) // GoalRing rendered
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
    await flushPromises() // lazy route component import + store.load()

    expect(wrapper.text()).toContain('MP2 Pag-IBIG')
    const invest = wrapper.find('.invest')
    expect(invest.exists()).toBe(true)
    expect(invest.text()).toContain('market') // §8.3 returns strip rendered
    const logBtn = wrapper.find('.log-value')
    expect(logBtn.exists()).toBe(true)
    expect(logBtn.text()).toContain('update value') // a value is already logged
  })

  // Assumes "now" is the seed month (July 2026), like the tests above.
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
    await flushPromises() // lazy route component import + store.load()

    const panel = wrapper.find('.card-health')
    expect(panel.exists()).toBe(true)
    expect(panel.text()).toContain('RCBC Flex')
    expect(panel.text()).toContain('5,400') // owed
    expect(panel.text()).toContain('18%') // utilization of the ₱30,000 limit
    expect(panel.text()).toContain('21%') // card spend vs the ₱20,000 seed income
    expect(panel.text()).toContain('168 pts') // floor(₱4,200 / ₱25)
    expect(panel.text()).toContain('June statement paid in full')
    expect(panel.text()).toContain('CARD HEALTHY')
    expect(panel.classes()).not.toContain('unhealthy')
  })

  it('opens card health from the Budget-home card chip, tinted when a check is red (B9)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-rcbc', name: 'RCBC Flex', type: 'credit_card', starting_balance: 0, essence_color: '#B3282D',
      archived: false, credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    })
    // A June statement left unpaid → paid_in_full is red, so the chip tints (§7.8).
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
    expect(wrapper.text()).toContain('not cleared')
  })

  // Like the month-banner test above, this assumes "now" is the seed month (July 2026).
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
    expect(card.text()).toContain('2,998') // 549 + 149 + 2,300
    expect(card.text()).toContain('0 of 3 paid') // Google One is August

    await card.trigger('click')
    await flushPromises()
    const sheet = wrapper.find('[aria-label="Monthly dues"]')
    expect(sheet.exists()).toBe(true)
    expect(sheet.text()).toContain('14 of 24') // loan progress
    expect(sheet.text()).toContain('Google One lands in August') // next-month diff note
  })

  // Assumes "now" is the seed month (July 2026), like the dues/banner tests above.
  it('renders the statistics tabs and charts, and switches tab (B7)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/stats')
    await flushPromises() // lazy route component import + store.load()

    // Savings tab is first (§6.4): its saved-over-time line + rate card render.
    expect(wrapper.text()).toContain('Statistics')
    expect(wrapper.find('.line-chart').exists()).toBe(true) // savings trend line
    expect(wrapper.text()).toContain('Total saved')
    expect(wrapper.text()).toContain('Savings rate')

    // E3: the savings line is a keyboard slider — Arrow selects a month and shows a tooltip.
    const linePlot = wrapper.find('.line-chart .plot')
    expect(linePlot.attributes('role')).toBe('slider')
    await linePlot.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.find('.line-chart .tooltip').exists()).toBe(true)
    expect(wrapper.find('.line-chart .tooltip').text()).toContain('2026')

    // Segmented tabs switch the panel to the Net (free cash flow) view.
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
    expect(wrapper.find('.yearly').text()).toBe('saved ₱ 3 with discounts this year')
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
    expect(wrapper.text()).toContain('a week counts when you add to savings')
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

describe('essence colors (B13)', () => {
  pinSeedClock()

  const NAVY_LADDER = ['#1E3A6E', '#4B638E', '#8B9CB9', '#D5DBE6']

  function rgb(hex: string): string {
    const n = parseInt(hex.slice(1), 16)
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
  }

  async function mountAt(path: string) {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push(path)
    await flushPromises()
    return wrapper
  }

  it('reaches the accounts screen from More and lists every account with its ladder', async () => {
    const wrapper = await mountAt('/more')
    const row = wrapper.findAll('.row').find((r) => r.text().includes('Accounts'))!
    expect(row.attributes('href')).toContain('/accounts')

    await router.push('/accounts')
    await flushPromises()
    const accounts = wrapper.findAll('.acct')
    expect(accounts).toHaveLength(2)
    expect(wrapper.text()).toContain('Cash')
    expect(wrapper.text()).toContain('BPI')
    const cash = accounts.find((a) => a.text().includes('Cash'))!
    const style = (cash.attributes('style') ?? '').toLowerCase()
    for (const shade of NAVY_LADDER) expect(style).toContain(shade.toLowerCase())
    expect(cash.findAll('.ladder i')).toHaveLength(4)
  })

  it('opens the editor prefilled and shows the derived shades of the pick (E2)', async () => {
    const wrapper = await mountAt('/accounts')
    const cash = wrapper.findAll('.acct').find((a) => a.text().includes('Cash'))!
    await cash.trigger('click')
    await flushPromises()

    const sheet = wrapper.find('[role="dialog"]')
    expect(sheet.attributes('aria-label')).toBe('Edit account')
    expect((sheet.find('input[aria-label="Account name"]').element as HTMLInputElement).value).toBe('Cash')
    expect(sheet.findAll('.swatch')).toHaveLength(6)
    expect(sheet.find('.swatch.picked').attributes('style')).toContain(rgb('#1E3A6E'))

    const shades = sheet.findAll('.shade')
    expect(shades).toHaveLength(4)
    for (let i = 0; i < 4; i += 1) {
      expect(shades[i]!.attributes('style')).toContain(rgb(NAVY_LADDER[i]!))
    }
  })

  it('re-colours an account and the preview follows the new pick', async () => {
    const wrapper = await mountAt('/accounts')
    const cash = wrapper.findAll('.acct').find((a) => a.text().includes('Cash'))!
    await cash.trigger('click')
    await flushPromises()

    const sheet = wrapper.find('[role="dialog"]')
    const swatches = sheet.findAll('.swatch')
    await swatches[4]!.trigger('click')
    expect(sheet.find('.shade').attributes('style')).toContain(rgb('#7A3FD0'))

    await sheet.find('.save').trigger('click')
    await flushPromises()

    const row = await createAccountsRepo(dbRef.current!).getById('acc-cash')
    expect(row?.essence_color).toBe('#7A3FD0')
    const recoloured = wrapper.findAll('.acct').find((a) => a.text().includes('Cash'))!
    expect(recoloured.attributes('style')!.toLowerCase()).toContain('#7a3fd0')
  })

  it('shows the credit-card fields only for type = credit (E2)', async () => {
    const wrapper = await mountAt('/accounts')
    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()

    const sheet = wrapper.find('[role="dialog"]')
    expect(sheet.attributes('aria-label')).toBe('New account')
    expect(sheet.find('.card-block').exists()).toBe(false)

    const credit = sheet.findAll('.type').find((t) => t.text() === 'credit')!
    await credit.trigger('click')
    expect(sheet.find('.card-block').exists()).toBe(true)
    expect(sheet.find('input[aria-label="Credit limit"]').exists()).toBe(true)
    expect(sheet.find('input[aria-label="Statement day"]').exists()).toBe(true)
    expect(sheet.find('input[aria-label="Pesos per point"]').exists()).toBe(true)
  })

  it('creates an account with its card fields and opening balance', async () => {
    const wrapper = await mountAt('/accounts')
    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()

    const sheet = wrapper.find('[role="dialog"]')
    await sheet.find('input[aria-label="Account name"]').setValue('RCBC Flex')
    await sheet.findAll('.type').find((t) => t.text() === 'credit')!.trigger('click')
    await sheet.findAll('.swatch')[0]!.trigger('click')
    await sheet.find('input[aria-label="Credit limit"]').setValue('30000')
    await sheet.find('input[aria-label="Statement day"]').setValue('15')
    await sheet.find('input[aria-label="Due day"]').setValue('5')
    await sheet.find('input[aria-label="Pesos per point"]').setValue('25')
    await sheet.find('.save').trigger('click')
    await flushPromises()

    const rows = await createAccountsRepo(dbRef.current!).list()
    const card = rows.find((a) => a.name === 'RCBC Flex')!
    expect(card).toMatchObject({
      type: 'credit_card', essence_color: '#B3282D',
      credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    })
    expect(wrapper.findAll('.acct')).toHaveLength(3)
  })

  it('paints the Budget chips and Savings rows from the ladder', async () => {
    const wrapper = await mountAt('/')
    const chip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('Cash'))!
    expect(chip.classes()).toContain('essence')
    expect(chip.attributes('style')!.toLowerCase()).toContain('#1e3a6e')

    await router.push('/savings')
    await flushPromises()
    const row = wrapper.find('.acct.essence')
    expect(row.exists()).toBe(true)
    expect(row.attributes('style')!.toLowerCase()).toContain('#0d7a3f')
  })

  it('draws one essence-coloured growth line per savings account (D1)', async () => {
    const wrapper = await mountAt('/stats')
    const chart = wrapper.find('.account-lines')
    expect(chart.exists()).toBe(true)

    const groups = chart.findAll('svg g.essence')
    expect(groups).toHaveLength(1)
    expect(groups[0]!.attributes('style')!.toLowerCase()).toContain('#0d7a3f')
    expect(chart.findAll('.line')).toHaveLength(2)
    expect(chart.find('.legend').text()).toContain('BPI')
  })
})

describe('PIN + biometric lock (C1)', () => {
  pinSeedClock()

  let lockStore: ReturnType<typeof useLockStore>

  async function mountApp(path = '/') {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    lockStore = useLockStore(pinia)
    await router.push(path)
    await flushPromises()
    return wrapper
  }

  async function typePin(wrapper: ReturnType<typeof mount>, pin: string): Promise<void> {
    for (const digit of pin) {
      const key = wrapper.findAll('.key').find((k) => k.text() === digit)
      await key!.trigger('click')
    }
    await flushPromises()
    await vi.waitFor(() => expect(lockStore.busy).toBe(false))
    await flushPromises()
  }

  function stored(): Record<string, unknown> | null {
    const raw = localStorage.getItem('mapera.lock.v1')
    return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>)
  }

  async function enrol(pin: string): Promise<void> {
    const wrapper = await mountApp('/lock')
    await wrapper.find('.primary').trigger('click')
    await flushPromises()
    await typePin(wrapper, pin)
    await typePin(wrapper, pin)
  }

  beforeEach(() => {
    localStorage.clear()
    dbKeyRef.current = null
  })

  it('leaves the app open when no PIN has been set', async () => {
    const wrapper = await mountApp('/')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Activity')
    expect(stored()).toBeNull()
  })

  it('reaches the lock settings from the More list', async () => {
    const wrapper = await mountApp('/more')
    const row = wrapper.findAll('.row').find((r) => r.text().includes('PIN & biometric lock'))
    expect(row!.attributes('href')).toContain('/lock')
  })

  it('stores only a salted verifier when the lock is turned on, never the PIN', async () => {
    const wrapper = await mountApp('/lock')
    await wrapper.find('.primary').trigger('click')
    await flushPromises()
    await typePin(wrapper, '9317')
    await typePin(wrapper, '9317')

    const settings = stored()!
    expect(typeof settings.salt).toBe('string')
    expect(typeof settings.verifier).toBe('string')
    expect(JSON.stringify(settings)).not.toContain('9317')
    expect(settings.failedAttempts).toBe(0)
    expect(settings.cooldownUntil).toBeNull()
    expect(wrapper.text()).toContain('Lock is on')
  })

  it('gates every screen behind the pad on the next launch, and opens on the right PIN', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('Activity')
    expect(wrapper.find('.hub').exists()).toBe(false)

    await typePin(wrapper, '9317')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Activity')
  })

  it('rejects a wrong PIN and keeps the ledger hidden', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '1111')

    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Wrong PIN')
    expect(wrapper.text()).not.toContain('Activity')
    expect(stored()!.failedAttempts).toBe(1)
  })

  it('throttles after five wrong tries and disables the pad', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    for (let i = 0; i < 5; i += 1) await typePin(wrapper, '1111')

    expect(stored()!.failedAttempts).toBe(5)
    expect(stored()!.cooldownUntil).toBeGreaterThan(Date.now())
    expect(stored()!.cooldownUntil).toBeLessThanOrEqual(Date.now() + 30_000)
    expect(wrapper.text()).toMatch(/Too many attempts · try again in 0:\d\d/)
    expect(wrapper.find('.key').attributes('disabled')).toBeDefined()

    await typePin(wrapper, '9317')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
  })

  it('clears the failure count once the right PIN lands', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '1111')
    expect(stored()!.failedAttempts).toBe(1)

    await typePin(wrapper, '9317')
    expect(stored()!.failedAttempts).toBe(0)
    expect(stored()!.cooldownUntil).toBeNull()
  })

  it('holds the session through a short trip away, relocks after the grace window, and ignores window blur (BUG-025)', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '9317')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)

    const originalDesc = Object.getOwnPropertyDescriptor(document, 'visibilityState')
    const setVisibility = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
      document.dispatchEvent(new Event('visibilitychange'))
    }

    try {
      // Regression (BUG-025): window blur alone must not arm relock.
      const away = Date.now()
      window.dispatchEvent(new Event('blur'))
      vi.setSystemTime(new Date(away + 61_000))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)

      // Short background (< 30s) via visibilitychange stays unlocked.
      const hiddenAt = Date.now()
      setVisibility('hidden')
      vi.setSystemTime(new Date(hiddenAt + 29_000))
      setVisibility('visible')
      await flushPromises()
      expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)

      // Background past the 30s grace window via visibilitychange locks.
      setVisibility('hidden')
      vi.setSystemTime(new Date(hiddenAt + 91_000))
      setVisibility('visible')
      await flushPromises()
      expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('Activity')
    } finally {
      if (originalDesc) Object.defineProperty(document, 'visibilityState', originalDesc)
      else Reflect.deleteProperty(document, 'visibilityState')
      wrapper.unmount()
    }
  })

  it('turns the lock off only for the right PIN, and leaves the ledger encrypted', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '9317')
    await router.push('/lock')
    await flushPromises()

    await wrapper.find('.danger').trigger('click')
    await flushPromises()
    await typePin(wrapper, '1111')
    expect(stored()).not.toBeNull()
    expect(wrapper.text()).toContain('Wrong PIN')

    await typePin(wrapper, '9317')
    expect(stored()).toBeNull()
    expect(wrapper.text()).toContain('stays encrypted')
  })

  it('changes the PIN so the old one stops working', async () => {
    await enrol('9317')
    const firstSalt = stored()!.salt

    const wrapper = await mountApp('/')
    await typePin(wrapper, '9317')
    await router.push('/lock')
    await flushPromises()

    const change = wrapper.findAll('.row.action').find((r) => r.text().includes('Change PIN'))
    await change!.trigger('click')
    await flushPromises()
    await typePin(wrapper, '9317')
    await typePin(wrapper, '2580')
    await typePin(wrapper, '2580')
    expect(wrapper.text()).toContain('PIN changed')
    expect(stored()!.salt).not.toBe(firstSalt)

    const relaunch = await mountApp('/')
    await typePin(relaunch, '9317')
    expect(relaunch.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
    await typePin(relaunch, '2580')
    expect(relaunch.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
  })

  it('refuses a confirmation that does not match the new PIN', async () => {
    const wrapper = await mountApp('/lock')
    await wrapper.find('.primary').trigger('click')
    await flushPromises()

    await typePin(wrapper, '9317')
    await typePin(wrapper, '9318')
    expect(stored()).toBeNull()
    expect(wrapper.text()).toContain('did not match')

    await typePin(wrapper, '9317')
    await typePin(wrapper, '9317')
    expect(stored()).not.toBeNull()
  })

  it('re-enables with a new PIN after disable and allows changing it cleanly', async () => {
    await enrol('1234')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '1234')
    await router.push('/lock')
    await flushPromises()

    await wrapper.find('.danger').trigger('click')
    await flushPromises()
    await typePin(wrapper, '1234')
    expect(stored()).toBeNull()

    await wrapper.find('.primary').trigger('click')
    await flushPromises()
    await typePin(wrapper, '5678')
    await typePin(wrapper, '5678')
    expect(stored()).not.toBeNull()

    const change = wrapper.findAll('.row.action').find((r) => r.text().includes('Change PIN'))
    await change!.trigger('click')
    await flushPromises()
    await typePin(wrapper, '5678')
    await typePin(wrapper, '9012')
    await typePin(wrapper, '9012')
    expect(wrapper.text()).toContain('PIN changed')

    const lockNow = wrapper.findAll('.row.action').find((r) => r.text().includes('Lock now'))
    await lockNow!.trigger('click')
    await flushPromises()
    await typePin(wrapper, '5678')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
    await typePin(wrapper, '9012')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
  })

  it('resets Change PIN step on error and guards changePin/disableLock when throttled (BUG-015)', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '9317')
    await router.push('/lock')
    await flushPromises()

    // Change PIN with wrong current PIN resets PinSheet back to step 0 so retrying succeeds cleanly.
    const changeBtn = wrapper.findAll('.row.action').find((r) => r.text().includes('Change PIN'))!
    await changeBtn.trigger('click')
    await flushPromises()
    await typePin(wrapper, '1111') // wrong current
    await typePin(wrapper, '2580') // new
    await typePin(wrapper, '2580') // confirm -> triggers changePin('1111', '2580') -> Wrong PIN
    expect(wrapper.text()).toContain('Wrong PIN')

    // Now PinSheet is reset to step 0: entering current '9317', new '2580', confirm '2580' succeeds.
    await typePin(wrapper, '9317')
    await typePin(wrapper, '2580')
    await typePin(wrapper, '2580')
    expect(wrapper.text()).toContain('PIN changed.')

    // Accumulate 5 failures on disableLock to hit throttle, verify digits disable & guard blocks changePin/disableLock.
    await wrapper.find('.danger').trigger('click')
    await flushPromises()
    for (let i = 0; i < 5; i += 1) {
      await typePin(wrapper, '1111')
    }
    expect(lockStore.throttled).toBe(true)
    expect(wrapper.text()).toMatch(/Too many attempts · try again in 0:\d\d/)
    expect(wrapper.find('.key').attributes('disabled')).toBeDefined()
    expect(await lockStore.changePin('2580', '1357')).toBe(false)
    expect(await lockStore.disableLock('2580')).toBe(false)
    expect(lockStore.enabled).toBe(true)
    wrapper.unmount()
  })
})

describe('dark mode (C2)', () => {
  pinSeedClock()

  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  it('switches between System, Light, and Dark on More and persists the choice', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const pinia = createPinia()
    useThemeStore(pinia).hydrate()
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    await router.push('/more')
    await flushPromises()

    const darkBtn = wrapper.findAll('.theme-pill').find((b) => b.text() === 'Dark')
    await darkBtn!.trigger('click')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(localStorage.getItem('mapera.theme.v1')).toBe('dark')

    const lightBtn = wrapper.findAll('.theme-pill').find((b) => b.text() === 'Light')
    await lightBtn!.trigger('click')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('mapera.theme.v1')).toBe('light')
  })
})

describe('backup and export screen (C3)', () => {
  pinSeedClock()

  it('reaches /backup from More, shows HubButton, and requires plaintext warning ack', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/more')
    await flushPromises()

    const link = wrapper.findAll('.row').find((r) => r.text().includes('Backup & restore'))
    expect(link!.attributes('href')).toContain('/backup')
    await router.push('/backup')
    await flushPromises()

    expect(wrapper.find('.hub').exists()).toBe(true)
    const toggle = wrapper.find('.toggle-row')
    await toggle.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('unencrypted JSON saves all accounts')

    const exportBtn = wrapper.findAll('button').find((b) => b.text().includes('Export unencrypted JSON'))
    expect((exportBtn!.element as HTMLButtonElement).disabled).toBe(true)
    await wrapper.find('.checkbox').setValue(true)
    expect((exportBtn!.element as HTMLButtonElement).disabled).toBe(false)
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

describe('UI/UX polish and accessibility', () => {
  pinSeedClock()

  it('closes open bottom sheets on Escape and hardware back without leaving the route', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/accounts')
    await flushPromises()

    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"][aria-label="New account"]').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('[role="dialog"][aria-label="New account"]').exists()).toBe(false)
    expect(router.currentRoute.value.name).toBe('accounts')

    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"][aria-label="New account"]').exists()).toBe(true)

    const handled = (window as Window & { __maperaHandleBack?: () => boolean }).__maperaHandleBack?.()
    await flushPromises()
    expect(handled).toBe(true)
    expect(wrapper.find('[role="dialog"][aria-label="New account"]').exists()).toBe(false)
    expect(router.currentRoute.value.name).toBe('accounts')
    wrapper.unmount()
  })

  it('defaults LogSheet date to store.today, prompts for savings account on starter DB, and deletes on two taps', async () => {
    dbRef.current = await createSqlJsDriver()
    await seedStarterDefaults(dbRef.current)
    localStorage.setItem('mapera.onboarding.v1', 'done')
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    try {
      await router.push('/log')
      await flushPromises()

      expect(wrapper.find('input[type="date"]').exists()).toBe(false)
      expect(wrapper.find('[aria-label="Date"]').text()).toContain('Jul 14, 2026')

      const savingTab = wrapper.findAll('button').find((b) => b.text().trim() === 'Saving')
      await savingTab!.trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('Add a bank, e-wallet, or investment account to log savings.')

      const store = useLedgerStore(pinia)
      const created = await store.addTransaction({
        amount: 12000,
        kind: 'expense',
        account_id: store.accounts[0]!.id,
        to_account_id: null,
        category_id: store.categories.find((c) => c.kind === 'expense')?.id ?? null,
        date: '2026-07-21',
        note: 'Two-tap delete item',
      })

      await router.push('/')
      await flushPromises()
      await router.push(`/log?txn=${created.id}`)
      await flushPromises()

      const delBtn = wrapper.find('.delete-btn')
      expect(delBtn.text()).toBe('Delete')
      await delBtn.trigger('click')
      await flushPromises()
      expect(wrapper.find('.delete-btn').text()).toBe('Tap again to delete')
      expect(store.transactions.some((t) => t.id === created.id)).toBe(true)

      await wrapper.find('.delete-btn').trigger('click')
      await flushPromises()
      expect(store.transactions.some((t) => t.id === created.id)).toBe(false)
      expect(router.currentRoute.value.path).toBe('/')
    } finally {
      wrapper.unmount()
      localStorage.clear()
    }
  })

  it('shows a Budget recents Undo toast after delete and restores the transaction', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    await router.push('/')
    await flushPromises()

    const store = useLedgerStore(pinia)
    const target = store.recent[0]!
    expect(target).toBeTruthy()

    await wrapper.find('.txn-delete').trigger('click')
    await flushPromises()
    expect(store.transactions.some((t) => t.id === target.id)).toBe(false)
    expect(wrapper.find('.undo-toast').exists()).toBe(true)

    await wrapper.find('.undo-btn').trigger('click')
    await flushPromises()
    expect(store.transactions.some((t) => t.id === target.id)).toBe(true)
    expect(wrapper.find('.undo-toast').exists()).toBe(false)
    wrapper.unmount()
  })

  it('requires two clicks before deleting a goal or saved item', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createGoalsRepo(dbRef.current).create({
      id: 'goal-laptop',
      name: 'Laptop fund',
      target_amount: 3000000,
      deadline: null,
      account_id: 'acc-bank',
      saved_amount: 1140000,
    })
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    const store = useLedgerStore(pinia)

    await router.push('/savings')
    await flushPromises()
    const goalCount = store.goals.length
    await wrapper.find('.goal-main').trigger('click')
    await flushPromises()

    const delGoalBtn = wrapper.find('[aria-label="Delete goal"]')
    await delGoalBtn.trigger('click')
    await flushPromises()
    expect(store.goals.length).toBe(goalCount)
    expect(wrapper.find('[aria-label="Delete goal"]').text()).toBe('Tap again to delete')
    await wrapper.find('[aria-label="Delete goal"]').trigger('click')
    await flushPromises()
    expect(store.goals.length).toBe(goalCount - 1)

    await router.push('/items')
    await flushPromises()
    const itemCount = store.savedItems.length
    await wrapper.find('.item').trigger('click')
    await flushPromises()

    const delItemBtn = wrapper.find('[aria-label="Delete saved item"]')
    await delItemBtn.trigger('click')
    await flushPromises()
    expect(store.savedItems.length).toBe(itemCount)
    expect(wrapper.find('[aria-label="Delete saved item"]').text()).toBe('Tap again to delete')
    await wrapper.find('[aria-label="Delete saved item"]').trigger('click')
    await flushPromises()
    expect(store.savedItems.length).toBe(itemCount - 1)
    wrapper.unmount()
  })

  it('shows inline validation alert on CapsScreen and toggles BackupScreen passphrase visibility', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })

    await router.push('/caps')
    await flushPromises()
    await wrapper.find('.edit-btn').trigger('click')
    await flushPromises()
    await wrapper.find('input[aria-label="Food cap"]').setValue('abc')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Enter a valid peso amount for Food.')

    await router.push('/backup')
    await flushPromises()
    const revealBtn = wrapper.find('.reveal-btn')
    const pwInput = wrapper.find('.input-wrap input').element as HTMLInputElement
    expect(pwInput.type).toBe('password')
    await revealBtn.trigger('click')
    await flushPromises()
    expect(pwInput.type).toBe('text')
    await revealBtn.trigger('click')
    await flushPromises()
    expect(pwInput.type).toBe('password')
    wrapper.unmount()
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
      expect(hub.find('.hub-ring').exists()).toBe(true)
      expect(hub.find('.hub-ring-fill').exists()).toBe(true)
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

  it('opens 3-group 12-tile hub after 350ms hold, morphs .hub to .open, and closes on Escape / dismiss / .hub.open tap', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      const hub = wrapper.find('.hub')

      const openByHold = async () => {
        await hub.trigger('pointerdown', { pointerId: 1 })
        vi.advanceTimersByTime(350)
        await flushPromises()
        await hub.trigger('pointerup', { pointerId: 1 })
        await flushPromises()
      }

      // 1) Hold >= 350ms -> opens grouped overlay + morphs .hub to .open, then Escape closes
      await openByHold()
      const overlay = wrapper.find('.hub-overlay')
      expect(overlay.exists()).toBe(true)
      expect(overlay.findAll('.hub-group')).toHaveLength(3)
      expect(overlay.findAll('.hub-tile')).toHaveLength(12)
      expect(hub.classes()).toContain('open')
      expect(hub.classes()).not.toContain('pressing')
      expect(hub.find('.hub-plus').exists()).toBe(true)
      expect(hub.find('.hub-sub').exists()).toBe(true)

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      expect(hub.classes()).not.toContain('open')

      // 2) Close via .hub-dismiss button
      await openByHold()
      expect(wrapper.find('.hub-overlay').exists()).toBe(true)
      await wrapper.find('.hub-dismiss').trigger('click')
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      expect(hub.classes()).not.toContain('open')

      // 3) Close via tapping .hub.open (< 350ms pointerdown + pointerup)
      await openByHold()
      expect(hub.classes()).toContain('open')
      await hub.trigger('pointerdown', { pointerId: 1 })
      await hub.trigger('pointerup', { pointerId: 1 })
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      expect(hub.classes()).not.toContain('open')
      expect(router.currentRoute.value.name).toBe('budget')
    })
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

  it('clears .hub-tile.hot when pointercancel fires after a >350ms hold and drag', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      const hub = wrapper.find('.hub')
      await hub.trigger('pointerdown', { pointerId: 1 })
      vi.advanceTimersByTime(350)
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(true)

      const tile = wrapper.find('.hub-tile[data-route="savings"]').element
      vi.spyOn(document, 'elementFromPoint').mockReturnValue(tile)

      hub.element.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 120, clientY: 200 }))
      await flushPromises()
      expect(wrapper.find('.hub-tile.hot').exists()).toBe(true)

      await hub.trigger('pointercancel', { pointerId: 1 })
      await flushPromises()
      expect(wrapper.find('.hub-tile.hot').exists()).toBe(false)
      expect(hub.classes()).not.toContain('pressing')
    })
  })

  it('closes the open hub on hardware back without leaving the route (BUG-005)', async () => {
    const wrapper = await mountBudget()
    await withFakeHoldTimers(wrapper, async () => {
      const hub = wrapper.find('.hub')
      await hub.trigger('pointerdown', { pointerId: 1 })
      vi.advanceTimersByTime(350)
      await flushPromises()
      await hub.trigger('pointerup', { pointerId: 1 })
      await flushPromises()
      expect(wrapper.find('.hub-overlay').exists()).toBe(true)

      const handled = (window as Window & { __maperaHandleBack?: () => boolean }).__maperaHandleBack?.()
      await flushPromises()
      expect(handled).toBe(true)
      expect(wrapper.find('.hub-overlay').exists()).toBe(false)
      expect(hub.classes()).not.toContain('open')
      expect(router.currentRoute.value.name).toBe('budget')
    })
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

describe('M7 UI, pickers & validation regressions', () => {
  pinSeedClock()

  it('supports SelectSheet/DatePickerSheet selection and card-payment & savings-withdrawal transfers on LogSheet (BUG-002, BUG-011)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-rcbc', name: 'RCBC Flex', type: 'credit_card', starting_balance: 0, essence_color: '#B3282D',
      archived: false, credit_limit: 3000000, statement_day: 15, due_day: 5, points_rate: 2500,
    })
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    // SelectSheet on Expense Account trigger
    await wrapper.find('[aria-label="Account"]').trigger('click')
    await flushPromises()
    const acctSheet = wrapper.find('[role="dialog"][aria-label="Account"]')
    expect(acctSheet.exists()).toBe(true)
    await acctSheet.findAll('.option').find((o) => o.text().includes('BPI'))!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Account"]').text()).toContain('BPI')

    // DatePickerSheet on Date trigger
    await wrapper.find('[aria-label="Date"]').trigger('click')
    await flushPromises()
    const dateSheet = wrapper.find('[role="dialog"][aria-label="Transaction date"]')
    expect(dateSheet.exists()).toBe(true)
    await dateSheet.find('[aria-label="July 20, 2026"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Date"]').text()).toContain('Jul 20, 2026')

    // Saving tab: Cash -> RCBC Flex (credit-card bill payment)
    await wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Saving')!.trigger('click')
    await flushPromises()
    await wrapper.find('[aria-label="From account"]').trigger('click')
    await flushPromises()
    await wrapper.find('[role="dialog"][aria-label="From account"]').findAll('.option').find((o) => o.text().includes('Cash'))!.trigger('click')
    await flushPromises()
    await wrapper.find('[aria-label="To account"]').trigger('click')
    await flushPromises()
    await wrapper.find('[role="dialog"][aria-label="To account"]').findAll('.option').find((o) => o.text().includes('RCBC Flex'))!.trigger('click')
    await flushPromises()
    for (const d of ['5', '0', '0']) {
      await wrapper.findAll('.key').find((k) => k.text() === d)!.trigger('click')
    }
    await wrapper.find('.save').trigger('click')
    await flushPromises()

    // Saving tab: BPI -> Cash (savings withdrawal)
    await router.push('/log')
    await flushPromises()
    await wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Saving')!.trigger('click')
    await flushPromises()
    await wrapper.find('[aria-label="From account"]').trigger('click')
    await flushPromises()
    await wrapper.find('[role="dialog"][aria-label="From account"]').findAll('.option').find((o) => o.text().includes('BPI'))!.trigger('click')
    await flushPromises()
    await wrapper.find('[aria-label="To account"]').trigger('click')
    await flushPromises()
    await wrapper.find('[role="dialog"][aria-label="To account"]').findAll('.option').find((o) => o.text().includes('Cash'))!.trigger('click')
    await flushPromises()
    for (const d of ['2', '0', '0']) {
      await wrapper.findAll('.key').find((k) => k.text() === d)!.trigger('click')
    }
    await wrapper.find('.save').trigger('click')
    await flushPromises()

    const txns = await createTransactionsRepo(dbRef.current).list()
    expect(txns.some((t) => t.kind === 'transfer' && t.account_id === 'acc-cash' && t.to_account_id === 'acc-rcbc' && t.amount === 50000 && t.date === '2026-07-20')).toBe(true)
    expect(txns.some((t) => t.kind === 'transfer' && t.account_id === 'acc-bank' && t.to_account_id === 'acc-cash' && t.amount === 20000)).toBe(true)
    wrapper.unmount()
  })

  it('clears savedItemId when switching LogSheet kind tabs (BUG-017)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    await wrapper.find('.note').setValue('Lig')
    await flushPromises()
    await wrapper.findAll('.suggestion')[0]!.trigger('click')
    await flushPromises()

    await wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Income')!.trigger('click')
    await wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Expense')!.trigger('click')
    await flushPromises()
    await wrapper.find('.save').trigger('click')
    await flushPromises()

    const item = await createSavedItemsRepo(dbRef.current).getById('si-sardines')
    expect(item!.use_count).toBe(23)
    const saved = (await createTransactionsRepo(dbRef.current).list()).find((t) => t.note === 'Ligo Sardines')
    expect(saved!.saved_item_id).toBeNull()
    wrapper.unmount()
  })

  it('resets cleared PaydaySplitSheet bucket values to 0 and flags invalid text (BUG-014)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log')
    await flushPromises()

    await wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Income')!.trigger('click')
    for (const d of ['1', '0', '0', '0']) {
      await wrapper.findAll('.key').find((k) => k.text() === d)!.trigger('click')
    }
    await wrapper.find('.save').trigger('click')
    await flushPromises()

    const split = wrapper.find('[role="dialog"][aria-label="Split this income"]')
    expect(split.exists()).toBe(true)
    await split.find('.add-bucket').trigger('click')
    await flushPromises()

    const valInput = split.find('[aria-label="Bucket 1 value"]')
    await valInput.setValue('abc')
    await flushPromises()
    expect(split.find('[role="alert"]').text()).toContain('Enter a valid percentage')
    expect((split.find('.apply').element as HTMLButtonElement).disabled).toBe(true)

    await valInput.setValue('')
    await flushPromises()
    expect(split.find('[role="alert"]').exists()).toBe(false)
    expect(split.find('.bucket-amount').text()).toContain('0% · ₱0.00')
    expect((split.find('.apply').element as HTMLButtonElement).disabled).toBe(false)
    wrapper.unmount()
  })

  it('supports DatePickerSheet pick & clear on GoalEditorSheet and shows zero-cap safe-spend hint on CapsScreen (BUG-002, BUG-033)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seedStarterDefaults(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-bank', name: 'BPI', type: 'bank', starting_balance: 0, essence_color: '#0D7A3F',
      archived: false, credit_limit: null, statement_day: null, due_day: null, points_rate: null,
    })
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })

    await router.push('/caps')
    await flushPromises()
    expect(wrapper.find('.safe-card').exists()).toBe(false)
    expect(wrapper.find('.safe-hint').text()).toBe('Set caps below to see your daily safe spend')

    await router.push('/savings')
    await flushPromises()
    await wrapper.find('.new-goal').trigger('click')
    await flushPromises()

    const goalSheet = wrapper.find('[role="dialog"][aria-label="New goal"]')
    expect(goalSheet.find('[aria-label="Deadline"]').text()).toBe('Optional')
    await goalSheet.find('[aria-label="Deadline"]').trigger('click')
    await flushPromises()
    await wrapper.find('[role="dialog"][aria-label="Deadline"] [aria-label="July 20, 2026"]').trigger('click')
    await flushPromises()
    expect(goalSheet.find('[aria-label="Deadline"]').text()).toBe('Jul 20, 2026')

    await goalSheet.find('[aria-label="Deadline"]').trigger('click')
    await flushPromises()
    await wrapper.findAll('[role="dialog"][aria-label="Deadline"] button').find((b) => b.text() === 'Clear')!.trigger('click')
    await flushPromises()
    expect(goalSheet.find('[aria-label="Deadline"]').text()).toBe('Optional')
    wrapper.unmount()
  })

  it('rejects invalid/negative numeric fields on AccountEditorSheet and clears card errors when switching away from credit (BUG-008, BUG-023)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/accounts')
    await flushPromises()

    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()
    const sheet = wrapper.find('[role="dialog"][aria-label="New account"]')
    await sheet.find('input[aria-label="Account name"]').setValue('Test Account')

    await sheet.find('input[aria-label="Starting balance"]').setValue('abc')
    expect(sheet.find('[role="alert"]').text()).toContain('Enter a valid starting balance.')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)
    await sheet.find('input[aria-label="Starting balance"]').setValue('')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(false)

    await sheet.findAll('.type').find((t) => t.text() === 'credit')!.trigger('click')
    await sheet.find('input[aria-label="Credit limit"]').setValue('0')
    expect(sheet.find('[role="alert"]').text()).toContain('Credit limit must be greater than ₱0.')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)

    await sheet.find('input[aria-label="Credit limit"]').setValue('30000')
    await sheet.find('input[aria-label="Statement day"]').setValue('32')
    expect(sheet.find('[role="alert"]').text()).toContain('Statement day must be between 1 and 31.')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)

    await sheet.find('input[aria-label="Statement day"]').setValue('15')
    await sheet.find('input[aria-label="Pesos per point"]').setValue('-5')
    expect(sheet.find('[role="alert"]').text()).toContain('Points rate must be greater than ₱0.')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)

    await sheet.findAll('.type').find((t) => t.text() === 'cash')!.trigger('click')
    expect(sheet.find('[role="alert"]').exists()).toBe(false)
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(false)
    wrapper.unmount()
  })

  it('shows invalid fare alert and preserves centavos in DiscountsScreen yearly savings (BUG-029)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/discounts')
    await flushPromises()

    await wrapper.find('.base-input').setValue('abc')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Enter a valid fare amount.')
    expect((wrapper.find('.log-btn').element as HTMLButtonElement).disabled).toBe(true)

    // ₱11 regular student jeepney fare -> 20% off = ₱8.80 -> rounds to ₱8.75 -> ₱2.25 kept.
    await wrapper.find('.base-input').setValue('11')
    await flushPromises()
    await wrapper.find('.log-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.yearly').text()).toBe('saved ₱ 2.25 with discounts this year')
    wrapper.unmount()
  })
})

describe('Phase 1 Batch 2 & DESIGN-01 integration', () => {
  pinSeedClock()

  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })

  function rgb(hex: string): string {
    const n = parseInt(hex.slice(1), 16)
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
  }

  it('BUG-05: blurs AccountEditorSheet Name input on Enter, preserves value, and does not submit', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, {
      global: { plugins: [createPinia(), router] },
      attachTo: document.body,
    })
    await router.push('/accounts')
    await flushPromises()

    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()
    const sheet = wrapper.find('[role="dialog"][aria-label="New account"]')
    const nameInput = sheet.find('input[aria-label="Account name"]')
    expect(nameInput.attributes('type')).toBe('text')
    expect(nameInput.attributes('enterkeyhint')).toBe('done')

    for (const btn of [...sheet.findAll('.type'), ...sheet.findAll('.swatch')]) {
      expect(btn.attributes('type')).toBe('button')
    }

    const inputEl = nameInput.element as HTMLInputElement
    inputEl.focus()
    expect(document.activeElement).toBe(inputEl)

    await nameInput.setValue('GoTyme')
    await nameInput.trigger('keydown', { key: 'Enter' })
    await flushPromises()

    expect(document.activeElement).not.toBe(inputEl)
    expect(inputEl.value).toBe('GoTyme')
    expect(wrapper.find('[role="dialog"][aria-label="New account"]').exists()).toBe(true)
    const rowsBeforeSave = await createAccountsRepo(dbRef.current).list()
    expect(rowsBeforeSave.some((a) => a.name === 'GoTyme')).toBe(false)

    await sheet.findAll('.type').find((t) => t.text() === 'e-wallet')!.trigger('click')
    await sheet.findAll('.swatch')[5]!.trigger('click')
    await sheet.find('.save').trigger('click')
    await flushPromises()

    const rowsAfterSave = await createAccountsRepo(dbRef.current).list()
    expect(rowsAfterSave.some((a) => a.name === 'GoTyme' && a.type === 'ewallet')).toBe(true)
    wrapper.unmount()
  })

  it('BUG-06: blocks normalized duplicate active names, excludes self and archived accounts, and renders pre-seeded duplicates cleanly', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const repo = createAccountsRepo(dbRef.current)
    await repo.create({
      id: 'acc-archived',
      name: 'Old Wallet',
      type: 'ewallet',
      starting_balance: 0,
      essence_color: '#7A3FD0',
      archived: true,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    })
    await repo.create(
      {
        id: 'acc-cash-dup',
        name: 'Cash',
        type: 'cash',
        starting_balance: 50000,
        essence_color: '#E8641B',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      },
      { skipUniqueCheck: true },
    )

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/accounts')
    await flushPromises()

    // Pre-seeded duplicate accounts render cleanly.
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (3)')
    expect(wrapper.findAll('.acct').filter((a) => a.find('.name').text() === 'Cash')).toHaveLength(2)

    // Opening a pre-seeded duplicate shows the inline error, blocks save, and still allows renaming or archiving.
    const secondCash = wrapper.findAll('.acct').filter((a) => a.find('.name').text() === 'Cash')[1]!
    await secondCash.trigger('click')
    await flushPromises()
    let sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    expect(sheet.find('[role="alert"]').text()).toBe('An account with this name already exists.')
    expect(sheet.find('input[aria-label="Account name"]').classes()).toContain('invalid')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)
    expect((sheet.find('.archive-btn').element as HTMLButtonElement).disabled).toBe(false)

    await sheet.find('input[aria-label="Account name"]').setValue('Petty Cash')
    await flushPromises()
    expect(sheet.find('[role="alert"]').exists()).toBe(false)
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(false)
    await sheet.find('.save').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (3)')
    expect(wrapper.text()).toContain('Petty Cash')

    // Editing self with different case/spacing is allowed, while colliding with another active account is blocked.
    const bpiRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'BPI')!
    await bpiRow.trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    await sheet.find('input[aria-label="Account name"]').setValue('  bpi  ')
    await flushPromises()
    expect(sheet.find('[role="alert"]').exists()).toBe(false)
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(false)

    await sheet.find('input[aria-label="Account name"]').setValue('  petty   CASH ')
    await flushPromises()
    expect(sheet.find('[role="alert"]').text()).toBe('An account with this name already exists.')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)
    await sheet.find('.cancel').trigger('click')
    await flushPromises()

    // New account matching an archived account's name is allowed; matching active normalized name is blocked.
    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="New account"]')
    await sheet.find('input[aria-label="Account name"]').setValue('  cAsH ')
    await flushPromises()
    expect(sheet.find('[role="alert"]').text()).toBe('An account with this name already exists.')
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(true)

    await sheet.find('input[aria-label="Account name"]').setValue('Old Wallet')
    await flushPromises()
    expect(sheet.find('[role="alert"]').exists()).toBe(false)
    expect((sheet.find('.save').element as HTMLButtonElement).disabled).toBe(false)
    await sheet.find('.save').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (4)')
    wrapper.unmount()
  })

  it('BUG-07: enforces two-step archive confirmation, last-active guard, duplicate-name archive escape, and cross-screen reactivity', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create(
      {
        id: 'acc-bpi-dup',
        name: 'BPI',
        type: 'bank',
        starting_balance: 0,
        essence_color: '#1E3A6E',
        archived: false,
        credit_limit: null,
        statement_day: null,
        due_day: null,
        points_rate: null,
      },
      { skipUniqueCheck: true },
    )

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/accounts')
    await flushPromises()
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (3)')

    // Duplicate account can be archived directly even while duplicate name error is displayed.
    const dupBpi = wrapper.findAll('.acct').filter((a) => a.find('.name').text() === 'BPI')[1]!
    await dupBpi.trigger('click')
    await flushPromises()
    let sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    expect(sheet.find('[role="alert"]').text()).toBe('An account with this name already exists.')
    await sheet.find('.archive-btn').trigger('click')
    await flushPromises()
    expect(sheet.find('.archive-confirm-text').text()).toContain('Archive BPI?')
    await sheet.find('.archive-cancel').trigger('click')
    await flushPromises()
    expect(sheet.find('.archive-confirm').exists()).toBe(false)

    await sheet.find('.archive-btn').trigger('click')
    await sheet.find('.archive-confirm-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (2)')

    // Archive remaining BPI so only Cash remains active.
    const bpiRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'BPI')!
    await bpiRow.trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    await sheet.find('.archive-btn').trigger('click')
    await sheet.find('.archive-confirm-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (1)')

    // Last active account cannot be archived.
    await wrapper.find('.acct').trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    expect((sheet.find('.archive-btn').element as HTMLButtonElement).disabled).toBe(true)
    expect(sheet.find('.archive-hint').text()).toBe('At least one active account is required.')
    await sheet.find('.cancel').trigger('click')
    await flushPromises()

    // Dashboard account chips reflect archived BPI immediately while keeping historical Activity intact.
    await router.push('/')
    await flushPromises()
    expect(wrapper.text()).toContain('Your accounts (1)')
    const chipNames = wrapper.findAll('.acct-chip .acct-name').map((n) => n.text())
    expect(chipNames).toEqual(['Cash'])
    expect(wrapper.text()).toContain('July salary')
    expect(wrapper.text()).toContain('Groceries')

    // LogSheet SelectSheet hides archived BPI from active account pickers.
    await router.push('/log')
    await flushPromises()
    await wrapper.find('[aria-label="Account"]').trigger('click')
    await flushPromises()
    const options = wrapper
      .find('[role="dialog"][aria-label="Account"]')
      .findAll('.option')
      .map((o) => o.text())
    expect(options.some((t) => t.includes('Cash'))).toBe(true)
    expect(options.some((t) => t.includes('BPI'))).toBe(false)
    wrapper.unmount()
  })

  it('BUG-08: live-formats currency inputs with commas across AccountEditor, Caps, Discounts, and PaydaySplit (fixed vs percent)', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })

    // 1) AccountEditorSheet: text/decimal + live commas + formatted edit prefill
    await router.push('/accounts')
    await flushPromises()
    await wrapper.find('.new-btn').trigger('click')
    await flushPromises()
    let sheet = wrapper.find('[role="dialog"][aria-label="New account"]')
    await sheet.findAll('.type').find((t) => t.text() === 'credit')!.trigger('click')

    const startingInput = sheet.find('input[aria-label="Starting balance"]')
    const limitInput = sheet.find('input[aria-label="Credit limit"]')
    const pointsInput = sheet.find('input[aria-label="Pesos per point"]')
    for (const inp of [startingInput, limitInput, pointsInput]) {
      expect(inp.attributes('type')).toBe('text')
      expect(inp.attributes('inputmode')).toBe('decimal')
    }

    await sheet.find('input[aria-label="Account name"]').setValue('Amex Blue')
    await startingInput.setValue('-12345.5')
    await limitInput.setValue('30000')
    await pointsInput.setValue('1000')
    expect((startingInput.element as HTMLInputElement).value).toBe('-12,345.5')
    expect((limitInput.element as HTMLInputElement).value).toBe('30,000')
    expect((pointsInput.element as HTMLInputElement).value).toBe('1,000')
    await sheet.find('.save').trigger('click')
    await flushPromises()

    const amex = (await createAccountsRepo(dbRef.current).list()).find((a) => a.name === 'Amex Blue')!
    expect(amex).toMatchObject({
      starting_balance: -1234550,
      credit_limit: 3000000,
      points_rate: 100000,
    })

    await wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'Amex Blue')!.trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    expect((sheet.find('input[aria-label="Starting balance"]').element as HTMLInputElement).value).toBe('-12,345.50')
    expect((sheet.find('input[aria-label="Credit limit"]').element as HTMLInputElement).value).toBe('30,000')
    expect((sheet.find('input[aria-label="Pesos per point"]').element as HTMLInputElement).value).toBe('1,000')
    await sheet.find('.cancel').trigger('click')
    await flushPromises()

    // 2) CapsScreen
    await router.push('/caps')
    await flushPromises()
    await wrapper.find('.edit-btn').trigger('click')
    await flushPromises()
    const foodCap = wrapper.find('input[aria-label="Food cap"]')
    expect(foodCap.attributes('type')).toBe('text')
    expect(foodCap.attributes('inputmode')).toBe('decimal')
    expect((foodCap.element as HTMLInputElement).value).toBe('10,000')
    await foodCap.setValue('12500.50')
    expect((foodCap.element as HTMLInputElement).value).toBe('12,500.50')
    await wrapper.find('.save-btn').trigger('click')
    await flushPromises()
    expect((await createBudgetsRepo(dbRef.current).list()).find((b) => b.category_id === 'cat-food')!.cap_amount).toBe(1250050)

    // 3) DiscountsScreen
    await router.push('/discounts')
    await flushPromises()
    const fareInput = wrapper.find('.base-input')
    expect(fareInput.attributes('type')).toBe('text')
    expect(fareInput.attributes('inputmode')).toBe('decimal')
    await fareInput.setValue('1250')
    expect((fareInput.element as HTMLInputElement).value).toBe('1,250')
    expect(wrapper.find('.discounted').text()).toContain('1,000.00')

    // 4) PaydaySplitSheet: percent (%) stays unformatted; fixed (₱) uses commas
    await router.push('/log')
    await flushPromises()
    await wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Income')!.trigger('click')
    for (const d of ['5', '0', '0', '0']) {
      await wrapper.findAll('.key').find((k) => k.text() === d)!.trigger('click')
    }
    await wrapper.find('.save').trigger('click')
    await flushPromises()

    const split = wrapper.find('[role="dialog"][aria-label="Split this income"]')
    await split.find('.add-bucket').trigger('click')
    await flushPromises()
    const bucketVal = split.find('[aria-label="Bucket 1 value"]')
    expect(bucketVal.attributes('type')).toBe('text')
    expect(bucketVal.attributes('inputmode')).toBe('decimal')

    await bucketVal.setValue('1000')
    expect((bucketVal.element as HTMLInputElement).value).toBe('1000')

    await split.find('[aria-label="Bucket 1 mode"]').trigger('click')
    await flushPromises()
    expect(split.find('[aria-label="Bucket 1 mode"]').text().trim()).toBe('₱')
    expect((bucketVal.element as HTMLInputElement).value).toBe('1,000')

    await bucketVal.setValue('2500.75')
    expect((bucketVal.element as HTMLInputElement).value).toBe('2,500.75')
    wrapper.unmount()
  })

  it('BUG-08: live-formats currency inputs on GoalEditorSheet, AddToGoalSheet, InvestmentValueSheet, and SavedItemSheet', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createGoalsRepo(dbRef.current).create({
      id: 'goal-laptop',
      name: 'Laptop fund',
      target_amount: 3000000,
      deadline: null,
      account_id: 'acc-bank',
      saved_amount: 1140000,
    })
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-mp2',
      name: 'MP2 Pag-IBIG',
      type: 'investment',
      starting_balance: 1200000,
      essence_color: '#7A3FD0',
      archived: false,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    })
    await createInvestmentValuesRepo(dbRef.current).create({
      id: 'iv-07',
      account_id: 'acc-mp2',
      month: '2026-07',
      value: 1320000,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/savings')
    await flushPromises()

    // GoalEditorSheet
    await wrapper.find('.goal-main').trigger('click')
    await flushPromises()
    const goalTarget = wrapper.find('[role="dialog"][aria-label="Edit goal"] input[aria-label="Target amount"]')
    expect(goalTarget.attributes('type')).toBe('text')
    expect(goalTarget.attributes('inputmode')).toBe('decimal')
    expect((goalTarget.element as HTMLInputElement).value).toBe('30,000')
    await goalTarget.setValue('45000')
    expect((goalTarget.element as HTMLInputElement).value).toBe('45,000')
    await wrapper.find('[role="dialog"][aria-label="Edit goal"] .cancel').trigger('click')
    await flushPromises()

    // AddToGoalSheet
    await wrapper.find('.goal-add').trigger('click')
    await flushPromises()
    const addAmount = wrapper.find('[role="dialog"][aria-label="Add to Laptop fund"] input[aria-label="Amount to add"]')
    expect(addAmount.attributes('type')).toBe('text')
    expect(addAmount.attributes('inputmode')).toBe('decimal')
    await addAmount.setValue('2500')
    expect((addAmount.element as HTMLInputElement).value).toBe('2,500')
    await wrapper.find('[role="dialog"][aria-label="Add to Laptop fund"] .cancel').trigger('click')
    await flushPromises()

    // InvestmentValueSheet
    await wrapper.find('.log-value').trigger('click')
    await flushPromises()
    const invInput = wrapper.find('[role="dialog"][aria-label="Log value for MP2 Pag-IBIG"] input[aria-label="Current market value"]')
    expect(invInput.attributes('type')).toBe('text')
    expect(invInput.attributes('inputmode')).toBe('decimal')
    expect((invInput.element as HTMLInputElement).value).toBe('13,200')
    await invInput.setValue('15000.5')
    expect((invInput.element as HTMLInputElement).value).toBe('15,000.5')
    await wrapper.find('[role="dialog"][aria-label="Log value for MP2 Pag-IBIG"] .cancel').trigger('click')
    await flushPromises()

    // SavedItemSheet
    await router.push('/items')
    await flushPromises()
    await wrapper.findAll('.item').find((i) => i.text().includes('Ligo Sardines'))!.trigger('click')
    await flushPromises()
    const priceInput = wrapper.find('[role="dialog"][aria-label="Edit saved item"] input[aria-label="Usual price"]')
    expect(priceInput.attributes('type')).toBe('text')
    expect(priceInput.attributes('inputmode')).toBe('decimal')
    expect((priceInput.element as HTMLInputElement).value).toBe('26')
    await priceInput.setValue('1200')
    expect((priceInput.element as HTMLInputElement).value).toBe('1,200')
    wrapper.unmount()
  })

  it('DESIGN-01: renders Subtle Stripe chips, negative balance classes, Activity semantics, Light/Dark donut palettes, and essenceInk avatars', async () => {
    expect(budgetScreenRaw).toContain('border-left: 3.5px solid var(--essence);')
    expect(budgetScreenRaw).toMatch(/\.acct-chip\.alert\s*\{[\s\S]*border:\s*1\.5px solid var\(--color-danger\)/)

    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const accounts = createAccountsRepo(dbRef.current)
    const txns = createTransactionsRepo(dbRef.current)

    await accounts.create({
      id: 'acc-saffron',
      name: 'Saffron Save',
      type: 'bank',
      starting_balance: 100000,
      essence_color: '#F6B51E',
      archived: false,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
    })
    await accounts.create({
      id: 'acc-rcbc',
      name: 'RCBC Flex',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#B3282D',
      archived: false,
      credit_limit: 3000000,
      statement_day: 15,
      due_day: 5,
      points_rate: 2500,
    })
    await txns.create({
      id: 'txn-card-unpaid',
      amount: 489000,
      kind: 'expense',
      account_id: 'acc-rcbc',
      to_account_id: null,
      category_id: null,
      date: '2026-06-10',
      note: 'June card bill',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })
    await txns.create({
      id: 'txn-transfer-1',
      amount: 100000,
      kind: 'transfer',
      account_id: 'acc-cash',
      to_account_id: 'acc-bank',
      category_id: null,
      date: '2026-07-12',
      note: 'Top up BPI',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })

    const pinia = createPinia()
    const themeStore = useThemeStore(pinia)
    themeStore.setPreference('light')

    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    await router.push('/')
    await flushPromises()

    // Account chips: Subtle Stripe .essence, .alert override, and .negative balance
    const cashChip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('Cash'))!
    const bpiChip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('BPI'))!
    const cardChip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('RCBC Flex'))!
    expect(cashChip.classes()).toContain('essence')
    expect(cashChip.find('.acct-dot').exists()).toBe(true)
    expect(cashChip.find('.acct-balance').classes()).toContain('negative')
    expect(bpiChip.find('.acct-balance').classes()).not.toContain('negative')
    expect(cardChip.classes()).toContain('alert')

    // Activity Income / Expense / Transfer semantic classes
    const txnRows = wrapper.findAll('.txn')
    const incomeRow = txnRows.find((r) => r.text().includes('July salary'))!
    const expenseRow = txnRows.find((r) => r.text().includes('Groceries'))!
    const transferRow = txnRows.find((r) => r.text().includes('Top up BPI'))!

    expect(incomeRow.find('.txn-badge').classes()).toContain('income')
    expect(incomeRow.find('.txn-amount').classes()).toContain('income')
    expect(expenseRow.find('.txn-badge').classes()).not.toContain('income')
    expect(expenseRow.find('.txn-badge').classes()).not.toContain('transfer')
    expect(expenseRow.find('.txn-amount').classes()).not.toContain('income')
    expect(expenseRow.find('.txn-amount').classes()).not.toContain('transfer')
    expect(transferRow.find('.txn-badge').classes()).toContain('transfer')
    expect(transferRow.find('.txn-amount').classes()).toContain('transfer')

    // Light donut palette + track
    const lightFills = wrapper.findAll('.donut svg path.slice').map((p) => p.attributes('fill'))
    expect(lightFills).toEqual(['#1E3A6E', '#3E7CB1'])
    expect(wrapper.find('.donut svg circle').attributes('stroke')).toBe('#E1E7F0')

    // Switch to Dark mode -> donut palette + track update
    themeStore.setPreference('dark')
    await flushPromises()
    const darkFills = wrapper.findAll('.donut svg path.slice').map((p) => p.attributes('fill'))
    expect(darkFills).toEqual(['#7FA3E0', '#4BB3FD'])
    expect(wrapper.find('.donut svg circle').attributes('stroke')).toBe('#23314D')

    // AccountsScreen: .negative balance + luminance-aware .acct-avatar ink in Dark & Light
    await router.push('/accounts')
    await flushPromises()
    const cashRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'Cash')!
    const bpiRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'BPI')!
    const saffronRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'Saffron Save')!

    expect(cashRow.find('.balance').classes()).toContain('negative')
    expect(bpiRow.find('.balance').classes()).not.toContain('negative')

    expect(cashRow.find('.acct-avatar').attributes('style')).toContain(
      rgb(essenceInk(essenceFor('#1E3A6E', 'dark'))),
    )
    expect(saffronRow.find('.acct-avatar').attributes('style')).toContain(
      rgb(essenceInk(essenceFor('#F6B51E', 'dark'))),
    )
    expect(saffronRow.find('.acct-avatar').attributes('style')).toContain(rgb('#141E35'))

    themeStore.setPreference('light')
    await flushPromises()
    expect(cashRow.find('.acct-avatar').attributes('style')).toContain(rgb('#FFFFFF'))
    expect(saffronRow.find('.acct-avatar').attributes('style')).toContain(rgb('#141E35'))

    // SavingsScreen: luminance-aware .acct-avatar ink
    await router.push('/savings')
    await flushPromises()
    const savingsSaffron = wrapper.findAll('.acct').find((a) => a.find('.acct-name').text() === 'Saffron Save')!
    const savingsBpi = wrapper.findAll('.acct').find((a) => a.find('.acct-name').text() === 'BPI')!
    expect(savingsSaffron.find('.acct-avatar').attributes('style')).toContain(rgb('#141E35'))
    expect(savingsBpi.find('.acct-avatar').attributes('style')).toContain(rgb('#FFFFFF'))

    wrapper.unmount()
  })
})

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
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'))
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

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'))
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

    // Duplicate preset/existing wallet name is rejected inline.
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

    // Back-navigation reconciliation: deselecting Maya & removing Seabank archives both on re-continue.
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

  it('persists Quick 50/30/20 caps, By-category custom caps, and clears caps on Back/Skip', async () => {
    const { wrapper, pinia } = await mountFreshApp(seedStarterDefaults)
    await advanceToStep3(wrapper)
    const store = useLedgerStore(pinia)

    // Quick total 15,000 -> 50/30/20 split for store.liveMonth.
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

    // Back to Step 3 -> switch to By category -> custom caps including Transport.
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

    // Back to Step 3 -> switching back to Quick total clears Transport cap not in 50/30/20.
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

    // Back to Step 3 -> Skip clears all session caps and advances to Step 4.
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

    // Step 4 Hub practice.
    expect(wrapper.find('.step-label').text()).toBe('Step 4 of 5')
    expect(wrapper.find('.btn-primary').text()).toBe('Continue')
    expect(wrapper.findAll('.check-badge.done')).toHaveLength(0)

    await wrapper.findAll('.fallback-btn').find((b) => b.text() === 'Simulate tap')!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.check-badge.done')).toHaveLength(1)
    expect(wrapper.find('.coach-pill').text()).toContain('Log Entry opened!')

    await wrapper.findAll('.fallback-btn').find((b) => b.text() === 'Simulate hold')!.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.check-badge.done')).toHaveLength(2)
    expect(wrapper.findAll('.hub-arc-chip.open')).toHaveLength(4)
    expect(wrapper.find('.coach-pill').text()).toBe("You've got the Hub!")
    expect(wrapper.find('.btn-primary').text()).toBe('Nice — continue')

    // Step 5 completion -> navigates to / and offers tour.
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()
    expect(wrapper.find('.step-label').text()).toBe('Step 5 of 5')
    await wrapper.find('.btn-primary').trigger('click')
    await flushPromises()

    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('budget'))
    expect(localStorage.getItem('mapera.onboarding.v1')).toBe('done')
    expect(localStorage.getItem('mapera.tour.v1')).toBeNull()
    expect(wrapper.find('.tour-offer').exists()).toBe(true)

    // Skip persistence across remount.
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
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'))
    await flushPromises()

    await wrapper.find('.restore-link').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/backup?from=onboarding'))
    await flushPromises()
    expect(wrapper.find('.hub').exists()).toBe(false)

    const backBtn = wrapper.find('[aria-label="Back to Onboarding"]')
    expect(backBtn.exists()).toBe(true)
    await backBtn.trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'))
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
      const nextBtn = wrapper.find('.coach-next')
      expect(nextBtn.text()).toBe(i === expectedStops.length - 1 ? 'Done' : 'Next')
      await nextBtn.trigger('click')
      await flushPromises()
    }

    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/'))
    expect(wrapper.find('.tour-overlay').exists()).toBe(false)
    expect(localStorage.getItem('mapera.tour.v1')).toBe('done')
    expect(wrapper.find('.tour-toast').text()).toContain('Tour finished · Replay anytime in More → App guide')

    // Replay from More → App guide and verify Skip tour.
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
    expect(wrapper.find('.tour-toast').text()).toContain('Guide skipped · Replay anytime in More → App guide')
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
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('onboarding'))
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
