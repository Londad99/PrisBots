import { createContext, useContext } from 'react'

/** Las pestañas del panel de la operadora, para saltar de una a otra desde un aviso. */
const TABS = ['outbox', 'replies', 'guide', 'assistant', 'packages'] as const
export type OperatorTab = (typeof TABS)[number]

export const isOperatorTab = (value: string | null): value is OperatorTab => TABS.some((tab) => tab === value)

export const OperatorTabContext = createContext<(tab: OperatorTab) => void>(() => undefined)

export const useGoToTab = () => useContext(OperatorTabContext)
