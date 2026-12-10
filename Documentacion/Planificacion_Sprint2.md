# Planificación del Sprint 2 — Leodega

**Sprint:** 2 — Catálogo, Reservas y Pago
**Duración objetivo:** 10 días (Día 1 – Día 10 del sprint)
**Equipo:** 4 personas, divididas en 2 subgrupos de 2
**Proyecto:** Leodega — Grupo 4 (ESPOL, FIEC, SOFG1007)

---

## 1. Objetivo del Sprint

Habilitar la búsqueda y reserva de almacenes por parte del cliente, el pago simulado y la gestión de reservas por parte del Gestor.

---

## 2. Historias de usuario del Sprint 2

| ID | Historia de Usuario | Puntos | Prioridad (MoSCoW) | Grupo asignado |
|---|---|---|---|---|
| HUC-01 | Como Cliente, quiero buscar y filtrar almacenes disponibles por ubicación, tamaño y precio, para encontrar el espacio que mejor se ajuste a mis necesidades y presupuesto. | 5 | Must Have | Grupo B |
| HUC-02 | Como Cliente, quiero ver el detalle completo de un almacén antes de reservar, para evaluar si cumple mis requisitos. | 3 | Must Have | Grupo A |
| HUC-03 | Como Cliente, quiero reservar un almacén disponible seleccionando el período de alquiler deseado, para asegurar el espacio que necesito. | 5 | Must Have | Grupo A |
| HUC-05 | Como Cliente, quiero completar un proceso de pago simulado para confirmar y activar mi reserva. | 5 | Must Have | Grupo A |
| HUG-02 | Como Gestor, quiero recibir una notificación cuando un cliente confirme el pago de una reserva. | 3 | **Should Have** | Grupo A |
| HUG-05 | Como Gestor, quiero ver todas las reservas de mis almacenes con fecha, cliente y estado de pago. | 3 | Must Have | Grupo B |
| HUG-06 | Como Gestor, quiero cancelar una reserva pagada indicando un motivo obligatorio. | 3 | Must Have | Grupo B |
| HUL-06 | Como Cliente, quiero ver la información detallada de un espacio disponible desde el móvil. | 2 | Must Have | Grupo B |
| **Total** | **8 historias** | **29 pts** | | |

> HUG-02 es la única "Should Have" del sprint — primera candidata a recortar si algo se atrasa (igual rol que HUA-01 en Sprint 1).

---

## 3. Lógica de dependencias

A diferencia del Sprint 1 (todo giraba en torno a "registrar almacén"), aquí hay una **cadena secuencial de negocio real**: ver detalle → reservar → pagar → notificar/gestionar. Esa cadena es el cuello de botella del sprint.

```
HUC-01 (buscar/filtrar)  ──── independiente

HUC-02 (ver detalle) ──── raíz, bloquea a:
   ├── HUL-06 (detalle móvil, solo lee la misma API)
   └── HUC-03 (reservar)
             └── HUC-05 (pago simulado)
                       ├── HUG-02 (notificación al Gestor)
                       └── (junto con HUC-03) HUG-05 (ver reservas del Gestor)
                                 └── HUG-06 (cancelar reserva pagada)
```

---

## 4. Subgrupos

Se mantiene la misma división del Sprint 1, por continuidad de dominio y de contexto de código.

| Subgrupo | Personas | Dominio de código | Historias | Esfuerzo |
|---|---|---|---|---|
| **Grupo A — Reserva y Pago** | Darwin Díaz + Geovanny Díaz | `ReservationController`, `PaymentService`, notificaciones | HUC-02, HUC-03, HUC-05, HUG-02 | 15 persona-días |
| **Grupo B — Catálogo y Gestor** | Carla Gutiérrez + Johao Dorado | Búsqueda/catálogo (lectura de `Almacen`), vistas del Gestor, componentes móviles | HUC-01, HUL-06, HUG-05, HUG-06 | 14 persona-días |

Presupuesto de capacidad: 29 persona-días usados de 40 disponibles (4 personas × 10 días) → **11 persona-días de holgura**.

---

## 5. Cronograma día a día

| Día | Grupo A | Grupo B |
|---|---|---|
| 1–2 | HUC-02 – Ver detalle de almacén (2 personas) | Carla → HUC-01 – Buscar/filtrar (días 1–5, en solitario) |
| **día 2** | **Merge de HUC-02 → `develop`** | |
| 3–4 | | Johao → HUL-06 – Detalle móvil (consume la API de HUC-02) |
| 3–5 | HUC-03 – Reservar almacén (2 personas) | |
| **día 5** | **Merge de HUC-03 → `develop`** | Carla libera |
| 6–7 | HUC-05 – Pago simulado (2 personas) | Johao → HUG-05 – Ver reservas del Gestor |
| **día 7** | **Merge de HUC-05 → `develop`** | |
| 8 | Geovanny → HUG-02 – Notificación de pago (Darwin libre) | Johao termina HUG-05 |
| 9–10 | Darwin libre → apoyo/QA | Carla + Johao juntos → HUG-06 – Cancelar reserva pagada |

**Ruta crítica de negocio:** HUC-02 (2d) → HUC-03 (3d) → HUC-05 (2d) → HUG-02 (1d) = 8 días. HUG-06 cierra el sprint exactamente el día 10, con el Grupo A libre desde el día 9 como respaldo.

---

## 6. Estrategia de ramas Git

**Rama base de integración:** `develop` (ya existente desde Sprint 1).

**Convención:** `feature/<id-historia-en-minúscula>-<slug-corto>`, una rama por historia, nunca compartida entre personas de distintos grupos.

| Orden | Rama a crear | Responsable(s) | Se crea desde | Se mergea a `develop` |
|---|---|---|---|---|
| 1 | `feature/huc-02-ver-detalle-almacen` | Darwin + Geovanny | `develop` | Fin del día 2 |
| 1 (paralela) | `feature/huc-01-buscar-filtrar-almacenes` | Carla | `develop` | Fin del día 5 |
| 2 | `feature/hul-06-detalle-almacen-movil` | Johao | `develop` (después del merge de #1) | Fin del día 4 |
| 3 | `feature/huc-03-reservar-almacen` | Darwin + Geovanny | `develop` (después del merge de HUC-02) | Fin del día 5 |
| 4 | `feature/hug-05-ver-reservas-gestor` | Johao | `develop` (después del merge de HUC-03) | Fin del día 8 |
| 5 | `feature/huc-05-pago-simulado` | Darwin + Geovanny | `develop` (después del merge de HUC-03) | Fin del día 7 |
| 6 | `feature/hug-02-notificacion-pago` | Geovanny | `develop` (después del merge de HUC-05) | Fin del día 8 |
| 6 (paralela) | `feature/hug-06-cancelar-reserva-pagada` | Carla + Johao | `develop` (después del merge de HUC-05 **y** HUG-05) | Fin del día 10 |

**Reglas de trabajo con estas ramas:**
- Cada rama sale siempre de `develop` actualizado (`git pull` antes de crear la rama), nunca de otra rama `feature/*` en curso.
- Ninguna rama se mergea a `develop` sin que la anterior de su misma cadena (columna "Se crea desde") ya esté mergeada — así se respetan los 3 puntos de traspaso del cronograma (fin de días 2, 5 y 7).
- `feature/hug-05-ver-reservas-gestor` y `feature/hug-06-cancelar-reserva-pagada` tocan el mismo archivo (`ReservationController.php`) que crea Grupo A: deben abrirse **en secuencia**, no en paralelo, para evitar conflictos de merge al añadir métodos nuevos sobre ese controlador.
- Al terminar cada historia, borrar la rama `feature/*` tras el merge para mantener el repositorio limpio.

---

## 7. Solapamiento y riesgos de Git

| Relación | Tipo de solapamiento | Riesgo | Mitigación |
|---|---|---|---|
| Grupo A → Grupo B (HUC-02, HUC-03, HUC-05 → HUL-06, HUG-05, HUG-06) | Dependencia de una vía, no edición simultánea | Bajo | Respetar los 3 puntos de traspaso (días 2, 5, 7) antes de crear la rama dependiente |
| HUG-05 / HUG-06 (Grupo B) vs. `ReservationController.php` (creado por Grupo A) | Mismo archivo, distinto grupo | Medio | Ramas secuenciales, nunca simultáneas sobre ese archivo |
| HUC-01 (Grupo B, `index()`) vs. HUC-02 (Grupo A, `show()`) | Mismo modelo `Almacen`, métodos distintos | Bajo | — |
| Dentro de cada grupo | Mismas personas, coordinación directa | Ninguno | — |

---

## 8. Supuestos clave

1. Se mantiene la misma composición de subgrupos del Sprint 1, por continuidad de contexto de código.
2. Los 4 integrantes están disponibles a tiempo completo durante los 10 días.
3. Las estimaciones de persona-días por historia son una propuesta de este rediseño, calibradas a partir de los puntos de historia de la Tabla 2.5.
4. Si alguna tarea se atrasa, HUG-02 (Should Have) es la primera candidata a mover al Sprint 3.
