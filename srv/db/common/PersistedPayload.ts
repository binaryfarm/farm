export class PersistedPayload {
  from<TValue extends object>(value: TValue): Omit<TValue, "__tablename__"> {
    const entries = Object.entries(value).filter(
      ([key, entry]) => key !== "__tablename__" && entry !== undefined
    )
    return Object.fromEntries(entries) as Omit<TValue, "__tablename__">
  }

  pick<TValue extends object, TKey extends keyof TValue>(
    value: TValue,
    ...keys: TKey[]
  ): Partial<Pick<TValue, TKey>> {
    return Object.fromEntries(
      keys
        .filter((key) => value[key] !== undefined)
        .map((key) => [key, value[key]])
    ) as Partial<Pick<TValue, TKey>>
  }
}

export const persistedPayload = new PersistedPayload()
