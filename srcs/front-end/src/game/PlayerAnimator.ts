import Phaser from 'phaser';
import { apiFetch } from '../api';
 
export type PlayerState = {
    onFloor: boolean;
    velocityX: number;
    velocityY: number;
    facing: number; // 1 = droite        -1 = gauche
    isDashing: boolean;
    isFastFalling: boolean;
    isGliding: boolean;
    hasDoubleJump: boolean;
    hasFinished: boolean;
};
 
// Le nom du skin = le nom du dossier dans public/player/ (casse comprise : Linux est sensible à la casse)
const DEFAULT_SKIN = 'Rose';
 
// Le nom vient de la DB : on n'accepte que des noms sûrs pour le chemin du fichier
const safeSkin = (skin?: string | null) =>
    skin && /^[a-z0-9_-]+$/i.test(skin) ? skin : DEFAULT_SKIN;
 
// normal : sprite d'origine | dark : plus de double saut | ghost : adversaire (délavé)
type Variant = 'normal' | 'dark' | 'ghost';
 
// Couleur par-dessus les pixels opaques de chaque variante (la teinte setTint ne marche pas en Canvas)
const VARIANT_OVERLAY: Record<Exclude<Variant, 'normal'>, string> = {
    dark:  'rgba(0, 0, 0, 0.6)',          // AJUSTABLE : 0 = inchangé, 1 = noir total
    ghost: 'rgba(170, 180, 210, 0.55)'    // AJUSTABLE : gris-bleu pâle = moins de contraste
};
 
const GHOST_ALPHA = 0.45;                 // AJUSTABLE : opacité du fantôme
 
const texKey = (skin: string, name: AnimName, variant: Variant = 'normal') =>
    variant === 'normal' ? `player-${skin}-${name}` : `player-${skin}-${variant}-${name}`;
 
// Taille d'une image dans les spritesheets
const FRAME_WIDTH = 48;
const FRAME_HEIGHT = 48;
 
// Un fichier public/player/<skin>/<nom>.png par animation, images côte à côte.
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
 
// Skin équipé par un joueur (GET /api/players/{id} -> skin_name, null = skin par défaut)
async function fetchEquippedSkin(playerId: number): Promise<string> {
    try {
        const response = await apiFetch(`/api/players/${playerId}`);
        if (!response.ok) return DEFAULT_SKIN;
 
        const data: unknown = await response.json();
        if (typeof data === 'object' && data !== null
            && 'skin_name' in data && typeof data.skin_name === 'string') {
            return safeSkin(data.skin_name);
        }
    } catch {
        // réseau, JSON invalide... on retombe sur le skin par défaut
    }
    return DEFAULT_SKIN;
}
 
export default class PlayerAnimator
{
    private sprite: Phaser.GameObjects.Sprite;
    private target: Phaser.GameObjects.Rectangle;
    private getState: () => PlayerState;
    private scene: Phaser.Scene;
    private skin: string;
    private readonly ghost: boolean;
    private readonly variants: Variant[];
    private destroyed = false;
 
    private static pending = new Map<string, Promise<string>>();
 
    // À appeler dans le preload() de la scène (skin par défaut : public/player/Rose/)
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
 
    // Charge un skin à la volée (ex. celui reçu de la DB), sans passer par le preload
    static ensureSkin(scene: Phaser.Scene, skin: string): Promise<string>
    {
        skin = safeSkin(skin);
        if (scene.textures.exists(texKey(skin, NAMES[0]))) return Promise.resolve(skin);
 
        const inFlight = PlayerAnimator.pending.get(skin);
        if (inFlight) return inFlight;
 
        const promise = new Promise<string>(resolve => {
            const finish = (result: string) => {
                scene.load.off(Phaser.Loader.Events.COMPLETE, onComplete);
                scene.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
                PlayerAnimator.pending.delete(skin);
                resolve(result);
            };
            const onComplete = () => finish(skin);
            const onError = () => finish(DEFAULT_SKIN); // skin introuvable -> Rose
 
            scene.load.on(Phaser.Loader.Events.COMPLETE, onComplete);
            scene.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onError);
 
            PlayerAnimator.preload(scene, skin);
            scene.load.start();
        });
 
        PlayerAnimator.pending.set(skin, promise);
        return promise;
    }
 
    // ghost = true : version "fantôme" pour l'adversaire (opacité basse, contraste bas).
    // Le rectangle `target` reste le conteneur de position ; en mode fantôme on ne le cache pas,
    // le sprite suit simplement sa visibilité (rends le rectangle invisible avec fillAlpha 0).
    constructor(
        scene: Phaser.Scene,
        target: Phaser.GameObjects.Rectangle,
        getState: () => PlayerState,
        skin: string = DEFAULT_SKIN,
        ghost: boolean = false
    )
    {
        this.scene = scene;
        this.target = target;
        this.getState = getState;
        this.skin = safeSkin(skin);
        this.ghost = ghost;
        this.variants = ghost ? ['ghost'] : ['normal', 'dark'];
 
        this.createAnims(this.skin);
 
        if (!ghost)
        {
            target.setVisible(false);
        }
 
        this.sprite = scene.add.sprite(target.x, target.y, texKey(this.skin, 'idle', this.variants[0]))
            .setOrigin(0.5, 1)
            .setScale(1.5);
 
        if (ghost)
        {
            this.sprite
                .setAlpha(GHOST_ALPHA)
                .setDepth(target.depth)
                .setVisible(target.visible);
        }
 
        scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.update, this);
        scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    }
 
    // Hauteur affichée du sprite (pour placer un nom au-dessus)
    get displayHeight(): number
    {
        return this.sprite.displayHeight;
    }
 
    destroy()
    {
        if (this.destroyed) return;
        this.destroyed = true;
        this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.update, this);
        this.sprite.destroy();
    }
 
    // Charge et applique le skin équipé par ce joueur (d'après la DB)
    async useSkinOf(playerId: number): Promise<void>
    {
        const name = await fetchEquippedSkin(playerId);
        const skin = await PlayerAnimator.ensureSkin(this.scene, name);
        if (this.destroyed) return;
        this.setSkin(skin);
    }
 
    // Changer de skin en cours de partie (le skin doit être chargé : voir ensureSkin)
    setSkin(skin: string)
    {
        skin = safeSkin(skin);
        if (!this.scene.textures.exists(texKey(skin, NAMES[0]))) return;
        this.createAnims(skin);
        this.skin = skin;
    }
 
    private createAnims(skin: string)
    {
        this.makeVariantTextures(skin);
 
        for (const variant of this.variants)
        {
            for (const name of NAMES)
            {
                const key = texKey(skin, name, variant);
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
 
    // Copies colorées (dark / ghost) de chaque spritesheet
    private makeVariantTextures(skin: string)
    {
        const textures = this.scene.textures;
 
        for (const variant of this.variants)
        {
            if (variant === 'normal') continue;
 
            for (const name of NAMES)
            {
                const variantKey = texKey(skin, name, variant);
                if (textures.exists(variantKey))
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
                ctx.fillStyle = VARIANT_OVERLAY[variant];
                ctx.fillRect(0, 0, canvas.width, canvas.height);
 
                const tex = textures.addCanvas(variantKey, canvas);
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
    }
 
    private update()
    {
        if (!this.target.active) return;   // rectangle détruit (ex. fin de match)
 
        const state = this.getState();
 
        this.sprite.setPosition(this.target.x, this.target.y + this.target.height / 2);
        this.sprite.setFlipX(state.facing < 0);
 
        let variant: Variant = 'normal';
        if (this.ghost)
        {
            variant = 'ghost';
            this.sprite.setVisible(this.target.visible);
        }
        else if (!state.hasDoubleJump)
        {
            variant = 'dark';
        }
 
        this.sprite.play(texKey(this.skin, this.pickAnimation(state), variant), true);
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
 