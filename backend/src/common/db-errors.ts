// TypeORM (QueryFailedError) copia el código de PostgreSQL en el error mismo y
// lo conserva en driverError.
function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; driverError?: { code?: string } };
  return err?.code ?? err?.driverError?.code;
}

export const isUniqueViolation = (e: unknown) => pgCode(e) === '23505';
