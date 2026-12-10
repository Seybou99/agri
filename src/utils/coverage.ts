/**
 * Zone où le diagnostic est valable : sol, cultures, calendrier et prix ont été préparés pour le Mali.
 * Le rectangle déborde un peu sur les pays voisins du Sahel ; il exclut le Maroc et la France.
 */
export const isCovered = (lat: number, lng: number) => lat > 10 && lat < 25.5 && lng > -12.5 && lng < 4.5;
