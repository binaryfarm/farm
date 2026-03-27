import "@fontsource-variable/jetbrains-mono"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { RouterProvider } from "react-router-dom"

import "./index.css"
import { TooltipProvider } from "@/components/ui/tooltip.tsx"
import { router } from "./router.tsx"

document.documentElement.classList.add("dark", "scrollbar-transparent")

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>
  </StrictMode>
)
