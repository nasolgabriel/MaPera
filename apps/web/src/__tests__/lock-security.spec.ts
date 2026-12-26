import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createSqlJsDriver } from '../db/drivers/sqljsDriver'
import { seed } from '../db/seed'
import App from '../App.vue'
import { router } from '../router'
import { pinSeedClock } from '../test/seedClock'
import { useLockStore } from '../stores/lock'
import { dbRef, dbKeyRef } from './helpers/appHarness'

vi.mock('../db', async () => (await import('./helpers/appHarness')).dbMock)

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

  it('offers and unlocks with biometrics on cold start when the wrapped DB key is stored', async () => {
    const biometric = await import('../lock/biometric')
    const statusSpy = vi.spyOn(biometric, 'biometryStatus').mockResolvedValue({
      available: true,
      label: 'Fingerprint',
    })
    const promptSpy = vi.spyOn(biometric, 'promptBiometric').mockResolvedValue(true)

    let vaultKey: string | null = null
    const originalNative = window.MaperaNative
    window.MaperaNative = {
      ...originalNative,
      saveBiometricDbKey: (k: string) => {
        vaultKey = k
        return true
      },
      loadBiometricDbKey: () => vaultKey,
      hasBiometricDbKey: () => vaultKey !== null,
      clearBiometricDbKey: () => {
        vaultKey = null
      },
    }

    try {
      await enrol('9317')
      const setupWrapper = await mountApp('/lock')
      await typePin(setupWrapper, '9317').catch(() => undefined)
      await lockStore.unlockWithPin('9317')
      expect(await lockStore.setBiometric(true)).toBe(true)
      expect(vaultKey).toBeTruthy()
      const savedKey = vaultKey
      setupWrapper.unmount()

      // Simulate cold start: in-memory DB key cleared, wrapped key remains in Keystore
      dbKeyRef.current = null
      const wrapper = await mountApp('/')
      await vi.waitFor(() => expect(lockStore.locked).toBe(false))
      expect(promptSpy).toHaveBeenCalled()
      expect(dbKeyRef.current).toBe(savedKey)
      wrapper.unmount()

      // Disabling biometrics clears the wrapped key
      expect(await lockStore.setBiometric(false)).toBe(true)
      expect(vaultKey).toBeNull()
    } finally {
      window.MaperaNative = originalNative
      statusSpy.mockRestore()
      promptSpy.mockRestore()
    }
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
      const away = Date.now()
      window.dispatchEvent(new Event('blur'))
      vi.setSystemTime(new Date(away + 61_000))
      window.dispatchEvent(new Event('focus'))
      await flushPromises()
      expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)

      const hiddenAt = Date.now()
      setVisibility('hidden')
      vi.setSystemTime(new Date(hiddenAt + 29_000))
      setVisibility('visible')
      await flushPromises()
      expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(false)
      expect(dbKeyRef.current).not.toBeNull()

      setVisibility('hidden')
      vi.setSystemTime(new Date(hiddenAt + 91_000))
      setVisibility('visible')
      await flushPromises()
      expect(wrapper.find('[aria-label="MaPera is locked"]').exists()).toBe(true)
      expect(dbKeyRef.current).toBeNull()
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
    expect(wrapper.text()).toContain('do not match')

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

    const changeBtn = wrapper.findAll('.row.action').find((r) => r.text().includes('Change PIN'))!
    await changeBtn.trigger('click')
    await flushPromises()
    await typePin(wrapper, '1111')
    await typePin(wrapper, '2580')
    await typePin(wrapper, '2580')
    expect(wrapper.text()).toContain('Wrong PIN')

    await typePin(wrapper, '9317')
    await typePin(wrapper, '2580')
    await typePin(wrapper, '2580')
    expect(wrapper.text()).toContain('PIN changed.')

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
