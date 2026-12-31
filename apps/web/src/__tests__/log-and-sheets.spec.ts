import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createSqlJsDriver } from '../db/drivers/sqljsDriver'
import { seed, seedStarterDefaults } from '../db/seed'
import { createAccountsRepo } from '../db/repositories/accountsRepo'
import { createGoalsRepo } from '../db/repositories/goalsRepo'
import { createSavedItemsRepo } from '../db/repositories/savedItemsRepo'
import { createTransactionsRepo } from '../db/repositories/transactionsRepo'
import App from '../App.vue'
import { router } from '../router'
import { pinSeedClock } from '../test/seedClock'
import { useLedgerStore } from '../stores/ledger'
import { dbRef } from './helpers/appHarness'

vi.mock('../db', async () => (await import('./helpers/appHarness')).dbMock)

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

    await wrapper.find('[aria-label="Account"]').trigger('click')
    await flushPromises()
    const acctSheet = wrapper.find('[role="dialog"][aria-label="Account"]')
    expect(acctSheet.exists()).toBe(true)
    await acctSheet.findAll('.option').find((o) => o.text().includes('BPI'))!.trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Account"]').text()).toContain('BPI')

    await wrapper.find('[aria-label="Date"]').trigger('click')
    await flushPromises()
    const dateSheet = wrapper.find('[role="dialog"][aria-label="Transaction date"]')
    expect(dateSheet.exists()).toBe(true)
    await dateSheet.find('[aria-label="July 20, 2026"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Date"]').text()).toContain('Jul 20, 2026')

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

    await wrapper.find('.base-input').setValue('11')
    await flushPromises()
    await wrapper.find('.log-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.yearly').text()).toBe('You saved ₱ 2.25 with discounts this year')
    wrapper.unmount()
  })

  it('R3: prefills LogSheet from ?kind=saving&to=<cardId>&amount=<centavos>, keeps Saving tab label, and rejects malformed query values', async () => {
    dbRef.current = await createSqlJsDriver()
    await seed(dbRef.current)
    const accountsRepo = createAccountsRepo(dbRef.current)
    await accountsRepo.create({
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
    await accountsRepo.create({
      id: 'acc-archived-card',
      name: 'Old Card',
      type: 'credit_card',
      starting_balance: 0,
      essence_color: '#1E3A6E',
      archived: true,
      credit_limit: 3000000,
      statement_day: 15,
      due_day: 5,
      points_rate: null,
    })

    const wrapper = mount(App, { global: { plugins: [createPinia(), router] } })
    await router.push('/log?kind=saving&to=acc-rcbc&amount=489050')
    await flushPromises()

    const savingTab = wrapper.findAll('button[role="tab"]').find((b) => b.text().trim() === 'Saving')!
    expect(savingTab.exists()).toBe(true)
    expect(savingTab.attributes('aria-selected')).toBe('true')
    expect(wrapper.find('[aria-label="From account"]').text()).toContain('Cash')
    expect(wrapper.find('[aria-label="To account"]').text()).toContain('RCBC Flex')
    expect(wrapper.find('.amount-display').text()).toContain('4,890.50')

    await wrapper.find('.save').trigger('click')
    await flushPromises()

    const txns = await createTransactionsRepo(dbRef.current).list()
    expect(
      txns.some(
        (t) =>
          t.kind === 'transfer' &&
          t.account_id === 'acc-cash' &&
          t.to_account_id === 'acc-rcbc' &&
          t.amount === 489050,
      ),
    ).toBe(true)

    // Invalid/malformed ?amount= values and archived/missing ?to= IDs are ignored safely
    for (const badAmount of ['1e5', '0', '-100', '12.5', 'abc']) {
      await router.push('/')
      await flushPromises()
      await router.push(`/log?kind=saving&to=acc-archived-card&amount=${badAmount}`)
      await flushPromises()

      expect(wrapper.find('.amount-display').text()).toContain('₱0.00')
      expect(wrapper.find('[aria-label="To account"]').text()).not.toContain('Old Card')
    }

    await router.push('/')
    await flushPromises()
    await router.push('/log?kind=saving&to=does-not-exist&amount=50000')
    await flushPromises()
    expect(wrapper.find('.amount-display').text()).toContain('500.00')
    expect(wrapper.find('[aria-label="To account"]').text()).not.toContain('does-not-exist')

    wrapper.unmount()
  })
})
