# Planificación del Sprint 3 — Leodega

**Sprint:** 3 — Organizaciones (Multiempresa)
**Duración objetivo:** 10 días (Día 1 – Día 10 del sprint)
**Equipo:** 4 personas, divididas en 2 subgrupos de 2 (más un arranque conjunto)
**Proyecto:** Leodega — Grupo 4 (ESPOL, FIEC, SOFG1007)

---

## 1. Objetivo del Sprint

Incorporar la operación multiempresa: creación de organizaciones, invitación de miembros, cambio de contexto y reservas a nombre de la organización.

---

## 2. Historias de usuario del Sprint 3

| ID | Historia de Usuario | Puntos | Prioridad (MoSCoW) | Responsable |
|---|---|---|---|---|
| HUE-04 | Como cliente, quiero crear una organización desde mi cuenta ingresando razón social, RUC y correo, para administrar alquileres a nombre de mi empresa. | 5 | Must Have | Todo el equipo |
| HUE-02 | Como cliente perteneciente a una organización, quiero cambiar entre mi contexto personal y el de cada organización desde un selector visible. | 5 | Must Have | Grupo A |
| HUE-05 | Como cliente perteneciente a una organización, quiero reservar un almacén a nombre de la organización. | 5 | Must Have | Grupo A |
| HUE-06 | Como cliente miembro, necesito que el sistema me impida eliminar reservas de la organización (acción reservada al administrador). | 3 | Must Have | Grupo A |
| HUE-01 | Como administrador de organización, quiero invitar a usuarios clientes a unirse a mi organización como miembros. | 5 | Must Have | Grupo B |
| HUC-14 | Como cliente, quiero aceptar o rechazar una invitación de una organización. | 3 | Must Have | Grupo B |
| HUL-02 | Como cliente, quiero seleccionar la empresa bajo la cual operar dentro de Leodeguita. | 3 | Must Have | Grupo B |
| HUE-03 | Como administrador de organización, quiero un panel con miembros, reservas activas e historial de la empresa. | 5 | **Should Have** | Darwin + Carla (pareja cruzada) |
| **Total** | **8 historias** | **34 pts** | | |

> HUE-03 es la única "Should Have" del sprint — primera candidata a recortar si algo se atrasa.

---

## 3. Lógica de dependencias

De una sola raíz (crear organización) se abren **dos ramas de trabajo en paralelo** — membresía/invitaciones y contexto/reservas — que convergen al final en el panel administrativo.

```
HUE-04 (crear organización) ── raíz, bloquea TODO lo demás
   │
   ├── Rama "Membresía"
   │     HUE-01 (invitar miembros) → HUC-14 (aceptar/rechazar)
   │
   └── Rama "Contexto y reservas"
         HUE-02 (selector de contexto) → HUE-05 (reservar por organización) → HUE-06 (proteger reservas)
                      │
                      └── HUL-02 (selector de empresa móvil)

HUE-03 (panel administrativo) ── converge: necesita datos de AMBAS ramas
```

---

## 4. Subgrupos y cronograma

Como HUE-04 bloquea todo lo demás, los 4 integrantes trabajan juntos los primeros 2 días para resolverlo rápido, en vez de dejar a un subgrupo ocioso esperando.

| Día | Grupo A — Contexto/Reservas (Darwin + Geovanny) | Grupo B — Membresía/Móvil (Carla + Johao) |
|---|---|---|
| 1–2 | **Los 4 juntos** → HUE-04 – Crear organización | **Los 4 juntos** → HUE-04 – Crear organización |
| **día 2** | **Merge de HUE-04 → `develop`. Aquí se separan los grupos.** | |
| 3–4 | HUE-02 – Selector de contexto | HUE-01 – Invitar miembros |
| **día 4** | **Merge de HUE-02** | **Merge de HUE-01** |
| 5–6 | HUE-05 – Reservar a nombre de organización | HUC-14 – Aceptar/rechazar invitación |
| 7 | Geovanny → HUE-06 – Proteger reservas de la organización (Darwin libre) | Johao → HUL-02 – Selector de empresa móvil (depende de HUE-02) |
| 8–9 | Darwin + Carla (pareja cruzada) → HUE-03 – Panel administrativo | Johao termina HUL-02; Geovanny libre desde el día 7 (apoyo) |
| 10 | Buffer / integración / demo | |

**Presupuesto de capacidad:** 31 persona-días usados de 40 disponibles (4 personas × 10 días) → 9 persona-días de holgura.
**Ruta crítica:** HUE-04 (2d) → HUE-02 (2d) → HUE-05 (2d) → HUE-06 (1d) → HUE-03 (2d) = 9 días, con el día 10 como buffer real.

---

## 5. Estrategia de ramas Git

**Rama base de integración:** `develop`.

**Convención:** `feature/<id-historia-en-minúscula>-<slug-corto>`, una rama por historia. La única excepción es HUE-04, que al ser trabajo conjunto de los 4, usa una sola rama compartida con commits frecuentes en vez de 4 ramas paralelas sobre el mismo archivo.

| Orden | Rama a crear | Responsable(s) | Se crea desde | Se mergea a `develop` |
|---|---|---|---|---|
| 1 | `feature/hue-04-crear-organizacion` | Darwin + Geovanny + Carla + Johao (conjunta) | `develop` | Fin del día 2 |
| 2 | `feature/hue-02-selector-contexto` | Darwin + Geovanny | `develop` (tras merge de HUE-04) | Fin del día 4 |
| 2 (paralela) | `feature/hue-01-invitar-miembros` | Carla + Johao | `develop` (tras merge de HUE-04) | Fin del día 4 |
| 3 | `feature/hue-05-reservar-organizacion` | Darwin + Geovanny | `develop` (tras merge de HUE-02) | Fin del día 6 |
| 3 (paralela) | `feature/huc-14-aceptar-rechazar-invitacion` | Carla + Johao | `develop` (tras merge de HUE-01) | Fin del día 6 |
| 4 | `feature/hue-06-proteger-reservas-organizacion` | Geovanny | `develop` (tras merge de HUE-05) | Fin del día 7 |
| 4 (paralela) | `feature/hul-02-selector-empresa-movil` | Johao | `develop` (tras merge de HUE-02) | Fin del día 8 |
| 5 | `feature/hue-03-panel-administrativo` | Darwin + Carla | `develop` (tras merge de HUE-01, HUE-05 y HUE-06) | Fin del día 9 |

**Reglas de trabajo con estas ramas:**
- Cada rama sale siempre de `develop` actualizado (`git pull` antes de crear la rama).
- `feature/hue-04-crear-organizacion` es la única rama "de los 4": para evitar pisarse dentro de ella, divídanse por archivo/capa (p. ej. Darwin+Geovanny en el backend del modelo `Organizacion`, Carla+Johao en el formulario/frontend) y comiteen seguido para minimizar divergencia.
- `feature/hue-05-reservar-organizacion` y `feature/hue-06-proteger-reservas-organizacion` tocan `ReservationController.php` (el mismo archivo que Darwin+Geovanny ya crearon en Sprint 2) — abrirlas en secuencia, no en paralelo.
- `feature/hue-03-panel-administrativo` solo se crea una vez mergeadas HUE-01, HUE-05 y HUE-06, porque lee datos de ambas ramas; al ser un archivo nuevo (`OrganizacionDashboardController.php`), el riesgo de conflicto es bajo.
- Borrar cada rama `feature/*` tras su merge.

---

## 6. Solapamiento y riesgos de Git

| Relación | Tipo de solapamiento | Riesgo | Mitigación |
|---|---|---|---|
| Días 1-2: los 4 en el mismo archivo (`OrganizacionController.php`) | Edición simultánea intencional | Medio | Una sola rama compartida, división clara de tareas, commits frecuentes |
| HUE-05 / HUE-06 (Grupo A) vs. `ReservationController.php` (de Sprint 2) | Mismo archivo, mismas personas que lo crearon | Bajo | Ya conocen el archivo; ramas en secuencia |
| HUE-01 / HUC-14 (Grupo B) | Archivos nuevos propios (`InvitacionController.php`) | Ninguno con Grupo A | — |
| HUL-02 (Grupo B) lee el endpoint de HUE-02 (Grupo A) | Dependencia de lectura, no de edición | Bajo | Respetar el merge del día 4 |
| HUE-03 (pareja cruzada Darwin + Carla) | Archivo nuevo, lee de ambos dominios | Bajo | Crear la rama solo después de que las 3 dependencias estén mergeadas |

---

## 7. Supuestos clave

1. Los 4 integrantes trabajan juntos únicamente en HUE-04 por ser la raíz bloqueante de todo el sprint; el resto del tiempo operan en los 2 subgrupos ya establecidos en Sprints 1 y 2.
2. Las estimaciones de persona-días por historia son una propuesta de este rediseño, calibradas a partir de los puntos de historia de la Tabla 2.6.
3. Si alguna tarea se atrasa, HUE-03 (Should Have) es la primera candidata a mover al Sprint 4.
