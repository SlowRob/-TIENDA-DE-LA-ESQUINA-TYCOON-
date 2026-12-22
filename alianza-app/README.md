# Alianza Tareas

App de seguimiento de la **Coordinación de Proyectos de Alianza Grupo Inmobiliario**, con los colores institucionales: azul #1A3867, dorado #95762F y blanco.

Barra lateral azul con: **Inicio · Tareas · Comité Constructora · Comité Alianza · Proyectos · Correo · Entregables · Reportes · Configuración**. En el celular la barra se abre con el botón ☰.

## Inicio
- **Nuestra Oficina de Agentes**: Valeria, Sofía, Daniela, Tomás y Mateo en sus escritorios. Cada uno muestra en vivo lo que está haciendo (por ejemplo, cuántas tareas vigila, cuántas tiene asignadas o qué correo está leyendo). Al tocar a uno se abre su ventana de trabajo.
- Los agentes son personajes en estilo animación 3D con vestuario corporativo (dibujados con código, sin imágenes externas): respiran, parpadean, miran a los lados y toman café; cuando trabajan teclean, hablan y su pantalla se mueve.
- El logo oficial de Alianza (carpeta `brand/`) aparece en el menú, en la oficina, en las piezas de Mateo y en el PDF del comité. Para cambiarlo, reemplaza `brand/alianza-logo.webp` y vuelve a ejecutar `python3 build-artifact.py`.
- **Dime qué necesitas** (debajo de la oficina): toca 🎙️, dicta el encargo y toca ■. Valeria decide si es una tarea tuya (con fecha y aviso), un tema de comité (constructora o Alianza), una pieza para Mateo, un texto para Tomás, un derecho de petición para Daniela o un correo que Sofía debe buscar. El resultado se puede abrir o deshacer. También se puede escribir y pulsar Enviar.
- **Atajos**: recordatorios (vencidas y para hoy), entregables por aprobar, temas de comité y correo.
- **Tareas**: totales (pendientes, en proceso, completadas), filtros *Todas · Mis tareas · Equipo · Proyecto · Tipo · Estado* y tabla con Descripción, Proyecto, Asignado a, Fecha límite, Estado y acciones (⋯): abrir, completar, en proceso, **✦ Trabajar con el agente**, Google Calendar y eliminar.
- **¿Tienes una duda?**: Valeria responde consultas con tus tareas y comités; la consulta se puede guardar como tarea.
- Una tarea se puede asignar a una persona (*Asignado a*) o a un agente (*Agente responsable*). Las de agentes aparecen en *Equipo* con la marca IA.

## Reportes
- Resumen por proyecto y descargas en Excel de todas las tareas y de los comités (Excel, PDF o texto).

## Agentes como proyectos

Cada agente funciona como un proyecto de Claude:

- **Entrevista antes de actuar:** al darle una instrucción (directo, por Valeria o dictada), el agente te hace de 2 a 5 preguntas, una por una, con opciones sugeridas. Puedes omitir una o volver atrás.
- **Plan y «Proceder»:** con tus respuestas te muestra su plan (qué entregará, pasos, supuestos y lo que no hará). Solo empieza cuando tocas **Proceder**; también puedes pedir un cambio al plan.
- **Actividades:** al tocar un agente ves sus actividades: las que esperan tu respuesta, las que están en curso y las realizadas. Al abrir una ves la instrucción, tus respuestas, el plan y el resultado, y puedes pedir un ajuste.
- **Proyecto:** cada agente tiene instrucciones editables (tono, formato, lo que nunca debe hacer) y documentos de conocimiento (plantillas y modelos, guardados como texto sin datos personales detectados).
- Valeria reparte lo que le das y el agente que lo recibe te entrevista. Daniela pregunta a partir del documento y luego muestra su plan. Sofía solo lee correos: sus búsquedas y resúmenes quedan en su historial sin entrevista.

## Tareas

- Los encabezados de la tabla (Descripción, Proyecto, Asignado a, Fecha límite, Estado) son filtros: tócalos para filtrar u ordenar; el filtro activo se ve en dorado y se quita con **Quitar filtros de columnas**.
- **Mis tareas** muestra solo las de General / AGI; **Equipo**, las asignadas a otras personas o a los agentes.
- Toca el círculo ✓ al inicio de cada fila para marcarla como hecha (o resuelto, si es de comité) sin abrir la ficha; aparece **Deshacer** por unos segundos. Tocar el resto de la fila abre la ficha.
- Tabla completa (Lista o Por proyecto) más el registro rápido. Arriba eliges qué vas a registrar:
  - **✓ Tarea:** una tarea general, con fecha, hora, aviso, categoría y prioridad. La app toma sola la fecha y la hora que escribas ("viernes a las 10 am").
  - **🏗️ Comité constructora:** un tema para el comité con la constructora de un proyecto. Hay que elegir el proyecto.
  - **🤝 Comité Alianza:** un tema para el comité interno de Alianza, general o de un proyecto.
- Una franja muestra cuántos temas de comité están abiertos y lleva a la pestaña Comité.
- Si una fecha queda mal escrita (por ejemplo, con el año 32026), la tarea se marca en rojo para corregirla, en lugar de dañar la lista. Además, los campos de fecha solo aceptan años entre 2020 y 2099.

## Comité
- **Semáforo:** Pendiente, En curso, Sin respuesta o Resuelto. Los temas que llevan 14 días sin avances se marcan.
- **Historial de avances con fecha.** Cada avance se puede escribir, dictar con el teclado, llevar adjuntos o tomarse de un correo de Gmail. También queda registrado el botón «Presentado hoy en comité».
- Cada tema indica a qué comité va (constructora o Alianza), y se puede cambiar en su detalle.
- **Gmail:** los correos con la etiqueta **PENDIENTES COMITE** entran solos como temas, sin duplicarse.
- **Exportar** a Excel, PDF o texto.

## Proyectos
Al abrir un proyecto ves:
- una franja con el semáforo de sus 4 actividades (presupuesto, asambleas, entregas y pólizas, derechos de petición);
- tres columnas, cada una con su campo para agregar: **Mis tareas de seguimiento**, **Comité con constructora** y **Comité Alianza**;
- el botón «Ver correos del proyecto».

## Correo (Sofía)
- Resumen de los no leídos: derechos de petición con su vencimiento, citaciones y pendientes.
- Buscador para encontrar el asunto de un correo a partir de lo que recuerdes. Siempre en solo lectura.

## Versión publicada (claude.ai)
- Claude funciona con tu cuenta, sin clave de API.
- Gmail se lee con el conector de claude.ai, solo con herramientas de lectura.
- Las tareas, los entregables y el registro se sincronizan entre tus dispositivos.
- `python3 build-artifact.py` genera `dist/alianza-tareas.html`, que es lo que se publica.

## Versión instalada
Abre `index.html` desde un servidor (por ejemplo, `python3 -m http.server`). En Ajustes agregas las claves de Claude y, opcionalmente, la de OpenAI.
