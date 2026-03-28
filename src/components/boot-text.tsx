import { useEffect, useState } from "react"

const CHARSET = "\\/|_.`*@#$%&ABCDEF0123456789"

type BootTextProps = {
  children: string
  className?: string
  duration?: number  // total ms to resolve the full string, default 600
}

export function BootText({ children, className, duration = 600 }: BootTextProps) {
  const [display, setDisplay] = useState("")

  useEffect(() => {
    const text = children
    let raf: number
    const start = performance.now()

    function tick() {
      const elapsed = performance.now() - start
      const progress = Math.min(elapsed / duration, 1)
      const resolved = Math.floor(progress * text.length)

      let result = text.slice(0, resolved)
      if (resolved < text.length) {
        result += CHARSET[Math.floor(Math.random() * CHARSET.length)]
      }

      setDisplay(result)

      if (elapsed < duration) {
        raf = requestAnimationFrame(tick)
      } else {
        setDisplay(text)
      }
    }

    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      setDisplay("")
    }
  }, [children, duration])

  return <span className={className}>{display}</span>
}
