/* ========================================================================== */
/*  CHUNKS : morceaux de niveau dessinés à la main                            */
/* ========================================================================== */

// Chaque chunk est une petite grille de CHUNK_W colonnes et CHUNK_H lignes.
// Écris le dessin directement : une ligne = une ligne du niveau.
// map_gen assemble les chunks dont les bords se raccordent.
//
// Légende :
//   R plafond      W terre / mur       G sol
//   T plateforme traversable par le bas
//   P pique        S départ            F arrivée
//   . vide
//
// Raccord : pour un chunk du milieu, la première et la dernière colonne
// doivent contenir du sol (G ou W) à la même hauteur que le chunk voisin.
// Laisse du vide au-dessus de ce sol. Aucun P ou T sur les bords.
//
// Astuce : defineChunk() permet d'écrire le dessin sans guillemets ni virgules.
// Compte simplement CHUNK_W caractères par ligne.

export const CHUNK_W = 10;
export const CHUNK_H = 15;

export type Chunk = { name: string; rows: string[] };

const ALLOWED = 'RWGTPSF.';

function defineChunk(name: string, drawing: string): Chunk
{
    const rows = drawing.trim().split('\n').map((row) => row.trim());
    return { name, rows };
}

// Miroir gauche/droite : pratique pour créer une variante sans redessiner.
export function mirror(chunk: Chunk, name = `${chunk.name}_mirror`): Chunk
{
    return { name, rows: chunk.rows.map((row) => [...row].reverse().join('')) };
}

// Ligne (depuis le haut) où se trouve le sol sur une colonne, ou -1.
export function edgeLevel(chunk: Chunk, col: number): number
{
    for (let r = 0; r < chunk.rows.length; r++)
    {
        const ch = chunk.rows[r][col];
        if (ch === 'R')
        {
            continue;
        }
        if (ch === 'G' || ch === 'W')
        {
            return r;
        }
        if (ch !== '.' && ch !== 'S' && ch !== 'F')
        {
            return -1;
        }
    }
    return -1;
}

// Vérifie les dimensions, les caractères et les raccords.
export function checkChunk(chunk: Chunk, kind: 'start' | 'middle' | 'end')
{
    const fail = (msg: string) => { throw new Error(`Chunk "${chunk.name}" : ${msg}`); };

    if (chunk.rows.length !== CHUNK_H)
    {
        fail(`${chunk.rows.length} lignes au lieu de ${CHUNK_H}`);
    }
    chunk.rows.forEach((row, i) => {
        if (row.length !== CHUNK_W)
        {
            fail(`ligne ${i} : ${row.length} caractères au lieu de ${CHUNK_W}`);
        }
        for (const ch of row)
        {
            if (!ALLOWED.includes(ch))
            {
                fail(`ligne ${i} : caractère inconnu "${ch}"`);
            }
        }
    });

    const all = chunk.rows.join('');
    const count = (ch: string) => [...all].filter((c) => c === ch).length;

    if (kind === 'start' && count('S') !== 1)
    {
        fail(`il faut exactement un S (trouvé ${count('S')})`);
    }
    if (kind === 'end' && count('F') !== 1)
    {
        fail(`il faut exactement un F (trouvé ${count('F')})`);
    }
    if (kind !== 'start' && count('S') > 0)
    {
        fail('S interdit hors des chunks de départ');
    }
    if (kind !== 'end' && count('F') > 0)
    {
        fail('F interdit hors des chunks d’arrivée');
    }

    if (kind !== 'start' && edgeLevel(chunk, 0) < 0)
    {
        fail('colonne gauche : pas de sol propre pour le raccord');
    }
    if (kind !== 'end' && edgeLevel(chunk, CHUNK_W - 1) < 0)
    {
        fail('colonne droite : pas de sol propre pour le raccord');
    }
}

/* -------------------------------------------------------------------------- */
/*  DÉPART ET ARRIVÉE                                                         */
/* -------------------------------------------------------------------------- */

export const START_CHUNKS: Chunk[] = [
    defineChunk('start_low', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..S.......
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `)
];

export const END_CHUNKS: Chunk[] = [
    defineChunk('end_low', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        .......F..
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `)
];

/* -------------------------------------------------------------------------- */
/*  MORCEAUX RÉUTILISABLES                                                    */
/* -------------------------------------------------------------------------- */

const stairsUpLowMid = defineChunk('stairs_up_low_mid', `
    RRRRRRRRRR
    ..........
    ..........
    ..........
    ..........
    ..........
    ..........
    ..........
    .....GGGGG
    ..TT.WWWWW
    .....WWWWW
    GGGGGWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
`);

const stairsUpMidHigh = defineChunk('stairs_up_mid_high', `
    RRRRRRRRRR
    ..........
    ..........
    ..........
    ..........
    .....GGGGG
    ..TT.WWWWW
    .....WWWWW
    GGGGGWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
    WWWWWWWWWW
`);

export const MIDDLE_CHUNKS: Chunk[] = [
    // BAS -> BAS : obstacle simple
    defineChunk('spikes_low', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ...PPP....
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `),

    // BAS -> BAS : petit trou à franchir
    defineChunk('pit_low', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        GGG...GGGG
        WWW...WWWW
        WWWPP.WWWW
        WWWWWWWWWW
    `),

    // BAS -> BAS : deux groupes de piques, avec un espace central
    defineChunk('double_spikes_low', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..PP..PP..
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `),

    // BAS <-> MILIEU
    stairsUpLowMid,
    mirror(stairsUpLowMid, 'stairs_down_mid_low'),

    // MILIEU -> MILIEU
    defineChunk('spikes_mid', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ....PP....
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `),

    defineChunk('pit_mid', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        GGG...GGGG
        WWW...WWWW
        WWW...WWWW
        WWW...WWWW
        WWW...WWWW
        WWWPP.WWWW
        WWWWWWWWWW
    `),

    // MILIEU <-> HAUT
    stairsUpMidHigh,
    mirror(stairsUpMidHigh, 'stairs_down_high_mid'),

    // HAUT -> HAUT
    defineChunk('spikes_high', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ....PP....
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `),

    /* ====================================================================== */
    /*  3 NOUVEAUX EXEMPLES : tu peux les copier et modifier leur dessin       */
    /* ====================================================================== */

    // 1. Petites plateformes en escalier : le joueur choisit son timing.
    defineChunk('stepping_stones_low', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..TT......
        .....TT...
        ..........
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `),

    // 2. Un obstacle central plus court, avec de l'espace pour l'aborder.
    defineChunk('single_spike_mid', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ...P......
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `),

    // 3. Plateforme au-dessus d'un passage : saute ou passe dessous.
    defineChunk('low_route_choice', `
        RRRRRRRRRR
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ..........
        ....TT....
        ..........
        ..PP......
        GGGGGGGGGG
        WWWWWWWWWW
        WWWWWWWWWW
        WWWWWWWWWW
    `)
];

// Vérification au chargement : une erreur de dessin est signalée immédiatement.
export function checkAllChunks()
{
    START_CHUNKS.forEach((c) => checkChunk(c, 'start'));
    MIDDLE_CHUNKS.forEach((c) => checkChunk(c, 'middle'));
    END_CHUNKS.forEach((c) => checkChunk(c, 'end'));
}
