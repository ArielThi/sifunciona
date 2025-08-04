import { NextResponse } from "next/server"
import connectDB from "@/lib/mongodb"
import HistorialTemp from "@/models/HistorialTemp"
import HistorialHum from "@/models/HistorialHum"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  try {
    await connectDB()

    const { searchParams } = new URL(request.url)
    const range = searchParams.get("range") || "24h"

    // Calcular fecha de inicio basada en el rango
    const now = new Date()
    const startDate = new Date()

    switch (range) {
      case "24h":
        startDate.setHours(now.getHours() - 24)
        break
      case "7d":
        startDate.setDate(now.getDate() - 7)
        break
      case "30d":
        startDate.setDate(now.getDate() - 30)
        break
      default:
        startDate.setHours(now.getHours() - 24)
    }

    // Obtener datos de temperatura y humedad
    const [tempData, humData] = await Promise.all([
      HistorialTemp.find({
        idInfoIncubadora: 1,
        fechaRegistro: { $gte: startDate },
      })
        .sort({ fechaRegistro: 1 })
        .lean(),

      HistorialHum.find({
        idInfoIncubadora: 1,
        fechaRegistro: { $gte: startDate },
      })
        .sort({ fechaRegistro: 1 })
        .lean(),
    ])

    // Combinar datos por timestamp
    const combinedData = []
    const tempMap = new Map()
    const humMap = new Map()

    // Crear mapas por timestamp - promediando sensores
    tempData.forEach((item) => {
      const timeKey = new Date(item.fechaRegistro).toISOString().slice(0, 16)
      if (!tempMap.has(timeKey)) {
        tempMap.set(timeKey, [])
      }
      tempMap.get(timeKey).push(item.temperatura)
    })

    humData.forEach((item) => {
      const timeKey = new Date(item.fechaRegistro).toISOString().slice(0, 16)
      if (!humMap.has(timeKey)) {
        humMap.set(timeKey, [])
      }
      humMap.get(timeKey).push(item.humedad)
    })

    // Combinar datos y promediar
    const allTimeKeys = new Set([...tempMap.keys(), ...humMap.keys()])

    Array.from(allTimeKeys)
      .sort()
      .forEach((timeKey) => {
        const date = new Date(timeKey)
        const tempValues = tempMap.get(timeKey) || []
        const humValues = humMap.get(timeKey) || []

        const avgTemp = tempValues.length > 0 ? tempValues.reduce((a, b) => a + b, 0) / tempValues.length : 0
        const avgHum = humValues.length > 0 ? humValues.reduce((a, b) => a + b, 0) / humValues.length : 0

        combinedData.push({
          time: date.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }),
          temperatura: Number(avgTemp.toFixed(2)),
          humedad: Number(avgHum.toFixed(2)),
          timestamp: date.toISOString(),
        })
      })

    return NextResponse.json(combinedData)
  } catch (error) {
    console.error("Error al obtener datos históricos:", error)
    return NextResponse.json({ error: "Error al obtener datos históricos" }, { status: 500 })
  }
}
