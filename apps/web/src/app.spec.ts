import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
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
import { pinSeedClock } from './test/seedClock'
import { useLockStore } from './stores/lock'
import { useThemeStore } from './stores/theme'
import { useLedgerStore } from './stores/ledger'

// Screens call store.load() → getDb() on mount; point it at a fresh in-memory driver
// so the smoke tests never touch the real jeep-sqlite/jsdom path.
const { dbRef } = vi.hoisted(() => ({ dbRef: { current: null as SqlDriver | null } }))
vi.mock('./db', () => ({
  getDb: async () => dbRef.current,
  setDbKey: () => undefined,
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
    // B3 Budget home: month switcher header + recents label are always rendered.
    expect(wrapper.text()).toContain('recent')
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
  })

  it('leaves the app open when no PIN has been set', async () => {
    const wrapper = await mountApp('/')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('recent')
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
    expect(wrapper.text()).not.toContain('recent')
    expect(wrapper.find('.hub').exists()).toBe(false)

    await typePin(wrapper, '9317')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('recent')
  })

  it('rejects a wrong PIN and keeps the ledger hidden', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '1111')

    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Wrong PIN')
    expect(wrapper.text()).not.toContain('recent')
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

  it('holds the session through a short trip away, relocks after the grace window', async () => {
    await enrol('9317')

    const wrapper = await mountApp('/')
    await typePin(wrapper, '9317')
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)

    const away = Date.now()
    window.dispatchEvent(new Event('blur'))
    vi.setSystemTime(new Date(away + 29_000))
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)

    window.dispatchEvent(new Event('blur'))
    vi.setSystemTime(new Date(away + 61_000))
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('recent')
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

  it('mounts every route cleanly on starter defaults with zero NaN/undefined errors', async () => {
    dbRef.current = await createSqlJsDriver()
    await seedStarterDefaults(dbRef.current)
    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })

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
    const pinia = createPinia()
    const wrapper = mount(App, { global: { plugins: [pinia, router] } })
    await router.push('/log')
    await flushPromises()

    const dateInput = wrapper.find('input[type="date"]').element as HTMLInputElement
    expect(dateInput.value).toBe('2026-07-14')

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
    wrapper.unmount()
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
