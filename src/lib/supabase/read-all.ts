const batchSize = 500;

export async function readAll<T>(
  load: (start: number, end: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let start = 0; ; start += batchSize) {
    const { data, error } = await load(start, start + batchSize - 1);
    if (error || !data) throw new Error(error?.message ?? "No se pudieron cargar los registros.");
    rows.push(...data as T[]);
    if (data.length < batchSize) return rows;
  }
}
