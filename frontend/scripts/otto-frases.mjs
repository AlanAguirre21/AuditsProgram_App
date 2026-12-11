// Frases como las escribiría un usuario, para medir la búsqueda de OTTO (npm run test:otto).
// Esperado: índice de la FAQ en src/content/ayuda.js, 'T:<título del paso>' o 'none' (fuera de tema).
// Varias válidas con |. Las del grupo NUEVAS no se usaron para ajustar keywords/SINONIMOS.
export const FRASES = [
  // 0 · Registrar realizada
  ['como registro una auditoria realizada', '0'],
  ['ya hice la auditoria donde la marco', '0|T:Acciones'],
  ['como cierro mi auditoria', '0'],
  ['registrar auditoria', '0'],
  ['como capturo los hallazgos', '0'],
  ['termine la auditoria que hago', '0'],
  ['how do i complete an audit', '0'],
  ['como la doy por terminada', '0'],
  ['regitrar realisada', '0'],

  // 1 · Evidencia
  ['como subo la evidencia', '1|T:Evidencia'],
  ['donde adjunto el reporte', '1|T:Evidencia'],
  ['subir archivo pdf', '1|T:Evidencia'],
  ['que tipo de archivos puedo subir', '1'],
  ['cuanto pesa maximo el archivo', '1'],
  ['evidencia', '1|T:Evidencia'],
  ['upload evidence', '1|T:Evidencia'],
  ['puedo subir fotos', '1|T:Evidencia'],
  ['no me deja subir el excel', '1|T:Evidencia'],

  // 2 · Cambiar fecha
  ['como cambio la fecha', '2'],
  ['quiero reprogramar una auditoria', '2'],
  ['posponer auditoria', '2'],
  ['necesito mover la fecha', '2'],
  ['como solicito reprogramacion', '2'],
  ['no voy a llegar a la fecha', '2'],
  ['reschedule audit', '2'],
  ['aplazar la auditoria al otro mes', '2'],

  // 3 · En validación
  ['por que dice en validacion', '3'],
  ['quien valida mi auditoria', '3'],
  ['me rechazaron la auditoria', '3'],
  ['cuando me la aprueban', '3'],
  ['validacion pendiente', '3|T:Registros por validar'],
  ['que pasa despues de registrar', '3|0'],
  ['esta en amarillo', '3|4'],
  ['who validates', '3'],

  // 4 · Colores
  ['que significan los colores', '4'],
  ['que es el cuadro rojo', '4'],
  ['que significa la flechita', '4'],
  ['colores del programa', '4|T:Matriz anual'],
  ['leyenda de la matriz', '4|T:Matriz anual'],
  ['por que esta en naranja', '4'],
  ['que es el borde rojo', '4'],
  ['what do the colors mean', '4'],

  // 5 · Avisos Teams
  ['que avisos me llegan', '5'],
  ['no me llegan las notificaciones', '5'],
  ['cuando me recuerdan', '5'],
  ['me llega por correo', '5|T:Notificaciones'],
  ['recordatorios de teams', '5'],
  ['a quien le escala si se vence', '5'],
  ['notifications', '5|T:Notificaciones enviadas|T:Notificaciones'],
  ['me mandan mensaje el fin de semana', '5'],

  // 6 · Cumplimiento
  ['como se calcula el cumplimiento', '6'],
  ['que significa n/a', '6'],
  ['porque sale na', '6'],
  ['kpi', '6|T:Indicadores'],
  ['porcentaje de cumplimiento', '6'],
  ['que son las exigibles', '6'],
  ['cuentan las canceladas', '6'],
  ['compliance calculation', '6'],

  // 7 · Permisos
  ['no veo reportes', '7'],
  ['por que no me aparece el boton', '7'],
  ['como me dan permiso', '7'],
  ['soy consulta que puedo hacer', '7'],
  ['necesito el rol de responsable', '7'],
  ['no tengo acceso', '7'],
  ['por que no puedo registrar', '7|0'],
  ['no me sale mis auditorias', '7'],

  // 8 · Exportar
  ['como exporto a excel', '8|T:Exportar'],
  ['descargar el programa en pdf', '8|T:Exportar'],
  ['imprimir el programa', '8'],
  ['bajar el excel', '8|T:Exportar'],
  ['exportar', '8|T:Exportar'],
  ['donde descargo el pdf', '8|T:Exportar|T:Año y exportar'],
  ['export to excel', '8|T:Exportar'],
  ['quiero el archivo del programa', '8'],

  // 9 · Contraseña
  ['olvide mi contrasena', '9'],
  ['cambiar password', '9|T:Cambiar contraseña'],
  ['no puedo entrar', '9'],
  ['no me llega el codigo', '9'],
  ['como cambio mi clave', '9|T:Cambiar contraseña'],
  ['forgot password', '9'],
  ['contraseña', '9|T:Cambiar contraseña'],
  ['me bloquee', '9'],

  // Pasos del recorrido ("dónde…")
  ['donde cierro sesion', 'T:Tu sesión'],
  ['donde esta el menu', 'T:Menú'],
  ['donde veo mis vencidas', 'T:Mis auditorías vencidas|T:Pestañas'],
  ['donde estan los filtros del programa', 'T:Filtros'],
  ['donde agrego un dia festivo', 'T:Agregar día no laborable'],
  ['donde importo el excel', 'T:Importar el Excel'],
  ['muestrame la bitacora', 'T:Bitácora de cambios'],
  ['donde asigno roles', 'T:Usuarios|7'],

  // Fuera de tema
  ['cual es el menu del comedor', 'none'],
  ['cuando me pagan', 'none'],
  ['cuantos dias de vacaciones tengo', 'none'],
  ['hola', 'none'],
  ['que hora es', 'none'],
  ['donde esta recursos humanos', 'none'],
  ['cual es el clima hoy', 'none'],
  ['quien gano el partido', 'none'],
  ['como pido un uniforme', 'none'],
  ['horario del transporte', 'none'],
]

export const pasos = (contenido) => contenido.TOUR
