/* Anzeige des Archivs (Phase I) */

export const ARCHIVE_SOURCES: Record<string, string> = { weclapp: "weclapp", plenty: "plentyONE" };

/** JJJJ-MM-TT → TT.MM.JJJJ */
export const formatDay = (date: string) => {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
};
