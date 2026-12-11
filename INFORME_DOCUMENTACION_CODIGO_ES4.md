# SKILLY LATAM · Documentación del código y comprobación de la versión ES4

**Evaluación 4 · 11 de diciembre de 2026 · Santiago de Chile**

## Ajuste académico de atributos de dominio · 11 de diciembre de 2026

Esta revisión parte de [eb99e31](https://github.com/ganjhamandx-ui/skilly_Latam/commit/eb99e31bba9ca76ac5bbc3dbe4364b5e5e6cebe6). Se revisaron 50 modelos Django y se añadieron secciones `Attributes:` de estilo Google a **13 clases**, con **115 atributos comprobados**. Se conservaron los resúmenes y las explicaciones previas. Los siete modelos prioritarios reúnen 59 atributos. En otros seis se precisaron diferencias entre versiones, decisiones, titularidad y efectos económicos que el resumen original dejaba implícitas.

| Archivo | Clases y número de atributos | Aspecto documentado |
|---|---|---|
| [Profesionales](backend/profesionales/models.py) | Profesional (5), DocumentoProfesional (6), SolicitudValidacion (8), ValidacionDocumento (5) | Cuenta y perfil, titularidad del documento, revisor, fechas y separación entre la decisión por versión, la resolución documental y la validación final. |
| [Solicitudes](backend/solicitudes/models.py) | SolicitudServicio (9) | Organización, contacto, oferta, copia del precio publicado y estado de la comunicación del rechazo. |
| [Coordinación](backend/coordinacion/models.py) | SolicitudProfesional (7), ReunionSolicitud (6), PrestacionServicio (10) | Clave compuesta y decisión directa, autor del agendamiento frente al de la acreditación, unicidad de la prestación, condiciones, hitos y fechas. |
| [Pagos](backend/pagos/models.py) | Pago (15) | Desglose histórico, comisión, neto, estado de verificación, retención, liberación y referencias privadas. |
| [Administración](backend/backoffice/models.py) | EventoTrazabilidad (7) | Autor opcional, entidad afectada, código de acción, límites del resumen y hora real de registro. |
| [Marketplace](backend/marketplace/models.py) | Servicio (7) | Titular de la oferta, referencia comercial y publicación de la versión vigente. |
| [Reagendamientos](backend/reagendamientos/models.py) | SolicitudReagendamiento (15) | Un único expediente abierto por prestación, franja original y propuesta, autorizaciones, política y huella de evidencia. |
| [Expedientes de cancelación](backend/seguimiento/expedientes_cancelacion_e3.py) | ExpedienteCancelacion (15) | Reclamo empresarial o incidencia profesional, descargo, resolución, cargo teórico, cargo ejecutado y devolución propuesta. |

En [intentos de acceso](backend/acceso/intentos.py) se corrigió únicamente la tilde de «Límites» en el docstring del módulo. La revisión dejó intactos los otros 37 modelos. Las condiciones, los tipos de campo, las relaciones, las restricciones y las migraciones permanecen iguales a los de la base.

### Verificación de esta revisión

- **Precisión documental.** Django reconoció los 115 nombres mediante `_meta.get_field()`. Se contrastaron las claves compuestas de los dos vínculos y las relaciones uno a uno entre cuenta y perfil, solicitud y prestación, prestación y pago.
- **Equivalencia.** Los nueve archivos Python conservaron el mismo AST al excluir docstrings. Una segunda comparación retiró exclusivamente los 13 docstrings de clase intervenidos y el del módulo de acceso. El texto restante coincidió con la versión de partida.
- **Regresión.** `manage.py check` terminó sin incidencias. Pasaron 275 pruebas Django, 95 de frontend, 14 complementarias y 2 de navegación. El control de codificación, lint y la compilación finalizaron correctamente.
- **Ejecución aislada.** Se repitieron y verificaron los 28 escenarios de la matriz con dos bases sintéticas independientes del entorno operativo. Coincidieron los 984 resultados esperados en seis recorridos de integración. Las pruebas de Chrome y Edge y las lecturas de persistencia completaron 26 pasos. En E2E-10 se comprobó el rechazo anticipado, la acreditación posterior y su conservación tras el cierre. Solo se simuló el fin del bloque en el validador del proceso de ensayo.
- **Integridad.** Los controles operativos de solo lectura coincidieron antes y después, salvo la hora de la consulta. Se mantuvieron la zona `America/Santiago`, el modo de demostración desactivado y las 16 migraciones aplicadas, sin pendientes.

La revisión queda identificada por el cambio que incorpora esta sección. El paquete local `SKILLY_ES4_ATRIBUTOS_MODELOS_20261211.zip` contiene el índice de escenarios, las comprobaciones de AST y metadatos, los resultados y la lectura remota de las ramas. El inventario y los identificadores que siguen corresponden al corte inicial y se conservan para poder comparar ambas intervenciones.

## Corte inicial de documentación

La revisión abarcó **359 archivos de código propio activo** de los 507 archivos versionados al inicio. Se incorporó, precisó o depuró documentación en **130** y se conservaron **229** sin cambios. La repetición de los **28 escenarios E2E** mantuvo los 28 resultados aprobados de la matriz inicial.

[Inventario por módulo](#inventario-por-módulo) · [Ejemplos de revisión](#ejemplos-de-revisión) · [Regresión](#regresión) · [Evidencia por escenario](#evidencia-por-escenario) · [Publicación](#publicación) · [Detalle por archivo](#detalle-por-archivo)

## Inventario por módulo

El recuento parte de `edd1362`, antes de incorporar este informe. Cada ruta se cuenta una sola vez. «Intervenidos» incluye las mejoras de documentación existente y la eliminación de una frase duplicada en Vite. El anexo distingue los archivos intervenidos de los conservados.

| Área | Responsabilidad revisada | Examinados | Intervenidos | Conservados |
|---|---|---:|---:|---:|
| `backend/manage.py` | Ejecución de comandos Django | 1 | 0 | 1 |
| `backend/config` | Configuración, origen, reloj, registros y middleware | 11 | 5 | 6 |
| `backend/acceso` | Identidad, sesión, CSRF, recuperación y limitación de intentos | 23 | 8 | 15 |
| `backend/profesionales` | Perfil, versiones documentales y entrevistas | 22 | 2 | 20 |
| `backend/marketplace` | Catálogo, oferta, precios y revisión comercial | 10 | 2 | 8 |
| `backend/solicitudes` | Recepción, referencia privada y reserva de la solicitud | 9 | 2 | 7 |
| `backend/coordinacion` | Decisión directa, seguimiento administrativo y primera reunión | 18 | 8 | 10 |
| `backend/backoffice` | Gestión, trazabilidad, parámetros e indicadores | 19 | 3 | 16 |
| `backend/reagendamientos` | Alternativas y cambios de horario por ambos actores | 6 | 1 | 5 |
| `backend/pagos` | Cobros académicos, integración, retención, liberación y abonos | 23 | 4 | 19 |
| `backend/seguimiento` | Prestación, entregas, reclamos, cancelación y resolución | 35 | 8 | 27 |
| `backend/retroalimentacion` | Evaluaciones y recomendaciones de desarrollo | 7 | 0 | 7 |
| `frontend/src` | Vistas de los tres actores, componentes, hooks, estilos y utilidades | 127 | 66 | 61 |
| `frontend/tests` | Contratos, accesibilidad, importes, fechas y navegación | 23 | 11 | 12 |
| `frontend/` | Vite, proxy local, ESLint y entrada HTML | 4 | 1 | 3 |
| `database` | Esquema, restricciones, consultas y modelo de datos de apoyo | 12 | 3 | 9 |
| `tools` | Verificación de codificación y bancos de integración | 4 | 4 | 0 |
| `pruebas` | Comprobaciones complementarias del proyecto | 3 | 0 | 3 |
| `PowerShell` | Arranque y cierre de procesos administrados | 2 | 2 | 0 |
| **Total** | | **359** | **130** | **229** |

| Lenguaje o formato | Examinados | Intervenidos | Conservados |
|---|---:|---:|---:|
| `.py` | 187 | 43 | 144 |
| `.jsx` | 62 | 32 | 30 |
| `.js` | 8 | 3 | 5 |
| `.mjs` | 45 | 25 | 20 |
| `.css` | 40 | 18 | 22 |
| `.html` | 1 | 0 | 1 |
| `.sql` | 14 | 7 | 7 |
| `.ps1` | 2 | 2 | 0 |

## Convenciones y exactitud

- **Python.** Se usaron docstrings con comillas triples dobles, resumen inicial y secciones de estilo Google conforme a PEP 257. Se especifican `Args`, `Returns`, `Raises`, `Attributes` y `Examples` cuando describen el contrato real. Los comentarios internos explican decisiones como el bloqueo de una reserva, la conservación de una versión o el alcance de una transacción.
- **React y JavaScript.** Se documentan componentes, propiedades, eventos, consultas, cancelación de respuestas asíncronas y efectos por rol con JSDoc. Se usan `@param`, `@returns`, `@throws` y `@example` donde aportan información comprobable. Los manejadores breves relacionados se explican en su contexto.
- **CSS y HTML.** Los comentarios delimitan responsabilidades de diseño, adaptación, foco, desplazamiento y movimiento reducido. Se conservó el punto de montaje HTML existente.
- **SQL y PowerShell.** Se explican las referencias entre entidades, la unicidad parcial y los metadatos de archivos privados. La ayuda de arranque y cierre identifica parámetros, resultados, ejemplos y validación de identidad de procesos. Ningún script SQL se aplicó a la base histórica.

| Elemento medido | Con documentación en la base | Con documentación en la versión final | Total revisado |
|---|---:|---:|---:|
| Módulos Python no vacíos | 182 | 187 | 187 |
| Clases Python, incluidas las internas | 420 | 444 | 444 |
| Funciones y métodos Python | 682 | 804 | 900 |
| Funciones identificables por nombre en JS y JSX | 354 | 477 | 501 |

Los **96 métodos Python** sin docstring individual son pruebas descriptivas. En JS y JSX, 24 funciones sin JSDoc propio corresponden a manejadores breves, mediciones de componentes y auxiliares o dobles de prueba. El recuento de JavaScript mide bloques JSDoc asociados directamente a funciones con nombre, sin atribuir un bloque individual a cada callback anónimo.

### Ejemplos de revisión

| Pregunta de revisión | Archivo y punto de entrada |
|---|---|
| ¿Cómo se vincula la respuesta del titular con el estado y la auditoría? | [Decisiones profesionales](backend/coordinacion/decisiones.py), `transicion` y `DecisionProfesional`. |
| ¿Qué distingue una reunión agendada de una realizada? | [Acreditación de primera reunión](backend/coordinacion/realizacion.py), `impedimento` y `confirmar_realizacion`. Se conserva la implementación previamente validada. |
| ¿Qué condiciones puede consultar el profesional? | [Presentación de oportunidades](backend/coordinacion/serializers.py), `get_necesidad`, y [consulta de la bandeja](frontend/src/useOportunidadesProfesional.js). |
| ¿Qué ocurre con los decimales y las divisas? | [Importes del catálogo](backend/marketplace/serializers.py), `normalizar_precio("12.5 usd")` devuelve `12.50 USD`. [Precios en pantalla](frontend/src/precios.mjs) contiene el ejemplo de entrada con separadores locales. |
| ¿Qué información entrega el proveedor al consultar un intento? | [Cliente de integración](backend/pagos/webpay_cliente_e3.py), `consultar_estado`. Se distinguen la consulta y el contraste posterior de la autorización. |
| ¿Qué evita dos titulares directos? | [Restricciones de PostgreSQL](database/02_postgresql_llaves_primarias.sql), índice parcial `ux_solicitud_directa_titular`. |
| ¿Cómo se aíslan los escenarios y se arrancan los servicios? | [Banco de integración](tools/verificar_flujos_reales_es4.py), [inicio](iniciar_skilly.ps1) y [cierre](detener_skilly.ps1). |

### Control de cambios ejecutables

Se comparó el código con `edd1362`. Los 187 árboles Python coincidieron al excluir únicamente los docstrings reconocidos al inicio de cada bloque. En los 115 archivos JS, JSX y MJS se compararon los árboles de Babel sin comentarios, posiciones ni metadatos de presentación. En los 40 CSS y 14 SQL se contrastó el contenido sin comentarios. El analizador de PowerShell aceptó los dos scripts y devolvió la misma secuencia de tokens ejecutables. El HTML permaneció idéntico. **No se detectaron cambios de instrucciones, firmas, reglas de negocio ni llamadas a la API.** Los textos de introspección y la ayuda de los scripts sí cambiaron.

## Regresión

| Comprobación | Resultado de la ejecución final |
|---|---|
| Django · `manage.py check` | 0 incidencias y 0 silenciadas. |
| Django · `manage.py test` | 275 pruebas aprobadas. |
| Frontend · Node Test | 95 de 95, sin omisiones. |
| Pruebas complementarias · `unittest discover -s pruebas` | 14 de 14. |
| Chrome · trazabilidad | 2 de 2, a 1280 y 390 px. El banco de desplazamiento usa una colección sintética de 2003 eventos. |
| Lint, control de codificación y build | Los tres finalizaron con código de salida 0. |
| Integración con PostgreSQL aislado | 984 comparaciones coincidentes en seis recorridos. Se incluyen respuestas de denegación y conflicto esperadas. |
| Navegador y persistencia | 26 pasos verificados en Chrome, Edge y consultas de comprobación, con 35 PNG de la última ejecución. |
| Matriz de evaluación | 28/28 antes de documentar y 28/28 al repetir las comprobaciones. |

La matriz combina pruebas de interfaz, llamadas al backend y consultas de persistencia. Cada escenario se acredita mediante la combinación de controles indicados en la tabla. Las corridas de integración se repartieron entre cierre (207), reagendamientos (220), cancelación (185), controversia (180), límites temporales (78) y concurrencia (114). Las pruebas económicas emplearon transferencias y devoluciones académicas. No hubo cargos bancarios ni se realizó una transacción externa en Webpay.

**E2E-10 · Acreditación de la primera reunión**

En el banco aislado, el pago de 10.000 CLP quedó verificado y retenido, con 800 de comisión y 9.200 de neto. El 11 de diciembre el intento de acreditar el bloque del 14 de diciembre de 09:00 a 09:30 recibió HTTP 409. Solo el validador del proceso de prueba recibió como hora de evaluación las 09:31 de ese día. Con la declaración sintética y el responsable autorizado, el servidor devolvió 200. Se comprobó la recarga, la visualización de ambos actores y una lectura independiente después del cierre. La reunión 1 quedó REALIZADA con la reserva original 1, el evento 37 y el movimiento 4. La prestación 1 quedó FINALIZADA y el pago 1 LIBERADO. Esos identificadores pertenecen exclusivamente al banco de ensayo.

**Entorno operativo**

Los servicios locales de los puertos 57743 y 57744 respondieron con HTTP 200 y modo de demostración desactivado. Se confirmó `America/Santiago` y `SKILLY_DEMO_MODE=false`. Las comprobaciones en PostgreSQL se efectuaron en transacciones de solo lectura. Se verificaron 53 tablas con clave primaria, 87 claves foráneas, 156 índices válidos y 16 migraciones aplicadas, sin pendientes. No se encontraron filas huérfanas, pagos o reservas duplicados, titulares discordantes ni reuniones sin reserva coincidente. Los indicadores consultados antes y después coincidieron salvo la marca temporal. Esta comprobación mide integridad referencial e invariantes del negocio y no equivale a una comparación bit a bit de la base completa.

**Incidencias resueltas durante el ensayo**

Un reinicio de Windows interrumpió los servicios y provocó errores de conexión en el primer flujo y el control de codificación. Se recuperó el entorno con el arranque oficial. Se corrigió la espera del navegador de prueba al desplegar más bloques y se repitió una consulta inicial tras un 502 de Vite mientras arrancaba el backend aislado. La ejecución final utilizó dos bases separadas con copia de la estructura y datos sintéticos. Los procesos de ensayo se detuvieron después de la comprobación. El reloj del equipo y los datos históricos permanecieron fuera de las operaciones de prueba.

## Evidencia por escenario

Las claves de la última columna identifican los registros de la ejecución local. El ZIP local de comprobación conserva las comparaciones estructuradas, los resultados de las suites y las capturas. Las [evidencias anteriores](evidencias_es4_20261211/) y el [respaldo previo de E2E-10](evidencias_e2e10_20261211/) se preservan por separado con sus 96 huellas originales.

| Escenario | Resultado comprobado | Registros |
|---|---|---|
| **E2E-01 · Sesión y roles** | Aprobado. Chrome y Edge iniciaron sesiones separadas. Una decisión sin CSRF recibió 403. | `fin`, `prof`, `ver_aceptar` |
| **E2E-02 · Habilitación profesional** | Aprobado. La versión sustituida quedó REEMPLAZADA y las dos vigentes APROBADA. Se verificaron perfil aprobado y entrevista realizada. | `fin` |
| **E2E-03 · Publicación** | Aprobado. La propuesta pasó por creación y revisión comercial. El servicio se pudo seleccionar en el catálogo. | `fin`, `market` |
| **E2E-04 · Solicitud directa** | Aprobado. Tres envíos devolvieron 201 y llegaron a la bandeja del titular. El estado inicial no habilitó asignación administrativa. | `market`, `ver_aceptar`, `prof` |
| **E2E-05 · Mis oportunidades** | Aprobado. El detalle mostró el horario. La bandeja no tuvo desbordamiento horizontal a 1440, 820 y 390 px. | `prof` |
| **E2E-06 · Aceptación** | Aprobado. La respuesta del titular quedó en ACEPTADA_PROFESIONAL sin crear por sí sola un contrato o pago. | `prof`, `fin`, `confirmar` |
| **E2E-07 · Rechazo motivado** | Aprobado. El formulario exigió motivo y observación. La bandeja pasó a RECHAZO_POR_COMUNICAR y el texto interno no apareció en el portal de la empresa. | `prof`, `rechazo` |
| **E2E-08 · Supervisión** | Aprobado. Tras la asignación y comunicación, la segunda solicitud quedó en RECHAZO_COMUNICADO. Se comprobó la comunicación pública. | `admin_rechazar`, `confirmar`, `rechazo` |
| **E2E-09 · Condiciones y comprobante** | Aprobado. Cerrar el aviso no registró consentimiento. Aceptar creó una aceptación antes del comprobante académico, que obtuvo 201. | `admin_aceptar`, `politica`, `confirmar`, `comprobante` |
| **E2E-10 · Primera reunión** | Aprobado. El intento anticipado obtuvo 409. La confirmación válida obtuvo 200, se conservó tras recargar y el cierre mantuvo un evento y un movimiento. | `original`, `antes`, `acreditar`, `recarga`, `lectura_final` |
| **E2E-11 · Reagendamiento empresarial** | Aprobado. Se contrastaron el historial, la reserva previa y el bloque vigente después del cambio solicitado por la organización. | `reagendas` |
| **E2E-12 · Reagendamiento profesional** | Aprobado. Se verificaron el impedimento del titular, su revisión, la selección de alternativa y la reserva resultante. | `reagendas` |
| **E2E-13 · Alternativa rechazada** | Aprobado. La no aceptación y el rechazo del profesional conservaron la reserva correspondiente. | `reagendas` |
| **E2E-14 · Retiro precontractual** | Aprobado. La tercera solicitud pasó a RETIRADA sin prestación ni pago. | `retirar`, `confirmar` |
| **E2E-15 · Cancelación empresarial** | Aprobado. La prestación quedó CANCELADA con distribución académica. Una cita previamente acreditada conservó su realización. | `cancelar` |
| **E2E-16 · Cancelación profesional** | Aprobado. El banco distinguió el impedimento de la resolución y verificó CANCELADA y DISTRIBUIDO_SIMULADO al resolver. | `cancelar`, `reagendas` |
| **E2E-17 · Reclamo y controversia** | Aprobado. Se impidió liberar durante la controversia y se verificó el tratamiento del reclamo. | `controversia`, `fin` |
| **E2E-18 · Descargos y evidencias** | Aprobado. Se tramitaron descargos y se comprobaron las restricciones de consulta de respaldos privados. | `controversia` |
| **E2E-19 · Avances y entregas** | Aprobado. Se registró la ejecución, se presentaron entregas con archivos y se consultaron los adjuntos dentro del proceso. | `fin`, `cierre_actual` |
| **E2E-20 · Observación y corrección** | Aprobado. Se observó la entrega, se presentó la versión corregida y se verificó su aprobación y cierre. | `fin`, `cierre_actual` |
| **E2E-21 · Liberación y abono** | Aprobado. Se verificaron los abonos y el rechazo de una segunda liberación. El pago de la prueba de interfaz terminó LIBERADO. | `fin`, `lectura_final` |
| **E2E-22 · Devolución académica** | Aprobado. Se contrastó el reparto y se comprobó que el reintento no añadió otro asiento ni otra reversa. | `cancelar`, `controversia` |
| **E2E-23 · Aislamiento** | Aprobado. Las solicitudes restringidas recibieron 403 o 404 según el recurso. La suite cubrió origen, firma, sesión y CSRF. | `fin`, `controversia`, `django_suite` |
| **E2E-24 · Hora de Santiago** | Aprobado. Un inicio vencido no generó un alta desde Edge. Un bloque futuro obtuvo 201 y apareció una sola vez tras recargar. La API rechazó un inicio pasado. | `temporal`, `horario`, `persistencia` |
| **E2E-25 · Persistencia** | Aprobado. Se contrastaron las tres solicitudes, la franja original, la reunión y el pago con consultas independientes de PostgreSQL. | `confirmar`, `original`, `lectura_final` |
| **E2E-26 · Concurrencia** | Aprobado. Las carreras de alta y reserva dieron 201/409. Las decisiones y la acreditación dieron 200/409. Solo se guardó una acreditación. | `carreras` |
| **E2E-27 · Navegación y recuperación** | Aprobado. Dos consultas interrumpidas se recuperaron sin duplicar tarjetas ni cambiar la reserva. El foco y el desplazamiento se restituyeron a 1280 y 390 px. | `red`, `redagenda`, `scroll` |
| **E2E-28 · Regresión** | Aprobado. Pasaron Django, frontend, pruebas complementarias, codificación, lint y compilación de producción. | `django_suite`, `frontend`, `complementarias`, `lint`, `build` |

## Publicación

El repositorio [SKILLY LATAM en GitHub](https://github.com/ganjhamandx-ui/skilly_Latam) utiliza `master` como rama principal. La rama de trabajo fue `codex/bandejas-marketplace-es4`.

| Hito | Comprobación |
|---|---|
| Base del trabajo | [edd1362](https://github.com/ganjhamandx-ui/skilly_Latam/commit/edd13620c6404fb494687ced65e7b474452f86a6), con la acreditación de la primera reunión. |
| Principal anterior | [f9fdb9e](https://github.com/ganjhamandx-ui/skilly_Latam/commit/f9fdb9e9a8005cc000046b1b1a914825599a86bc), ancestro de la rama de trabajo, sin cambios exclusivos. |
| Recuperación local | Referencias `respaldo/master-antes-es4-20261211` y `respaldo/es4-antes-documentacion-20261211`, además de un paquete de Git verificado y excluido de la publicación. |
| Versión del código documentado | [4e78b72](https://github.com/ganjhamandx-ui/skilly_Latam/commit/4e78b72829bff180a6ee062125b6ac21bd98b114). El cambio frente a la base de trabajo contiene 130 archivos fuente y ninguna eliminación de archivos. |
| Integración del código | Se publicó primero la rama de trabajo. El avance rápido de la principal incorporó 90 commits respecto de la principal anterior. La consulta remota confirmó el mismo identificador de código en HEAD y ambas ramas. |
| Cierre documental | El cambio que incorpora este informe solo añade el archivo Markdown. La consulta Git que figura a continuación identifica la revisión que incluye el informe. El ZIP local conserva esa lectura en `publicacion.json`. |

La revisión del contenido incluyó las rutas versionadas, patrones de secretos y la comparación con los valores sensibles de la configuración local, sin exponerlos. Las coincidencias de direcciones con credenciales de ejemplo correspondían a pruebas previas de rechazo de orígenes malformados. No se añadieron secretos, datos privados, archivos temporales, respaldos, dependencias instaladas ni carpetas de auditoría. No se empleó publicación forzada.

```sh
git ls-remote --symref origin HEAD refs/heads/master refs/heads/codex/bandejas-marketplace-es4
git log -1 --format=%H -- INFORME_DOCUMENTACION_CODIGO_ES4.md
git diff --stat edd1362 4e78b72
```

## Detalle por archivo

Cada grupo usa la ruta del directorio como prefijo. Las listas separan los archivos en los que se intervino de los que conservaron su documentación o sus pruebas autoexplicativas. Los elementos excluidos se identifican al final.

<details>
<summary>Raíz del repositorio · 2 archivos</summary>

**Intervenidos (2)**

`detener_skilly.ps1`, `iniciar_skilly.ps1`

</details>

<details>
<summary>backend · 1 archivos</summary>

**Conservados (1)**

`manage.py`

</details>

<details>
<summary>backend/acceso · 22 archivos</summary>

**Intervenidos (8)**

`apps.py`, `test_authentication_csrf.py`, `test_cache_compartida.py`, `test_intentos.py`, `test_origen_frontend.py`, `test_recuperacion_segura.py`, `test_registro_recuperacion_errores.py`, `test_sesiones_seguras.py`

**Conservados (14)**

`admin.py`, `authentication.py`, `cache.py`, `checks.py`, `intentos.py`, `models.py`, `permissions.py`, `recuperacion.py`, `registro_completo.py`, `serializers.py`, `sesion_actual.py`, `sesiones.py`, `urls.py`, `views.py`

</details>

<details>
<summary>backend/acceso/management/commands · 1 archivos</summary>

**Conservados (1)**

`crear_admin_skilly.py`

</details>

<details>
<summary>backend/backoffice · 17 archivos</summary>

**Intervenidos (2)**

`instrucciones_transferencia_service.py`, `test_indicadores.py`

**Conservados (15)**

`admin.py`, `apps.py`, `configuracion_cargo_cancelacion_e3.py`, `cuentas_bancarias_api.py`, `cuentas_bancarias_models.py`, `cuentas_bancarias_urls.py`, `models.py`, `serializers.py`, `services.py`, `test_configuracion_cancelacion_e3.py`, `test_csrf_administracion.py`, `transferencia_disponibilidad.py`, `urls.py`, `validacion_bancaria.py`, `views.py`

</details>

<details>
<summary>backend/backoffice/management/commands · 2 archivos</summary>

**Intervenidos (1)**

`reloj_demo.py`

**Conservados (1)**

`runserver_local.py`

</details>

<details>
<summary>backend/config · 11 archivos</summary>

**Intervenidos (5)**

`registros.py`, `reloj_demo.py`, `settings.py`, `test_registros.py`, `test_reloj_demo.py`

**Conservados (6)**

`asgi.py`, `cache_acceso.py`, `identidad_bancaria.py`, `origenes.py`, `urls.py`, `wsgi.py`

</details>

<details>
<summary>backend/coordinacion · 18 archivos</summary>

**Intervenidos (8)**

`asociaciones.py`, `decisiones.py`, `gestion_precontractual.py`, `historial_marketplace.py`, `realizacion.py`, `serializers.py`, `test_realizacion.py`, `views.py`

**Conservados (10)**

`admin.py`, `agenda_segura.py`, `apps.py`, `asignacion_segura.py`, `control_responsable.py`, `crear_asociacion.py`, `models.py`, `prestaciones.py`, `urls.py`, `vigencia_asignacion.py`

</details>

<details>
<summary>backend/marketplace · 10 archivos</summary>

**Intervenidos (2)**

`serializers.py`, `test_precios.py`

**Conservados (8)**

`admin.py`, `apps.py`, `models.py`, `urls.py`, `views.py`, `views_catalogos.py`, `views_decision_comercial.py`, `views_pendientes_admin.py`

</details>

<details>
<summary>backend/pagos · 23 archivos</summary>

**Intervenidos (4)**

`test_consulta_webpay.py`, `views.py`, `webpay_cliente_e3.py`, `webpay_empresa_e3.py`

**Conservados (19)**

`admin.py`, `apps.py`, `comprobantes_api.py`, `models.py`, `operaciones_seguras.py`, `politicas_reversas_e3.py`, `resolucion_reversas_e3.py`, `serializers.py`, `test_comprobantes_privados.py`, `test_cu040_guardas.py`, `test_cu040_validaciones.py`, `test_identidad_bancaria.py`, `test_liberacion_segura.py`, `test_politicas_reversas_e3.py`, `test_webpay_integracion_e3.py`, `test_webpay_origen.py`, `test_webpay_tls.py`, `transferencia_disponibilidad.py`, `urls.py`

</details>

<details>
<summary>backend/profesionales · 22 archivos</summary>

**Intervenidos (2)**

`revision_documental.py`, `test_correccion_documental.py`

**Conservados (20)**

`admin.py`, `apps.py`, `archivos_privados.py`, `contacto_entrevista_admin.py`, `cuentas_pago_api.py`, `cuentas_pago_urls.py`, `gestion_bloques.py`, `models.py`, `reserva_entrevista.py`, `serializers.py`, `test_cancelacion_entrevista_e3.py`, `test_crear_perfil_seguro.py`, `urls.py`, `views.py`, `views_crear_perfil.py`, `views_descarga_admin.py`, `views_documentos_carga.py`, `views_resultado_entrevista_admin.py`, `views_revision_admin.py`, `views_solicitar_validacion.py`

</details>

<details>
<summary>backend/reagendamientos · 6 archivos</summary>

**Intervenidos (1)**

`views.py`

**Conservados (5)**

`apps.py`, `models.py`, `test_flujo_bilateral.py`, `test_migracion_aislada.py`, `urls.py`

</details>

<details>
<summary>backend/retroalimentacion · 7 archivos</summary>

**Conservados (7)**

`admin.py`, `apps.py`, `models.py`, `recomendaciones_profesional.py`, `serializers.py`, `urls.py`, `views.py`

</details>

<details>
<summary>backend/seguimiento · 35 archivos</summary>

**Intervenidos (8)**

`aceptacion_politica_e3.py`, `expedientes_cancelacion_e3.py`, `serializers.py`, `sql_archivos_entregas_e3.sql`, `sql_conciliacion_reversa_e3.sql`, `sql_liquidacion_cancelacion_e3.sql`, `sql_politica_aceptacion_e3.sql`, `test_estado_registro_trabajo.py`

**Conservados (27)**

`admin.py`, `apps.py`, `cierre_simulado_cancelacion_e3.py`, `conciliacion_reversas_e3.py`, `entregables_multiservicio_e3.py`, `liquidacion_cancelacion_e3.py`, `listado_reclamos.py`, `models.py`, `politica_conciliacion_e3.py`, `politica_liquidacion_cancelacion_e3.py`, `politica_liquidacion_final_e3.py`, `politica_texto_cancelacion_e3.py`, `politicas_incidentes.py`, `politicas_reportes_profesional.py`, `reportes_profesional.py`, `test_conciliacion_reversa_e3.py`, `test_descargas_por_objeto.py`, `test_entregables_multiservicio_e3.py`, `test_liquidacion_cancelacion_e3.py`, `test_liquidacion_final_e3.py`, `test_politica_aceptacion_e3.py`, `test_politica_breve_e3.py`, `test_politicas_incidentes_e3.py`, `test_privacidad_seguimiento.py`, `test_reportes_profesional_e3.py`, `urls.py`, `views.py`

</details>

<details>
<summary>backend/solicitudes · 9 archivos</summary>

**Intervenidos (2)**

`serializers.py`, `test_horario_real.py`

**Conservados (7)**

`admin.py`, `apps.py`, `models.py`, `referencias.py`, `seguimiento.py`, `urls.py`, `views.py`

</details>

<details>
<summary>database · 12 archivos</summary>

**Intervenidos (3)**

`01_postgresql_tablas.sql`, `02_postgresql_llaves_primarias.sql`, `03_postgresql_llaves_foraneas.sql`

**Conservados (9)**

`04_postgresql_drop_fk.sql`, `05_postgresql_drop_tablas.sql`, `06_postgresql_datos_prueba.sql`, `07_mongodb_modelo.js`, `07_postgresql_migracion_timezone.sql`, `08_mongodb_datos_prueba.js`, `09_postgresql_tablas_e3.sql`, `10_postgresql_cierre_simulado_cu049.sql`, `10_postgresql_cierre_simulado_cu049_revertir.sql`

</details>

<details>
<summary>frontend · 3 archivos</summary>

**Intervenidos (1)**

`vite.config.js`

**Conservados (2)**

`eslint.config.js`, `index.html`

</details>

<details>
<summary>frontend/config · 1 archivos</summary>

**Conservados (1)**

`proxyApiLocal.mjs`

</details>

<details>
<summary>frontend/src · 127 archivos</summary>

**Intervenidos (66)**

`AcabadoSector.jsx`, `AdminNavegacion.css`, `AdminNavegacion.jsx`, `Administracion.css`, `Administracion.jsx`, `AnilloDistribucion.css`, `AnilloDistribucion.jsx`, `App.css`, `App.jsx`, `AvisoPoliticaCancelacionE3.css`, `CampoPrecio.jsx`, `CierreEconomicoSimuladoE3.jsx`, `ControversiasPrestacion.jsx`, `CuentaCobroProfesional.jsx`, `Disponibilidad.jsx`, `DocumentosCarga.css`, `DocumentosCarga.jsx`, `EntrevistasAdministracion.jsx`, `ExpedientesCancelacionAdministracionE3.jsx`, `GestionReversasPagoE3.jsx`, `GraficoEstadoFinanciero.jsx`, `IndicadoresAdministracion.css`, `IndicadoresAdministracion.jsx`, `ListaProgresiva.css`, `ListaProgresiva.jsx`, `MarcaSkilly.jsx`, `OportunidadesProfesional.jsx`, `PagoEmpresaSeguimiento.jsx`, `PortalProfesional.css`, `PortalProfesional.jsx`, `ReagendamientosSkilly.css`, `ReagendamientosSkilly.jsx`, `RealizacionReunion.jsx`, `RegistroProfesional.jsx`, `RelojDemo.jsx`, `RevisionPropuestasAdministracion.css`, `Seguimiento.css`, `Seguimiento.jsx`, `SolicitudServicio.css`, `TarjetaSolicitud.css`, `TarjetaSolicitud.jsx`, `TrazabilidadAdministracion.jsx`, `ValidacionProfesionalGrafico.css`, `ValidacionProfesionalGrafico.jsx`, `ValidacionesAdministracion.css`, `VentanaAdministracion.css`, `VentanaAdministracion.jsx`, `VentanaSkilly.jsx`, `accionContrato.mjs`, `cargaAsincrona.mjs`, `diseno.css`, `distribucionValidacion.mjs`, `documentosCargaPolitica.mjs`, `estadosSolicitud.mjs`, `fechaProfesional.mjs`, `geometriaAnillo.mjs`, `indicadoresDatos.mjs`, `main.jsx`, `mensajesApi.mjs`, `navegarContenido.mjs`, `precios.mjs`, `realizacionReunion.mjs`, `relojDemo.mjs`, `rutasPantalla.mjs`, `useOportunidadesProfesional.js`, `useSeleccionGrafico.js`

**Conservados (61)**

`AccesoProfesional.css`, `AccesoProfesional.jsx`, `AdjuntosEntregaEmpresaE3.jsx`, `AgendaPrestacionAdministracionE3.css`, `AgendaPrestacionAdministracionE3.jsx`, `AvisoPoliticaCancelacionE3.jsx`, `CargaPantalla.jsx`, `CargoCancelacionAdministracionE3.jsx`, `ComisionAdministracion.jsx`, `CompletarPerfilProfesional.css`, `CompletarPerfilProfesional.jsx`, `ComunicarCondicionesAdministracion.jsx`, `CondicionesPrestacionE3.css`, `CondicionesPrestacionE3.jsx`, `CuentaCobroProfesional.css`, `CuentaReceptoraOrganizacion.css`, `CuentaReceptoraOrganizacion.jsx`, `CuentasBancariasAdministracion.css`, `CuentasBancariasAdministracion.jsx`, `DatosValidacion.css`, `DatosValidacion.jsx`, `DetalleRevision.css`, `DetalleRevision.jsx`, `DetalleSeguimientoProfesional.css`, `DetalleSeguimientoProfesional.jsx`, `Disponibilidad.css`, `EditarPropuesta.css`, `EditarPropuesta.jsx`, `EntregablesPorServicioAdministracionE3.css`, `NuevaPropuesta.css`, `NuevaPropuesta.jsx`, `PantallaActual.jsx`, `ReclamosAdministracion.jsx`, `RecomendacionesProfesional.css`, `RecomendacionesProfesional.jsx`, `RegistrarAvanceProfesional.css`, `RegistrarAvanceProfesional.jsx`, `RegistroAbonoAdministracion.css`, `RegistroAbonoAdministracion.jsx`, `RegistroProfesional.css`, `ResumenEntrevista.css`, `ResumenEntrevista.jsx`, `ResumenPagosProfesional.css`, `ResumenPagosProfesional.jsx`, `RetroalimentacionAdministracion.jsx`, `RevisionPropuestasAdministracion.jsx`, `SaltarContenido.jsx`, `SeguimientoPrestacionAdministracion.jsx`, `SolicitarValidacionProfesional.css`, `SolicitarValidacionProfesional.jsx`, `ValidacionesAdministracion.jsx`, `avisoPoliticaCancelacionE3.mjs`, `condicionesPrestacionE3.mjs`, `entregasProfesional.mjs`, `index.css`, `politicasAgendaPrestacionE3.mjs`, `reagendamientosApi.mjs`, `reagendamientosFlujo.mjs`, `serviciosCoordinadosApi.mjs`, `useCargaAsincrona.js`, `useDialogoAccesible.js`

</details>

<details>
<summary>frontend/tests · 23 archivos</summary>

**Intervenidos (11)**

`accionContrato.test.mjs`, `cargaAsincrona.test.mjs`, `disenoContraste.test.mjs`, `entregasProfesional.test.mjs`, `fechaProfesional.test.mjs`, `indicadoresDatos.test.mjs`, `mensajesApi.test.mjs`, `navegarContenido.test.mjs`, `precios.test.mjs`, `reagendamientosApi.test.mjs`, `realizacionReunion.test.mjs`

**Conservados (12)**

`avisoPoliticaBreveE3.test.mjs`, `avisoPoliticaCancelacionE3.test.mjs`, `condicionesPrestacionE3.test.mjs`, `documentosCargaPolitica.test.mjs`, `entregablesAutomaticosE3.test.mjs`, `entregablesPorServicioE3.test.mjs`, `politicasAgendaPrestacionE3.test.mjs`, `proxyApiLocal.test.mjs`, `reagendamientosFlujo.test.mjs`, `rutasPantalla.test.mjs`, `serviciosCoordinadosApi.test.mjs`, `trazabilidadScroll.e2e.mjs`

</details>

<details>
<summary>pruebas · 3 archivos</summary>

**Conservados (3)**

`test_privacidad_vista_bancaria.py`, `test_validacion_bancaria.py`, `test_verificar_codificacion.py`

</details>

<details>
<summary>tools · 4 archivos</summary>

**Intervenidos (4)**

`verificar_codificacion.py`, `verificar_controversias_es4.py`, `verificar_demo_es4.py`, `verificar_flujos_reales_es4.py`

</details>

### Exclusiones justificadas

Los 148 elementos restantes de la base se clasificaron por su función. Quedaron fuera de la edición documental.

| Grupo | Archivos | Motivo |
|---|---:|---|
| Dos directorios de evidencias | 98 | Dos manifiestos y sus 96 entradas verificadas. Se conserva la cadena de evidencia. |
| Directorios de migraciones | 25 | Incluyen inicializadores, migraciones de esquema y de catálogo, y la migración de decisión directa. Se conservó su historia. |
| Inicializadores vacíos fuera de migraciones | 13 | Marcadores de paquetes sin instrucciones propias. |
| Configuración, dependencias, recursos e informes previos | 12 | Formatos estrictos, insumos o documentos independientes del código activo. |

Los entornos privados, el entorno virtual, las dependencias instaladas, respaldos y salidas de compilación quedan fuera del inventario versionado. Los diez elementos locales preexistentes sin seguimiento se dejaron intactos.

**Historia de migraciones (25)**

`backend/acceso/migrations/0001_initial.py`, `backend/acceso/migrations/__init__.py`, `backend/backoffice/migrations/0001_initial.py`, `backend/backoffice/migrations/__init__.py`, `backend/coordinacion/migrations/0001_initial.py`, `backend/coordinacion/migrations/0002_decision_directa.py`, `backend/coordinacion/migrations/__init__.py`, `backend/marketplace/migrations/0001_initial.py`, `backend/marketplace/migrations/0002_catalogo_inicial.py`, `backend/marketplace/migrations/__init__.py`, `backend/pagos/migrations/0001_initial.py`, `backend/pagos/migrations/__init__.py`, `backend/profesionales/migrations/0001_initial.py`, `backend/profesionales/migrations/0002_catalogo_inicial_competencias.py`, `backend/profesionales/migrations/0003_cuenta_cobro_y_abonos.py`, `backend/profesionales/migrations/__init__.py`, `backend/reagendamientos/migrations/0001_initial.py`, `backend/reagendamientos/migrations/0002_flujo_bilateral.py`, `backend/reagendamientos/migrations/__init__.py`, `backend/retroalimentacion/migrations/0001_initial.py`, `backend/retroalimentacion/migrations/__init__.py`, `backend/seguimiento/migrations/0001_initial.py`, `backend/seguimiento/migrations/__init__.py`, `backend/solicitudes/migrations/0001_initial.py`, `backend/solicitudes/migrations/__init__.py`

**Marcadores de paquete (13)**

`backend/acceso/__init__.py`, `backend/acceso/management/__init__.py`, `backend/acceso/management/commands/__init__.py`, `backend/backoffice/__init__.py`, `backend/config/__init__.py`, `backend/coordinacion/__init__.py`, `backend/marketplace/__init__.py`, `backend/pagos/__init__.py`, `backend/profesionales/__init__.py`, `backend/reagendamientos/__init__.py`, `backend/retroalimentacion/__init__.py`, `backend/seguimiento/__init__.py`, `backend/solicitudes/__init__.py`

**Otros archivos conservados (12)**

`.env.example`, `.gitignore`, `INFORME_AUDITORIA_E2E_SKILLY_ES4_FINAL.md`, `MATRIZ_PRUEBAS_E2E_SKILLY_ES4.md`, `README.md`, `frontend/.gitignore`, `frontend/package-lock.json`, `frontend/package.json`, `frontend/public/skilly.png`, `frontend/src/colaboracion-skilly.jpg`, `requirements-dev.txt`, `requirements.txt`

Los dos inventarios históricos completos se consultan en [SHA256SUMS de ES4](evidencias_es4_20261211/SHA256SUMS) y [SHA256SUMS de E2E-10](evidencias_e2e10_20261211/SHA256SUMS).
