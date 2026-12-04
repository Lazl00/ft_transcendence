import Phaser from 'phaser';

export type PlayerState = {
    onFloor: boolean;
    velocityX: number;
    velocityY: number;
    facing: number; // 1 = droite        -1 = gauche
    isDashing: boolean;
    isFastFalling: boolean;
    isGliding: boolean;   // <- nouveau
    hasDoubleJump: boolean;
    hasFinished: boolean;
};

// Taille d'une image dans les spritesheets
const FRAME_WIDTH = 32;
const FRAME_HEIGHT = 48;

// Un fichier public/player/<nom>.png par animation, images côte à côte.
// Le nombre d'images est détecté tout seul.
// repeat : -1 = en boucle, 0 = une seule fois
const ANIMATIONS = {
    idle:       { frameRate: 3,  repeat: -1 },
    run:        { frameRate: 12, repeat: -1 },
    jump:       { frameRate: 12, repeat: 0 },
    doubleJump: { frameRate: 16, repeat: -1 },
    fall:       { frameRate: 8,  repeat: -1 },
    glide:      { frameRate: 3,  repeat: -1 },
    fastFall:   { frameRate: 14, repeat: -1 },
    dash:       { frameRate: 20, repeat: -1 }
};

type AnimName = keyof typeof ANIMATIONS;

const NAMES = Object.keys(ANIMATIONS) as AnimName[];

// Les placeholders sont blancs, la teinte leur donne leur couleur.
// Avec tes sprites en couleur, mets NORMAL_TINT à 0xffffff.
const NORMAL_TINT = 0x48a9ff;
const NO_DOUBLE_JUMP_TINT = 0x41647D;

export default class PlayerAnimator
{
    private sprite: Phaser.GameObjects.Sprite;
    private target: Phaser.GameObjects.Rectangle;
    private getState: () => PlayerState;

    // À appeler dans le preload() de la scène
    static preload(scene: Phaser.Scene)
    {
        for (const name of NAMES)
        {
            scene.load.spritesheet(`player-${name}`, `player/${name}.png`, {
                frameWidth: FRAME_WIDTH,
                frameHeight: FRAME_HEIGHT
            });
        }
    }

    constructor(
        scene: Phaser.Scene,
        target: Phaser.GameObjects.Rectangle,
        getState: () => PlayerState
    )
    {
        this.target = target;
        this.getState = getState;

        for (const name of NAMES)
        {
            const key = `player-${name}`;

            if (!scene.anims.exists(key))
            {
                scene.anims.create({
                    key,
                    frames: scene.anims.generateFrameNumbers(key, {}),
                    ...ANIMATIONS[name]
                });
            }
        }

        // Le rectangle reste la hitbox, le sprite le remplace à l'écran
        target.setVisible(false);

        // Origine en bas au centre : les pieds restent alignés avec la hitbox
        this.sprite = scene.add.sprite(target.x, target.y, 'player-idle').setOrigin(0.5, 1);

        // POST_UPDATE : après la physique, pour éviter un décalage d'une image
        scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.update, this);
        scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.update, this);
        });
    }

    private update()
    {
        const state = this.getState();

        this.sprite.setPosition(this.target.x, this.target.y + this.target.height / 2);
        this.sprite.setFlipX(state.facing < 0);
        this.sprite.setTint(state.hasDoubleJump ? NORMAL_TINT : NO_DOUBLE_JUMP_TINT);

        // true : ne relance pas une animation déjà en cours
        this.sprite.play(`player-${this.pickAnimation(state)}`, true);
    }

    // L'ordre des tests définit la priorité
    private pickAnimation(state: PlayerState): AnimName
    {
        if (state.hasFinished) return 'idle';
        if (state.isDashing) return 'dash';

        if (state.onFloor)
        {
            return state.velocityX !== 0 ? 'run' : 'idle';
        }

        if (state.isFastFalling) return 'fastFall';

        if (state.isGliding && state.velocityY > 0) return 'glide';

        if (state.velocityY < 0)
        {
            return state.hasDoubleJump ? 'jump' : 'doubleJump';
        }

        return 'fall';
        if (state.velocityY < 0)
        {
            return state.hasDoubleJump ? 'jump' : 'doubleJump';
        }

        return 'fall';
    }
}
