import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import GameScene, { type GameStartData } from './GameScene';
 
interface GameProps extends GameStartData {
    playerId: number;
    onResultSaved: () => void;
}
 
function createPlayerGameScene(playerId: number, onResultSaved: () => void, startData: GameStartData) {
    return class PlayerGameScene extends GameScene {
        constructor() {
            super(playerId, onResultSaved);
        }
 
        // Phaser auto-starts the scene without data: we inject ours (mode, seed, connection, opponent)
        init(data: GameStartData) {
            super.init({ ...data, ...startData });
        }
    };
}
 
export default function Game({ playerId, onResultSaved, mode, seed, net, opponent }: GameProps) {
    const gameRef = useRef<HTMLDivElement>(null);
 
    // The callback goes through a ref: a parent re-render that creates a new function
    // must NOT destroy and rebuild the game (that would restart an online race in progress)
    const onResultSavedRef = useRef(onResultSaved);
    useEffect(() => {
        onResultSavedRef.current = onResultSaved;
    });
 
    useEffect(() => {
        if (!gameRef.current) {
            return;
        }
 
        

        const game = new Phaser.Game({
            type: Phaser.CANVAS,
            width: 800,
            height: 500,
            parent: gameRef.current,

            scale: {
                mode: Phaser.Scale.NONE
            },

            pixelArt: true,
            roundPixels: true,
            antialias: false,

            audio: {
                noAudio: true
            },

            scene: [
                createPlayerGameScene(
                    playerId,
                    () => onResultSavedRef.current(),
                    { mode, seed, net, opponent }
                )
            ],

            physics: {
                default: 'arcade',
                arcade: {
                    gravity: { x: 0, y: 1500 },
                    debug: false
                }
            }
        });

 
        return () => {
            game.destroy(true);
        };
    }, [playerId, mode, seed, net, opponent]);
 
    return (
        <div ref={gameRef} className="w-[800px] h-[500px] block" />
    );
}
 