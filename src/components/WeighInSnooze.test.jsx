// @vitest-environment jsdom
import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: mocks.maybeSingle }),
        }),
      }),
    }),
    rpc: mocks.rpc,
  },
}))

import {
  WeighInSnooze,
  DEFAULT_SNOOZE_MINUTES,
  MAX_DAILY_SNOOZES,
  SNOOZE_MINUTE_OPTIONS,
} from './WeighInSnooze'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.maybeSingle.mockResolvedValue({
    data: { snoozes_used: 0, next_snooze_at: null },
    error: null,
  })
  mocks.rpc.mockResolvedValue({
    data: { snoozes_used: 1, remaining: 2, next_snooze_at: new Date().toISOString() },
    error: null,
  })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      ready: Promise.resolve({
        pushManager: {
          getSubscription: () => Promise.resolve({
            endpoint: 'https://fcm.googleapis.com/test',
          }),
        },
      }),
    },
  })
  HTMLElement.prototype.scrollTo = vi.fn()
})

afterEach(() => {
  cleanup()
  delete navigator.serviceWorker
})

describe('weigh-in reminder snooze wheel', () => {
  test('defaults to ten minutes in five-minute intervals', () => {
    expect(DEFAULT_SNOOZE_MINUTES).toBe(10)
    expect(MAX_DAILY_SNOOZES).toBe(3)
    expect(SNOOZE_MINUTE_OPTIONS).toEqual([
      5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60,
    ])
  })

  test('schedules the default 10-minute snooze through the server', async () => {
    render(<WeighInSnooze userId="user-1" openInitially />)
    const button = await screen.findByRole('button', {
      name: 'Remind me in 10 min',
    })
    await waitFor(() => expect(button.disabled).toBe(false))
    fireEvent.click(button)

    expect(mocks.rpc).toHaveBeenCalledWith(
      'snooze_weigh_in_reminder',
      {
        p_endpoint: 'https://fcm.googleapis.com/test',
        p_minutes: 10,
      },
    )
    expect(await screen.findByText(/2 snoozes left today/)).toBeTruthy()
  })

  test('allows a user to choose 20 minutes on the wheel', async () => {
    render(<WeighInSnooze userId="user-1" openInitially />)
    await screen.findByRole('button', { name: 'Remind me in 10 min' })
    fireEvent.click(screen.getByRole('option', { name: '20 minutes' }))
    expect(screen.getByRole('button', { name: 'Remind me in 20 min' })).toBeTruthy()
  })

  test('does not offer a fourth snooze', async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: { snoozes_used: 3, next_snooze_at: null },
      error: null,
    })
    render(<WeighInSnooze userId="user-1" />)
    const button = await screen.findByRole('button', {
      name: 'Snooze unavailable',
    })
    expect(button.disabled).toBe(true)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
})
