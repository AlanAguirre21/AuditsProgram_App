// Frases NUEVAS: no se usaron para ajustar keywords/SINONIMOS. Su resultado es la precisión real.
export const FRASES = [
  ['ya realice la auditoria como la registro', '0'], ['marcar como hecha', '0'], ['donde pongo que ya se hizo', '0|T:Acciones'], ['complete audit', '0'],
  ['como anexo el reporte de auditoria', '1|T:Evidencia'], ['adjuntar correo msg', '1|T:Evidencia'], ['limite de tamaño de archivo', '1'], ['subo varias fotos a la vez', '1|T:Evidencia'],
  ['la auditoria se va a retrasar puedo cambiarla', '2'], ['pedir nueva fecha', '2'], ['recorrer fecha', '2'], ['cambio de fecha', '2'],
  ['me la rechazaron que hago', '3'], ['quien aprueba', '3'], ['sigue en validacion', '3|T:En validación'], ['tarda en validarse', '3'],
  ['que significa el reloj', '4'], ['cuadro tachado', '4'], ['simbolos de la matriz', '4|T:Matriz anual'], ['que es verde', '4'],
  ['cuantos dias antes me avisan', '5'], ['por donde me avisan', '5'], ['escalacion a mi jefe', '5'], ['aviso de vencida', '5'],
  ['de donde sale el porcentaje', '6'], ['indicador a tiempo', '6'], ['por que 0 por ciento', '6'], ['cumplimiento total', '6|T:Totales del año'],
  ['no puedo ver el catalogo', '7'], ['quien me da el rol', '7'], ['que hace un gerente', '7'], ['me registre y no veo nada', '7'],
  ['generar pdf', '8|T:Exportar'], ['sacar el programa en excel', '8|T:Exportar'], ['reporte en excel', '8|T:Exportar'], ['download pdf', '8|T:Exportar'],
  ['recuperar contraseña', '9'], ['password olvidado', '9'], ['reset password', '9'], ['codigo de verificacion', '9'],
  ['donde salgo de la app', 'T:Tu sesión'], ['donde busco una auditoria', 'T:Filtros'],
  ['me prestas un cargador', 'none'], ['cuando es la posada', 'none'], ['numero de seguridad social', 'none'], ['buenos dias', 'none'], ['que comemos hoy', 'none'], ['cuanto cuesta el estacionamiento', 'none'],
]
export const pasos = (contenido) => contenido.TOUR
