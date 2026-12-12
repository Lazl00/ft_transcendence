import type Phaser from 'phaser';

// Fait avancer le jeu (sans le dessiner) tant que l'onglet est caché. Retourne une fonction d'arrêt.
export function keepRunningWhenHidden(game: Phaser.Game): () => void
{
    const url = URL.createObjectURL(new Blob(
        ['setInterval(() => postMessage(0), 16);'],
        { type: 'text/javascript' }
    ));
    const worker = new Worker(url);
    let last = performance.now();

    worker.onmessage = () =>
    {
        const now = performance.now();
        let remaining = Math.min(now - last, 1000);
        last = now;

        if (!document.hidden) return;   // visible : Phaser tourne tout seul

        // Petits pas, pour ne pas traverser les murs si un tick est en retard
        while (remaining > 0)
        {
            const step = Math.min(remaining, 1000 / 60);
            remaining -= step;
            game.headlessStep(now - remaining, step);
        }
    };

    return () =>
    {
        worker.terminate();
        URL.revokeObjectURL(url);
    };
}