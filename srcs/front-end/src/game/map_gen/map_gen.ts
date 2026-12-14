import { createRand } from './rand.js';
import type { GameMap, TileCode } from './../ColorGrid.js';
import {
     CHUNK_H, START_CHUNKS, MIDDLE_CHUNKS, END_CHUNKS,
     type Chunk, find_start
} from './chunks.js';


// Nombre de chunks du milieu entre le départ et l'arrivée.
// AJUSTABLE : largeur totale de la map = (MIDDLE_COUNT + 2) * CHUNK_W + 2 cellules.
const MIDDLE_COUNT = 4;

//checkAllChunks();   // lève une erreur claire si un chunk est mal écrit



// Assemble des chunks dessinés à la main, au hasard mais de façon reproductible (même seed = même map).
// Signature inchangée : map_gen(seed) -> GameMap (ligne 0 = BAS du niveau).
export function map_gen(seed: number): GameMap
{
    const rand = createRand(seed);

    const start = START_CHUNKS[Math.floor(rand() * START_CHUNKS.length)];

	let previous = start;

    // Chunks du milieu : à chaque pas on ne garde que ceux qui permettent encore d'arriver
    const sequence: Chunk[] = [start];
    let level = sequence[0].end;

    for (let i = 0; i < MIDDLE_COUNT; i++)
    {
		let choice = find_start(MIDDLE_CHUNKS, level)
		let middle = MIDDLE_CHUNKS[choice[Math.floor(rand() * choice.length)]]
        while (previous.name === middle.name && choice.length > 1)
		{
			middle = MIDDLE_CHUNKS[choice[Math.floor(rand() * choice.length)]];
		}

        sequence.push(middle);
        previous = middle;
        level = middle.end;
    }
	const option = find_start(END_CHUNKS, level);
    if (option.length === 0)
        throw new Error(`Aucun chunk d'arrivée pour le niveau ${level} (seed ${seed})`);
    const end = END_CHUNKS[option[Math.floor(rand() * option.length)]];
    sequence.push(end);

    // Assemblage : on écrit de haut en bas (comme les chunks), puis on inverse pour la matrice.
    const lines: string[] = [];
    for (let r = 0; r < CHUNK_H; r++)
    {
        sequence.forEach((s, i) => {
            if (!s) console.error('chunk undefined à l\'index', i, 'seed', seed, sequence);
        });
        lines.push('W' + sequence.map((s) => s.rows[r]).join('') + 'W');
    }

    return lines
        .map((line) => [...line].map((ch) => (ch === '.' ? 'E' : ch) as TileCode))
        .reverse() as GameMap;
}
