import Phaser from 'phaser';
import { apiFetch } from '../api';
import { tileTextures } from './tileTextures';
import spikeImage from '../assets/tiles/spike.png';
import exitImage from '../assets/tiles/exit.png';
import platformCenterImage from '../assets/tiles/platform-center.png';
import platformShortImage from '../assets/tiles/platform-short.png';
import platformRightImage from '../assets/tiles/platform-right.png';
import platformLeftImage from '../assets/tiles/platform-left.png';
import { getVariant, pickTexture } from './tileVariants';
import { map_gen } from './map_gen/map_gen.js';
import { keepRunningWhenHidden } from './online/keepRunning';
import type { GameMap } from './ColorGrid.js';
import PlayerAnimator from './PlayerAnimator';
import OnlineRace from './online/OnlineRace';
import type OnlineClient from './online/OnlineClient';
import type { OpponentInfo, PositionUpdate } from './online/protocol'; 'assets/tiles/platform-short.png'
 
/* ========================================================================== */
/*  CONSTANTES                                                                */
/* ========================================================================== */
 
// Taille (px) d'une cellule de la matrice. Le sprite fait 32x48 : 1 cellule = la hauteur du joueur.
const TILE = 48;
 
// Hitbox du joueur. Le sprite fait 32x48, la hitbox est un peu plus basse (42) pour être plus tolérante.
// AJUSTABLE : si tu changes la hauteur, vérifie aussi startY (le joueur apparaît à mi-cellule).
const PLAYER_WIDTH = 32;
const PLAYER_HEIGHT = 42;

// Plateformes traversables par le bas. Cellule 'T' de la matrice.
const ONE_WAY = 'T';
const ONE_WAY_THICKNESS = 14;       // px, fine bande en haut de la cellule

// Hitbox des piques, plus petite que le dessin pour rester "fair".
// AJUSTABLE : augmente SPIKE_INSET / SPIKE_TIP_MARGIN pour rendre les piques plus clémentes.
const SPIKE_INSET = 6;                  // px retirés de chaque côté
const SPIKE_TIP_MARGIN = TILE * 0.35;   // px retirés en haut (la pointe)

// Barre de recharge du dash, sous le joueur
const DASH_BAR_WIDTH = 28;
const DASH_BAR_HEIGHT = 3;
const DASH_BAR_OFFSET = 6;      // px sous la hitbox
const DASH_BAR_FLASH = 220;     // ms, durée du flash avant disparition
const DASH_BAR_COLOR = 0x48a9ff;

// Texture (jamais affichée) du calque de collision
const SOLID_TEXTURE = 'solid-collision';
 
// Réglages de gameplay. Tout ce qui "se ressent" se règle ici.
const TUNING = {
    walkSpeed: 330,
    runSpeed: 480,

    jumpSpeed: 560,
    coyoteTime: 100,        // ms pendant lesquelles on peut encore sauter après avoir quitté le sol
    jumpBufferTime: 120,    // ms pendant lesquelles un appui sur saut est mémorisé avant l'atterrissage
 
    glideSpeed: 80,         // vitesse de chute maximale pendant le glide
 
    dashCooldown: 500,      // ms, uniquement pour le dash au sol (en l'air : 1 dash par saut)
    dashDuration: 150,      // ms
    dashSpeed: 650,
 
    dropThroughTime: 150,

    fastFallStartRatio: 0.66,   // part de la hauteur de saut à partir de laquelle le fast fall se débloque
    fastFallAcceleration: 3500,
    maxFallSpeed: 1400,         // évite de traverser les tiles en chute rapide
 
    // DOIT correspondre à physics.arcade.gravity.y dans la config du Phaser.Game.
    // Sert uniquement à calculer la hauteur max d'un saut pour le fast fall.
    gravityY: 1500
};
 
const PIXEL_FONT = '"Press Start 2P"';
 
const KONAMI_CODE = [
    'arrowup', 'arrowup', 'arrowdown', 'arrowdown',
    'arrowleft', 'arrowright', 'arrowleft', 'arrowright',
    'b', 'a', 'enter'
];
 
// Cellules solides de la matrice et leur couleur de secours (si aucune texture n'est trouvée)
//  W = murs / sol, R = plafond, G = sol / plateformes
const SOLID_COLORS: Record<string, number> = {
    W: 0x444466,
    R: 0x3b3b5a,
    G: 0x666688
};
 
type Mode = 'solo' | 'online';

// What the scene receives at startup (see Game.tsx)
export type GameStartData = {
    seed?: number;
    mode?: Mode;
    net?: OnlineClient;         // online only: the open connection (owned by OnlineLobby)
    opponent?: OpponentInfo;    // online only
};
 
// Ce que le joueur fait pendant UNE frame (lu une seule fois dans update)
type FrameInput = {
    left: boolean;
    right: boolean;
    down: boolean;
    jumpPressed: boolean;
    jumpHeld: boolean;      // maintenu (sert au glide)
    dashPressed: boolean;
    dashHeld: boolean;
};
 
/* ========================================================================== */
/*  FONCTIONS UTILITAIRES                                                     */
/* ========================================================================== */
 
// Ligne 0 de la matrice = le BAS du niveau (l'axe y de la matrice monte, celui de l'écran descend)
const cellLeft = (col: number) => col * TILE;
const cellTop = (row: number, rows: number) => (rows - 1 - row) * TILE;
 
function isMatchStartResponse(value: unknown): value is { id: number }
{
    return typeof value === 'object'
        && value !== null
        && 'id' in value
        && typeof value.id === 'number'
        && Number.isInteger(value.id)
        && value.id > 0;
}
 
// 83450 ms -> "01:23.45"
function formatTime(ms: number): string
{
    const total = Math.floor(ms / 10);
    const minutes = Math.floor(total / 6000);
    const seconds = Math.floor((total % 6000) / 100);
    const centiseconds = total % 100;
 
    return `${String(minutes).padStart(2, '0')}:`
        + `${String(seconds).padStart(2, '0')}.`
        + `${String(centiseconds).padStart(2, '0')}`;
}
 
type CellRect = { col: number; row: number; width: number; height: number };
 
// Fusionne les cellules voisines qui passent `test` en un minimum de rectangles.
// (Sert aux hitboxes des piques.)
function mergeCells(map: GameMap, test: (cell: string) => boolean): CellRect[]
{
    const rows = map.length;
    const cols = map[0].length;
    const used: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    const rects: CellRect[] = [];
 
    for (let r = 0; r < rows; r++)
    {
        for (let c = 0; c < cols; c++)
        {
            if (used[r][c] || !test(map[r][c]))
            {
                continue;
            }
 
            // On étire d'abord vers la droite...
            let width = 1;
            while (c + width < cols && !used[r][c + width] && test(map[r][c + width]))
            {
                width++;
            }
 
            // ...puis vers le haut tant que toute la ligne est valide
            let height = 1;
            let canGrow = true;
            while (canGrow && r + height < rows)
            {
                for (let k = 0; k < width; k++)
                {
                    if (used[r + height][c + k] || !test(map[r + height][c + k]))
                    {
                        canGrow = false;
                        break;
                    }
                }
                if (canGrow)
                {
                    height++;
                }
            }
 
            for (let dr = 0; dr < height; dr++)
            {
                for (let dc = 0; dc < width; dc++)
                {
                    used[r + dr][c + dc] = true;
                }
            }
 
            rects.push({ col: c, row: r, width, height });
        }
    }
 
    return rects;
}
 
/* ========================================================================== */
/*  SCÈNE                                                                     */
/* ========================================================================== */
 
export default class GameScene extends Phaser.Scene
{
    // --- Paramètres (fixés au démarrage, jamais remis à zéro) ---
    private readonly playerId: number;
    private readonly onResultSaved: () => void;
    private seed = 0;
    private mode: Mode = 'solo';
    private net: OnlineClient | null = null;
    private opponent: OpponentInfo | null = null;
    private online: OnlineRace | null = null;   // online mode only, created at the end of create()
 
    // --- Objets Phaser (créés dans create) ---
    private player!: Phaser.GameObjects.Rectangle;
    private solidLayer!: Phaser.Tilemaps.TilemapLayer;
    private dashBar!: Phaser.GameObjects.Graphics;
    private hazards: Phaser.GameObjects.Zone[] = [];
    private oneWayPlatforms!: Phaser.Physics.Arcade.StaticGroup;
    private finishLine?: Phaser.GameObjects.Zone;
    private timerText!: Phaser.GameObjects.Text;
    private konamiImage?: Phaser.GameObjects.Image;
 
    // Point d'apparition (cellule 'S' de la matrice)
    private startX = 0;
    private startY = 0;
 
    // --- Touches ---
    // AZERTY : ZQSD
    private keys!: {
        up: Phaser.Input.Keyboard.Key;
        down: Phaser.Input.Keyboard.Key;
        left: Phaser.Input.Keyboard.Key;
        right: Phaser.Input.Keyboard.Key;
    };
    // QWERTY : WASD (seuls W et A diffèrent de ZQSD)
    private altKeys!: {
        up: Phaser.Input.Keyboard.Key;
        left: Phaser.Input.Keyboard.Key;
    };
    // Flèches + espace
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    // Dash : SHIFT
    private dashKey!: Phaser.Input.Keyboard.Key;
 
    // --- État de jeu : TOUT ce bloc est initialisé dans resetState() ---
    // (Phaser réutilise le même objet de scène à chaque relance, d'où le reset à chaque init.)
    private elapsedTime!: number;
    private hasFinished!: boolean;
 
    private dropThroughTimer!: number;
    private inOneWay!: boolean;      // chevauche une plateforme T cette frame
    private wasInOneWay!: boolean;   // chevauchait une plateforme T la frame d'avant

    private isDashing!: boolean;
    private isRunning!: boolean;
    private isGliding!: boolean;
    private canFastFall!: boolean;
    private has_double_jump!: boolean;
    private has_air_dash!: boolean;
 
    private coyoteTimer!: number;
    private jumpBufferTimer!: number;
    private dashCooldownTimer!: number;
    private dashTimer!: number;
    private jumpStartY!: number;

    private dashBarVisible!: boolean;
    private dashBarFlashTimer!: number;
 
    private facingDirection!: number;   // 1 = droite, -1 = gauche
    private dashDirection!: number;
 
    private konamiInput!: string[];
 
    // Suivi du match en base (mode solo uniquement)
    private matchIdPromise!: Promise<number | null> | null;
    private matchStartError!: string | null;
 
    constructor(playerId: number, onResultSaved: () => void)
    {
        super('GameScene');
        this.playerId = playerId;
        this.onResultSaved = onResultSaved;
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Cycle de vie Phaser                                                   */
    /* ---------------------------------------------------------------------- */
 
    // Appelé à chaque démarrage de la scène, avant preload/create.
    // `data` vient de scene.start('GameScene', data).
    init(data: GameStartData)
    {
        // Solo : seed aléatoire (donc map différente à chaque partie).
        // Online : le serveur donnera le même seed aux 2 joueurs.
        // AJUSTABLE : lance avec { seed: 676767 } pour rejouer une map précise (level design, debug).
        this.seed = data.seed ?? Math.floor(Math.random() * 2 ** 31);
        this.mode = data.mode ?? 'solo';
        this.net = data.net ?? null;
        this.opponent = data.opponent ?? null;
 
        this.resetState();
    }
 
    private resetState()
    {
        this.elapsedTime = 0;
        this.hasFinished = false;
 
        this.isDashing = false;
        this.isRunning = false;
        this.isGliding = false;
        this.canFastFall = false;
        this.has_double_jump = true;
        this.has_air_dash = true;
 
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.dashCooldownTimer = 0;
        this.dashTimer = 0;
        this.jumpStartY = 0;

        this.dashBarVisible = false;
        this.dashBarFlashTimer = 0;
 
        this.dropThroughTimer = 0;
        this.inOneWay = false;
        this.wasInOneWay = false;

        this.facingDirection = 1;
        this.dashDirection = 1;
 
        this.konamiInput = [];
        this.konamiImage = undefined;
 
        this.matchIdPromise = null;
        this.matchStartError = null;

        this.online = null;
    }
 
    preload()
    {
        this.load.image('background', '/imgs/background.png');
        this.load.image('spike', spikeImage);
        this.load.image('konami', 'terces.png');
        this.load.audio('konamiSound', 'terces.wav');
        this.load.image('platform_center', platformCenterImage);
        this.load.image('platform_short', platformShortImage);
        this.load.image('platform_right', platformRightImage);
        this.load.image('platform_left', platformLeftImage);
        this.load.image('exit', exitImage);
        PlayerAnimator.preload(this);
        for (const [key, url] of Object.entries(tileTextures))
            this.load.image(key, url);
    }
 
    create()
    {
        // Solo : on enregistre le match en base. Online : c'est le serveur qui s'en chargera.
        if (this.mode === 'solo')
        {
            this.startSoloMatch();
        }
 
        // Niveau
        const map = map_gen(this.seed);
        const worldWidth = map[0].length * TILE;
        const worldHeight = map.length * TILE;
 
        this.physics.world.setBounds(0, 0, worldWidth, worldHeight);
        this.physics.world.TILE_BIAS = 32;
        this.add.image(
            worldWidth / 2,
            worldHeight / 2,
            'background'
        )

        .setDisplaySize(worldWidth, worldHeight)
        .setDepth(-10);
 
        this.oneWayPlatforms = this.physics.add.staticGroup();   // avant buildLevel
        this.hazards = [];
        this.buildLevel(map);
 
        // Joueur (le rectangle est la hitbox, PlayerAnimator affiche le sprite par-dessus)
        this.player = this.add.rectangle(this.startX, this.startY, PLAYER_WIDTH, PLAYER_HEIGHT, 0x48a9ff);
        this.physics.add.existing(this.player);
 
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        body.setCollideWorldBounds(true);
        body.maxVelocity.y = TUNING.maxFallSpeed;
 
        const animator = new PlayerAnimator(this, this.player, () => ({
            onFloor: body.onFloor(),
            velocityX: body.velocity.x,
            velocityY: body.velocity.y,
            facing: this.isDashing ? this.dashDirection : this.facingDirection,
            isDashing: this.isDashing,
            isFastFalling: this.canFastFall && !this.isGliding && this.isDownHeld(),
            isGliding: this.isGliding,
            hasDoubleJump: this.has_double_jump,
            hasFinished: this.hasFinished
        }));

        void animator.useSkinOf(this.playerId);

        this.dashBar = this.add.graphics().setDepth(900);
 
        // Collisions
        this.physics.add.collider(this.player, this.solidLayer);
        this.physics.add.collider(
            this.player,
            this.oneWayPlatforms,
            undefined,
            (playerObj, platformObj) => {
                // On est en train de descendre volontairement : pas de collision
                if (this.dropThroughTimer > 0)
                {
                    return false;
                }
                const p = (playerObj as Phaser.GameObjects.Rectangle).body as Phaser.Physics.Arcade.Body;
                const s = (platformObj as Phaser.GameObjects.Rectangle).body as Phaser.Physics.Arcade.StaticBody;
                return p.velocity.y >= 0 && p.prev.y + p.height <= s.top + 4;
            }
        );

        // Traverser une plateforme T (par le bas, en dash, en descendant) : on note juste qu'on est dedans.
        // Être posé dessus ne compte pas (Arcade ne considère pas le simple contact comme un overlap).
        this.physics.add.overlap(this.player, this.oneWayPlatforms, () => {
            this.inOneWay = true;
        });

        for (const hazard of this.hazards)
        {
            this.physics.add.overlap(this.player, hazard, () => {
                this.die();
            });
        }
        
        if (this.finishLine)
        {
            this.physics.add.overlap(this.player, this.finishLine, () => {
                this.finishGame();
            });
        }
 
        // Camera
        this.cameras.main.setBounds(0, 0, worldWidth, worldHeight);

        // Dézoom
        this.cameras.main.setZoom(0.85);

        // Position initiale
        this.cameras.main.centerOn(this.startX, this.startY);

        // Suivi plus fluide et plus lent
        this.cameras.main.startFollow(
            this.player,
            true,
            0.035,
            0.035
        );
 
        this.createTimerText();
        this.setupControls();

        if (this.mode === 'online')
        {
            this.createOnline();
        }
    }
 
    update(_time: number, delta: number)
    {
        const body = this.player.body as Phaser.Physics.Arcade.Body;

        // Online : position envoyée au serveur, fantôme de l'adversaire déplacé
        this.online?.update(delta, () => this.localSnapshot());

        // Online : figé pendant le 3-2-1 et une fois le match terminé (le chrono ne tourne pas non plus)
        const frozen = this.online !== null && !this.online.canMove;
        this.updateTimer(frozen ? 0 : delta);
        if (frozen)
        {
            body.setVelocity(0, 0);
            body.setAcceleration(0, 0);
            body.allowGravity = false;
            this.dashBar.clear();
            return;
        }

        // Après l'arrivée, plus aucun contrôle
        if (this.hasFinished)
        {
            return;
        }

        const input = this.readInput();

        this.updateGroundState(body, delta);
        this.updateOneWayRefill();
        this.tryDropThrough(body, delta, input);
        this.tickDash(body, delta, input);
        this.updateFacing(input);
        this.tryStartDash(body, input);
        this.updateHorizontalMovement(body, input);
        this.updateJump(body, delta, input);
        this.updateGlide(body, input);
        this.updateFastFall(body, input);
        this.updateDashBar(body, delta);
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Contrôles                                                             */
    /* ---------------------------------------------------------------------- */
 
    private setupControls()
    {
        const keyboard = this.input.keyboard!;
 
        this.keys = keyboard.addKeys({
            up: Phaser.Input.Keyboard.KeyCodes.Z,
            left: Phaser.Input.Keyboard.KeyCodes.Q,
            down: Phaser.Input.Keyboard.KeyCodes.S,
            right: Phaser.Input.Keyboard.KeyCodes.D
        }) as typeof this.keys;
 
        this.altKeys = keyboard.addKeys({
            up: Phaser.Input.Keyboard.KeyCodes.W,
            left: Phaser.Input.Keyboard.KeyCodes.A
        }) as typeof this.altKeys;
 
        this.cursors = keyboard.createCursorKeys();
        this.dashKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
 
        // Konami code
        keyboard.on('keydown', (event: KeyboardEvent) => {
            // Ignore la répétition quand une touche reste enfoncée
            if (event.repeat)
            {
                return;
            }
 
            // On garde seulement les dernières touches tapées
            this.konamiInput.push(event.key.toLowerCase());
            if (this.konamiInput.length > KONAMI_CODE.length)
            {
                this.konamiInput.shift();
            }
 
            if (KONAMI_CODE.every((key, i) => this.konamiInput[i] === key))
            {
                this.konamiInput = [];
                this.triggerKonami();
            }
        });
    }
 
    private isDownHeld(): boolean
    {
        return this.keys.down.isDown || this.cursors.down.isDown;
    }
 
    // Lit toutes les touches UNE fois par frame
    private readInput(): FrameInput
    {
        const { JustDown } = Phaser.Input.Keyboard;
        const jumpKeys = [this.keys.up, this.altKeys.up, this.cursors.up, this.cursors.space];
 
        // On teste TOUTES les touches (pas de ||) pour que chaque JustDown soit consommé.
        let jumpPressed = false;
        for (const key of jumpKeys)
        {
            if (JustDown(key))
            {
                jumpPressed = true;
            }
        }
 
        return {
            left: this.keys.left.isDown || this.altKeys.left.isDown || this.cursors.left.isDown,
            right: this.keys.right.isDown || this.cursors.right.isDown,
            down: this.isDownHeld(),
            jumpPressed,
            jumpHeld: jumpKeys.some((key) => key.isDown),
            dashPressed: JustDown(this.dashKey),
            dashHeld: this.dashKey.isDown
        };
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Mouvement (appelé par update, dans cet ordre)                         */
    /* ---------------------------------------------------------------------- */
 
    private updateTimer(delta: number)
    {
        if (!this.hasFinished)
        {
            const goAt = this.net?.goAt ?? null;

            if (this.mode !== 'online' || goAt === null)
            {
                this.elapsedTime += delta;
            }
            else if (delta > 0)     // delta = 0 : joueur figé
            {
                this.elapsedTime = Math.max(0, performance.now() - goAt);
            }
        }
        this.timerText.setText(formatTime(this.elapsedTime));
    }

    // Au sol ? body.onFloor() seul ne suffit pas : pendant un dash la gravité est coupée,
    // le corps ne pousse plus contre le sol et Arcade le croit en l'air. On regarde donc 1 px sous les pieds.
    private isOnGround(body: Phaser.Physics.Arcade.Body): boolean
    {
        if (body.velocity.y < 0)
        {
            return false;
        }
        if (body.blocked.down)
        {
            return true;
        }

        const onSolid = this.solidLayer.getTilesWithinWorldXY(
            body.left + 1, body.bottom + 1, body.width - 2, 1, { isColliding: true }
        ).length > 0;

        return onSolid || (this.dropThroughTimer <= 0 && this.isStandingOnOneWay(body));
    }
 
    // Au sol : on recharge double saut + dash aérien, et le coyote time repart de zéro
    private updateGroundState(body: Phaser.Physics.Arcade.Body, delta: number)
    {
        if (this.isOnGround(body))
        {
            this.has_double_jump = true;
            this.has_air_dash = true;
            this.coyoteTimer = TUNING.coyoteTime;
        }
        else
        {
            this.coyoteTimer -= delta;
        }
    }
 
    private tickDash(body: Phaser.Physics.Arcade.Body, delta: number, input: FrameInput)
    {
        if (this.dashCooldownTimer > 0)
        {
            this.dashCooldownTimer -= delta;
        }

        if (this.isDashing)
        {
            this.dashTimer -= delta;

            if (this.dashTimer <= 0)
            {
                this.isDashing = false;
                body.allowGravity = true;

                // Fin du dash : si SHIFT est toujours maintenu, on enchaîne en courant
                this.isRunning = input.dashHeld;
            }
        }
        else if (this.isRunning && !input.dashHeld)
        {
            // SHIFT relâché : on arrête de courir
            this.isRunning = false;
        }
    }
 
    // Mémorise la dernière direction demandée (sert au dash et au sprite)
    private updateFacing(input: FrameInput)
    {
        if (input.right && !input.left)
        {
            this.facingDirection = 1;
        }
        else if (input.left && !input.right)
        {
            this.facingDirection = -1;
        }
    }
 
    // Entrer dans une plateforme traversable rend le double saut.
    // La physique tourne AVANT update(), donc inOneWay reflète bien cette frame.
    private updateOneWayRefill()
    {
        if (this.inOneWay && !this.wasInOneWay)
        {
            this.has_double_jump = true;
        }
        this.wasInOneWay = this.inOneWay;
        this.inOneWay = false;   // l'overlap le remettra à true s'il y a encore contact
    }

    // Bas + posé sur une plateforme traversable = on passe à travers
    private tryDropThrough(body: Phaser.Physics.Arcade.Body, delta: number, input: FrameInput)
    {
        if (this.dropThroughTimer > 0)
        {
            this.dropThroughTimer -= delta;
            return;
        }

        if (!input.down || this.isDashing || !body.onFloor() || !this.isStandingOnOneWay(body))
        {
            return;
        }

        this.dropThroughTimer = TUNING.dropThroughTime;
        this.coyoteTimer = 0;   // descendre ne doit pas offrir un saut "au sol" gratuit
    }

    private isStandingOnOneWay(body: Phaser.Physics.Arcade.Body): boolean
    {
        return this.oneWayPlatforms.getChildren().some((obj) => {
            const s = (obj as Phaser.GameObjects.Rectangle).body as Phaser.Physics.Arcade.StaticBody;
            return Math.abs(body.bottom - s.top) <= 2
                && body.right > s.left
                && body.left < s.right;
        });
    }

    private tryStartDash(body: Phaser.Physics.Arcade.Body, input: FrameInput)
    {
        if (!input.dashPressed || this.isDashing)
        {
            return;
        }
 
        if (this.isOnGround(body))
        {
            // Dash au sol : limité par le cooldown
            if (this.dashCooldownTimer <= 0)
            {
                this.startDash(body);
                this.dashCooldownTimer = TUNING.dashCooldown;
            }
        }
        else if (this.has_air_dash)
        {
            // Dash aérien : 1 par saut, rechargé en touchant le sol
            this.startDash(body);
            this.has_air_dash = false;
        }
    }
 
    private startDash(body: Phaser.Physics.Arcade.Body)
    {
        this.isDashing = true;
        this.isRunning = false;
        this.dashTimer = TUNING.dashDuration;
        this.dashDirection = this.facingDirection;

        if (this.isOnGround(body))
        {
            this.dashBarVisible = true;
            this.dashBarFlashTimer = 0; 
        }
 
        // Pas de gravité pendant le dash : trajectoire horizontale
        body.allowGravity = false;
        body.setAccelerationY(0);
        body.setVelocity(this.dashDirection * TUNING.dashSpeed, 0);
    }
 
    // Déplacement horizontal (désactivé pendant le dash)
    // AJUSTABLE : pas d'accélération/inertie pour l'instant, la vitesse est instantanée.
    private updateHorizontalMovement(body: Phaser.Physics.Arcade.Body, input: FrameInput)
    {
        if (this.isDashing)
        {
            return;
        }

        const speed = this.isRunning ? TUNING.runSpeed : TUNING.walkSpeed;

        if (input.right && !input.left)
        {
            body.setVelocityX(speed);
        }
        else if (input.left && !input.right)
        {
            body.setVelocityX(-speed);
        }
        else
        {
            body.setVelocityX(0);
        }
    }
 
    // Saut avec coyote time, jump buffer et double saut
    private updateJump(body: Phaser.Physics.Arcade.Body, delta: number, input: FrameInput)
    {
        // Jump buffer : un appui juste avant d'atterrir est retenu un court instant
        if (input.jumpPressed)
        {
            this.jumpBufferTimer = TUNING.jumpBufferTime;
        }
        else
        {
            this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - delta);
        }
 
        if (this.isDashing || this.jumpBufferTimer <= 0)
        {
            return;
        }
 
        if (this.coyoteTimer > 0)
        {
            // Saut normal (au sol ou juste après avoir quitté le sol)
            this.applyJump(body);
            this.coyoteTimer = 0;
            this.has_double_jump = true;
        }
        else if (!this.isOnGround(body) && this.has_double_jump)
        {
            // Double saut
            this.applyJump(body);
            this.has_double_jump = false;
        }
    }
 
    private applyJump(body: Phaser.Physics.Arcade.Body)
    {
        this.jumpStartY = body.y;   // sert à calculer quand le fast fall se débloque
        this.canFastFall = false;
        this.jumpBufferTimer = 0;
        body.setVelocityY(-TUNING.jumpSpeed);
    }
 
    // Glide : touche de saut maintenue en l'air = chute ralentie
    private updateGlide(body: Phaser.Physics.Arcade.Body, input: FrameInput)
    {
        this.isGliding = !this.isDashing && !this.isOnGround(body) && input.jumpHeld;
 
        if (this.isGliding && body.velocity.y > 0)
        {
            body.setVelocityY(Math.min(body.velocity.y, TUNING.glideSpeed));
        }
    }
 
    // Fast fall : débloqué vers la fin de la montée du saut (ou dès qu'on tombe), le glide est prioritaire
    private updateFastFall(body: Phaser.Physics.Arcade.Body, input: FrameInput)
    {
        if (this.isDashing)
        {
            return;
        }
 
        if (!this.canFastFall)
        {
            const jumpHeight = this.jumpStartY - body.y;
            const maxJumpHeight = (TUNING.jumpSpeed * TUNING.jumpSpeed) / (2 * TUNING.gravityY);
 
            if (jumpHeight >= maxJumpHeight * TUNING.fastFallStartRatio || body.velocity.y >= 0)
            {
                this.canFastFall = true;
            }
        }
 
        const fastFalling = this.canFastFall && input.down && !this.isGliding && !this.isOnGround(body);
        body.setAccelerationY(fastFalling ? TUNING.fastFallAcceleration : 0);
    }

    // Barre sous le joueur : se remplit jusqu'à ce que le dash soit de nouveau disponible,
    // flashe, puis disparaît.
    private updateDashBar(body: Phaser.Physics.Arcade.Body, delta: number)
    {
        this.dashBar.clear();
        if (!this.dashBarVisible)
        {
            return;
        }

        let progress = 0;
        
        progress = 1 - Phaser.Math.Clamp(this.dashCooldownTimer / TUNING.dashCooldown, 0, 1);
        // else if (this.has_air_dash)
        // {
        //     progress = 1;
        // }

        if (this.dashBarFlashTimer <= 0 && progress >= 1 && !this.isDashing)
        {
            this.dashBarFlashTimer = DASH_BAR_FLASH;
        }

        const x = body.center.x - DASH_BAR_WIDTH / 2;
        const y = body.bottom + DASH_BAR_OFFSET;

        if (this.dashBarFlashTimer > 0)
        {
            this.dashBarFlashTimer -= delta;
            const alpha = Math.max(0, this.dashBarFlashTimer / DASH_BAR_FLASH);

            this.dashBar.fillStyle(0xffffff, alpha);
            this.dashBar.fillRect(x - 1, y - 1, DASH_BAR_WIDTH + 2, DASH_BAR_HEIGHT + 2);

            if (this.dashBarFlashTimer <= 0)
            {
                this.dashBarVisible = false;
            }
            return;
        }

        this.dashBar.fillStyle(0x000000, 0.4);
        this.dashBar.fillRect(x, y, DASH_BAR_WIDTH, DASH_BAR_HEIGHT);
        this.dashBar.fillStyle(DASH_BAR_COLOR, 0.85);
        this.dashBar.fillRect(x, y, DASH_BAR_WIDTH * progress, DASH_BAR_HEIGHT);
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Niveau                                                                */
    /* ---------------------------------------------------------------------- */
 
    // Construit le niveau à partir de la matrice renvoyée par map_gen()
    // Légende : W mur, R plafond, G sol, P pique, S départ, F arrivée, E vide
    private buildLevel(map: GameMap)
    {
        this.buildStartAndFinish(map);
        this.buildTileVisuals(map);
        this.buildSolidLayer(map);
        this.buildOneWayPlatforms(map);   // nouveau
        this.buildSpikes(map);
    }
 
    private buildStartAndFinish(map: GameMap)
    {
        const rows = map.length;
        const cols = map[0].length;
 
        for (let r = 0; r < rows; r++)
        {
            for (let c = 0; c < cols; c++)
            {
                const cell = map[r][c];
 
                if (cell === 'S')
                {
                    this.startX = cellLeft(c) + TILE / 2;
                    // AJUSTABLE : -1 évite que le joueur démarre dans le sol
                    this.startY = cellTop(r, rows) + TILE / 2 - 1;
                }
                else if (cell === 'F')
                {
                    // La zone couvre la cellule F et celle du dessus
                    const x = cellLeft(c) + TILE / 2;
                    const y = cellTop(r + 1, rows) + TILE;

                    // Sprite de sortie, posé sur le bas de la cellule F, à l'échelle de la zone (1 x 2 cellules)
                    const exit = this.add.image(x, cellTop(r, rows) + TILE, 'exit').setOrigin(0.5, 1);
                    exit.setScale(Math.min(TILE / exit.width, (TILE * 2) / exit.height));

                    this.finishLine = this.add.zone(x, y, TILE, TILE * 2);
                    this.physics.add.existing(this.finishLine, true);
                }
            }
        }
    }
 
    // Visuel : une image par cellule, choisie selon ses voisins (voir tileVariants.ts)
    private buildTileVisuals(map: GameMap)
    {
        const rows = map.length;
        const cols = map[0].length;
 
        for (let r = 0; r < rows; r++)
        {
            for (let c = 0; c < cols; c++)
            {
                const cell = map[r][c];
 
                if (!(cell in SOLID_COLORS))
                {
                    continue;
                }
 
                const x = cellLeft(c) + TILE / 2;
                const y = cellTop(r, rows) + TILE / 2;
                const key = pickTexture((k) => this.textures.exists(k), cell, getVariant(map, r, c));
 
                if (key)
                {
                    this.add.image(x, y, key).setDisplaySize(TILE + 2, TILE + 2);
                }
                else
                {
                    // Aucune texture trouvée : carré de couleur
                    this.add.rectangle(x, y, TILE, TILE, SOLID_COLORS[cell]);
                }
            }
        }
    }
 
    // Physique : un calque de tiles invisible. Arcade y ignore les faces internes entre deux tiles
    // voisines, donc plus de "rebords fantômes" au milieu des murs.
    private buildSolidLayer(map: GameMap)
    {
        const rows = map.length;
        const cols = map[0].length;

        if (!this.textures.exists(SOLID_TEXTURE))
        {
            const g = this.make.graphics({ x: 0, y: 0 }, false);
            g.fillStyle(0xffffff, 1);
            g.fillRect(0, 0, TILE, TILE);
            g.generateTexture(SOLID_TEXTURE, TILE, TILE);
            g.destroy();
        }

        const tilemap = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width: cols, height: rows });
        const tileset = tilemap.addTilesetImage(SOLID_TEXTURE, SOLID_TEXTURE, TILE, TILE)!;
        this.solidLayer = tilemap.createBlankLayer('solid', tileset)!;

        for (let r = 0; r < rows; r++)
        {
            for (let c = 0; c < cols; c++)
            {
                if (map[r][c] in SOLID_COLORS)
                {
                    this.solidLayer.putTileAt(0, c, rows - 1 - r);
                }
            }
        }

        this.solidLayer.setCollision(0);
        this.solidLayer.setVisible(false);
    }

    // Plateformes traversables : on fusionne uniquement à l'horizontale (une bande fine en haut de la cellule)
    private buildOneWayPlatforms(map: GameMap)
    {
        const rows = map.length;
        const cols = map[0].length;

        for (let r = 0; r < rows; r++)
        {
            let c = 0;
            while (c < cols)
            {
                if (map[r][c] !== ONE_WAY)
                {
                    c++;
                    continue;
                }

                let width = 0;
                while (c + width < cols && map[r][c + width] === ONE_WAY)
                {
                    width++;
                }

                const w = width * TILE;
                const x = cellLeft(c) + w / 2;
                const y = cellTop(r, rows) + ONE_WAY_THICKNESS / 2;

                // Physique : on conserve le rectangle de collision
                const block = this.add.rectangle(x, y, w, ONE_WAY_THICKNESS, 0x000000, 0);
                this.physics.add.existing(block, true);
                this.oneWayPlatforms.add(block);

                // Visuel : autotiling horizontal
                for (let i = 0; i < width; i++)
                {
                    const tileX = cellLeft(c + i) + TILE / 2;

                    const hasLeft = i > 0;
                    const hasRight = i < width - 1;

                    let texture: string;
                    let flipX = false;

                    if (!hasLeft && !hasRight)
                        texture = 'platform_short';
                    else if (!hasLeft)
                        texture = 'platform_left';
                    else if (!hasRight)
                        texture = 'platform_right';
                    else
                        texture = 'platform_center';

                    this.add.image(tileX, cellTop(r, rows) + TILE / 2, texture)
                        .setDisplaySize(TILE, TILE)
                        .setFlipX(flipX);
                }
                c += width;
            }
        }
    }
 
    private buildSpikes(map: GameMap)
    {
        const rows = map.length;
        const cols = map[0].length;

        for (let r = 0; r < rows; r++)
        {
            for (let c = 0; c < cols; c++)
            {
                if (map[r][c] !== 'P')
                {
                    continue;
                }

                const x = cellLeft(c) + TILE / 2;
                const y = cellTop(r, rows) + TILE / 2;

                let rotation = 0;

                if (r > 0 && (map[r - 1][c] === 'G' || map[r - 1][c] === 'W' || map[r - 1][c] === 'R'))
                {
                    rotation = 0;
                }
                else if (r < rows - 1 && (map[r + 1][c] === 'G' || map[r + 1][c] === 'W' || map[r + 1][c] === 'R'))
                {
                    rotation = Math.PI;
                }
                else if (c > 0 && (map[r][c - 1] === 'G' || map[r][c - 1] === 'W' || map[r][c - 1] === 'R'))
                {
                    rotation = Math.PI / 2;
                }
                else if (c < cols - 1 && (map[r][c + 1] === 'G' || map[r][c + 1] === 'W' || map[r][c + 1] === 'R'))
                {
                    rotation = -Math.PI / 2;
                }

                this.add.image(x, y, 'spike')
                    .setDisplaySize(TILE + 5, TILE + 5)
                    .setRotation(rotation);
            }
        }

        for (const rect of mergeCells(map, (cell) => cell === 'P'))
        {
            const w = rect.width * TILE - SPIKE_INSET * 2;
            const h = rect.height * TILE - SPIKE_TIP_MARGIN;
            const x = cellLeft(rect.col) + SPIKE_INSET;
            const y = (rows - rect.row - rect.height) * TILE + SPIKE_TIP_MARGIN;

            const zone = this.add.zone(x + w / 2, y + h / 2, w, h);
            this.physics.add.existing(zone, true);
            this.hazards.push(zone);
        }
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Mort, arrivée, interface                                              */
    /* ---------------------------------------------------------------------- */
 
    // Toucher un pique : retour au départ (le chrono continue)
    private die()
    {
        // Online : pas de mort pendant le 3-2-1 ni après la fin du match
        if (this.hasFinished || (this.online && !this.online.canMove))
        {
            return;
        }
 
        const body = this.player.body as Phaser.Physics.Arcade.Body;
 
        body.reset(this.startX, this.startY);   // remet aussi la vitesse à 0
        body.setAcceleration(0, 0);
        body.allowGravity = true;
 
        this.isDashing = false;
        this.isRunning = false;
        this.isGliding = false;
        this.canFastFall = false;
        this.has_double_jump = true;
        this.has_air_dash = true;

        this.dropThroughTimer = 0;
 
        this.dashTimer = 0;
        this.dashCooldownTimer = 0;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.facingDirection = 1;

        this.dashBarVisible = false;
        this.dashBar.clear();
 
        this.cameras.main.centerOn(this.startX, this.startY);
        this.cameras.main.flash(150, 255, 85, 85);
    }
 
    // Appelé à chaque frame où le joueur chevauche l'arrivée : le garde `hasFinished` est indispensable
    private finishGame()
    {
        if (this.hasFinished)
        {
            return;
        }
 
        this.hasFinished = true;
 
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        body.setVelocity(0, 0);
        body.setAcceleration(0, 0);
        body.allowGravity = false;
        this.isDashing = false;
        this.dashBar.clear();
 
        if (this.mode === 'solo')
        {
            this.addHudText(100, 'FINISH !', {
                fontSize: '40px',
                fontFamily: PIXEL_FONT,
                color: '#55ff88',
                stroke: '#171923',
                strokeThickness: 6
            });
            void this.recordMatchResult();
        }
        else
        {
            // Online : on prévient le serveur, c'est LUI qui décide du gagnant (horloge du serveur),
            // enregistre le match et répond par 'end' (VICTORY / DEFEAT affiché par OnlineRace)
            this.online?.reportFinish();
        }
    }

    /* ---------------------------------------------------------------------- */
    /*  Online                                                                */
    /* ---------------------------------------------------------------------- */

    private createOnline()
    {
        // The client keeps the opponents of the current match (1 or 2) from `match_found`
        const opponents = this.net && this.net.opponents.length > 0
            ? this.net.opponents
            : (this.opponent ? [this.opponent] : []);

        if (!this.net || opponents.length === 0)
        {
            throw new Error('Online mode needs a connection and at least one opponent (see OnlineLobby).');
        }

        // Le joueur reste figé jusqu'à la fin du 3-2-1 (la gravité est rendue dans onGo)
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        body.allowGravity = false;

        this.online = new OnlineRace(this, {
            net: this.net,
            opponents,
            startX: this.startX,
            startY: this.startY,
            width: PLAYER_WIDTH,
            height: PLAYER_HEIGHT,
            fontFamily: PIXEL_FONT,
            formatTime,
            onGo: () => { body.allowGravity = true; },
            onResultSaved: this.onResultSaved
        });

        // Le jeu continue d'avancer quand l'onglet est caché
        const game = this.game;
        const stopBackground = keepRunningWhenHidden(game);
        // Sinon une touche enfoncée au moment de l'alt-tab reste "appuyée"
        const releaseKeys = () => this.input.keyboard?.resetKeys();
        game.events.on(Phaser.Core.Events.BLUR, releaseKeys);

        // La connexion appartient au lobby : ici on retire seulement nos écouteurs
        const leave = () => {
            stopBackground();
            game.events.off(Phaser.Core.Events.BLUR, releaseKeys);
            this.online?.destroy();
            this.online = null;
        };
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, leave);
        this.events.once(Phaser.Scenes.Events.DESTROY, leave);
    }

    // Ce que l'adversaire a besoin de savoir pour dessiner mon fantôme
    private localSnapshot(): PositionUpdate
    {
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        const facing = this.isDashing ? this.dashDirection : this.facingDirection;

        return {
            x: Math.round(this.player.x),
            y: Math.round(this.player.y),
            vx: Math.round(body.velocity.x),
            vy: Math.round(body.velocity.y),
            facing: facing >= 0 ? 1 : -1,
            dashing: this.isDashing,
            gliding: this.isGliding,
            onFloor: this.isOnGround(body)
        };
    }

    // Texte fixé à l'écran (ne bouge pas avec la caméra), centré horizontalement
    private addHudText(
        y: number,
        text: string,
        style: Phaser.Types.GameObjects.Text.TextStyle,
        originY = 0.5,
        depth = 1001
    ): Phaser.GameObjects.Text
    {
        return this.add.text(this.cameras.main.width / 2, y, text, style)
            .setOrigin(0.5, originY)
            .setScrollFactor(0)
            .setDepth(depth);
    }
 
    private createTimerText()
    {
        this.timerText = this.addHudText(30, formatTime(0), {
            fontSize: '24px',
            fontFamily: PIXEL_FONT,
            color: '#ffffff',
            stroke: '#171923',
            strokeThickness: 5
        }, 0, 1000);
 
        // Redessine le chrono une fois la police chargée
        document.fonts.load(`24px ${PIXEL_FONT}`).then(() => {
            // La scène a pu être fermée entre-temps
            if (this.timerText.active)
            {
                this.timerText.style.update(true);
            }
        });
    }
 
    private triggerKonami()
    {
        // Évite d'empiler les images
        if (this.konamiImage)
        {
            return;
        }
 
        this.sound.play('konamiSound');
 
        this.konamiImage = this.add.image(
            this.cameras.main.width / 2,
            this.cameras.main.height / 2,
            'konami'
        )
        .setScrollFactor(0)
        .setDepth(2000);
 
        // Disparaît après ~3,8 s (AJUSTABLE : durée du son)
        this.time.delayedCall(3800, () => {
            this.konamiImage?.destroy();
            this.konamiImage = undefined;
        });
    }
 
    /* ---------------------------------------------------------------------- */
    /*  Enregistrement du match en base (mode solo)                           */
    /* ---------------------------------------------------------------------- */
 
    // Crée le match au lancement. Si le joueur quitte avant la fin, le match est annulé.
    private startSoloMatch()
    {
        const matchPromise = this.createMatch().catch((error: unknown) => {
            this.matchStartError = error instanceof Error ? error.message : 'Could not start match.';
            console.error('Could not start the match', error);
            return null;
        });
        this.matchIdPromise = matchPromise;
 
        // On capture la promesse localement : la scène peut être réinitialisée juste après le SHUTDOWN
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            if (!this.hasFinished)
            {
                void this.cancelMatch(matchPromise);
            }
        });
    }
 
    private async createMatch(): Promise<number>
    {
        const response = await apiFetch('/api/match_history', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // AJUSTABLE : le mode online utilisera un autre gamemode (voir le back-end)
            body: JSON.stringify({ gamemode: 'CLASSIC' })
        });
        if (!response.ok)
        {
            throw new Error(`Could not start match (HTTP ${response.status}).`);
        }
 
        const result: unknown = await response.json();
        if (!isMatchStartResponse(result))
        {
            throw new Error('The server returned an unexpected match.');
        }
        return result.id;
    }
 
    // Clôture un match côté serveur (FINISHED ou CANCELED), lève une erreur si le serveur refuse
    private async closeMatch(matchId: number, status: 'FINISHED' | 'CANCELED', players?: object[])
    {
        const response = await apiFetch(`/api/match_history/${matchId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                finished_at: new Date().toISOString(),
                status,
                ...(players ? { players } : {})
            })
        });
        if (!response.ok)
        {
            throw new Error(`Request failed (HTTP ${response.status}).`);
        }
    }
 
    private async recordMatchResult()
    {
        const statusText = this.addHudText(155, 'Saving result...', {
            fontSize: '20px',
            color: '#ffffff',
            fontStyle: 'bold',
            stroke: '#171923',
            strokeThickness: 4
        });
 
        try
        {
            if (!this.matchIdPromise)
            {
                throw new Error('Match was not initialized.');
            }
            const matchId = await this.matchIdPromise;
            if (matchId === null)
            {
                throw new Error(this.matchStartError ?? 'Could not start match.');
            }
 
            await this.closeMatch(matchId, 'FINISHED', [{ id: this.playerId, is_winner: true }]);
 
            statusText.setText('Result saved');
            this.onResultSaved();
        }
        catch (error)
        {
            console.error('Could not save the completed match result', error);
            const detail = error instanceof Error ? error.message : 'Unknown error';
            statusText.setText(`Could not save result: ${detail}`);
            statusText.setColor('#ff8888');
        }
    }
 
    private async cancelMatch(matchPromise: Promise<number | null>)
    {
        const matchId = await matchPromise;
        if (matchId === null)
        {
            return;
        }
 
        try
        {
            await this.closeMatch(matchId, 'CANCELED');
        }
        catch (error)
        {
            console.error('Could not cancel the unfinished match', error);
        }
    }
}