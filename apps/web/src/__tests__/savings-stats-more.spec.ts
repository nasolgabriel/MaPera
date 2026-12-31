import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createSqlJsDriver } from '../db/drivers/sqljsDriver'
import { seed } from '../db/seed'
import { createAccountsRepo } from '../db/repositories/accountsRepo'
import { createGoalsRepo } from '../db/repositories/goalsRepo'
import { createInvestmentValuesRepo } from '../db/repositories/investmentValuesRepo'
import { createBudgetsRepo } from '../db/repositories/budgetsRepo'
import { createTransactionsRepo } from '../db/repositories/transactionsRepo'
import App from '../App.vue'
import { router } from '../router'
import { pinSeedClock } from '../test/seedClock'
import { useThemeStore } from '../stores/theme'
import { essenceFor, essenceInk } from '../theme/essence'
import { findRewardPreset } from '../data/cardRewardPresets'
import { serializeRewardConfig } from '../domain/rewards'
import budgetScreenRaw from '../screens/BudgetScreen.vue?raw'
import { dbRef } from './helpers/appHarness'

vi.mock('../db', async () => (await import('./helpers/appHarness')).dbMock)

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
    await cash.find('.acct-main').trigger('click')
    await flushPromises()

    const sheet = wrapper.find('[role="dialog"]')
    expect(sheet.attributes('aria-label')).toBe('Edit account')
    expect((sheet.find('input[aria-label="Account name"]').element as HTMLInputElement).value).toBe('Cash')
    expect(sheet.findAll('.swatch')).toHaveLength(12)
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
    await cash.find('.acct-main').trigger('click')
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
    expect(sheet.findAll('.sheen-swatch')).toHaveLength(6)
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

    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (3)')
    expect(wrapper.findAll('.acct').filter((a) => a.find('.name').text() === 'Cash')).toHaveLength(2)

    const secondCash = wrapper.findAll('.acct').filter((a) => a.find('.name').text() === 'Cash')[1]!
    await secondCash.find('.acct-main').trigger('click')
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

    const bpiRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'BPI')!
    await bpiRow.find('.acct-main').trigger('click')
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

    const dupBpi = wrapper.findAll('.acct').filter((a) => a.find('.name').text() === 'BPI')[1]!
    await dupBpi.find('.acct-main').trigger('click')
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

    const bpiRow = wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'BPI')!
    await bpiRow.find('.acct-main').trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    await sheet.find('.archive-btn').trigger('click')
    await sheet.find('.archive-confirm-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.ui-group-title').text()).toBe('Active accounts (1)')

    await wrapper.find('.acct .acct-main').trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    expect((sheet.find('.archive-btn').element as HTMLButtonElement).disabled).toBe(true)
    expect(sheet.find('.archive-hint').text()).toBe('Keep at least one active account.')
    await sheet.find('.cancel').trigger('click')
    await flushPromises()

    await router.push('/')
    await flushPromises()
    expect(wrapper.text()).toContain('Your accounts (1)')
    const chipNames = wrapper.findAll('.acct-chip .acct-name').map((n) => n.text())
    expect(chipNames).toEqual(['Cash'])
    expect(wrapper.text()).toContain('July salary')
    expect(wrapper.text()).toContain('Groceries')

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

    await wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'Amex Blue')!.find('.acct-main').trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    expect((sheet.find('input[aria-label="Starting balance"]').element as HTMLInputElement).value).toBe('-12,345.50')
    expect((sheet.find('input[aria-label="Credit limit"]').element as HTMLInputElement).value).toBe('30,000')
    expect((sheet.find('input[aria-label="Pesos per point"]').element as HTMLInputElement).value).toBe('1,000')
    await sheet.find('.cancel').trigger('click')
    await flushPromises()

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

    await router.push('/discounts')
    await flushPromises()
    const fareInput = wrapper.find('.base-input')
    expect(fareInput.attributes('type')).toBe('text')
    expect(fareInput.attributes('inputmode')).toBe('decimal')
    await fareInput.setValue('1250')
    expect((fareInput.element as HTMLInputElement).value).toBe('1,250')
    expect(wrapper.find('.discounted').text()).toContain('1,000.00')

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

    await wrapper.find('.goal-add').trigger('click')
    await flushPromises()
    const addAmount = wrapper.find('[role="dialog"][aria-label="Add to Laptop fund"] input[aria-label="Amount to add"]')
    expect(addAmount.attributes('type')).toBe('text')
    expect(addAmount.attributes('inputmode')).toBe('decimal')
    await addAmount.setValue('2500')
    expect((addAmount.element as HTMLInputElement).value).toBe('2,500')
    await wrapper.find('[role="dialog"][aria-label="Add to Laptop fund"] .cancel').trigger('click')
    await flushPromises()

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

    const cashChip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('Cash'))!
    const bpiChip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('BPI'))!
    const cardChip = wrapper.findAll('.acct-chip').find((c) => c.text().includes('RCBC Flex'))!
    expect(cashChip.classes()).toContain('essence')
    expect(cashChip.find('.acct-dot').exists()).toBe(true)
    expect(cashChip.find('.acct-balance').classes()).toContain('negative')
    expect(bpiChip.find('.acct-balance').classes()).not.toContain('negative')
    expect(cardChip.classes()).toContain('alert')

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

    const lightFills = wrapper.findAll('.donut svg path.slice').map((p) => p.attributes('fill'))
    expect(lightFills).toEqual(['#7FA3E0', '#4BB3FD'])
    expect(wrapper.find('.donut svg circle').attributes('stroke')).toBe('rgba(255, 255, 255, 0.14)')

    themeStore.setPreference('dark')
    await flushPromises()
    const darkFills = wrapper.findAll('.donut svg path.slice').map((p) => p.attributes('fill'))
    expect(darkFills).toEqual(['#7FA3E0', '#4BB3FD'])
    expect(wrapper.find('.donut svg circle').attributes('stroke')).toBe('rgba(255, 255, 255, 0.14)')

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

    await router.push('/savings')
    await flushPromises()
    const savingsSaffron = wrapper.findAll('.acct').find((a) => a.find('.acct-name').text() === 'Saffron Save')!
    const savingsBpi = wrapper.findAll('.acct').find((a) => a.find('.acct-name').text() === 'BPI')!
    expect(savingsSaffron.find('.acct-avatar').attributes('style')).toContain(rgb('#141E35'))
    expect(savingsBpi.find('.acct-avatar').attributes('style')).toContain(rgb('#FFFFFF'))

    wrapper.unmount()
  })

  it('R4: applying a PH reward preset while editing an existing card only changes reward fields and switching away from credit clears card-only fields', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const accountsRepo = createAccountsRepo(dbRef.current)
    const txnsRepo = createTransactionsRepo(dbRef.current)

    await accountsRepo.create({
      id: 'acc-rcbc',
      name: 'RCBC Classic',
      type: 'credit_card',
      starting_balance: -450000,
      essence_color: '#1E3A6E',
      archived: false,
      credit_limit: 5000000,
      statement_day: 15,
      due_day: 5,
      points_rate: 3600,
      sheen_color: '#FFE08A',
      reward_config: null,
    })
    await txnsRepo.create({
      id: 'txn-existing-cc',
      amount: 120000,
      kind: 'expense',
      account_id: 'acc-rcbc',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-07-10',
      note: 'Existing dinner',
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/accounts')
    await flushPromises()

    await wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'RCBC Classic')!.find('.acct-main').trigger('click')
    await flushPromises()

    let sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    const mayaBtn = sheet.findAll('.preset-chip').find((b) => b.text().trim() === 'Maya Black')!
    await mayaBtn.trigger('click')
    await flushPromises()

    // Non-reward fields remain completely untouched
    expect((sheet.find('input[aria-label="Account name"]').element as HTMLInputElement).value).toBe('RCBC Classic')
    expect((sheet.find('input[aria-label="Starting balance"]').element as HTMLInputElement).value).toBe('-4,500')
    expect((sheet.find('input[aria-label="Credit limit"]').element as HTMLInputElement).value).toBe('50,000')
    expect((sheet.find('input[aria-label="Statement day"]').element as HTMLInputElement).value).toBe('15')
    expect((sheet.find('input[aria-label="Due day"]').element as HTMLInputElement).value).toBe('5')
    expect(sheet.find('.sheen-swatch.picked').attributes('aria-label')).toBe('Sheen color Champagne Gold')

    // Reward fields reflect Maya Black preset
    expect((sheet.find('input[aria-label="Reward unit label"]').element as HTMLInputElement).value).toBe('Maya Miles')
    expect((sheet.find('input[aria-label="Pesos per mile"]').element as HTMLInputElement).value).toBe('40')

    await sheet.find('.save').trigger('click')
    await flushPromises()

    const updatedCard = await accountsRepo.getById('acc-rcbc')
    expect(updatedCard).toMatchObject({
      name: 'RCBC Classic',
      type: 'credit_card',
      starting_balance: -450000,
      essence_color: '#1E3A6E',
      credit_limit: 5000000,
      statement_day: 15,
      due_day: 5,
      points_rate: 4000,
      sheen_color: '#FFE08A',
      reward_config: serializeRewardConfig(findRewardPreset('maya-black')!.config),
    })
    const existingTxn = await txnsRepo.getById('txn-existing-cc')
    expect(existingTxn).toMatchObject({ amount: 120000, account_id: 'acc-rcbc', note: 'Existing dinner' })

    // Switching account type away from credit_card clears card-only fields cleanly on save
    await wrapper.findAll('.acct').find((a) => a.find('.name').text() === 'RCBC Classic')!.find('.acct-main').trigger('click')
    await flushPromises()
    sheet = wrapper.find('[role="dialog"][aria-label="Edit account"]')
    await sheet.findAll('.type').find((t) => t.text() === 'bank')!.trigger('click')
    await flushPromises()
    await sheet.find('.save').trigger('click')
    await flushPromises()

    const converted = await accountsRepo.getById('acc-rcbc')
    expect(converted).toMatchObject({
      id: 'acc-rcbc',
      name: 'RCBC Classic',
      type: 'bank',
      starting_balance: -450000,
      credit_limit: null,
      statement_day: null,
      due_day: null,
      points_rate: null,
      sheen_color: null,
      reward_config: null,
    })

    wrapper.unmount()
  })

  it('R1/R3: StatisticsScreen cardLink displays "Payment due" for pending due dates without flagging red', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    await createAccountsRepo(dbRef.current).create({
      id: 'acc-pending',
      name: 'BPI Rewards',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#B3282D',
      archived: false,
      credit_limit: 5000000,
      statement_day: 25,
      due_day: 20, // dueDate = 2026-07-20 >= SEED_TODAY (2026-07-14)
      points_rate: 3500,
    })
    await createTransactionsRepo(dbRef.current).create({
      id: 'txn-pending-jun',
      amount: 400000,
      kind: 'expense',
      account_id: 'acc-pending',
      to_account_id: null,
      category_id: 'cat-food',
      date: '2026-06-10',
      note: null,
      discount_rule_id: null,
      recurring_id: null,
      saved_item_id: null,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/stats')
    await flushPromises()

    await wrapper.findAll('.tab').find((b) => b.text() === 'Budget')!.trigger('click')
    await flushPromises()

    const link = wrapper.find('.card-link')
    expect(link.exists()).toBe(true)
    expect(link.classes()).not.toContain('bad')
    expect(link.text()).toContain('BPI Rewards')
    expect(link.text()).toContain('Payment due')

    wrapper.unmount()
  })
})
