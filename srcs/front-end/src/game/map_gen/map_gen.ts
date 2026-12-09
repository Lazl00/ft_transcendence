import { createRand } from './rand.js';
import type { GameMap, TileCode } from './../ColorGrid.js';
import {
    CHUNK_W, CHUNK_H, START_CHUNKS, MIDDLE_CHUNKS, END_CHUNKS,
    checkAllChunks, edgeLevel, type Chunk
} from './chunks.js';

// Nombre de chunks du milieu entre le départ et l'arrivée.
// AJUSTABLE : largeur totale de la map = (MIDDLE_COUNT + 2) * CHUNK_W + 2 cellules.
const MIDDLE_COUNT = 4;

checkAllChunks();   // lève une erreur claire si un chunk est mal écrit

type Info = { chunk: Chunk; inLevel: number; outLevel: number };

const info = (chunk: Chunk): Info => ({
    chunk,
    inLevel: edgeLevel(chunk, 0),
    outLevel: edgeLevel(chunk, CHUNK_W - 1)
});

const starts = START_CHUNKS.map(info);
const middles = MIDDLE_CHUNKS.map(info);
const ends = END_CHUNKS.map(info);

// Peut-on, depuis `level`, poser exactement `k` chunks du milieu puis arriver au niveau `target` ?
const memo = new Map<string, boolean>();
function canReach(level: number, k: number, target: number): boolean
{
    if (k === 0)
    {
        return level === target;
    }
    const key = `${level}/${k}/${target}`;
    let result = memo.get(key);
    if (result === undefined)
    {
        result = middles.some((m) => m.inLevel === level && canReach(m.outLevel, k - 1, target));
        memo.set(key, result);
    }
    return result;
}

const pick = <T>(rand: () => number, list: T[]): T => list[Math.floor(rand() * list.length)];

// Assemble des chunks dessinés à la main, au hasard mais de façon reproductible (même seed = même map).
// Signature inchangée : map_gen(seed) -> GameMap (ligne 0 = BAS du niveau).
export function map_gen(seed: number): GameMap
{
    const rand = createRand(seed);

    // Départ, puis arrivée compatible avec ce départ
    const start = pick(rand, starts.filter((s) =>
        ends.some((e) => canReach(s.outLevel, MIDDLE_COUNT, e.inLevel))));
    if (!start)
    {
        throw new Error('map_gen : aucun départ ne peut rejoindre une arrivée en '
            + `${MIDDLE_COUNT} chunks. Ajoute des chunks (ou vérifie les niveaux de raccord).`);
    }
    const end = pick(rand, ends.filter((e) => canReach(start.outLevel, MIDDLE_COUNT, e.inLevel)));

    // Chunks du milieu : à chaque pas on ne garde que ceux qui permettent encore d'arriver
    const sequence: Info[] = [start];
    let level = start.outLevel;
    let previous: Info | undefined;

    for (let i = 0; i < MIDDLE_COUNT; i++)
    {
        const remaining = MIDDLE_COUNT - i - 1;
        let options = middles.filter((m) =>
            m.inLevel === level && canReach(m.outLevel, remaining, end.inLevel));

        // Évite de répéter deux fois le même chunk quand il y a le choix
        const varied = options.filter((m) => m !== previous);
        if (varied.length > 0)
        {
            options = varied;
        }

        const chosen = pick(rand, options);
        sequence.push(chosen);
        previous = chosen;
        level = chosen.outLevel;
    }
    sequence.push(end);

    // Assemblage : on écrit de haut en bas (comme les chunks), puis on inverse pour la matrice.
    const lines: string[] = [];
    for (let r = 0; r < CHUNK_H; r++)
    {
        lines.push('W' + sequence.map((s) => s.chunk.rows[r]).join('') + 'W');
    }

    return lines
        .map((line) => [...line].map((ch) => (ch === '.' ? 'E' : ch) as TileCode))
        .reverse() as GameMap;
}
