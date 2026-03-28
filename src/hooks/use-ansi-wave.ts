// hooks/useAnsiWave.ts
import { useEffect } from "react"

const RAMP = [' ', '.', ':', 'o', 'O', '0', '@']
const ALPHAS = [0, 0.12, 0.22, 0.35, 0.5, 0.65, 0.85]
const COLOR = '80, 80, 150'
const CHAR_W = 11
const CHAR_H = 18

export function useAnsiWave(id: string) {
    useEffect(() => {
        const canvas = document.getElementById(id) as HTMLCanvasElement
        if (!canvas) return
        const ctx = canvas.getContext('2d')!
        let t = 0
        let raf: number

        function resize() {
            canvas.width = canvas.offsetWidth
            canvas.height = canvas.offsetHeight
        }

        function sineVal(c: number, r: number, time: number) {
            const x = c * 0.13
            const y = r * 0.28
            const v1 = Math.sin(x * 1.1 + time * 0.55)
            const v2 = Math.sin(x * 0.45 + y * 0.35 - time * 0.3)
            const v3 = Math.sin(x * 0.7 - y * 0.2 + time * 0.4)
            return (v1 + v2 + v3) / 3
        }

        function draw() {
            const cols = Math.ceil(canvas.width / CHAR_W) + 1
            const rows = Math.ceil(canvas.height / CHAR_H) + 1

            ctx.clearRect(0, 0, canvas.width, canvas.height)
            ctx.font = `${CHAR_H - 4}px 'JetBrains Mono', monospace`
            ctx.textBaseline = 'top'

            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const v = sineVal(c, r, t)
                    const norm = (v + 1) / 2
                    const idx = Math.min(Math.floor(norm * RAMP.length), RAMP.length - 1)
                    const ch = RAMP[idx]
                    if (ch === ' ') continue
                    ctx.fillStyle = `rgba(${COLOR}, ${ALPHAS[idx]})`
                    ctx.fillText(ch, c * CHAR_W, r * CHAR_H)
                }
            }

            t += 0.01
            raf = requestAnimationFrame(draw)
        }

        resize()
        window.addEventListener('resize', resize)
        draw()

        return () => {
            cancelAnimationFrame(raf)
            window.removeEventListener('resize', resize)
        }
    }, [id])
}