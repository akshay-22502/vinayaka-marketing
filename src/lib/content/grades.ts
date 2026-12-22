/** "BX1515 to BX5050" for a listing; the grade itself when there is one, nothing when there are none. */
export function gradeRange(models: string[] | undefined): string | undefined {
  if (!models || models.length === 0) return undefined;
  return models.length === 1 ? models[0] : `${models[0]} to ${models.at(-1)}`;
}
