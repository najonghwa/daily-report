// 6공장 통합 현황(plant.html) 진입점 — CpHf 대시보드(main.jsx)와 같은 글꼴·디자인 토큰을 싣는다
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../fonts.css'
import '../index.css'
import PlantApp from './PlantApp.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <PlantApp />
  </StrictMode>,
)
