# VigíaHidro Ensenada — Mapa Regional de Riesgo Hidrometeorológico

Aplicación GIS interactiva para visualizar de un vistazo qué **regiones y delegaciones del municipio de Ensenada, Baja California** presentan mayor riesgo de **inundación** y **deslizamiento** en las próximas **12 h, 24 h, 48 h y 72 h**.

Conserva el estilo visual editorial, el motor cartográfico Leaflet, la superposición de los **75 elementos reales de `src/data/arroyosEnsenada.json`** y los servicios gratuitos sin API key (Open-Meteo, OpenStreetMap/Overpass y RainViewer).

---

## Cobertura regional (18 zonas Voronoi)

Malla geográfica contigua recortada a la costa y territorio municipal de Ensenada (de La Misión a Punta Colonet y Sierra de Juárez):

- **Urbano / Bahía:** El Sauzal, Ensenada Centro, Chapultepec, Maneadero, La Bufadora / Punta Banda.
- **Valle Norte:** La Misión, Valle de Guadalupe / Francisco Zarco, San Antonio de las Minas, Valle de San Rafael / Necua.
- **Valle / Sierra:** Ojos Negros, Sierra de Juárez, Sierra de Juárez Sur / El Álamo.
- **Corredor Sur:** Uruapan / La Grulla, Santo Tomás, Puerto San José / Costa Sur, San Vicente, Eréndira, Punta Colonet.

---

## Funcionalidades principales

- **Pronóstico batch real (Open-Meteo Forecast):** una sola petición por lotes para las 18 zonas con `past_days=5`, `forecast_days=3`, `hourly=precipitation` y las 4 capas de humedad real del suelo con datos en Ensenada (`soil_moisture_0_to_1cm`, `soil_moisture_1_to_3cm`, `soil_moisture_3_to_9cm`, `soil_moisture_9_to_27cm`). No se usan `0_to_7cm` ni `7_to_28cm`.
- **Susceptibilidad real del terreno (en caché):** elevación y pendiente real calculada con **Open-Meteo Elevation** (matriz Horn 3×3 por zona en 2 llamadas batch), más distancia y densidad respecto a cauces, presas y acantilados de `arroyosEnsenada.json` y opción de sumar cauces adicionales desde **Overpass API (OSM)**.
- **Caché inteligente en `localStorage`:**
  - Terreno DEM (`ensenada_regional_terrain_v1`): **persistente** con botón de recálculo manual.
  - Pronóstico regional (`ensenada_regional_forecast_v1`): expiración de **30 minutos** con botón **Actualizar pronóstico**.
- **Mapa de riesgo interactivo sin bloqueos:**
  - Escala de 4 niveles: **Bajo (0–29, verde)**, **Medio (30–54, amarillo)**, **Alto (55–74, naranja)** y **Crítico (75–100, rojo)**.
  - Selector/deslizador temporal (**12 h / 24 h / 48 h / 72 h**) y alternador de peligro (**Compuesto / Inundación / Deslizamiento**).
  - Capas de cauces, polígonos, etiquetas y radar **RainViewer** configuradas como no interactivas para que cualquier clic seleccione directamente su región.
- **Panel de zonas prioritarias y ficha detallada:** lista ordenada de mayor a menor riesgo con lluvia pronosticada (mm), lluvia previa (5 d), humedad del suelo (`m³/m³`), pendiente y causa principal. Al seleccionar una región muestra la **ventana de hora pico prevista (3 h)**, gráfica SVG de lluvia horaria, desglose de humedad en las 4 profundidades, factores ponderados y recomendaciones de Protección Civil.
- **Inspección local híbrida (`Región / Punto 30 m`):** al hacer zoom (`z ≥ 11`) o activar el selector inferior, cualquier clic o arrastre del marcador consulta una malla real **Horn 3×3 a 30 m** (Open-Meteo Elevation + referencia opcional aguas abajo a ≤ 500 m) y calcula distancias exactas en metros a cauces, presas y acantilados. De forma **transparente**, la lluvia pronosticada y la humedad base se heredan de la celda regional (`~9–11 km`), la humedad local muestra el ajuste físico por relieve y el radar **RainViewer** (`~1.2 km/píxel`) se etiqueta solo como eco observado/reciente, nunca como pronóstico futuro.
- **Exportar HTML:** genera un reporte autónomo en un solo archivo `.html` con el mapa coloreado y la tabla regional ordenada.

---

## Modelo de evaluación (0–100)

| Sub-factor | Peso (Compuesto) |
| --- | :---: |
| **Lluvia pronosticada** (volumen + pico horario `mm/h` frente a umbral ajustado) | 35% |
| **Hidrografía / susceptibilidad hídrica** (`arroyosEnsenada.json` + OSM + cota/TPI) | 25% |
| **Saturación / humedad del suelo** (lluvia 5 d + capas 0–27 cm en `m³/m³`) | 20% |
| **Topografía / laderas** (pendiente Horn 3×3 + acantilados/laderas) | 20% |

Los modos **Inundación** y **Deslizamiento** reponderan los factores físicos para destacar qué regiones lideran cada amenaza.

---

## Fuentes de datos (gratuitas, sin API key)

- **[Open-Meteo Forecast](https://open-meteo.com/en/docs)** (`past_days=5`, `forecast_days=3`, `soil_moisture_0_to_1cm` / `1_to_3cm` / `3_to_9cm` / `9_to_27cm`)
- **[Open-Meteo Elevation](https://open-meteo.com/en/docs/elevation-api)** (Copernicus DEM, matriz 3×3 por zona)
- **[OpenStreetMap](https://www.openstreetmap.org/) / Overpass API** (`src/data/arroyosEnsenada.json`, 75 elementos reales + descarga opcional)
- **[RainViewer Weather Maps API](https://www.rainviewer.com/api.html)** (radar meteorológico en vivo)

---

## Desarrollo local

No se requieren claves API ni variables de entorno privadas.

```bash
npm install
npm run dev      # Servidor de desarrollo (puerto 3000)
npm run lint     # Verificación de tipos TypeScript
npm run build    # Compilación de producción
```

---

## Aviso y descargo de responsabilidad

Este programa es una **demostración para fines educativos** cuyo índice (0–100) es heurístico y comparativo (no corresponde a una norma oficial). No constituye una herramienta para elaborar dictámenes ni sustituye de ningún modo las indicaciones de **Protección Civil**, **CONAGUA** u otras autoridades competentes en la materia. Su uso es responsabilidad exclusiva de quien lo aplique.

