# Guía visual de pdapp

Esta es la guía de trabajo para diseñar y revisar pantallas de pdapp. Desarrolla la identidad **Sacred Assembly** a partir de las decisiones aprobadas para la app. Aplicala también a estados vacíos, formularios, modales y componentes compartidos.

## Antes de diseñar

1. Definí qué necesita ver primero la persona y qué acción debería poder completar desde la pantalla.
2. Elegí el ejemplo más cercano de la tabla siguiente. Revisá su código y los componentes compartidos antes de crear una variante.
3. Usá [el tema](../lib/theme.ts) y [los componentes de interfaz](../components/ui.tsx) para los valores y comportamientos actuales. [La referencia original](../ref/DESIGN.md) aporta contexto visual. Para la composición, priorizá esta guía y las pantallas vigentes.
4. Para cada interacción de una vista nueva, elegí el patrón de movimiento de esta guía y reutilizá su componente. Definí también qué pasa al cancelar, volver atrás, perder conexión o activar movimiento reducido.
5. Si se aprueba una nueva convención reutilizable, actualizá esta guía en el mismo cambio. Una prueba visual aislada no establece una regla general.

## Elegir la composición

| Necesidad | Ejemplo del proyecto | Patrón que se debe conservar |
| --- | --- | --- |
| Destacar un mensaje | [Inicio](../app/%28tabs%29/index.tsx) | Saludo y texto editorial sobre portada azul. Referencia legible. La reunión destacada se superpone solo cuando hay contenido. |
| Alternar dos listados | [Actividades y Eventos](../app/%28tabs%29/actividades.tsx), [Nosotros](../components/Directorio.tsx) | Barra azul continua, pestañas blancas, subrayado dorado activo y buscador a caballo entre azul y crema. Conservar la búsqueda al alternar listados equivalentes. |
| Consultar una agenda | [Calendario](../app/%28tabs%29/calendario.tsx) | Período y flechas sobre la textura azul. Selector Semana/Mes superpuesto y filtros en dos columnas. Fechas con hora local, días agrupados y horas alineadas. |
| Mostrar pertenencia | [Mis grupos](../app/%28tabs%29/discipulado.tsx) | Destacar el grupo a cargo y la próxima reunión. Diferenciar participación, liderazgo y pausa con texto. Agrupar ministerios debajo. |
| Mostrar identidad personal | [Perfil](../app/%28tabs%29/perfil.tsx) | Portada baja, avatar editable centrado con borde blanco, nombre y rol. Títulos de sección fuera de los bloques de filas. |
| Presentar una actividad o ministerio | [Actividad semanal](../app/actividad-semanal/%5Bid%5D.tsx), [Ministerio](../app/ministerio/%5Bid%5D.tsx) | Portada, controles circulares y superficie crema con hombros redondeados. Imagen propia superpuesta. Si falta, usar la textura institucional. |
| Consultar personas | [Miembros](../app/admin/miembros.tsx), [Directorio](../components/Directorio.tsx) | En Miembros, combinar búsqueda por nombre o teléfono y filtro por discipulado. Mostrar los grupos activos de cada persona o «Sin discipulado» tras confirmar los datos. Contar a cada persona una vez y agrupar por apellido con [la función compartida](../lib/agruparPorApellido.ts). En «Nuevo miembro», mostrar solo el formulario. Al volver, conservar búsqueda y filtro. En Nosotros, mantener el buscador propio del directorio y sus permisos. |
| Gestionar un grupo | [Detalle de discipulado](../app/discipulado/%5Bid%5D.tsx) | Próxima acción visible, cifras breves sobre el límite de la portada e historial agrupado. Reservar las cifras para quienes pueden consultarlas. |
| Editar datos | [Edición de actividad](../app/actividad-semanal/editar.tsx) | Encabezado funcional, campos con etiqueta, errores junto al campo y acción de guardado accesible con el teclado abierto. |

## Identidad y jerarquía

La sensación buscada es cálida, sobria y cercana. La identidad viene de la textura azul, la tipografía, las imágenes de la comunidad y el ritmo de lectura. Evitá adornos religiosos genéricos, ilustraciones de relleno, cristal, brillos y sombras intensas.

| Uso | Token de referencia | Criterio |
| --- | --- | --- |
| Fondo | `colors.background`, `backgroundWarm` | Crema con degradado sutil mediante `Screen`. |
| Superficies | `colors.surfaceContainerLowest` | Blanco para tarjetas y grupos de filas. |
| Acción principal | `colors.primary` | Azul marino profundo con texto blanco. |
| Portada | `acuarela.medianoche`, `acuarela.velo` | Unir la barra superior con la imagen. Texto blanco sobre la zona oscurecida. |
| Acentos | `colors.tertiary`, `tertiaryDim`, `tertiaryContainer`, `onTertiaryContainer` | Subrayado, iconos y acciones destacadas. Usar tinta oscura sobre dorado claro. Evitar texto pequeño dorado sobre blanco. |
| Estados | `colors.success`, `error`, `cumple`, `avisos` | Conservar el significado de los colores. Acompañarlos con texto o iconos. |

Usá los nombres de familia de `fonts` y las clases de [Tailwind](../tailwind.config.js). Evitá duplicar valores de color en cada pantalla.

- **Source Sans 3** para navegación, etiquetas, texto corriente, botones y datos. El título de pestaña sigue [AppBar](../components/AppBar.tsx) con `fonts.sansBold`, tamaño 16 e interlínea 24, también sobre azul.
- **Source Serif 4** para nombres de grupos, títulos de contenido, fechas destacadas, cifras y lectura editorial. Usá `Title`, `Headline` o `Display` según la importancia. Reservá la escala mayor para el contenido principal.
- **Jerarquía de lectura**. Un título principal, un dato que lo contextualiza y una acción clara. Usá `Body`, `Muted` y `Label` para diferenciar niveles. Las mayúsculas espaciadas se reservan para rótulos breves.
- **Voz**. Español rioplatense, voseo y acciones concretas como «Ver y tomar notas», «Registrar» y «Reintentar». Evitá códigos de una letra que requieran una leyenda.

## Composición e implementación

- Tomá como punto de partida márgenes laterales de 16–20, separación de 8–12 entre elementos relacionados y 20–24 entre secciones, en unidades de React Native. Ajustá según el contenido y la escala del texto.
- Usá [FondoEncabezado](../components/FondoEncabezado.tsx) cuando la portada aporte identidad. Para búsquedas y listados densos alcanza una barra lisa. Conservá el azul al deslizar entre paneles de una misma sección.
- Reservá espacio real para la superficie superpuesta. En Calendario, por ejemplo, 48 de espacio inferior y 25 de solapamiento dejan 23 entre la fecha y el selector. Comprobá que la superposición permita tocar los controles.
- Preferí una superficie redondeada por conjunto, filas compactas y separadores interiores tenues. Usá `cardShadow` de forma selectiva. Evitá acumular tarjetas anidadas.
- **Encabezado y subtítulos de gestión.** Conservá el encabezado estándar definido por el [navegador de Administración](../app/admin/_layout.tsx), con el título y la navegación nativa. Para los subtítulos usá `Label` por fuera del bloque, con el mismo estilo y espaciado que «Mis grupos» en [Inicio](../app/%28tabs%29/index.tsx). Evitá portadas propias, títulos serif y barras decorativas en estos menús.
- **Acceso único.** En Perfil, mostrá una sola entrada al menú de Administración. Las opciones individuales van dentro del menú.
- En los listados de gestión, como Administración, usá `BloqueLista` y `FilaLista` de [FilaLista](../components/FilaLista.tsx). La fila entera abre el detalle o la edición. Las acciones propias, como eliminar con `AccionFila`, quedan fuera del área táctil principal. Usá `FilasCargando` mientras carga.
- Usá fotos propias o autorizadas. Conservá el encuadre de logos y flyers. En [Reunión destacada](../components/ReunionDestacada.tsx) la miniatura es 16:9, centrada en la mitad derecha con margen blanco y sin degradado. Si falta el video, recuperá el ancho.
- Reutilizá `Avatar`, `FotoMinisterio`, `Chip`, `Field`, `Button` e iconos Ionicons. En `Button`, poné las clases de distribución en un contenedor para conservar los estilos de la variante.
- Usá `Pulsable` con `onPress` en filas interactivas. Indicá el rol, el estado seleccionado y el nombre accesible de los controles que solo tienen icono. Evitá que un gesto de desplazamiento active una acción.
- Respetá las áreas seguras y el contraste de la barra de estado. Controlá sus iconos según la pantalla en foco. Cuando una medida determine un solapamiento o recorte, verificá el resultado en Android y usá estilos explícitos si la clase no se aplica.

## Microinteracciones y transiciones para vistas nuevas

El movimiento debe explicar qué se tocó, qué cambió o de dónde viene el contenido. Aplicá los patrones que correspondan a la tarea. Si una tarjeta ya responde al toque, evitá animar también cada icono de su interior. Los tiempos siguientes están en milisegundos y sirven para elegir una referencia. Mantené los valores en los componentes compartidos.

### Toque, navegación y carga

| Situación | Comportamiento y referencia |
| --- | --- |
| Botón, fila o tarjeta | [Movimiento](../components/Movimiento.tsx) aporta `Pulsable`. El botón baja a escala 0,97 en 100 ms y la tarjeta a 0,98 en 120 ms. Ambos recuperan su tamaño en 150 ms al soltar o cancelar. Usá `Button` para acciones de formulario. |
| Cambio de sección | [AppBar](../components/AppBar.tsx) y [BarraNavegacion](../components/BarraNavegacion.tsx) usan `useIndicador` e `Indicador` para desplazar el subrayado dorado entre posiciones medidas en 220 ms. En la barra inferior, sincronizá el fundido entre contorno y relleno, el aumento de escala del 8 % y el color del texto con `useSeleccionAnimada` en 180 ms. Conservá el fondo blanco y la pestaña de origen al abrir un detalle. |
| Respuesta háptica | Llamá a `pulsoSeleccion` una sola vez al cambiar de opción o confirmar presencia. Evitá repetirlo al tocar la opción activa, durante el scroll o al refrescar datos. La acción debe completarse aunque no haya vibración. |
| Pestañas hermanas | Usá [Paneles](../components/Paneles.tsx) con un índice común para toque y deslizamiento. Conservá la barra azul, los filtros y el estado de cada panel. Registrá los carruseles internos para que tengan prioridad sobre el gesto horizontal. Ofrecé siempre pestañas o flechas visibles. |
| Carga inicial | Elegí `SkeletonCard`, `SkeletonRows` o `Skeleton` de [ui](../components/ui.tsx) según la forma del contenido. Reservá espacio para evitar saltos. Al refrescar, mantené los datos disponibles y distinguí vacío, error y carga. |
| Agenda | En [Calendario](../app/%28tabs%29/calendario.tsx), abrir Semana y Mes en la fecha local de hoy. Al avanzar entra el período desde la derecha y al retroceder desde la izquierda en 220 ms. Para cambiar de vista o fecha, usar fundido de 160 ms y reajuste de 200 ms. Mantener el día seleccionado, filtros, puntos y agenda sincronizados. |

### Portadas, navegación al detalle y lectura

1. Combiná [ScrollPortada](../components/ScrollPortada.tsx) y [FondoEncabezado](../components/FondoEncabezado.tsx). El fondo se desplaza hasta 60 puntos en los primeros 240 de scroll. Al tirar hacia abajo, el zoom llega a 1,08 y vuelve en 180 ms. Conservá el gesto de refresco. En Inicio, usá `MensajePortada` para desvanecer el versículo y dejá las pestañas visibles.
2. Cuando el listado y el detalle comparten una imagen, usá [Transiciones](../components/Transiciones.tsx). Asigná la referencia de `useMiniatura` a la imagen de origen y llamá a `navegar` al tocar la tarjeta. Usá `useImagenDestino` con la misma URI y el radio final en el detalle. La capa común del navegador interpola posición, tamaño y esquinas en 310 ms. Conservá el regreso nativo y el recorrido inverso si la foto sigue visible. Sin imagen, con medidas inválidas, al rotar o si la carga se demora, dejá continuar la navegación.
3. Para una portada que se contrae, usá [BarraCompacta](../components/BarraCompacta.tsx). En pestañas, pasá `barra` a `ScrollPortada`. En detalles, pasá `barra.opciones` de `useBarraDetalle` a `Stack.Screen` y `barra.y` a `desplazamiento`. Ajustá el umbral al punto donde sale el título grande. Medilo con `onLayout` si cambia con el contenido. Conservá volver y editar, evitá títulos superpuestos y restaurá la portada al volver arriba.
4. En [Ministerio](../app/ministerio/%5Bid%5D.tsx), reducí la foto hasta el 64 % desde el borde izquierdo. Conservá el indicador de pestañas. Expandí los contactos de líderes y rotá la flecha en 220 ms. El carrusel se alinea por tarjeta con cambios sutiles de escala y opacidad. En [Publicaciones](../components/PublicacionesMinisterio.tsx), usá claves estables, entrada de 180 ms, salida de 120 ms y reordenamiento de 200 ms.
5. En [Perfil](../app/%28tabs%29/perfil.tsx), llevá foto y nombre a la barra compacta. [FotoPerfil](../components/FotoPerfil.tsx) conserva la foto anterior mientras descarga la nueva, usa un fundido de 220 ms y vuelve a la inicial si falla. El aro de subida indica actividad sin simular porcentajes. Animá el contador de aprobaciones al cambiar y las tarjetas mensuales al entrar en pantalla.
6. En [Prédicas](../app/predica/%5Bid%5D.tsx), presentá título y contenido con un fundido breve. Al enfocar, el editor crece de 180 a 264 puntos de altura mínima en 210 ms. Mantené el cursor visible al abrir el teclado. Para notas privadas, persistí el borrador local, guardá tras 1,5 s de inactividad y distinguí «Escribiendo…», «Guardando…» y «✓ Guardado». El check requiere confirmación del último texto. Mantené visible la sincronización pendiente y reintentá sin borrar cambios posteriores.

### Datos, asistencia y administración

- **Cifras.** Usá [Cifra](../components/Cifra.tsx) para cantidades y porcentajes. Contá durante 520 ms al aparecer por primera vez. En asistencia, sincronizá la barra dorada con el porcentaje. Al actualizar datos, mostrá el valor nuevo directamente. Para importes, mostrá siempre el total real con un fundido de 280 ms. Diferenciá cero de dato ausente y anunciá al lector de pantalla el valor final.
- **Asistencia.** En [Registro de reunión](../app/reunion/nueva.tsx), usá [MarcaAsistencia](../components/MarcaAsistencia.tsx). Pasá de inicial a check con cambio de fondo en 170 ms y check en 160 ms. Actualizá el contador de presentes en 140 ms y el estado accesible del checkbox en el mismo toque. Una selección masiva genera un solo pulso.
- **Campos.** Usá `Field` con etiqueta visible, borde dorado al recibir foco y error debajo del campo. El borde cambia en 160 ms. El error entra en 160 ms y sale en 100 ms. Conservá los datos ingresados y explicá cómo corregirlos. Para opciones dependientes, usá [SeccionDesplegable](../components/SeccionDesplegable.tsx) con altura medida y transición de 200 ms. Ocultá al lector de pantalla y al tacto los controles cerrados.
- **Selección única.** Para una lista larga, usá [SelectorSimple](../components/SelectorSimple.tsx). Mostrá un solo campo con el valor elegido. Al tocarlo, cerrá el teclado y abrí una lista desplazable con selección marcada. Cerrar o volver conserva el valor. En el alta de Miembros, ofrecé «Sin discipulado por ahora» y distinguí los grupos por nombre, día y hora.
- **Guardado.** Enlazá `Button.loading` al estado real de la operación y evitá envíos duplicados. Al confirmar, usá el estado «Guardado» si la persona sigue editando o `confirmarGuardado` de [Confirmacion](../components/Confirmacion.tsx) para un aviso de 1,9 s que permite volver sin un toque adicional. Ante un error, conservá el formulario y permití reintentar.
- **Bajas y eliminaciones.** Pedí confirmación antes de una acción destructiva. Esperá la respuesta correcta antes de quitar la fila. Aplicá `FadeOut` de 120–150 ms y `LinearTransition` de 180–200 ms al resto. Si falla, mantené el elemento visible. Ver [Eventos](../app/admin/eventos.tsx).

### Accesibilidad y rendimiento

Usá Reanimated para vincular desplazamiento y estilos, con valores compartidos por pantalla. Evitá actualizar el estado de React en cada cuadro de scroll. Respetá `useReducedMotion` y `ReduceMotion.System`. Con movimiento reducido, cambiá de estado directamente, sin parallax, zoom, conteos ni recorridos compartidos. Conservá títulos, valores finales, foco, mensajes de error y confirmaciones. Una transición nunca debe bloquear la navegación ni ocultar indefinidamente un control si falla la medición.

## Referencias de diseño

Son referencias conceptuales para tomar decisiones, no plantillas para reproducir.

| Aplicación | Qué tomamos | Dónde se ve |
| --- | --- | --- |
| Apple Sports | Cifras fáciles de comparar, períodos y agrupación cronológica | Calendario y estadísticas de discipulado |
| Airbnb | Portadas, controles sobre fotografías y superficies superpuestas | Actividad, Ministerio y Perfil |
| Spotify | Integración de imagen y fondo, desenfoque y miniaturas | Actividad e Inicio |
| Linear | Alineación, densidad de filas, separadores y estados explícitos | Miembros, Nosotros y Administración |
| YouVersion | Mensaje diario, referencia bíblica y acceso a las notas | Inicio y prédicas |
| Apple Journal | Lectura editorial, fondos cálidos e identidad personal | Inicio, Perfil y Ministerio |

**En exploración.** Los colores dinámicos y los gráficos animados adicionales quedan pendientes de evaluación.

## Revisión antes de entregar

- [ ] Comparar la vista con su ejemplo de referencia y comprobar la continuidad con las pantallas vecinas.
- [ ] Probar toque, cancelación, doble toque, ida y vuelta, scroll rápido, gestos anidados y movimiento reducido. Verificar que el foco y la lectura accesible acompañen el estado visible.
- [ ] Simular carga lenta, pérdida de conexión, error y reintento. Comprobar que los contadores no se reinicien y que ninguna confirmación se adelante al guardado.
- [ ] Probar contenido largo, texto ampliado, ancho reducido, teclado y ausencia o fallo de imágenes.
- [ ] Revisar carga, error con reintento y vacío. Evitar mostrar un cero o una lista vacía durante un fallo.
- [ ] Revisar los roles aplicables, la visibilidad de los datos y los destinos de navegación. Conservar las acciones ya disponibles.
- [ ] Comprobar en el dispositivo o una vista ejecutable el contraste, las esquinas, los recortes, el desplazamiento y las zonas táctiles.
- [ ] Ejecutar `npx tsc --noEmit` cuando cambie el código. Informar qué se verificó y qué queda pendiente de revisión visual.
