// Token de inyección con el nombre del bucket y la URL de la cola.
export const STORAGE_CONFIG = Symbol('STORAGE_CONFIG');

export interface StorageConfig {
  bucketName: string;
  queueUrl: string;
}
