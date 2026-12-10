# Planificación del Sprint 5 — Leodega

**Sprint:** 5 — Integración de Inventario y Métricas (último sprint)
**Duración objetivo:** 10 días (Día 1 – Día 10 del sprint)
**Equipo:** 4 personas, divididas en 2 subgrupos de 2
**Proyecto:** Leodega — Grupo 4 (ESPOL, FIEC, SOFG1007)

---

## 1. Objetivo del Sprint

Incorporar la integración con sistemas de inventario externos (conexión, mapeo y visualización), la importación vía Excel y el panel de métricas del administrador.

---

## 2. Historias de usuario del Sprint 5

| ID | Historia de Usuario | Puntos | Prioridad (MoSCoW) | Grupo asignado |
|---|---|---|---|---|
| HUC-10 | Como Cliente, quiero registrar la URL del endpoint de mi sistema de inventario externo junto con su credencial de acceso. | 8 | Should Have | Grupo A |
| HUC-11 | Como Cliente, quiero configurar la correspondencia entre los campos del endpoint y los campos de Leodega. | 8 | Should Have | Grupo A |
| HUC-12 | Como Cliente, quiero ver el listado actualizado de productos de mi espacio reservado, obtenido de mi sistema externo. | 5 | Could Have | Grupo A |
| HUA-02 | Como Administrador, quiero un tablero de control con métricas clave de la plataforma. | 8 | Could Have | Grupo B |
| HUL-05 | Como Cliente, quiero ver todos los espacios de almacenamiento disponibles en una sola lista desde el móvil. | 5 | Could Have | Grupo B |
| HUC-13 | Como Cliente, quiero cargar un archivo Excel con el listado de mis productos para registrar mi inventario rápidamente. | 5 | Could Have | Grupo B |
| **Total** | **6 historias** | **39 pts** | | |

> No hay historias "Must Have" en este sprint, pero al ser el último, no hay un sprint siguiente al cual mover algo si se atrasa — por eso se deja un margen de holgura más amplio de lo habitual.

---

## 3. Lógica de dependencias

Hay tres dominios: uno encadenado (inventario) y dos totalmente independientes (métricas y móvil).

```
Dominio "Inventario" (encadenado)
HUC-10 (conectar endpoint) → HUC-11 (mapear campos) → HUC-12 (ver inventario sincronizado)
                                                              │
                                                              └── comparte pantalla con HUC-13 (importar Excel)

HUA-02 (métricas admin) ── independiente, agrega datos ya existentes de sprints anteriores
HUL-05 (catálogo móvil)  ── independiente, reutiliza la búsqueda de HUC-01 (Sprint 2)
```

HUC-13 no depende técnicamente de HUC-10/11/12, pero comparte la misma pantalla de "Inventario" con HUC-12 (el propio enunciado de HUC-12 indica que, si nunca hubo datos, ofrece importar Excel desde ahí), así que se programa después para no chocar sobre el mismo componente de UI.

---

## 4. Subgrupos y cronograma

| Día | Grupo A — Inventario (Darwin + Geovanny) | Grupo B — Métricas/Móvil/Excel (Carla + Johao) |
|---|---|---|
| 1–3 | HUC-10 – Registrar endpoint de inventario | Carla + Johao juntos → HUA-02 – Panel de métricas |
| **día 3** | **Merge de HUC-10** | |
| 4–6 | HUC-11 – Mapear campos (depende de HUC-10) | Carla → HUL-05 – Catálogo móvil (independiente) |
| **día 6** | **Merge de HUC-11** | |
| 7–8 | HUC-12 – Ver inventario sincronizado (depende de HUC-11) | Johao libre desde el día 3 → apoyo/QA |
| **día 8** | **Merge de HUC-12** | |
| 9–10 | Buffer / regresión general de todo el proyecto | Johao → HUC-13 – Importar Excel (espera el merge de HUC-12) |

**Presupuesto de capacidad:** 27 persona-días usados de 40 disponibles (4 personas × 10 días) → **13 persona-días de holgura**, el margen más amplio del proyecto.
**Ruta crítica:** HUC-10 (3d) → HUC-11 (3d) → HUC-12 (2d) = 8 días; HUC-13 cierra el día 10 esperando ese merge.

---

## 5. Estrategia de ramas Git

**Rama base de integración:** `develop`.

**Convención:** `feature/<id-historia-en-minúscula>-<slug-corto>`, una rama por historia.

| Orden | Rama a crear | Responsable(s) | Se crea desde | Se mergea a `develop` |
|---|---|---|---|---|
| 1 | `feature/huc-10-registrar-endpoint-inventario` | Darwin + Geovanny | `develop` | Fin del día 3 |
| 1 (paralela) | `feature/hua-02-panel-metricas` | Carla + Johao | `develop` | Fin del día 3 |
| 2 | `feature/huc-11-mapear-campos-inventario` | Darwin + Geovanny | `develop` (tras merge de HUC-10) | Fin del día 6 |
| 2 (paralela) | `feature/hul-05-catalogo-movil` | Carla | `develop` | Fin del día 6 |
| 3 | `feature/huc-12-ver-inventario-sincronizado` | Darwin + Geovanny | `develop` (tras merge de HUC-11) | Fin del día 8 |
| 4 | `feature/huc-13-importar-excel` | Johao | `develop` (tras merge de HUC-12) | Fin del día 10 |

**Reglas de trabajo con estas ramas:**
- Cada rama sale siempre de `develop` actualizado (`git pull` antes de crear la rama).
- Las 3 ramas de Grupo A (`huc-10`, `huc-11`, `huc-12`) se trabajan en secuencia estricta: cada una depende funcionalmente de que la anterior ya esté mergeada.
- `feature/hua-02-panel-metricas` y `feature/hul-05-catalogo-movil` pueden coexistir con las de Grupo A sin ningún problema: son archivos nuevos y de solo lectura sobre datos de sprints anteriores.
- `feature/huc-13-importar-excel` se abre **solo después** de que `feature/huc-12-ver-inventario-sincronizado` esté mergeada, porque ambas construyen sobre la misma pantalla de "Inventario" — abrirla antes arriesga un conflicto de merge en ese componente.
- Borrar cada rama `feature/*` tras su merge.
- Al ser el último sprint, antes de la entrega final conviene crear una rama corta `release/sprint-5` (o similar) desde `develop` para la regresión general de los días 9-10, y fusionarla a `main` solo cuando todo quede validado.

---

## 6. Solapamiento y riesgos de Git

| Relación | Riesgo | Mitigación |
|---|---|---|
| HUC-10 → HUC-11 → HUC-12 (mismas 2 personas) | Bajo — cadena natural, archivos nuevos propios | Secuencial, un merge por etapa |
| HUC-12 (Grupo A) vs. HUC-13 (Grupo B) — misma pantalla "Inventario" | Medio | HUC-13 se crea después del merge de HUC-12, no en paralelo |
| HUA-02 (Grupo B) | Ninguno | Archivo nuevo (`DashboardController.php`), solo lee datos existentes |
| HUL-05 (Grupo B) | Ninguno | Reutiliza el backend de búsqueda del Sprint 2 (solo lectura) |

---

## 7. Cierre de proyecto

Con este sprint se completan las 38 historias de usuario planificadas en los 5 sprints. Los días 9-10 — con Grupo A casi libre y 13 persona-días de holgura — son el momento natural para hacer **regresión general de todo el proyecto** antes de la entrega final, no solo de las historias de este sprint.

---

## 8. Supuestos clave

1. Se mantiene la misma composición de subgrupos de los sprints anteriores.
2. Las estimaciones de persona-días por historia son una propuesta de este rediseño, calibradas a partir de los puntos de historia de la Tabla 2.8.
3. Al no haber sprint posterior, el margen de holgura se reserva prioritariamente para regresión y estabilización, no para nuevas funcionalidades.
