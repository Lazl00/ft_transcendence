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

const DEFAULT_SKIN = 'rose';

// Un nom de skin vient un jour de la DB : on n'accepte que des noms sûrs pour le chemin du fichier
const safeSkin = (skin?: string) =>
    skin && /^[a-z0-9_-]+$/i.test(skin) ? skin : DEFAULT_SKIN;

const texKey = (skin: string, name: AnimName, dark = false) =>
    `player-${skin}${dark ? '-dark' : ''}-${name}`;

// Taille d'une image dans les spritesheets
const FRAME_WIDTH = 48;
const FRAME_HEIGHT = 48;

// Un fichier public/player/<nom>.png par animation, images côte à côte.
// Le nombre d'images est détecté tout seul.
// repeat : -1 = en boucle, 0 = une seule fois
const ANIMATIONS = {
    idle:       { frameRate: 1,  repeat: -1 },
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

export default class PlayerAnimator
{
    private sprite: Phaser.GameObjects.Sprite;
    private target: Phaser.GameObjects.Rectangle;
    private getState: () => PlayerState;
    private scene: Phaser.Scene;
    private skin: string;

    // À appeler dans le preload() de la scène (skin par défaut : public/player/rose/)
    static preload(scene: Phaser.Scene, skin: string = DEFAULT_SKIN)
    {
        skin = safeSkin(skin);
        for (const name of NAMES)
        {
            scene.load.spritesheet(texKey(skin, name), `player/${skin}/${name}.png`, {
                frameWidth: FRAME_WIDTH,
                frameHeight: FRAME_HEIGHT
            });
        }
    }

    // Pour plus tard : charge un skin à la volée (ex. celui reçu de la DB), sans passer par le preload
    static ensureSkin(scene: Phaser.Scene, skin: string): Promise<string>
    {
        skin = safeSkin(skin);
        return new Promise(resolve => {
            if (scene.textures.exists(texKey(skin, NAMES[0]))) return resolve(skin);

            PlayerAnimator.preload(scene, skin);
            scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve(skin));
            scene.load.once(Phaser.Loader.Events.FILE_LOAD_ERROR, () => resolve(DEFAULT_SKIN)); // skin introuvable -> rose
            scene.load.start();
        });
    }

    constructor(
        scene: Phaser.Scene,
        target: Phaser.GameObjects.Rectangle,
        getState: () => PlayerState,
        skin: string = DEFAULT_SKIN
    )
    {
        this.scene = scene;
        this.target = target;
        this.getState = getState;
        this.skin = safeSkin(skin);

        this.createAnims(this.skin);

        target.setVisible(false);

        this.sprite = scene.add.sprite(target.x, target.y, texKey(this.skin, 'idle'))
            .setOrigin(0.5, 1)
            .setScale(1.5);

        scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.update, this);
        scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.update, this);
        });
    }

    private createAnims(skin: string)
    {
        this.makeDarkTextures(skin);

        for (const dark of [false, true])
        {
            for (const name of NAMES)
            {
                const key = texKey(skin, name, dark);
                if (!this.scene.anims.exists(key))
                {
                    this.scene.anims.create({
                        key,
                        frames: this.scene.anims.generateFrameNumbers(key, {}),
                        ...ANIMATIONS[name]
                    });
                }
            }
        }
    }

    // Copie assombrie de chaque spritesheet (la teinte setTint ne marche pas en Canvas)
    private makeDarkTextures(skin: string)
    {
        const textures = this.scene.textures;

        for (const name of NAMES)
        {
            const darkKey = texKey(skin, name, true);
            if (textures.exists(darkKey))
            {
                continue;
            }

            const src = textures.get(texKey(skin, name)).getSourceImage() as HTMLImageElement;
            const canvas = document.createElement('canvas');
            canvas.width = src.width;
            canvas.height = src.height;

            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(src, 0, 0);
            ctx.globalCompositeOperation = 'source-atop';   // ne colorie que les pixels déjà opaques
            ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';           // AJUSTABLE : 0 = inchangé, 1 = noir total
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const tex = textures.addCanvas(darkKey, canvas);
            if (!tex)
            {
                continue;
            }

            // addCanvas crée une seule image : on redécoupe les frames comme dans la spritesheet d'origine
            const count = Math.floor(src.width / FRAME_WIDTH);
            for (let i = 0; i < count; i++)
            {
                tex.add(i, 0, i * FRAME_WIDTH, 0, FRAME_WIDTH, FRAME_HEIGHT);
            }
        }
    }

    // Changer de skin en cours de partie (le skin doit être chargé : voir ensureSkin)
    setSkin(skin: string)
    {
        skin = safeSkin(skin);
        if (!this.scene.textures.exists(texKey(skin, NAMES[0]))) return;
        this.createAnims(skin);
        this.skin = skin;
    }

    private update()
    {
        const state = this.getState();

        this.sprite.setPosition(this.target.x, this.target.y + this.target.height / 2);
        this.sprite.setFlipX(state.facing < 0);

        const dark = !state.hasDoubleJump;
        this.sprite.play(texKey(this.skin, this.pickAnimation(state), dark), true);
    }

    private pickAnimation(state: PlayerState): AnimName
    {
        if (state.hasFinished) return 'idle';
        if (state.isDashing) return 'dash';

        if (state.onFloor)
        {
            return state.velocityX !== 0 ? 'run' : 'idle';
        }

        if (state.isGliding && state.velocityY > 0) return 'glide';
        if (state.isFastFalling) return 'fastFall';

        if (state.velocityY < 0)
        {
            return state.hasDoubleJump ? 'jump' : 'doubleJump';
        }

        return 'fall';
    }
}
