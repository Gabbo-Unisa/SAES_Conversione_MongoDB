/** L'aliquota viaggia in centesimi di punto: 500 è il 5%. */
export const formatBasisPoints = (basisPoints: number) =>
  `${(basisPoints / 100).toLocaleString('it', { maximumFractionDigits: 2 })}%`;

/** Da «7,5» a 750. Valori ammessi: da 0% a 99%, con al massimo due decimali. */
export function parseBasisPoints(value: string) {
  const match = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(value.trim().replace(/\s*%$/, ''));
  const basisPoints = match
    ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
    : NaN;
  if (!(basisPoints <= 9900))
    throw new Error('Indica una percentuale da 0 a 99, con al massimo due decimali.');
  return basisPoints;
}
