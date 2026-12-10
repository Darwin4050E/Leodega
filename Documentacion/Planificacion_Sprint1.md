# Planificación del Sprint 1 — Leodega

**Sprint:** 1 — Fundamentos de Autenticación y Gestión de Almacenes
**Duración objetivo:** 10 días (Día 1 – Día 10)
**Equipo:** 4 personas, divididas en 2 subgrupos de 2
**Proyecto:** Leodega — Grupo 4 (ESPOL, FIEC, SOFG1007)

---

## 1. Objetivo del Sprint

Establecer el inicio de sesión compartido web/móvil (Leodeguita) y las operaciones básicas de registro, edición, eliminación y moderación de almacenes.

---

## 2. Historias de usuario del Sprint 1

| ID | Historia de Usuario | Puntos | Prioridad (MoSCoW) | Grupo asignado |
|---|---|---|---|---|
| HUG-04 | Como Gestor de Almacenamiento, quiero registrar un nuevo almacén (dimensiones, ubicación, fotos, tarifa y permiso de bomberos vigente), para ofrecer mi espacio en alquiler. | 5 | Must Have | Grupo A |
| HUG-07 | Como Gestor, quiero eliminar un almacén sin reservas activas o futuras, para retirar espacios que ya no ofrezco. | 3 | Must Have | Grupo A |
| HUG-08 | Como Gestor, quiero editar la información de un almacén ya publicado, para mantener actualizada mi oferta sin recrearlo. | 5 | Must Have | Grupo A |
| HUA-01 | Como Administrador, quiero revisar y validar el permiso de bomberos subido por el Gestor, para asegurar el cumplimiento legal antes de habilitar el espacio. | 5 | Could Have | Grupo A |
| HUA-03 | Como Administrador, quiero bloquear o reactivar cuentas de usuario, para actuar como moderador ante incumplimientos de las políticas de uso. | 5 | Must Have | Grupo B |
| HUL-01 | Como usuario (Administrador, Gestor o Cliente), quiero iniciar sesión en Leodeguita con mis credenciales de Leodega, para acceder a mis datos sin crear una cuenta aparte. | 3 | Must Have | Grupo B |
| HUL-03 | Como Gestor, quiero registrar un almacén disponible con el mínimo de pasos, para publicarlo rápidamente desde mi dispositivo móvil. | 5 | Must Have | Grupo B |
| HUL-04 | Como Gestor, quiero ver la lista de almacenes que he publicado, para monitorear mis espacios y su estado actual. | 2 | Must Have | Grupo B |
| **Total** | **8 historias** | **33 pts** | | |

> Nota: HUA-01 es la única historia "Could Have" del sprint. Se mantiene dentro del alcance porque el presupuesto de capacidad calculado (sección 4) tiene margen suficiente; es la primera candidata a recortar si algo se atrasa.

---

## 3. Diagnóstico: por qué la planificación original no cabía en 10 días

El cronograma PERT/CPM original del documento (Tabla 2.9) modela 5 de estas 8 actividades como tareas que requieren **2 personas simultáneas durante 5 días cada una**. Con un equipo de 4 personas, solo caben 2 de esas 5 tareas a la vez, lo que fuerza 3 "rondas" secuenciales de 5 días y estira el sprint a **~18 días reales** (vs. los 13 días de ruta crítica con recursos ilimitados, y los 11 días que declara el propio documento).

El problema no era la cantidad de trabajo — 58 persona-días caben perfectamente en 40 (4 personas × 10 días) — sino **cómo estaba emparejado**: exigía parejas de 2 personas donde no era estrictamente necesario, en lugar de dar a cada persona su propio hilo de trabajo independiente.

---

## 4. Rediseño: lógica de dependencias y presupuesto de capacidad

**Supuesto base:** el login web y el sistema de cuentas ya existen (son *heredados* del equipo anterior), por lo que **HUG-04 no depende de HUL-01**. Ambos pueden arrancar el día 1.

**Grafo de dependencias:**

```
HUL-01 (login Leodeguita)  ──── independiente
HUA-03 (bloquear/reactivar cuentas) ──── independiente

HUG-04 (registrar almacén) ──── raíz, bloquea a:
   ├── HUG-07 (eliminar almacén)
   ├── HUG-08 (editar almacén)
   ├── HUA-01 (validar permiso bomberos)
   ├── HUL-03 (registrar almacén, móvil)
   └── HUL-04 (listar almacenes, móvil)
```

HUG-04 es el único cuello de botella real: 5 de las otras 7 historias dependen de él (backend `StoreRoomsController::store()` / modelo `StoreRooms.php`). Por eso se le asignan 2 personas para resolverlo en 3 días en vez de 6.

**Presupuesto de capacidad (4 personas × 10 días = 40 persona-días disponibles):**

| Historia | Esfuerzo (persona-días) |
|---|---|
| HUG-04 | 6 (2 personas × 3 días) |
| HUL-01 | 3 (1 persona × 3 días) |
| HUA-03 | 4 (1 persona × 4 días) |
| HUG-08 | 4 (1 persona × 4 días) |
| HUA-01 | 4 (1 persona × 4 días) |
| HUG-07 | 3 (1 persona × 3 días) |
| HUL-03 | 4 (1 persona × 4 días) |
| HUL-04 | 2 (1 persona × 2 días) |
| **Total usado** | **30 persona-días** |
| **Holgura** | **10 persona-días** (para QA, integración y demo) |

**Ruta crítica del rediseño:** HUG-04 (3 días) → HUG-08 o HUA-01 (4 días) = **7 días**, muy por debajo de los 10 disponibles.

---

## 5. Subgrupos

| Subgrupo | Personas | Dominio de código | Historias | Esfuerzo |
|---|---|---|---|---|
| **Grupo A — Núcleo Almacén** | Darwin Díaz + Geovanny Díaz | `StoreRoomsController.php`, `StoreRooms.php` (backend) + wizard web de publicación (frontend) | HUG-04, HUG-07, HUG-08, HUA-01 | 17 persona-días |
| **Grupo B — Cuentas y Móvil** | Carla Gutiérrez + Johao Dorado | `User.php` / Auth (Sanctum) + componentes móviles de Leodeguita | HUA-03, HUL-01, HUL-03, HUL-04 | 13 persona-días |

*(No hay especialización individual documentada; el emparejamiento es intercambiable según comodidad de cada quien con backend Laravel vs. frontend/móvil.)*

---

## 6. Cronograma día a día

| Día | Grupo A (Almacén) | Grupo B (Cuentas/Móvil) |
|---|---|---|
| 1–3 | **Juntos:** HUG-04 – Registrar almacén (backend + web) | En paralelo: HUL-01 – Login Leodeguita (Carla, 3 d) / HUA-03 – Bloquear-reactivar cuentas (Johao, 4 d) |
| **día 3** | **Merge de HUG-04 a `develop`. Punto de traspaso hacia Grupo B.** | |
| 4–6 | Geovanny → HUG-07 – Eliminar almacén (`destroy()`) | Johao (libre desde día 3) → HUL-03 – Registrar almacén móvil |
| 4–7 | Darwin → HUG-08 – Editar almacén (`update()`) | Carla (libre desde día 4) → HUL-04 – Listar almacenes móvil (días 4–5) |
| 7–10 | Geovanny → HUA-01 – Validar permiso bomberos (`StoreModerationService`) | Grupo B libre desde el día 5–7 → apoya en QA/integración |
| 8–10 | Buffer / pruebas de integración conjunta, demo, sprint review | |

---

## 7. Estrategia de Git (evitar conflictos entre subgrupos)

- **Días 1–3:** ambos grupos trabajan en paralelo pero en ramas y dominios completamente distintos (`feature/almacenes` vs. `feature/cuentas-movil`) — no hay nada que mezclar entre ellos todavía.
- **Punto de traspaso (fin del día 3):** Grupo A mergea HUG-04 a `develop` antes de que Grupo B empiece HUL-03/HUL-04, porque estas últimas *reutilizan la lógica de negocio ya validada en la web* (Anexo A del documento). A partir de aquí, Grupo B solo **consume** (lee) la API de Grupo A; no la edita.
- **Dentro del Grupo A:** HUG-04, HUG-07 y HUG-08 sí tocan el mismo archivo (`StoreRoomsController.php`). Mitigación:
  - Una rama por historia (`feature/hug-04`, `feature/hug-07`, `feature/hug-08`).
  - Merges secuenciales, nunca simultáneos al mismo archivo (Geovanny mergea HUG-07 antes de que Darwin mergee HUG-08).
  - HUA-01 usa `StoreModerationService`, un archivo distinto al `update()` de HUG-08, así que no compite por el mismo bloque de código.
- **Dentro del Grupo B:** sin solapamiento relevante — Auth/Sanctum (HUL-01), cuentas (`User.php`, HUA-03) y componentes móviles (HUL-03/HUL-04) son archivos separados entre sí.

---

## 8. Análisis de solapamiento (resumen)

| Relación | Tipo de solapamiento | Riesgo | Mitigación |
|---|---|---|---|
| Grupo A → Grupo B (HUG-04 → HUL-03/HUL-04) | Dependencia de una vía, no edición simultánea | Bajo | Handoff/merge al final del día 3 |
| HUG-04 / HUG-07 / HUG-08 (dentro de Grupo A) | Mismo archivo backend (`StoreRoomsController.php`) | Medio | Ramas por historia + merges secuenciales |
| HUA-01 vs. resto de Grupo A | Archivo distinto (`StoreModerationService`) | Bajo | — |
| Grupo B (HUL-01, HUA-03, HUL-03, HUL-04 entre sí) | Archivos distintos | Ninguno | — |

---

## 9. Supuestos clave

1. El login web y el modelo de cuentas de usuario ya existen (heredados del equipo anterior), por lo que HUG-04 no depende de HUL-01.
2. Los 4 integrantes están disponibles a tiempo completo durante los 10 días.
3. La estimación de "persona-días" por historia es una propuesta de este rediseño, no un dato explícito del documento original (que solo da puntos de historia y los datos generales de la Tabla 2.9).
4. Si alguna tarea se atrasa, HUA-01 (Could Have) es la primera candidata a mover al Sprint 2.
