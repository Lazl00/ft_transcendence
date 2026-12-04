import type { GameMap } from './ColorGrid';

const SOLID = ['W', 'R', 'G'];

// Hors de la map = solide, pour que les bords ne soient pas vus comme "ouverts".
function solidAt(map: GameMap, r: number, c: number): boolean
{
    if (r < 0 || r >= map.length || c < 0 || c >= map[0].length)
    {
        return true;
    }
    return SOLID.includes(map[r][c]);
}

export function getVariant(map: GameMap, r: number, c: number): string
{
    const up = solidAt(map, r + 1, c);
    const down = solidAt(map, r - 1, c);
    const left = solidAt(map, r, c - 1);
    const right = solidAt(map, r, c + 1);

    // Coins intérieurs : deux côtés pleins mais la diagonale entre eux vide
    const tl = up && left && !solidAt(map, r + 1, c - 1);
    const tr = up && right && !solidAt(map, r + 1, c + 1);
    const bl = down && left && !solidAt(map, r - 1, c - 1);
    const br = down && right && !solidAt(map, r - 1, c + 1);

    // Ajoute la liste des coins intérieurs à une variante : 'top' -> 'top_inner_bl_br'
    const withInner = (base: string): string =>
    {
        const corners: string[] = [];
        if (tl) corners.push('tl');
        if (tr) corners.push('tr');
        if (bl) corners.push('bl');
        if (br) corners.push('br');
        return corners.length === 0 ? base : `${base}_inner_${corners.join('_')}`;
    };

    // Aucun voisin
    if (!up && !down && !left && !right) return 'alone';

    // Un seul voisin : bout de pilier ou de poutre
    if (!up && !left && !right && down) return 'pillar_top';
    if (up && !down && !left && !right) return 'pillar_bottom';
    if (!up && !down && !left && right) return 'beam_left';
    if (!up && !down && left && !right) return 'beam_right';

    // Deux voisins opposés : bande fine
    if (!up && !down && left && right) return 'horizontal';
    if (up && down && !left && !right) return 'vertical';

    // Deux voisins en angle : coin extérieur (+ éventuel coin intérieur opposé)
    if (!up && !left && down && right) return withInner('top_left');      // -> top_left_inner_br
    if (!up && !right && down && left) return withInner('top_right');     // -> top_right_inner_bl
    if (!down && !left && up && right) return withInner('bottom_left');   // -> bottom_left_inner_tr
    if (!down && !right && up && left) return withInner('bottom_right');  // -> bottom_right_inner_tl

    // Trois voisins : un seul côté ouvert (+ coins intérieurs du côté plein)
    if (!up) return withInner('top');
    if (!down) return withInner('bottom');
    if (!left) return withInner('left');
    if (!right) return withInner('right');

    // Entouré des 4 côtés
    const center = withInner('center');
    return center === 'center' ? 'center' : center.replace('center_', '');
}

// Première texture qui existe :
// G_bottom_left_inner -> G_bottom_left -> G_center -> G
export function pickTexture( exists: (key: string) => boolean, type: string, variant: string): string | undefined
{
    const base = variant.split('_inner')[0];
    return [`${type}_${variant}`, `${type}_${base}`, `${type}_center`, type].find(exists);
}