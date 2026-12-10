# Planificación del Sprint 4 — Leodega

**Sprint:** 4 — Mensajería, Reportes y Reseñas
**Duración objetivo:** 10 días (Día 1 – Día 10 del sprint)
**Equipo:** 4 personas, divididas en 2 subgrupos de 2
**Proyecto:** Leodega — Grupo 4 (ESPOL, FIEC, SOFG1007)

---

## 1. Objetivo del Sprint

Habilitar la comunicación cliente–gestor (consultas previas y chat de reserva activa), el reporte de incidentes y el sistema de calificaciones.

---

## 2. Historias de usuario del Sprint 4

| ID | Historia de Usuario | Puntos | Prioridad (MoSCoW) | Grupo asignado |
|---|---|---|---|---|
| HUC-04 | Como Cliente, quiero enviar un mensaje al Gestor antes de reservar para aclarar dudas. | 3 | Could Have | Grupo A |
| HUG-01 | Como Gestor, quiero recibir y responder mensajes de consulta previa de clientes interesados. | 5 | Could Have | Grupo A |
| HUC-06 | Como Cliente, quiero comunicarme con el Gestor mediante un chat vinculado a mi reserva activa. | 5 | Could Have | Grupo A |
| HUG-03 | Como Gestor, quiero un canal de chat activo con mis clientes durante el período de alquiler vigente. | 5 | Could Have | Grupo A |
| HUC-07 | Como Cliente, quiero ver y gestionar mis reservas activas e históricas. | 3 | **Should Have** | Grupo B |
| HUC-08 | Como Cliente, quiero reportar un problema relacionado con un almacén o una reserva. | 3 | Could Have | Grupo B |
| HUA-04 | Como Administrador, quiero revisar y dar seguimiento a los reportes enviados por los clientes. | 3 | Could Have | Grupo B |
| HUC-09 | Como Cliente, quiero calificar y dejar una reseña sobre el Gestor y el almacén al finalizar mi alquiler. | 3 | Could Have | Grupo B |
| **Total** | **8 historias** | **30 pts** | | |

> Este es el sprint con menor prioridad general del proyecto: 7 de 8 historias son "Could Have" y la octava (HUC-07) es "Should Have". No hay ninguna "Must Have" — es el sprint de menor riesgo si algo se atrasa.

---

## 3. Lógica de dependencias

No hay una sola raíz bloqueante como en sprints anteriores. Hay 4 dominios casi independientes entre sí; dos de ellos son pares cliente↔gestor que comparten el mismo modelo de Conversación/Mensaje.

```
Dominio "Mensajería previa"        Dominio "Chat de reserva activa"
HUC-04 (cliente envía)             HUC-06 (cliente chatea)
   └── HUG-01 (gestor responde)       └── HUG-03 (gestor chatea)
(mismo modelo Conversation/Message, distinto contexto de activación)

Dominio "Reportes"                 Historias independientes
HUC-08 (cliente reporta)           HUC-07 (mis reservas — extiende Reservation de Sprint 2)
   └── HUA-04 (admin resuelve)     HUC-09 (calificar — modelo Rating nuevo)
```

---

## 4. Subgrupos y cronograma

Las 4 historias de mensajería comparten el mismo archivo backend (`ConversationController.php` / `Message.php`), así que se agrupan en un solo subgrupo para evitar que dos parejas distintas lo editen a la vez — mismo criterio usado con el Almacén en Sprint 1.

| Día | Grupo A — Mensajería (Darwin + Geovanny) | Grupo B — Reportes/Reservas/Reseñas (Carla + Johao) |
|---|---|---|
| 1–2 | HUC-04 – Mensaje previo al gestor | Carla → HUC-07 – Mis reservas (días 1-3) · Johao → HUC-08 – Reportar problema (días 1-2) |
| 3–4 | HUG-01 – Responder consultas previas (depende de HUC-04) | Johao → HUA-04 – Seguimiento de reportes (depende de HUC-08) |
| 5–6 | HUC-06 – Chat de reserva activa | Carla (libre día 3) → HUC-09 – Calificar y reseñar (días 4-6) |
| 7–8 | HUG-03 – Chat del Gestor (depende de HUC-06) | Carla y Johao libres desde el día 6 → apoyo/QA |
| 9–10 | Buffer / integración / demo | Buffer / integración / demo |

**Presupuesto de capacidad:** 26 persona-días usados de 40 disponibles (4 personas × 10 días) → **14 persona-días de holgura**, el margen más amplio hasta ahora.
**Ruta crítica:** HUC-04(2d) → HUG-01(2d) → HUC-06(2d) → HUG-03(2d) = 8 días dentro de Grupo A; Grupo B termina su trabajo asignado incluso antes, el día 6.

---

## 5. Estrategia de ramas Git

**Rama base de integración:** `develop`.

**Convención:** `feature/<id-historia-en-minúscula>-<slug-corto>`, una rama por historia.

| Orden | Rama a crear | Responsable(s) | Se crea desde | Se mergea a `develop` |
|---|---|---|---|---|
| 1 | `feature/huc-04-mensaje-previo-gestor` | Darwin + Geovanny | `develop` | Fin del día 2 |
| 1 (paralela) | `feature/huc-07-mis-reservas` | Carla | `develop` | Fin del día 3 |
| 1 (paralela) | `feature/huc-08-reportar-problema` | Johao | `develop` | Fin del día 2 |
| 2 | `feature/hug-01-responder-consultas-previas` | Darwin + Geovanny | `develop` (tras merge de HUC-04) | Fin del día 4 |
| 2 (paralela) | `feature/hua-04-seguimiento-reportes` | Johao | `develop` (tras merge de HUC-08) | Fin del día 4 |
| 3 | `feature/huc-06-chat-reserva-activa` | Darwin + Geovanny | `develop` (tras merge de HUG-01) | Fin del día 6 |
| 3 (paralela) | `feature/huc-09-calificar-resena` | Carla | `develop` (tras merge de HUC-07) | Fin del día 6 |
| 4 | `feature/hug-03-chat-gestor-reserva-activa` | Darwin + Geovanny | `develop` (tras merge de HUC-06) | Fin del día 8 |

**Reglas de trabajo con estas ramas:**
- Cada rama sale siempre de `develop` actualizado (`git pull` antes de crear la rama).
- Las 4 ramas de Grupo A (`huc-04`, `hug-01`, `huc-06`, `hug-03`) se trabajan **una a la vez, nunca en paralelo**, porque todas tocan `ConversationController.php` / `Message.php`. Cada una se crea solo después de mergeada la anterior.
- Las ramas de Grupo B sí pueden coexistir en paralelo entre sí (`huc-07`, `huc-08`/`hua-04`, `huc-09`), porque tocan archivos distintos (`ReservationController.php`, `ReportsController.php`, `RatingsController.php` respectivamente).
- `feature/huc-07-mis-reservas` toca `ReservationController.php`, creado por Darwin+Geovanny en Sprint 2/3. En este sprint ellos no lo tocan (están en Mensajería), así que no hay riesgo de choque simultáneo; aun así, Carla debe partir de `develop` actualizado.
- Borrar cada rama `feature/*` tras su merge.

---

## 6. Solapamiento y riesgos de Git

| Relación | Tipo de solapamiento | Riesgo | Mitigación |
|---|---|---|---|
| HUC-04 / HUG-01 / HUC-06 / HUG-03 (mismas 2 personas) | Mismo archivo (`ConversationController.php`) | Medio | Una historia a la vez, en secuencia estricta |
| HUC-08 → HUA-04 (Grupo B) | Mismo archivo nuevo (`ReportsController.php`), mismo par | Bajo | Secuencial dentro del mismo par |
| HUC-07 (Grupo B) vs. `ReservationController.php` (de Grupo A en Sprint 2/3) | Archivo históricamente "de Grupo A", pero sin actividad de Grupo A este sprint | Bajo | Partir de `develop` actualizado |
| HUC-09 (Grupo B) | Archivo nuevo (`RatingsController.php`) | Ninguno | — |

---

## 7. Supuestos clave

1. Se mantiene la misma composición de subgrupos de los sprints anteriores, por continuidad de contexto de código.
2. Las estimaciones de persona-días por historia son una propuesta de este rediseño, calibradas a partir de los puntos de historia de la Tabla 2.7.
3. Al no haber historias "Must Have" este sprint, el margen de 14 persona-días de holgura puede usarse para adelantar trabajo técnico (refactor, pruebas) sin poner en riesgo el cronograma general de 5 sprints.
