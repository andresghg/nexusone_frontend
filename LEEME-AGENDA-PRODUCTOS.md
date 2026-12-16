# Idioma/región, reporte de productos, reporte de agenda y panel principal

No hay migraciones SQL nuevas: todo usa las tablas y los índices que ya existen.

## Novedades
1. **Idioma y región** (configuración de facturación): desplegable con buscador, 75 idiomas/regiones con su nombre y un ejemplo de número.
2. **Reporte de productos**: participación en las ventas, precio medio, variación frente al período anterior, resumen arriba y lista de productos con stock que no se vendieron. Excel (hoja «Sin ventas») y PDF incluyen lo mismo.
3. **Reporte de agenda** (pestaña nueva en Reportes, solo si puedes ver la agenda): citas por estado, asistencia, cancelación, tiempo agendado, por día/mes, por profesional, por día de la semana y por hora. Excel y PDF incluidos.
4. **Panel principal**: tarjeta «Más vendidos del mes» y tarjeta «Agenda de hoy» (cuántas citas, la próxima o en curso, y las que ya pasaron sin cerrar).

## Cómo probarlo a mano
- Reportes → Productos: elige «Cantidad» e «Importe» y mira la variación (▲▼) y la lista «Con stock y sin ventas».
- Reportes → Agenda: cambia de período; descarga Excel y PDF.
- Panel: con una cita pendiente de hoy debe salir como «Próxima».
- Con un usuario sin permiso de agenda: no ve la pestaña ni la tarjeta; la descarga de agenda responde 403.
