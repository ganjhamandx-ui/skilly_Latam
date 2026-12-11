# SKILLY LATAM · Auditoría E2E final de Evaluación 4

**Corte del 11 de diciembre de 2026 · America/Santiago**

## Dictamen de entrega

SKILLY quedó operativo en [el servidor local](http://127.0.0.2:57744/), con las restricciones temporales activas. La contratación directa, el rechazo comunicado y el reagendamiento bilateral se observaron en el navegador y en PostgreSQL. Los recorridos de cancelación, controversia y entrega se completaron contra Django y PostgreSQL aislado.

**28 de 28 escenarios aprobados en el alcance de la [matriz](MATRIZ_PRUEBAS_E2E_SKILLY_ES4.md).** La auditoría inicial dejó E2E-10 parcial porque agendar una cita era el último estado comprobable. La corrección incorporó un acto explícito del responsable y se probó desde la contratación hasta el cierre. Se mantienen los otros 27 resultados con sus evidencias originales y se añadieron pruebas de regresión. Los ensayos acreditan el funcionamiento de SKILLY con datos sintéticos. No demuestran asistencia real ni transferencias bancarias.

## E2E-10 · Confirmación de la primera reunión

**Causa y decisión.** El agendamiento registraba al coordinador y el horario. La resolución de entrevistas profesionales pertenece a la validación del perfil y no resolvía la reunión del servicio. Al no encontrar una regla expresa de acreditación para esta cita, se eligió al administrador responsable de la solicitud por su facultad vigente de gestionar la agenda. La decisión es técnica y no se atribuye a la docente.

El responsable selecciona acta, registro de asistencia o constancia de ambas partes, consigna un folio y declara haber revisado el respaldo. Django valida la sesión, el rol, la asignación, CSRF, la prestación contratada, el pago verificado y retenido, el profesional, la reserva y el horario. Exige el término del bloque en Santiago y vuelve a comprobar los datos bajo bloqueo transaccional. La acción `CONFIRMAR_REALIZACION` utiliza el POST de agenda. La transición, el evento y el movimiento se guardan juntos. La identidad del autor y el instante de registro proceden del servidor. Se conserva quién agendó inicialmente.

| Comprobación | Resultado y soporte |
|---|---|
| Contratación | En el nuevo banco aislado la organización solicitó el bloque del 14/12/2026 de 09:00 a 09:30. El profesional [aceptó](evidencias_e2e10_20261211/04_respuesta_aceptar.png). Administración [publicó condiciones](evidencias_e2e10_20261211/07_condiciones.png), verificó el [pago académico de 10.000 CLP](evidencias_e2e10_20261211/14_verificacion_y_retencion.png) y contrató al agendar sin sustituir la [reserva #1](evidencias_e2e10_20261211/15_reserva_original.png). |
| Antes del término | Chrome mostró el [bloqueo](evidencias_e2e10_20261211/17_bloque_futuro.png). El [POST anticipado](evidencias_e2e10_20261211/antes.txt) devolvió 409. La reunión seguía AGENDADA, con cero eventos y cero movimientos de realización. |
| Instante de ensayo | Solo se sustituyó la lectura de hora del validador de reunión en el proceso aislado. Se ensayaron las 09:31 del 14/12. La [declaración](evidencias_e2e10_20261211/18_declaracion_sintetica.png) usó el folio ficticio `ES4-SINTETICO-10`. También se comprobó el [formulario a 390 px](evidencias_e2e10_20261211/18b_declaracion_movil.png). |
| Identidad y fecha | El POST devolvió 200. El [recibo](evidencias_e2e10_20261211/19_confirmacion.png) y el [historial tras recargar](evidencias_e2e10_20261211/21_movimiento.png) muestran el evento #29 y al responsable #1. La [lectura de PostgreSQL](evidencias_e2e10_20261211/confirmacion_y_cierre.txt) vincula el movimiento #4 con la organización, solicitud, profesional, prestación, reserva y reunión #1. La fecha real del registro fue **11/12/2026 a las 07:21:43 de Santiago**. Es anterior a la cita ficticia porque el reloj de auditoría continuó en tiempo real. |
| Consulta y cierre | La [organización](evidencias_e2e10_20261211/22_seguimiento_organizacion.png) y el [profesional](evidencias_e2e10_20261211/23_servicios_profesional.png) recibieron el resultado sin el folio. Tras avances, observación, corrección, aprobación, reclamo, resolución y liberación académica, [Edge](evidencias_e2e10_20261211/24_despues_del_cierre.png) y una [conexión independiente de solo lectura](evidencias_e2e10_20261211/lectura_final.txt) confirmaron FINALIZADA, LIBERADO y REALIZADA en el mismo expediente. |

**Controles negativos.** El [recorrido de cierre](evidencias_e2e10_20261211/fin.json) rechazó al profesional, a una sesión sin rol administrativo, a otro administrador y una petición sin CSRF (403). La declaración incompleta o con identidad añadida recibió 400. Una reserva o reunión ajena, el reintento, la postergación y un nuevo agendamiento tras confirmar recibieron 409. Otro contrato finalizó sin declaración y conservó AGENDADA con cero acreditaciones. La [carrera de dos solicitudes](evidencias_e2e10_20261211/carreras.json) produjo 200 y 409 con un solo evento y movimiento.

Para ambos iniciadores de [reagendamiento](evidencias_e2e10_20261211/reagendas.json) se rechazó la versión anterior y se pudo confirmar la nueva al terminar su bloque. Un expediente abierto también impidió la acreditación. En [cancelaciones](evidencias_e2e10_20261211/cancelar.json), se bloquearon los intentos con solicitud en revisión, cancelación autorizada y cita ya cancelada. Cuando primero se acreditó la reunión, cancelar después el resto del servicio conservó REALIZADA.

**Límite de la prueba.** El sistema conserva una declaración identificada y un folio para contrastarlo con la fuente externa. No comprueba por sí mismo el contenido de un acta ni la presencia de los asistentes. No se adjuntó un acta real. El vencimiento del bloque y el cierre del contrato nunca generan la declaración. Las reuniones históricas se conservaron sin reclasificarlas. No hubo migraciones.

**Código intervenido.** En `backend/coordinacion/` se incorporaron `realizacion.py` y `test_realizacion.py` y se ajustaron `agenda_segura.py`, `views.py`, `serializers.py` e `historial_marketplace.py`. La consulta privada y la protección del cambio de cita están en `backend/solicitudes/seguimiento.py` y `backend/reagendamientos/views.py`. En `frontend/src/` se integraron `RealizacionReunion.jsx` y `realizacionReunion.mjs` con `Administracion.jsx`, `Administracion.css`, `AgendaPrestacionAdministracionE3.jsx`, `Seguimiento.jsx` y `PortalProfesional.jsx`. Las pruebas repetibles se encuentran en `frontend/tests/realizacionReunion.test.mjs` y `tools/verificar_flujos_reales_es4.py`.

## Punto de partida y recuperación del primer corte

Se seleccionó el repositorio activo `skilly_nuevo_2026` de Descargas. La ruta histórica de otra cuenta de Windows no estaba disponible. La rama local y la referencia remota de `codex/bandejas-marketplace-es4` coincidían en `28fa12d93b031e91cfdeea1bef1b91b1b5111011`. Había 96 archivos versionados con cambios locales y 20 archivos de código o pruebas nuevos. Los servidores web estaban detenidos. La configuración local todavía permitía omitir esperas.

Antes de intervenir se guardaron dos respaldos privados en `.skilly_backups/auditoria_20261211/`. Ninguno se incorporó al repositorio.

| Respaldo | Cómo se comprobó | SHA-256 |
|---|---|---|
| `codigo_previo.zip` | 397 archivos y verificación CRC del ZIP de código | `aca4e98c55e777aedc1e38b2848d588d05a1abef9c0009e6071ffbe76f292aa4` |
| `skilly_previa.dump` | 400.452 bytes. Se listaron 117 entradas TABLE DATA del volcado completo y se descomprimió con pg_restore sin escribir sobre la base | `f4598141224f56ced1284d21026f084415ba8285cb72b2b943afa4d48b6cf503` |

El volcado incluye esquemas adicionales. El conteo de negocio se hizo directamente sobre el esquema `skilly`. No se restauró el volcado de datos sobre otra base para probar recuperación completa. Los bancos de ensayo recibieron únicamente la estructura y sus propias filas ficticias.

## Entorno operativo y horario

| Componente | Versión o dirección verificada |
|---|---|
| Python, Django y Django REST Framework | 3.13.0, 5.2.18 y 3.18.3 |
| PostgreSQL y psycopg | 18.6 y 3.3.6. Operación en 127.0.0.1, puerto 5432 |
| Node.js, React y Vite | 24.18.0, 19.3.0 y 8.3.4 |
| Django y proxy Vite | 127.0.0.2, puertos 57743 y 57744. Los dos devolvieron HTTP 200 para catálogo y estado de demostración |
| Banco de navegador | Chrome y Edge con Playwright en 57844 y 57845. Procesos detenidos después de la verificación |

La configuración privada local se modificó únicamente para dejar `SKILLY_DEMO_MODE=false`. Se reiniciaron los procesos administrados por los scripts del proyecto. El comando `reloj_demo estado` confirmó la desactivación. `GET /api/demo/estado/` devolvió `activo=false` en ambos puertos, incluso después de apagar los bancos. El reloj funcional usa la hora de Django y las comprobaciones civiles usan Santiago. No se cambió Windows ni se alteraron las expiraciones de sesión o recuperación.

El modo opcional se conserva para desarrollo local. Su omisión de esperas queda desactivada en operación. El primer corte aisló la hora para resolver una entrevista después de su término, ensayar un inicio vencido y contrastar fechas de verano e invierno. Los bloques usados para contratar se registraron a futuro. No se añadió una jornada general ni un plazo comercial.

## Defectos reproducidos y correcciones

Los cinco primeros resultados están en [la comparación inicial, posterior y de regresión](evidencias_es4_20261211/comparacion.json). Las comprobaciones de concurrencia constan en [el ensayo con conexiones simultáneas](evidencias_es4_20261211/carreras.json).

| Hallazgo y causa | Corrección y prueba posterior |
|---|---|
| La disponibilidad comparaba solo la fecha. Un inicio pasado a las 00:00 del mismo día daba 201. | Se comparan día y hora de inicio de Santiago también en edición parcial. Dio 400. En Edge se evitó la petición y una franja futura dio 201. |
| El catálogo usaba el fin del bloque, por lo que mostraba franjas ya iniciadas. | Lista y detalle comparten el criterio de inicio futuro y excluyen reservas provisionales y activas. El bloque iniciado dejó de ofrecerse. |
| Aceptar una oportunidad no revalidaba que la hora inicial siguiera vigente. | La decisión consulta el inicio con la reserva y la disponibilidad bloqueadas. La prueba de vencimiento cambió de 200 a 409. |
| El reagendamiento podía ofrecer un bloque en espera de pago al comprobar solo reservas activas. | Se consideran PENDIENTE_PAGO y ACTIVA en la búsqueda y en la agenda segura. La franja ocupada dejó de ser elegible. |
| El retiro anterior a la decisión no estaba habilitado en la consulta ni en la transición. | Se habilitó para la solicitud directa pendiente. Pasó de 409 a 200, canceló la reserva provisional y no creó pago. Se conservan los límites posteriores de contratación y consentimiento. |
| La comprobación de solapamiento podía competir con otra alta cuando todavía no había fila que bloquear. | Se serializa la escritura por profesional dentro de la transacción. Dos altas concurrentes de la misma franja devolvieron 201 y 409. |
| El mensaje de envío sugería que SKILLY recibía la decisión inicial. | La interfaz identifica al profesional titular. La bandeja de intermediación excluye la directa y el seguimiento administrativo conserva la trazabilidad. |
| Administración ofrecía liberar fondos al comprobar solo la retención y la verificación. | El detalle informa si la versión más reciente está aceptada. La acción se oculta mientras falte esa aceptación. El servidor conserva su revisión bajo bloqueo. Se compararon las capturas [antes](evidencias_es4_20261211/14_verificacion_y_retencion.png) y [después](evidencias_es4_20261211/17_retencion_antes_de_entrega.png). |
| Tras confirmar, la franja aplicada aparecía también como alternativa que ya no estaba disponible. | Solo los expedientes abiertos muestran alternativas vigentes. Los confirmados conservan el horario aplicado y el historial de los dos actores. |
| Los registros de Django podían contener la referencia firmada en la ruta. El correo de desarrollo se imprimía en consola. | Se filtran rutas privadas y consultas HTTP. El correo local se dirige a un buzón de archivos privado. Se validó la salida de los manejadores y una muestra del servidor. |

Además se repararon textos dañados de coordinación y pagos, y se fijó Santiago para las fechas administrativas y la comparación de disponibilidad en el navegador. La referencia privada se mantiene fuera de las capturas y de los registros publicados.

## Recorridos del primer corte

**Navegador.** Se usaron sesiones aisladas y únicamente el origen local de pruebas. La interfaz envió solicitudes sintéticas al titular. La #7 pasó a ACEPTADA_PROFESIONAL, la #8 a RECHAZO_COMUNICADO y la #9 a RETIRADA. Se verificaron las tres por [lectura independiente](evidencias_es4_20261211/ui_persistencia.json). Antes del comprobante, la #7 tenía una aceptación de condiciones y cero pagos. Cerrar el aviso produjo cero aceptaciones. Al reabrir, marcar y confirmar se guardó una sola.

**Agendamiento previo a la corrección.** Se informó y verificó un comprobante ficticio de 10.000 CLP. El administrador agendó la reunión #3 sin exigir otra selección. La prestación #3 quedó CONTRATADA y el pago #3, RETENIDO y VERIFICADO. Durante el primer cambio se conservó la reserva #7 hasta la confirmación. Las siguientes lecturas muestran el efecto sobre la misma reunión.

| Lectura del banco de navegador | Reserva | Hora de Santiago, 14/12/2026 | Estado comprobado |
|---|---|---|---|
| [Después de contratar](evidencias_es4_20261211/agenda_original.json) | #7 | 09:00 | AGENDADA |
| [Antes de aplicar la propuesta](evidencias_es4_20261211/agenda_pendiente.json) | #7 | 09:00 | LISTO_CONFIRMAR |
| [Cambio solicitado por la organización](evidencias_es4_20261211/agenda_confirmada.json) | #10 | 12:00 | CONFIRMADO, cuatro eventos |
| [Cambio solicitado por el profesional](evidencias_es4_20261211/agenda_segunda.json) | #11 | 13:00 | CONFIRMADO, cuatro eventos por expediente |

Los dos cambios de navegador fueron sucesivos. En [la prueba de integración independiente](evidencias_es4_20261211/reagendas.json) se usaron prestaciones distintas para cada iniciador. Se probaron además postergación de selección, cierre sin acuerdo, contrapropuesta, omisión del justificante, alternativa ocupada o inexistente, vencimiento y doble confirmación.

**Entrega y controversia.** El recorrido de ejecución registró avance, incidencia, tres versiones, observación, aprobación, reclamo, resolución, cierre, liberación, abono y retroalimentación. Se rechazó el cierre anticipado y el cierre con reclamo abierto. Se registraron cancelaciones de ambas partes y una controversia con evidencias y descargos. El intento de liberación durante la disputa dio 409. La distribución se autorizó después de resolver. Las liquidaciones y los abonos fueron siempre académicos.

El parámetro operativo de comisión era 8 % y el de cancelación injustificada 5 %. En la prueba de cierre cambiar la comisión a 9 % después de crear el pago conservó 800 CLP de comisión y 9.200 netos. El ensayo de controversia usó una comisión sintética distinta de 8,5 % y verificó la política histórica de 5 %. Los importes en [controversia](evidencias_es4_20261211/controversia.json) pertenecen a esas resoluciones de ensayo. No son tarifas universales ni movimientos bancarios.

**Reintentos y fallos observados.** Los reintentos de liberación y cierre económico devolvieron 200 idempotente. Se contrastaron las cantidades de movimientos, reversas y liquidaciones, en lugar de exigir 409 cuando el resultado ya estaba registrado. La corrección documental conserva la versión anterior como REEMPLAZADA y mantiene su observación. Se corrigieron esas expectativas de prueba tras observar el estado persistido. Una prueba de configuración sin directorio de usuario detectó un fallo de arranque del buzón local. Se añadió una ruta privada de respaldo y se repitió la suite completa. Tras crear el bloque futuro, el primer selector de Playwright agotó su espera en la lista abreviada. Al recargar y pulsar «Mostrar 1 más» se verificó el mismo bloque sin repetir el alta.

## Regresión, integridad y seguridad

| Comprobación | Resultado de la última corrida |
|---|---|
| [Django](evidencias_e2e10_20261211/django_suite.txt) | 275 aprobadas, incluidas cuatro nuevas de acreditación. Esta suite no necesitó crear una base de pruebas. La comprobación con PostgreSQL se hizo por separado. |
| [Frontend](evidencias_e2e10_20261211/frontend.txt) | 95 aprobadas, incluidas tres nuevas de declaración, sin omisiones. Incluye horario de Santiago en verano e invierno. |
| [Pruebas complementarias](evidencias_e2e10_20261211/complementarias.txt) | 14 aprobadas de validación, privacidad bancaria y codificación. |
| [Trazabilidad en Chrome](evidencias_e2e10_20261211/scroll.txt) | Dos pruebas de foco y desplazamiento a 1.280 y 390 px con respuestas en memoria. |
| [Lint y codificación](evidencias_e2e10_20261211/lint.txt) y [build](evidencias_e2e10_20261211/build.txt) | ESLint y Vite terminaron sin errores. El control de codificación inspeccionó 49 tablas dentro de su alcance y omitió tres columnas privadas. |
| Integración con PostgreSQL | Seis recorridos y 984 comparaciones coincidentes, con 881 respuestas HTTP individuales. Se cuentan también estados y pares concurrentes. La [matriz](MATRIZ_PRUEBAS_E2E_SKILLY_ES4.md) enlaza las seis salidas. |
| [Nueva comprobación operativa](evidencias_e2e10_20261211/operativo.json) | Tras reiniciar, el catálogo y el modo respondieron 200 en ambos puertos. Demostración desactivada. La lectura operativa volvió a contar tres reuniones AGENDADA y dos CANCELADA. |
| [Chrome y Edge en E2E-10](evidencias_e2e10_20261211/navegador.json) | Los 13 pasos de navegador se completaron. En el primer arranque de la repetición, Vite recibió una conexión rechazada antes de que Django estuviera listo. Se comprobó HTTP 200 en ambos puertos antes de iniciar la solicitud. |
| [Navegador del primer corte](evidencias_es4_20261211/navegador.json) | Chrome y Edge reales con Playwright. Bandeja a 1.440, 820 y 390 px sin desbordamiento horizontal. Recuperación de consultas interrumpidas en oportunidades y reagendamiento, sin duplicar ni cambiar la reserva. |
| [Operación](evidencias_es4_20261211/operativa.json) | `manage.py check` sin incidencias. 16 migraciones aplicadas y ninguna pendiente. Ninguna migración creada o ejecutada en la intervención. |

En la consulta de solo lectura del esquema operativo se contaron **53 tablas con clave primaria, 87 claves foráneas y 156 índices válidos**. Cada clave foránea se contrastó con los registros de su relación de destino. No se hallaron filas huérfanas. Tampoco aparecieron duplicaciones de pagos o reservas vigentes, discrepancias de titular, publicaciones sin aprobación, reuniones agendadas sin reserva coincidente ni pagos sin prestación en las consultas efectuadas.

Los ensayos de permisos cubrieron sesión, origen, CSRF, titularidad, descargos, archivos, liberación y verificación administrativa. El segundo profesional no recibió oportunidades del primero. Se rechazaron las decisiones ajenas y una referencia de seguimiento inválida. La referencia es una credencial de posesión firmada. Quien tenga una válida puede acceder a la consulta autorizada. La firma carece de caducidad de lectura en la implementación actual. No se introdujo una expiración nueva.

La [muestra de registro](evidencias_es4_20261211/privacidad.json) contiene el conteo de 45 sustituciones y cero coincidencias de las tres referencias de prueba. El cambio cubre los manejadores de Django revisados y no sanea archivos históricos ni registros de terceros. En desarrollo, el correo de recuperación se guarda en `%LOCALAPPDATA%/SKILLY/correo-local`, con respaldo en `.skilly_backups/SKILLY/correo-local` si falta la variable. Es contenido privado. El banco de ensayos utilizó correo en memoria. No se probó la entrega externa de correo ni se contactó a Transbank.

## Evidencias y repetición

El [índice del cierre de E2E-10](evidencias_e2e10_20261211/capturas.json) identifica las 15 capturas diferentes por fecha, navegador, dimensiones y huella. El recibo después de recargar tuvo la misma huella que el inicial y se conservó una sola copia. Los [34 archivos verificados](evidencias_e2e10_20261211/SHA256SUMS) incluyen las comprobaciones de servidor y de interfaz. Los archivos de pruebas omiten datos privados y los resultados de Django se limitan a casos y resumen. Ruff pasó en los dos archivos Python nuevos y el ejecutor de integración. Se mantienen 44 avisos previos en seis archivos existentes, sin aumento por tipo ni por archivo.

El [índice de 37 PNG](evidencias_es4_20261211/capturas.json) registra fecha local y dimensiones. Se conservaron capturas originales completas o de secciones visibles, sin editar píxeles. El encabezado de confirmación de envío se capturó por separado para excluir la referencia. Las pruebas de integración cubren transiciones que no se fotografiaron. Se conservan los resultados por actor y comprobación, sin respuestas privadas completas, credenciales ni archivos de los usuarios. Las [sumas de verificación](evidencias_es4_20261211/SHA256SUMS) cubren 62 archivos del directorio de evidencias.

Para repetir los recorridos, utilizar un clúster PostgreSQL local de pruebas en puerto distinto de 5432, con la base `skilly_flujos_aislados`, estructura vigente del esquema `skilly`, usuario de aplicación con permisos sobre tablas y secuencias, y cero usuarios preexistentes. Configurar el proceso con DEBUG local, variables de esa base, `SKILLY_DEMO_MODE=false` y un origen de bucle local. Los registros de las primeras cinco ejecuciones se revierten. La sexta necesita conexiones independientes y deja sus datos en la base desechable.

```powershell
.\.venv\Scripts\python.exe -m tools.verificar_flujos_reales_es4 temporal
.\.venv\Scripts\python.exe -m tools.verificar_flujos_reales_es4 fin
.\.venv\Scripts\python.exe -m tools.verificar_flujos_reales_es4 reagendas
.\.venv\Scripts\python.exe -m tools.verificar_flujos_reales_es4 cancelar
.\.venv\Scripts\python.exe -m tools.verificar_flujos_reales_es4 controversia
.\.venv\Scripts\python.exe -m tools.verificar_flujos_reales_es4 carreras
```

El programa exige base, esquema, puerto y modo compatibles. Usa el cliente Django con comprobación de CSRF, contraseñas sintéticas aleatorias y archivos temporales. Se detuvieron los clústeres de ensayo y los servidores del banco Playwright. El proyecto operativo continúa encendido.

## Impacto sobre Evaluación 4

El [inventario local](evidencias_es4_20261211/inventario_documental.json) tiene 22 Word numerados, tres Excel y la presentación final. Se incluyó el 22 de mantención adicional a los 21 indicados. La evaluación de impacto se basa en los nombres verificados, el inventario técnico anterior y las funciones que cambiaron. No se editaron ni se certificaron de nuevo las páginas, hojas o diapositivas originales.

| Pieza | Impacto identificado |
|---|---|
| Word 01 · Negocio | Presentar al titular como receptor de la solicitud de catálogo y a SKILLY como supervisor. |
| Word 02 · Actores | Separar decisión profesional, comunicación administrativa y consentimiento organizacional. |
| Word 03 · Necesidades | Asociar disponibilidad real y prevención de duplicados con la necesidad de coordinación. |
| Word 04 · Historias | Revisar criterios de aceptación, rechazo, retiro y preservación de reserva. |
| Word 05 · Interfaces | Distinguir Mis oportunidades, Seguimiento del Marketplace y solicitudes históricas. |
| Word 06 · Requisitos | Vincular reglas temporales, privacidad y concurrencia con E2E-23 a 28. Esta corrida no sustituye el expediente de 39 RNF. |
| Word 07 · Prototipos | Añadir el bloqueo antes del término, la declaración y el recibo tras la recarga. Mantener separadas las vistas de cada actor. |
| Word 08 · Datos | Conservar las relaciones de titular, reserva, prestación, pago y versiones. No hay cambio de esquema. |
| Word 09 · Casos de uso | Distinguir AGENDADA y REALIZADA, responsable, respaldo, horario y excepciones en el caso de primera reunión. Conservar los 57 CU. |
| Word 10 · Metodología | Se conserva el enfoque híbrido iterativo-incremental. La regresión corresponde a un nuevo corte de validación. |
| Word 11 · Arquitectura | Registrar cómo Vite delega en Django, el reloj real, el filtro de registros y el correo de desarrollo. |
| Word 12 · Arquitectura 4+1 | Incorporar la confirmación explícita posterior al bloque, el control de versión y la escritura transaccional del evento y del movimiento. |
| Word 13 · Tecnología | Cotejar las versiones ejecutadas sin alterar la justificación original de la selección. |
| Word 14 · Modelo físico | Usar las cifras de PostgreSQL del esquema de negocio y distinguirlas del volcado completo. |
| Word 15 · Seguridad | Incluir confidencialidad de referencias, restricciones de descarga y comprobaciones negativas por rol. |
| Word 16 · Pruebas | Incorporar E2E-10, la concurrencia 200/409, el cierre sin declaración y la distinción entre hora de ensayo y hora de registro. |
| Word 17 · Video | Mostrar el primer horario y su cambio. Identificar los importes como académicos. |
| Word 18 · Usabilidad | Las verificaciones automáticas responsivas complementan la evaluación histórica de participantes. |
| Word 19 · Manual de usuario | Actualizar la ruta del titular, retiro, consentimiento y aviso previo a la liberación. |
| Word 20 · Instalación y Git | Indicar rama, puertos, reinicio, comprobación del reloj y ubicación del correo privado de desarrollo. |
| Word 21 · Mejora | Evaluar la comprobación independiente de los respaldos externos y la vigencia de las referencias privadas. |
| Word 22 · Mantención | Conservar pruebas de concurrencia, revisión de registros y comprobación de restauración del respaldo. |
| Excel 01 · Diccionario | Documentar REALIZADA en reunion_solicitud y CONFIRMAR_REALIZACION en la trazabilidad y coordinación. No cambió la estructura física. |
| Excel 02 · Trazabilidad | Asociar escenarios a las filas existentes mediante identificadores, sin renumerar CU o RNF. |
| Excel 03 · Gantt | Identificar el 11/12 como corte técnico posterior, sin modificar fechas ni horas históricas. |
| Presentación final de siete diapositivas | Revisar propuesta, resultados y demostración de las láminas 3, 6 y 7. Diferenciar agenda, asistencia y simulación financiera. |

## Código y publicación

El [inventario de código](evidencias_es4_20261211/archivos_codigo.json) identifica las 127 rutas del commit funcional. La comparación con el respaldo inicial distingue 25 archivos creados o editados en la ronda y 102 integrados sin cambios adicionales. Se incluyó el código local previo necesario para reproducir la versión probada, incluidas las dependencias de los tres portales. Se excluyeron documentos académicos, informes anteriores, respaldos, configuración privada y materiales temporales.

La entrega parte del [código funcional 5f8f3ff](https://github.com/ganjhamandx-ui/skilly_Latam/commit/5f8f3ff9d61b5731506879600e1bb61df91132f9) y de la [auditoría 0cb8f21](https://github.com/ganjhamandx-ui/skilly_Latam/commit/0cb8f21ae1a38ff2627bcb53cada0de9055558c3). El cambio de E2E-10 se mantiene en [codex/bandejas-marketplace-es4](https://github.com/ganjhamandx-ui/skilly_Latam/tree/codex/bandejas-marketplace-es4). Su identificador se obtiene con `git log -1 --format=%H -- backend/coordinacion/realizacion.py`. No se integró en `master`.
