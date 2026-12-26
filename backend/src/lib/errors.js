export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const fail = (status, code, message) => { throw new AppError(status, code, message); };

/** Valide yon kò/rekèt ak yon schema zod. */
export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const i = r.error.issues[0];
    fail(400, 'INVALID_INPUT', `Done ki pa valab: ${i.path.join('.') || 'kò a'}`);
  }
  return r.data;
}
