// Claves de los objetos en S3.
//  pending/<id>            archivo recién subido, aún sin validar
//  files/<dueño>/<id>      ruta final una vez que el worker lo procesó
export const pendingKey = (fileId: string) => `pending/${fileId}`;
export const finalKey = (ownerId: string, fileId: string) =>
  `files/${ownerId}/${fileId}`;
