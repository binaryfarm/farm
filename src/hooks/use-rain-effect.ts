// hooks/useMatrixRain.ts
import { useEffect } from "react"

const CHARSET = "@#$%&ABCDEF0123456789"
const CHAR_W = 9
const CHAR_H = 12

type Glyph = {
    r: string
    c: { r: number; g: number; b: number }
    x: number
    y: number
}

function sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms))
}

export function useMatrixRain(id: string) {
    useEffect(() => {
        const canvas = document.getElementById(id) as HTMLCanvasElement
        if (!canvas) return

        const ctx = canvas.getContext("2d")!
        let glyphs: Glyph[] = []
        let running = true
        let raf: number

        function buildGrid() {
            canvas.width = canvas.offsetWidth
            canvas.height = canvas.offsetHeight
            const cols = Math.floor(canvas.width / CHAR_W)
            const rows = Math.floor(canvas.height / CHAR_H)
            glyphs = []
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    glyphs.push({
                        r: CHARSET[Math.floor(Math.random() * CHARSET.length)],
                        c: { r: 12, g: 12, b: 13 },
                        x: x * CHAR_W,
                        y: y * CHAR_H,
                    })
                }
            }
        }
        function getDropCount() {
            const cols = Math.floor(canvas.width / CHAR_W)
            return Math.floor(cols * 0.25) // 40% of columns active at any time
        }
        function clamp(value: number, min: number): number {
            return value < min ? min : value
        }
        function render() {
            if (!running) return
            ctx.clearRect(0, 0, canvas.width, canvas.height)
            ctx.font = `${CHAR_H}px 'JetBrains Mono', monospace`
            ctx.textBaseline = 'top'

            for (const g of glyphs) {
                ctx.fillStyle = `rgb(${g.c.r},${g.c.g},${g.c.b})`
                ctx.fillText(g.r, g.x, g.y)

                g.c.r -= g.c.r <= 0 ? 0 : 5
                g.c.b -= g.c.b <= 0 ? 0 : 5
                g.c.g -= g.c.g <= 1 ? 1 : 1

                if (Math.random() * 100 >= 80) {
                    g.r = CHARSET[Math.floor(Math.random() * CHARSET.length)]
                }
                g.c.r = clamp(g.c.r, 12)
                g.c.g = clamp(g.c.g, 12)
                g.c.b = clamp(g.c.b, 13)
            }

            raf = requestAnimationFrame(render)
        }

        async function drop() {
            while (running) {
                const cols = Math.floor(canvas.width / CHAR_W)
                const rows = Math.floor(canvas.height / CHAR_H)
                const x = Math.floor(Math.random() * cols)
                const s = Math.floor(Math.random() * 200)

                for (let y = 0; y < rows; y++) {
                    if (!running) break
                    const idx = x + cols * y
                    const g = glyphs[idx]
                    if (!g) break
                    g.c.r = 255
                    g.c.g = 255
                    g.c.b = 255
                    await sleep(s)
                }
            }
        }

        buildGrid()
        window.addEventListener("resize", buildGrid)
        render()
        const count = getDropCount()
        for (let i = 0; i < count; i++) {
            drop()
        }

        return () => {
            running = false
            cancelAnimationFrame(raf)
            window.removeEventListener("resize", buildGrid)
        }
    }, [id])
}