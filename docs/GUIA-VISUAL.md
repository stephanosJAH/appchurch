# Guía visual de pdapp

Esta es la guía de trabajo para diseñar y revisar pantallas de pdapp. Desarrolla la identidad **Sacred Assembly** a partir de las decisiones aprobadas para la app. Aplicala también a estados vacíos, formularios, modales y componentes compartidos.

## Antes de diseñar

1. Definí qué necesita ver primero la persona y qué acción debería poder completar desde la pantalla.
2. Elegí el ejemplo más cercano de la tabla siguiente. Revisá su código y los componentes compartidos antes de crear una variante.
3. Usá [el tema](../lib/theme.ts) y [los componentes de interfaz](../components/ui.tsx) para los valores y comportamientos actuales. [La referencia original](../ref/DESIGN.md) aporta contexto visual. Para la composición, priorizá esta guía y las pantallas vigentes.
4. Si se aprueba una nueva convención reutilizable, actualizá esta guía en el mismo cambio. Una prueba visual aislada no establece una regla general.

## Elegir la composición

| Necesidad | Ejemplo del proyecto | Patrón que se debe conservar |
| --- | --- | --- |
| Destacar un mensaje | [Inicio](../app/%28tabs%29/index.tsx) | Saludo y texto editorial sobre portada azul. Referencia legible. La reunión destacada se superpone solo cuando hay contenido. |
| Alternar dos listados | [Actividades y Eventos](../app/%28tabs%29/actividades.tsx), [Nosotros](../components/Directorio.tsx) | Barra azul continua, pestañas blancas, subrayado dorado activo y buscador a caballo entre azul y crema. Conservar la búsqueda al alternar listados equivalentes. |
| Consultar una agenda | [Calendario](../app/%28tabs%29/calendario.tsx) | Período y flechas sobre la textura azul. Selector Semana/Mes superpuesto y filtros en dos columnas. Fechas con hora local, días agrupados y horas alineadas. |
| Mostrar pertenencia | [Mis grupos](../app/%28tabs%29/discipulado.tsx) | Destacar el grupo a cargo y la próxima reunión. Diferenciar participación, liderazgo y pausa con texto. Agrupar ministerios debajo. |
| Mostrar identidad personal | [Perfil](../app/%28tabs%29/perfil.tsx) | Portada baja, avatar editable centrado con borde blanco, nombre y rol. Títulos de sección fuera de los bloques de filas. |
| Presentar una actividad o ministerio | [Actividad semanal](../app/actividad-semanal/%5Bid%5D.tsx), [Ministerio](../app/ministerio/%5Bid%5D.tsx) | Portada, controles circulares y superficie crema con hombros redondeados. Imagen propia superpuesta. Si falta, usar la textura institucional. |
| Consultar personas | [Miembros](../app/admin/miembros.tsx), [Directorio](../components/Directorio.tsx) | Buscar, contar resultados y agrupar por apellido con [la función compartida](../lib/agruparPorApellido.ts). Foto o inicial, nombre destacado y detalle secundario. Mantener separadas las fuentes de datos y los permisos. |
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
- Usá fotos propias o autorizadas. Conservá el encuadre de logos y flyers. En [Reunión destacada](../components/ReunionDestacada.tsx) la miniatura es 16:9, centrada en la mitad derecha con margen blanco y sin degradado. Si falta el video, recuperá el ancho.
- Reutilizá `Avatar`, `FotoMinisterio`, `Chip`, `Field`, `Button` e iconos Ionicons. En `Button`, poné las clases de distribución en un contenedor para conservar los estilos de la variante.
- Usá `Pressable` con `onPress` en filas interactivas. Indicá el rol, el estado seleccionado y el nombre accesible de los controles que solo tienen icono. Evitá que un gesto de desplazamiento active una acción.
- Respetá las áreas seguras y el contraste de la barra de estado. Controlá sus iconos según la pantalla en foco. Cuando una medida determine un solapamiento o recorte, verificá el resultado en Android y usá estilos explícitos si la clase no se aplica.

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

**En exploración.** Las transiciones compartidas, portadas colapsables, colores dinámicos, gráficos animados y respuestas hápticas quedan pendientes de evaluación. El diseño base debe funcionar sin esos efectos.

## Revisión antes de entregar

- [ ] Comparar la vista con su ejemplo de referencia y comprobar la continuidad con las pantallas vecinas.
- [ ] Probar contenido largo, texto ampliado, ancho reducido, teclado y ausencia o fallo de imágenes.
- [ ] Revisar carga, error con reintento y vacío. Evitar mostrar un cero o una lista vacía durante un fallo.
- [ ] Revisar los roles aplicables, la visibilidad de los datos y los destinos de navegación. Conservar las acciones ya disponibles.
- [ ] Comprobar en el dispositivo o una vista ejecutable el contraste, las esquinas, los recortes, el desplazamiento y las zonas táctiles.
- [ ] Ejecutar `npx tsc --noEmit` cuando cambie el código. Informar qué se verificó y qué queda pendiente de revisión visual.
